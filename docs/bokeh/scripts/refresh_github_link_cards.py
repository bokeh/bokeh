# -----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
# -----------------------------------------------------------------------------
""" Refresh the release docs hover-card cache using an authenticated GitHub CLI. """

from __future__ import annotations

import argparse
import json
import re
from pathlib import Path
from subprocess import run
from typing import Any

from bokeh.sphinxext._internal.bokeh_release_pages import FRAGMENT, GITHUB_LINK_CARDS

SOURCE = Path(__file__).resolve().parents[1] / "source"
CACHE = SOURCE / "_static" / GITHUB_LINK_CARDS
TYPES = {"bug": "BUG", "feature": "FEAT", "task": "TASK"}
LINK = re.compile(r"(?::bokeh-(?:issue|pull):`|https://github\.com/bokeh/bokeh/(?:issues|pull)/)([1-9][0-9]*)")


def _type_labels(node: dict[str, Any]) -> set[str]:
    return {TYPES[kind] for label in node.get("labels", {}).get("nodes", [])
            if label["name"].casefold().startswith("type: ")
            and (kind := label["name"][6:].casefold()) in TYPES}


def github_category(node: dict[str, Any], referenced: list[dict[str, Any]] | None = None) -> str | None:
    direct = TYPES.get((node.get("issueType") or {}).get("name", "").casefold())
    if direct is not None:
        return direct
    issues = node.get("closingIssuesReferences", {}).get("nodes", []) + (referenced or [])
    native = {TYPES[kind] for issue in issues
              if (kind := (issue.get("issueType") or {}).get("name", "").casefold()) in TYPES}
    legacy = set().union(*(_type_labels(issue) for issue in issues))
    for kinds in (native, _type_labels(node), legacy):
        for category in ("FEAT", "BUG", "TASK"):
            if category in kinds:
                return category
    return None


def referenced_issues(body: str, *, exclude: set[int] | None = None) -> list[dict[str, Any]]:
    numbers = sorted({int(match[1] or match[2]) for match in re.finditer(
        r"https://github\.com/bokeh/bokeh/issues/([0-9]+)|(?<![\w/#])#([0-9]+)\b", body,
    )} - (exclude or set()))
    if not numbers:
        return []
    fields = " ".join(
        f"n{number}: issueOrPullRequest(number:{number}) {{ ... on Issue {{ issueType {{ name }} labels(first:25) {{ nodes {{ name }} }} }} }}"
        for number in numbers[:25]
    )
    query = f'query {{ repository(owner:"bokeh", name:"bokeh") {{ {fields} }} }}'
    result = run(["gh", "api", "graphql", "-f", f"query={query}"], capture_output=True, text=True)
    payload = json.loads(result.stdout) if result.stdout else {}
    repository = (payload.get("data") or {}).get("repository")
    errors = payload.get("errors", [])
    if repository is None or any(error.get("type") != "NOT_FOUND" for error in errors):
        raise RuntimeError(result.stderr.strip() or "GitHub returned no referenced issue data")
    if result.returncode and not errors:
        raise RuntimeError(result.stderr.strip() or "Could not fetch referenced issues")
    for key, node in repository.items():
        if node is None:
            print(f"Skipped unavailable historical reference #{key[1:]}")
    return [node for node in repository.values() if node]


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--full", action="store_true", help="Refresh all referenced PRs and issues")
    args = parser.parse_args()

    numbers: set[int] = set()
    for directory in (SOURCE / "docs" / "releases").iterdir():
        if not re.fullmatch(r"[0-9]+\.[0-9]+\.[0-9]+", directory.name):
            continue
        for path in directory.rglob("*.rst"):
            numbers.update(map(int, LINK.findall(path.read_text(encoding="utf-8"))))
            if match := FRAGMENT.fullmatch(path.name):
                numbers.add(int(match[1]))

    previous = json.loads(CACHE.read_text(encoding="utf-8")) if CACHE.is_file() else {}
    cards = {number: previous[str(number)] for number in numbers if str(number) in previous and not args.full}
    ordered = sorted(numbers - cards.keys())
    for start in range(0, len(ordered), 35):
        batch = ordered[start:start + 35]
        fields = " ".join(
            f"n{number}: issueOrPullRequest(number:{number}) {{ "
            "... on Issue { title state issueType { name } labels(first:25) { nodes { name } } } "
            "... on PullRequest { title state body labels(first:30) { nodes { name } } "
            "closingIssuesReferences(first:25) { nodes { number issueType { name } "
            "labels(first:25) { nodes { name } } } } } }"
            for number in batch
        )
        query = f'query {{ repository(owner:"bokeh", name:"bokeh") {{ {fields} }} }}'
        result = run(["gh", "api", "graphql", "-f", f"query={query}"], capture_output=True, text=True)
        data = json.loads(result.stdout).get("data") if result.stdout else None
        if not data or not data.get("repository"):
            raise RuntimeError(result.stderr.strip() or "GitHub returned no repository data")
        for number in batch:
            if node := data["repository"].get(f"n{number}"):
                closing = node.get("closingIssuesReferences", {}).get("nodes", [])
                referenced = referenced_issues(node.get("body", ""), exclude={issue["number"] for issue in closing})
                category = github_category(node, referenced)
                if category is None and len(old := previous.get(str(number), [])) > 2:
                    category = old[2]
                cards[number] = [node["title"], node["state"].title()]
                if category:
                    cards[number].append(category)

    lines = [f'  "{number}": {json.dumps(cards[number], ensure_ascii=False)}' for number in sorted(cards)]
    content = "{\n" + ",\n".join(lines) + "\n}\n"
    if not CACHE.is_file() or CACHE.read_text(encoding="utf-8") != content:
        CACHE.write_text(content, encoding="utf-8")
    print(f"Cached {len(cards)} of {len(numbers)} referenced GitHub records")


if __name__ == "__main__":
    main()
