from pathlib import Path
from subprocess import check_output, run

import pytest
from packaging.version import Version

from docs.bokeh.scripts.build_migration import import_tagged_releases


def test_tagged_release_preserves_corrections_and_empty_files(tmp_path: Path) -> None:
    repo = tmp_path / "repo"
    repo.mkdir()
    run(["git", "init", "-q", str(repo)], check=True)
    directory = repo / "docs/bokeh/source/docs/releases/3.10.3"
    directory.mkdir(parents=True)
    (directory / "123-migration.rst").write_text("Original recipe.\n")
    (directory / "456-migration.rst").write_text("Missing recipe.\n")
    (directory / "summary.rst").write_text("Release summary.\n")
    (directory / "789-news.rst").write_text("* Released change.\n")
    run(["git", "-C", str(repo), "add", "."], check=True)
    tree = check_output(["git", "-C", str(repo), "write-tree"], text=True).strip()
    commit = check_output([
        "git", "-C", str(repo), "-c", "user.name=Test", "-c", "user.email=test@example.com",
        "commit-tree", tree, "-m", "Released recipes",
    ], text=True).strip()
    run(["git", "-C", str(repo), "tag", "3.10.3", commit], check=True)
    source = tmp_path / "source"
    corrected = source / "3.10.3/123-migration.rst"

    import_tagged_releases(source, {Version("3.10.3")}, repo=repo)

    assert corrected.read_text() == "Original recipe.\n"
    assert (corrected.parent / "456-migration.rst").read_text() == "Missing recipe.\n"
    assert (corrected.parent / "summary.rst").read_text() == "Release summary.\n"
    assert (corrected.parent / "789-news.rst").read_text() == "* Released change.\n"
    corrected.write_text("Corrected recipe.\n")
    (corrected.parent / "456-migration.rst").write_text(".. this file is intentionally blank do not remove\n")
    (corrected.parent / "789-news.rst").unlink()

    import_tagged_releases(source, {Version("3.10.3")}, repo=repo)

    assert corrected.read_text() == "Corrected recipe.\n"
    assert (corrected.parent / "456-migration.rst").read_text() == ".. this file is intentionally blank do not remove\n"
    assert (corrected.parent / "789-news.rst").read_text() == "* Released change.\n"


@pytest.mark.parametrize("status", [0, 1])
def test_build_removes_retired_series_pages_only_after_success(
    tmp_path: Path, monkeypatch: pytest.MonkeyPatch, status: int,
) -> None:
    from docs.bokeh.scripts import build_migration as build

    root = tmp_path / "releases/4.0.0"
    root.mkdir(parents=True)
    (root / '123-migration.rst').write_text('Update code\n~~~~~~~~~~~\n\nUse the replacement.\n')
    output = tmp_path / 'html'
    retired = output / '3.9/index.html'
    retired.parent.mkdir(parents=True)
    retired.write_text('Stale migration advice')
    stale_source = output / '_sources/3.9/index.rst.txt'
    stale_source.parent.mkdir(parents=True)
    stale_source.write_text('Stale source advice')
    active = output / '4.0/index.html'
    active.parent.mkdir(parents=True)
    active.write_text('Existing page')
    monkeypatch.setattr(build, 'ROOT', tmp_path)
    monkeypatch.setattr(build, 'RELEASES', Path('releases'))
    monkeypatch.setattr(build, 'sphinx_main', lambda args: status)
    monkeypatch.setattr('sys.argv', ['build_migration.py', '--preview', '--output', str(output)])

    assert build.main() == status
    assert retired.exists() is bool(status)
    assert stale_source.exists() is bool(status)
    assert active.exists()
