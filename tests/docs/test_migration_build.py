from pathlib import Path
from subprocess import check_output, run

from packaging.version import Version

from docs.bokeh.scripts.build_migration import import_tagged_recipes


def test_tagged_recipes_fill_partial_directory_and_preserve_corrections(tmp_path: Path) -> None:
    repo = tmp_path / "repo"
    repo.mkdir()
    run(["git", "init", "-q", str(repo)], check=True)
    directory = repo / "docs/bokeh/source/docs/releases/3.10.3"
    directory.mkdir(parents=True)
    (directory / "123-migration.rst").write_text("Original recipe.\n")
    (directory / "456-migration.rst").write_text("Missing recipe.\n")
    (directory / "summary.rst").write_text("Release summary.\n")
    run(["git", "-C", str(repo), "add", "."], check=True)
    tree = check_output(["git", "-C", str(repo), "write-tree"], text=True).strip()
    commit = check_output([
        "git", "-C", str(repo), "-c", "user.name=Test", "-c", "user.email=test@example.com",
        "commit-tree", tree, "-m", "Released recipes",
    ], text=True).strip()
    run(["git", "-C", str(repo), "tag", "3.10.3", commit], check=True)
    source = tmp_path / "source"
    corrected = source / "3.10.3/123-migration.rst"
    corrected.parent.mkdir(parents=True)
    corrected.write_text("Corrected recipe.\n")

    import_tagged_recipes(source, {Version("3.10.3")}, repo=repo)

    assert corrected.read_text() == "Corrected recipe.\n"
    assert (corrected.parent / "456-migration.rst").read_text() == "Missing recipe.\n"
    assert not (corrected.parent / "summary.rst").exists()
