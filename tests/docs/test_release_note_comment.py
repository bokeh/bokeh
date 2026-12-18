from __future__ import annotations

import base64
import json
from pathlib import Path
from typing import Any

import pytest

from docs.bokeh.scripts import release_note_comment as notes


def test_parse_comment_preserves_rst_and_supports_both_sections() -> None:
    version, fragments = notes.parse_comment("""/release-notes 4.0.0

### News

```rst
.. migration: 123

* Added support for a new format.
  Wrapped detail.
```

### Migration

```rst
Update the format
~~~~~~~~~~~~~~~~~

Use ``new()`` in place of ``old()``.
```
""")
    assert version == "4.0.0"
    assert fragments == {
        "news": ".. migration: 123\n\n* Added support for a new format.\n  Wrapped detail.\n",
        "migration": "Update the format\n~~~~~~~~~~~~~~~~~\n\nUse ``new()`` in place of ``old()``.\n",
    }


@pytest.mark.parametrize("marker", ["news", "NEWS", "migration", "MiGrAtIoN"])
def test_single_rst_block_accepts_one_section(marker: str) -> None:
    version, fragments = notes.parse_comment(
        f"/release-notes 4.0.0\n\n```rst\n.. {marker}\n\nContent.\n```",
    )
    assert version == "4.0.0"
    assert fragments == {marker.lower(): "Content.\n"}


def test_single_rst_block_preserves_rst_and_marker_like_content() -> None:
    migration = (
        "Update code\n~~~~~~~~~~~\n\n"
        ".. note:: Keep this directive.\n\n"
        ".. code-block:: rst\n\n    .. news\n\n"
        "Use ``new()``."
    )
    news = ".. migration: shared-recipe\n\n* Updated behavior.\n  Wrapped detail."
    body = f"/release-notes\n\n````rst\n.. migration\n\n{migration}\n\n.. news\n\n{news}\n````"
    version, fragments = notes.parse_comment(body)
    assert version is None
    assert fragments == {"migration": migration + "\n", "news": news + "\n"}


@pytest.mark.parametrize("content", [
    ".. notes\n\nContent.",
    ".. news\n\nFirst.\n\n.. NEWS\n\nSecond.",
    ".. migration\n\nFirst.\n\n.. Migration\n\nSecond.",
    ".. news\n\n.. migration\n\nContent.",
    ".. news",
    "Unmarked content.",
    "Unmarked content.\n\n.. news\n\nContent.",
])
def test_single_rst_block_rejects_invalid_sections(content: str) -> None:
    with pytest.raises(ValueError):
        notes.parse_comment(f"/release-notes\n\n```rst\n{content}\n```")


@pytest.mark.parametrize("ending", ["\n### News\n```rst\nExtra.\n```", "\nUnrelated text.", ""])
def test_single_rst_block_rejects_trailing_content_and_missing_fence(ending: str) -> None:
    body = "/release-notes\n```rst\n.. news\n\nContent."
    if ending:
        body += "\n```" + ending
    with pytest.raises(ValueError):
        notes.parse_comment(body)


@pytest.mark.parametrize("markers", ["", "# ", "## ", "### ", "#### ", "##### ", "###### "])
@pytest.mark.parametrize("name", ["News", "news", "NEWS", "Migration", "migration", "MiGrAtIoN"])
def test_parse_comment_accepts_section_header_variants(markers: str, name: str) -> None:
    content = "* A change." if name.lower() == "news" else "Update code\n~~~~~~~~~~~\n\nUse the new API."
    version, fragments = notes.parse_comment(
        f"/release-notes\n\n{markers}{name}\n\n```rst\n{content}\n```",
    )
    assert version is None
    assert fragments == {name.lower(): content + "\n"}


@pytest.mark.parametrize("header", ["Other", "## other", "#### Notes", "News and Migration", "####### News"])
def test_parse_comment_rejects_unknown_sections(header: str) -> None:
    with pytest.raises(ValueError, match="Use News or Migration"):
        notes.parse_comment(f"/release-notes\n{header}\n```rst\n* A change.\n```")


@pytest.mark.parametrize("first, second", [("News", "### NEWS"), ("## migration", "Migration")])
def test_parse_comment_rejects_duplicate_header_variants(first: str, second: str) -> None:
    body = f"/release-notes\n{first}\n```rst\nContent.\n```\n{second}\n```rst\nReplacement.\n```"
    with pytest.raises(ValueError, match="Supply only one"):
        notes.parse_comment(body)


@pytest.mark.parametrize("body", [
    "/release-notes ../../escape\n### News\n```rst\n* Bad.\n```",
    "/release-notes 04.0.0\n### News\n```rst\n* Bad.\n```",
    "/release-notes 4.0.0\n### Other\n```rst\n* Bad.\n```",
    "/release-notes 4.0.0\n### News\n```rst\n* First.\n```\n### News\n```rst\n* Second.\n```",
    "/release-notes 4.0.0\n### News\n```rst\n\n```",
    "/release-notes 4.0.0",
])
def test_parse_comment_rejects_ambiguous_or_invalid_commands(body: str) -> None:
    with pytest.raises(ValueError):
        notes.parse_comment(body)


@pytest.mark.parametrize("line_ending", ["\n", "\r\n"])
def test_parse_comment_without_version(line_ending: str) -> None:
    body = "/release-notes\n\n### News\n\n```rst\n* A change.\n```"
    version, fragments = notes.parse_comment(body.replace("\n", line_ending))
    assert version is None
    assert fragments == {"news": "* A change.\n"}


@pytest.mark.parametrize("version, expected", [
    ("4.0.0-dev.11", "4.0.0"),
    ("3.10.3-rc.1", "3.10.3"),
])
def test_infer_version_reads_the_base_commit(
    monkeypatch: pytest.MonkeyPatch, version: str, expected: str,
) -> None:
    calls = []
    def github(endpoint: str) -> Any:
        calls.append(endpoint)
        return {"content": base64.b64encode(json.dumps({"version": version}).encode()).decode()}
    monkeypatch.setattr(notes, "github", github)
    assert notes.infer_version("bokeh/bokeh", {"sha": "abc123"}) == expected
    assert calls == ["repos/bokeh/bokeh/contents/bokehjs/package.json?ref=abc123"]


def test_infer_version_rejects_stable_version(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(notes, "github", lambda endpoint: {
        "content": base64.b64encode(b'{"version": "3.10.2"}').decode(),
    })
    with pytest.raises(ValueError) as error:
        notes.infer_version("bokeh/bokeh", {"sha": "abc123"})
    assert str(error.value) == (
        "The base branch records released version 3.10.2. "
        "Specify /release-notes X.Y.Z explicitly, or update the branch's development version and retry."
    )


def test_infer_version_rejects_unknown_version(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(notes, "github", lambda endpoint: {
        "content": base64.b64encode(b'{"version": "unknown"}').decode(),
    })
    with pytest.raises(ValueError, match=r"Supply /release-notes X\.Y\.Z"):
        notes.infer_version("bokeh/bokeh", {"sha": "abc123"})


@pytest.fixture
def repo(tmp_path: Path) -> tuple[Path, str]:
    repo = tmp_path / "fork.git"
    repo.mkdir()
    notes.git(repo, "init", "--bare")
    notes.git(repo, "config", "user.name", "Test account")
    notes.git(repo, "config", "user.email", "test@example.com")
    notes.git(repo, "read-tree", "--empty")
    files = {
        "docs/bokeh/source/docs/releases/4.0.0/123-news.rst": "* Manually edited news.\n",
        "docs/bokeh/source/docs/releases/4.0.0/123-migration.rst": "Existing recipe\n~~~~~~~~~~~~~~~\n\nKeep this recipe.\n",
        "docs/bokeh/source/docs/releases/4.0.0/456-migration.rst": "Shared recipe\n~~~~~~~~~~~~~\n\nUse the replacement.\n",
        "unrelated.txt": "Keep this file.\n",
    }
    for path, content in files.items():
        oid = notes.git(repo, "hash-object", "-w", "--stdin", input=content)
        notes.git(repo, "update-index", "--add", "--cacheinfo", f"100644,{oid},{path}")
    tree = notes.git(repo, "write-tree")
    head = notes.git(repo, "commit-tree", tree, input="Original PR commit\n")
    return repo, head


def test_commit_replaces_supplied_news_and_preserves_other_files(repo: tuple[Path, str]) -> None:
    repository, head = repo
    content = ".. migration: 456\n\n* Display literal ``$(touch PWNED)`` in the output.\n"
    result = notes.commit_fragments(repository, head, "4.0.0", 123, {"news": content})
    path = "docs/bokeh/source/docs/releases/4.0.0/123-news.rst"
    assert notes.git(repository, "diff-tree", "--no-commit-id", "--name-only", "-r", head, result) == path
    assert notes.git(repository, "show", f"{result}:{path}") == content.rstrip("\n")
    assert notes.git(repository, "rev-parse", f"{result}^") == head
    assert not (repository / "PWNED").exists()
    assert notes.commit_fragments(repository, result, "4.0.0", 123, {"news": content}) == result


def test_commit_writes_new_news_and_migration_together(repo: tuple[Path, str]) -> None:
    repository, head = repo
    fragments = {
        "news": ".. migration: 789\n\n* Added an API.\n",
        "migration": "Replace the API\n~~~~~~~~~~~~~~~\n\nUse the replacement.\n",
    }
    result = notes.commit_fragments(repository, head, "4.0.0", 789, fragments)
    changed = notes.git(repository, "diff-tree", "--no-commit-id", "--name-only", "-r", head, result).splitlines()
    assert changed == [f"docs/bokeh/source/docs/releases/4.0.0/789-{kind}.rst" for kind in ("migration", "news")]


@pytest.mark.parametrize("fragments", [
    {"news": "* First.\n* Second.\n"},
    {"news": ".. migration: missing\n\n* Change.\n"},
    {"migration": "Missing a title underline.\n"},
])
def test_invalid_fragments_leave_the_tree_unchanged(repo: tuple[Path, str], fragments: dict[str, str]) -> None:
    repository, head = repo
    with pytest.raises(ValueError):
        notes.commit_fragments(repository, head, "4.0.0", 123, fragments)
    assert notes.git(repository, "write-tree") == notes.git(repository, "rev-parse", f"{head}^{{tree}}")


def test_command_requires_author_or_maintainer(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    event = tmp_path / "event.json"
    event.write_text(json.dumps({"issue": {"number": 123}, "comment": {"id": 9}}))
    monkeypatch.setenv("GH_TOKEN", "test-token")
    monkeypatch.setenv("GITHUB_EVENT_PATH", str(event))
    monkeypatch.setenv("GITHUB_REPOSITORY", "bokeh/bokeh")
    calls = []
    def github(endpoint: str, **kwargs: Any) -> Any:
        calls.append(endpoint)
        return {
            "repos/bokeh/bokeh/issues/comments/9": {"body": "/release-notes 4.0.0\n", "user": {"login": "stranger"}},
            "repos/bokeh/bokeh/pulls/123": {"user": {"login": "author"}},
            "repos/bokeh/bokeh/collaborators/stranger/permission": {"permission": "read"},
        }[endpoint]
    monkeypatch.setattr(notes, "github", github)
    notes.main()
    assert len(calls) == 3


@pytest.mark.parametrize("source", ["comment", "opened", "edited", "opened-crlf", "opened-hidden", "edited-hidden"])
@pytest.mark.parametrize("command", ["/release-notes", "/release-notes 4.0.0"])
def test_main_retries_a_concurrent_branch_update(
    repo: tuple[Path, str], tmp_path: Path, monkeypatch: pytest.MonkeyPatch, command: str, source: str,
) -> None:
    repository, head = repo
    original_git = notes.git
    original_git(repository, "update-ref", "refs/heads/topic", head)
    event = tmp_path / "event.json"
    event.write_text(json.dumps({"issue": {"number": 123}, "comment": {"id": 9}}))
    monkeypatch.setenv("GITHUB_EVENT_PATH", str(event))
    monkeypatch.setenv("GITHUB_REPOSITORY", "bokeh/bokeh")
    monkeypatch.setenv("GH_TOKEN", "test-token")
    for key in ("GIT_CONFIG_COUNT", "GIT_CONFIG_KEY_0", "GIT_CONFIG_VALUE_0", "GIT_TERMINAL_PROMPT"):
        monkeypatch.setenv(key, "")
    replies = []
    body = command + "\n\n### News\n\n```rst\n* Replacement news.\n```"
    description = "Describe the change here.\n\n" + body
    if source.endswith("-hidden"):
        hidden_body = command + "\n\n```rst\n.. news\n\n* Replacement news.\n```"
        description = "Describe the change.\n\n<!--\n" + hidden_body + "\n-->\n\nVisible checklist."
    if source == "opened-crlf":
        description = description.replace("\n", "\r\n")
    if source != "comment":
        event.write_text(json.dumps({
            "pull_request": {"number": 123, "body": description}, "action": source.split("-")[0],
            "sender": {"login": "author"}, "changes": {"body": {"from": "Earlier description"}},
        }))
    responses = {
        "repos/bokeh/bokeh/issues/comments/9": {"body": body, "user": {"login": "author"}},
        "repos/bokeh/bokeh/pulls/123": {
            "state": "open", "user": {"login": "author"}, "maintainer_can_modify": True,
            "base": {"sha": "base-commit"},
            "body": "A later edit must not replace the event sender's command.",
            "head": {"ref": "topic", "repo": {"full_name": "author/bokeh", "owner": {"login": "author"}}},
        },
        "user": {"login": "service", "id": 42},
        "repos/bokeh/bokeh/contents/bokehjs/package.json?ref=base-commit": {
            "content": base64.b64encode(b'{"version": "4.0.0-dev.11"}').decode(),
        },
    }
    def github(endpoint: str, *, message: str | None = None) -> Any:
        if message is not None:
            replies.append(message)
            return {}
        if command == "/release-notes 4.0.0":
            assert "/contents/" not in endpoint
        return responses[endpoint]
    monkeypatch.setattr(notes, "github", github)
    pushes = 0
    def git(path: Path, *args: str, input: str | None = None) -> str:
        nonlocal pushes
        assert not any(arg.startswith("--force") for arg in args)
        if args[0] == "fetch":
            assert "--depth=1" in args
            args = ("fetch", "--depth=1", "--no-tags", str(repository), args[-1])
        if args[0] == "push":
            pushes += 1
            if pushes == 1:
                original_git(repository, "read-tree", head)
                oid = original_git(repository, "hash-object", "-w", "--stdin", input="Concurrent change.\n")
                original_git(repository, "update-index", "--add", "--cacheinfo", f"100644,{oid},concurrent.txt")
                tree = original_git(repository, "write-tree")
                concurrent = original_git(repository, "commit-tree", tree, "-p", head, input="Concurrent commit\n")
                original_git(repository, "update-ref", "refs/heads/topic", concurrent)
            args = ("push", str(repository), args[-1])
        return original_git(path, *args, input=input)
    monkeypatch.setattr(notes, "git", git)
    notes.main()
    assert pushes == 2
    assert original_git(repository, "show", "topic:concurrent.txt") == "Concurrent change."
    assert original_git(repository, "show", "topic:docs/bokeh/source/docs/releases/4.0.0/123-news.rst") == "* Replacement news."
    assert original_git(repository, "show", "-s", "--format=%an", "topic") == "service"
    assert len(replies) == 1 and "Updated release notes" in replies[0]
    notes.main()
    assert pushes == 2
    assert len(replies) == 1


def test_maintainer_command_requires_fork_edits(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    event = tmp_path / "event.json"
    event.write_text(json.dumps({"issue": {"number": 123}, "comment": {"id": 9}}))
    monkeypatch.setenv("GH_TOKEN", "test-token")
    monkeypatch.setenv("GITHUB_EVENT_PATH", str(event))
    monkeypatch.setenv("GITHUB_REPOSITORY", "bokeh/bokeh")
    replies = []
    responses = {
        "repos/bokeh/bokeh/issues/comments/9": {"body": "/release-notes 4.0.0\n", "user": {"login": "maintainer"}},
        "repos/bokeh/bokeh/pulls/123": {
            "state": "open", "user": {"login": "author"}, "maintainer_can_modify": False,
            "head": {"repo": {"full_name": "author/bokeh"}},
        },
        "repos/bokeh/bokeh/collaborators/maintainer/permission": {"permission": "maintain"},
    }
    def github(endpoint: str, *, message: str | None = None) -> Any:
        if message is not None:
            replies.append(message)
            return {}
        return responses[endpoint]
    monkeypatch.setattr(notes, "github", github)
    with pytest.raises(ValueError, match="Allow edits from maintainers"):
        notes.main()
    assert len(replies) == 1 and "Enable Allow edits" in replies[0]


@pytest.mark.parametrize("changes", [{"title": {"from": "Old title"}}, {}])
def test_description_command_skips_edits_without_body_changes(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, changes: dict[str, Any],
) -> None:
    event = tmp_path / "event.json"
    event.write_text(json.dumps({"pull_request": {"number": 123}, "action": "edited", "changes": changes}))
    monkeypatch.setenv("GH_TOKEN", "test-token")
    monkeypatch.setenv("GITHUB_EVENT_PATH", str(event))
    monkeypatch.setenv("GITHUB_REPOSITORY", "bokeh/bokeh")
    def github(endpoint: str, **kwargs: Any) -> Any:
        pytest.fail("Unrelated edits must not run the description command")
    monkeypatch.setattr(notes, "github", github)
    notes.main()


@pytest.mark.parametrize("ending", ["\n", "\r\n"])
def test_hidden_description_command_ignores_surrounding_markdown(ending: str) -> None:
    command = "/release-notes\nNews\n```rst\n* Changed behavior.\n```"
    description = f"PR summary.\n\n<!-- Other template instructions. -->\n<!--\n{command}\n-->\n\nChecklist."
    extracted = notes.description_command(description.replace("\n", ending))
    assert extracted == command
    assert notes.parse_comment(extracted) == (None, {"news": "* Changed behavior.\n"})


def test_unclosed_html_comment_does_not_silently_ignore_trailing_content() -> None:
    body = "<!--\n/release-notes\nNews\n```rst\n* Changed behavior.\n```\nUnrelated content."
    command = notes.description_command(body)
    assert command is not None
    with pytest.raises(ValueError, match="Use News or Migration"):
        notes.parse_comment(command)


@pytest.mark.parametrize("source_repository", ["bokeh/bokeh", "someone-else/bokeh"])
def test_pr_author_cannot_write_branches_they_do_not_own(
    source_repository: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch,
) -> None:
    event = tmp_path / "event.json"
    event.write_text(json.dumps({"issue": {"number": 123}, "comment": {"id": 9}}))
    monkeypatch.setenv("GH_TOKEN", "test-token")
    monkeypatch.setenv("GITHUB_EVENT_PATH", str(event))
    monkeypatch.setenv("GITHUB_REPOSITORY", "bokeh/bokeh")
    calls = []

    def github(endpoint: str, **kwargs: Any) -> Any:
        calls.append(endpoint)
        return {
            "repos/bokeh/bokeh/issues/comments/9": {
                "body": "/release-notes 4.0.0\n", "user": {"login": "author"},
            },
            "repos/bokeh/bokeh/pulls/123": {
                "user": {"login": "author"},
                "head": {"repo": {"full_name": source_repository, "owner": {"login": source_repository.split('/')[0]}}},
            },
            "repos/bokeh/bokeh/collaborators/author/permission": {"permission": "read"},
        }[endpoint]

    monkeypatch.setattr(notes, "github", github)
    notes.main()
    assert calls[-1] == "repos/bokeh/bokeh/collaborators/author/permission"


@pytest.mark.parametrize("fence", ["```", "~~~~"])
def test_description_ignores_commands_inside_markdown_examples(fence: str) -> None:
    example = f"Example:\n{fence}markdown\n/release-notes 4.0.0\n```rst\n.. news\n\n* Example.\n```\n{fence}\n"
    assert notes.description_command(example) is None
    real = "/release-notes 4.0.0\n```rst\n.. news\n\n* Real change.\n```"
    # Use a longer outer fence when showing a nested code fence in Markdown.
    if fence == '~~~~':
        assert notes.description_command(example + "\n<!--\n" + real + "\n-->") == real


@pytest.mark.parametrize('kinds', [('news',), ('migration',), ('news', 'migration')])
def test_comment_only_sections_can_be_committed(repo: tuple[Path, str], kinds: tuple[str, ...]) -> None:
    repository, head = repo
    comment = '.. this file is intentionally blank do not remove'
    sections = '\n\n'.join(f'.. {kind}\n\n{comment}' for kind in kinds)
    version, fragments = notes.parse_comment(f'/release-notes 4.0.0\n\n```rst\n{sections}\n```')
    assert version is not None
    commit = notes.commit_fragments(repository, head, version, 24680, fragments)
    for kind in kinds:
        path = f'docs/bokeh/source/docs/releases/{version}/24680-{kind}.rst'
        assert notes.git(repository, 'show', f'{commit}:{path}') == comment
