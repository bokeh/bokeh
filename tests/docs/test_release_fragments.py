from pathlib import Path

import pytest

from docs.bokeh.scripts.check_release_fragments import check_numbers


def test_new_fragments_require_the_current_pr_number() -> None:
    changes = "A\0docs/bokeh/source/docs/releases/4.0.0/456-news.rst\0"
    assert len(check_numbers(changes, "999")) == 1
    assert check_numbers(changes, "456") == []


def test_existing_fragment_rename_retains_original_number() -> None:
    changes = (
        "R100\0docs/bokeh/source/docs/releases/4.0.0/123-news.rst\0"
        "docs/bokeh/source/docs/releases/4.0.1/123-news.rst\0"
    )
    assert check_numbers(changes, "999") == []


def test_initial_import_bootstraps_but_later_prs_are_strict(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    import subprocess
    import sys

    from docs.bokeh.scripts import check_release_fragments as checker

    def git(*args: str) -> str:
        return subprocess.check_output(["git", *args], cwd=tmp_path, text=True).strip()

    git("init")
    git("config", "user.name", "Test")
    git("config", "user.email", "test@example.com")
    (tmp_path / "README").write_text("Initial repository\n")
    git("add", ".")
    git("commit", "-m", "Initial")
    base = git("rev-parse", "HEAD")
    script = tmp_path / "docs/bokeh/scripts/check_release_fragments.py"
    script.parent.mkdir(parents=True)
    script.write_text("# Checker installed\n")
    fragment = tmp_path / "docs/bokeh/source/docs/releases/4.0.0/123-news.rst"
    fragment.parent.mkdir(parents=True)
    fragment.write_text("* Historical change.\n")
    git("add", ".")
    git("commit", "-m", "Import history and checker")
    monkeypatch.setattr(checker, "ROOT", tmp_path)
    monkeypatch.setattr(sys, "argv", ["checker", "--pr", "999", "--base", base])
    assert checker.main() == 0
    base = git("rev-parse", "HEAD")
    fragment.with_name("456-news.rst").write_text("* Another change.\n")
    git("add", ".")
    git("commit", "-m", "Add wrongly numbered fragment")
    monkeypatch.setattr(sys, "argv", ["checker", "--pr", "999", "--base", base])
    assert checker.main() == 1
