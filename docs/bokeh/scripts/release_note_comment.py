# -----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
# -----------------------------------------------------------------------------
""" Add release fragments supplied in a pull request comment. """

from __future__ import annotations

import base64
import json
import os
import re
from pathlib import Path
from subprocess import CalledProcessError, run
from tempfile import TemporaryDirectory
from typing import Any

from bokeh.sphinxext._internal.bokeh_release_pages import (
    read_migration_fragment,
    read_news_fragment,
)

RELEASES = Path("docs/bokeh/source/docs/releases")
COMMAND = re.compile(r"\A/release-notes(?:[ \t]+([0-9]+\.[0-9]+\.[0-9]+))?[ \t]*\n")
SECTION = re.compile(r"(?:#{1,6}[ \t]+)?((?i:News|Migration))[ \t]*\n\s*(?P<fence>`{3,})rst\s*\n(.*?)\n(?P=fence)(?=\s|\Z)", re.DOTALL)

RST_BLOCK = re.compile(r"(?P<fence>`{3,})rst[ \t]*\n(?P<body>.*?)\n(?P=fence)[ \t]*(?=\n|\Z)", re.DOTALL)
MARKER = re.compile(r"^\.\. ([A-Za-z]+)[ \t]*$", re.MULTILINE)


def parse_comment(body: str) -> tuple[str | None, dict[str, str]]:
    body = body.replace("\r\n", "\n").strip()
    command = COMMAND.match(body)
    if command is None:
        raise ValueError("Start the comment with /release-notes, optionally followed by an exact version such as 4.0.0")
    version = command[1]
    if version is not None and any(str(int(part)) != part for part in version.split(".")):
        raise ValueError("Use a version without leading zeroes")
    remaining = body[command.end():].strip()
    sections = []
    if remaining.startswith("`"):
        block = RST_BLOCK.match(remaining)
        if block is None or remaining[block.end():].strip():
            raise ValueError("Use one fenced rst block containing .. news and/or .. migration markers")
        content = block["body"]
        markers = list(MARKER.finditer(content))
        if not markers or content[:markers[0].start()].strip():
            raise ValueError("Start the rst block with .. news or .. migration")
        for index, marker in enumerate(markers):
            kind = marker[1].lower()
            if kind not in ("news", "migration"):
                raise ValueError(f"Unknown section marker: .. {marker[1]}. Use .. news or .. migration")
            end = markers[index + 1].start() if index + 1 < len(markers) else len(content)
            sections.append((kind, content[marker.end():end]))
    else:
        while remaining:
            section = SECTION.match(remaining)
            if section is None:
                raise ValueError("Use News or Migration (case insensitive, with optional Markdown heading markers) followed by a fenced rst block")
            sections.append((section[1].lower(), section[3]))
            remaining = remaining[section.end():].strip()
    notes = {}
    for kind, content in sections:
        if kind in notes:
            raise ValueError(f"Supply only one {kind} section")
        content = content.strip()
        if not content:
            raise ValueError(f"The {kind} section is empty")
        notes[kind] = content + "\n"
    if not notes:
        raise ValueError("Supply a News section, a Migration section, or both")
    return version, notes


def github(endpoint: str, *, message: str | None = None) -> Any:
    args = ["gh", "api", endpoint]
    if message is not None:
        args.extend(["--method", "POST", "-f", f"body={message}"])
    result = run(args, check=True, capture_output=True, text=True)
    return json.loads(result.stdout)


def infer_version(repository: str, base: dict[str, Any]) -> str:
    """ Read release metadata at the PR's base commit without executing branch code. """
    package = github(f"repos/{repository}/contents/bokehjs/package.json?ref={base['sha']}")
    content = json.loads(base64.b64decode(package["content"]))
    version = content["version"]
    match = re.fullmatch(r"((?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*))(?:-(?:dev|rc)\.[0-9]+)?", version)
    if match is None:
        raise ValueError("Cannot infer the release version from the base branch. Supply /release-notes X.Y.Z")
    if version == match[1]:
        raise ValueError(
            f"The base branch records released version {version}. "
            "Specify /release-notes X.Y.Z explicitly, or update the branch's development version and retry.",
        )
    return match[1]


def git(repo: Path, *args: str, input: str | None = None) -> str:
    result = run(["git", "-C", str(repo), *args], input=input, check=True, capture_output=True, text=True)
    return result.stdout.rstrip("\n")


def commit_fragments(repo: Path, head: str, version: str, number: int, notes: dict[str, str]) -> str:
    """ Create a commit using Git objects, without checking out PR code. """
    prefix = RELEASES / version
    for kind in notes:
        marker = prefix / f"{number}-{kind}.rst.removed"
        if git(repo, "ls-tree", head, "--", marker.as_posix()):
            raise ValueError(f"Remove {marker} before restoring this intentionally removed fragment")
    with TemporaryDirectory(prefix="bokeh-notes-") as directory:
        staging = Path(directory)
        # Stage existing recipes as ordinary files so the shared validator can resolve links.
        entries = git(repo, "ls-tree", "-r", "-z", head, "--", prefix.as_posix())
        for entry in entries.rstrip("\0").split("\0") if entries else []:
            metadata, name = entry.split("\t", 1)
            mode, _, oid = metadata.split()
            relative = Path(name).relative_to(prefix)
            if not ((len(relative.parts) == 1 and relative.name.endswith("-migration.rst")) or
                    (len(relative.parts) == 2 and relative.parts[0] == "migration-topics" and relative.suffix == ".rst")):
                continue
            if mode not in ("100644", "100755"):
                raise ValueError(f"Migration recipe must be a regular file: {name}")
            target = staging / relative
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_text(git(repo, "cat-file", "blob", oid) + "\n", encoding="utf-8")

        for kind, content in notes.items():
            (staging / f"{number}-{kind}.rst").write_text(content, encoding="utf-8")
        if "news" in notes:
            read_news_fragment(staging / f"{number}-news.rst")
        if "migration" in notes:
            read_migration_fragment(staging / f"{number}-migration.rst")

    git(repo, "read-tree", head)
    for kind, content in notes.items():
        name = (prefix / f"{number}-{kind}.rst").as_posix()
        oid = git(repo, "hash-object", "-w", "--stdin", input=content)
        git(repo, "update-index", "--add", "--cacheinfo", f"100644,{oid},{name}")
    tree = git(repo, "write-tree")
    if tree == git(repo, "rev-parse", f"{head}^{{tree}}"):
        return head
    return git(repo, "commit-tree", tree, "-p", head,
               input=f"Update release notes for #{number}\n")


def description_command(body: str) -> str | None:
    """ Extract a visible command or one enclosed in an HTML comment. """
    body = body.replace("\r\n", "\n")
    fence = None
    offset = 0
    for line in body.splitlines(keepends=True):
        marker = re.match(r"[ \t]*(`{3,}|~{3,})(.*)$", line.rstrip("\n"))
        if marker is not None:
            if fence is None:
                fence = marker[1]
            elif marker[1][0] == fence[0] and len(marker[1]) >= len(fence) and not marker[2].strip():
                fence = None
        elif fence is None and re.match(r"/release-notes(?=[ \t\n]|$)", line):
            for comment in re.finditer(r"<!--(.*?)-->", body, flags=re.DOTALL):
                if comment.start(1) <= offset < comment.end(1):
                    return body[offset:comment.end(1)].strip()
            return body[offset:]
        offset += len(line)
    return None


def main() -> None:
    if not os.environ.get("GH_TOKEN"):
        raise ValueError("Configure the RELEASE_NOTES_TOKEN repository secret before using this workflow")
    event = json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_text())
    repository = os.environ["GITHUB_REPOSITORY"]
    if "pull_request" in event:
        if event.get("action") == "edited" and "body" not in event.get("changes", {}):
            return
        number = event["pull_request"]["number"]
        pr = github(f"repos/{repository}/pulls/{number}")
        body = description_command(event["pull_request"].get("body") or "")
        if body is None:
            return
        commenter = event["sender"]["login"]
    else:
        number = event["issue"]["number"]
        comment = github(f"repos/{repository}/issues/comments/{event['comment']['id']}")
        body = comment["body"]
        if not re.match(r"\A/release-notes(?:[ \t]|\r?\n|$)", body):
            return
        pr = github(f"repos/{repository}/pulls/{number}")
        commenter = comment["user"]["login"]
    source = pr.get("head", {}).get("repo") or {}
    author_owns_fork = (commenter == pr["user"]["login"] and source.get("full_name") != repository and
                        source.get("owner", {}).get("login") == commenter)
    if not author_owns_fork:
        permission = github(f"repos/{repository}/collaborators/{commenter}/permission")["permission"]
        if permission not in ("write", "maintain", "admin"):
            return

    endpoint = f"repos/{repository}/issues/{number}/comments"
    try:
        if pr["state"] != "open":
            raise ValueError("The pull request must be open")
        fork = pr["head"]["repo"]
        if fork is None:
            raise ValueError("The pull request's source repository was deleted")
        if fork["full_name"] != repository and not pr["maintainer_can_modify"]:
            raise ValueError("Enable Allow edits from maintainers on this pull request and retry the command")
        version, notes = parse_comment(body)
        if version is None:
            version = infer_version(repository, pr["base"])
        if not re.fullmatch(r"[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+", fork["full_name"]):
            raise ValueError("Invalid source repository")
        remote = f"https://github.com/{fork['full_name']}.git"
        branch = f"refs/heads/{pr['head']['ref']}"
        account = github("user")
        with TemporaryDirectory(prefix="bokeh-notes-git-") as directory:
            repo = Path(directory)
            git(repo, "init", "--bare")
            git(repo, "check-ref-format", branch)
            git(repo, "config", "user.name", account["login"])
            git(repo, "config", "user.email", f"{account['id']}+{account['login']}@users.noreply.github.com")
            # Keep credentials out of Git URLs and command arguments.
            credential = base64.b64encode(f"x-access-token:{os.environ['GH_TOKEN']}".encode()).decode()
            os.environ.update({
                "GIT_CONFIG_COUNT": "1",
                "GIT_CONFIG_KEY_0": "http.https://github.com/.extraheader",
                "GIT_CONFIG_VALUE_0": f"AUTHORIZATION: basic {credential}",
                "GIT_TERMINAL_PROMPT": "0",
            })
            for attempt in range(3):
                git(repo, "fetch", "--depth=1", "--no-tags", remote, branch)
                head = git(repo, "rev-parse", "FETCH_HEAD")
                commit = commit_fragments(repo, head, version, number, notes)
                if commit == head:
                    return
                try:
                    git(repo, "push", remote, f"{commit}:{branch}")
                except CalledProcessError:
                    if attempt == 2:
                        raise
                    continue
                message = f"Updated release notes for Bokeh {version} in [{commit[:10]}](https://github.com/{fork['full_name']}/commit/{commit})."
                break
        paths = "\n".join(f"- `{RELEASES}/{version}/{number}-{kind}.rst`" for kind in notes)
        github(endpoint, message=f"{message}\n\n{paths}")
    except (ValueError, CalledProcessError) as error:
        details = error.stderr.strip() if isinstance(error, CalledProcessError) else str(error)
        github(endpoint, message=f"Could not add release notes.\n\n```text\n{details}\n```")
        raise


if __name__ == "__main__":
    main()
