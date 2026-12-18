# -----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
# -----------------------------------------------------------------------------
""" Build the independently published migration guide. """

from __future__ import annotations

import argparse
from pathlib import Path
from shutil import copytree
from subprocess import check_output, run
from tempfile import TemporaryDirectory

from packaging.version import Version
from sphinx.cmd.build import main as sphinx_main

from bokeh.sphinxext._internal.bokeh_release_pages import (
    FRAGMENT,
    TOPIC,
    assemble_migration,
    published_versions,
)

DOCS = Path(__file__).resolve().parents[1]
ROOT = DOCS.parents[1]
RELEASES = Path("docs/bokeh/source/docs/releases")


def import_tagged_recipes(source: Path, published: set[Version], *, repo: Path = ROOT) -> None:
    """ Use published tags for versions absent from the guide's branch. """
    tags = set(check_output(["git", "tag", "--list"], cwd=repo, text=True).splitlines())
    for version in sorted(published):
        destination = source / str(version)
        if str(version) not in tags:
            continue
        prefix = RELEASES / str(version)
        ref = f"refs/tags/{version}"
        paths = check_output(["git", "ls-tree", "-r", "--name-only", "-z", ref, "--", prefix], cwd=repo)
        for name in paths.decode("utf-8").split("\0")[:-1]:
            relative = Path(name).relative_to(prefix)
            match = FRAGMENT.fullmatch(relative.name)
            if len(relative.parts) == 1:
                if relative.name != "upgrade.rst" and (match is None or match[2] != "migration"):
                    continue
            elif (len(relative.parts) != 2 or relative.parts[0] != "migration-topics" or
                  relative.suffix != ".rst" or not TOPIC.fullmatch(relative.stem)):
                continue
            target = destination / relative
            if target.exists() or target.with_name(target.name + ".removed").is_file():
                continue
            target.parent.mkdir(parents=True, exist_ok=True)
            target.write_bytes(check_output(["git", "show", f"{ref}:{name}"], cwd=repo))



def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--preview", action="store_true", help="Include unreleased migration guidance")
    mode.add_argument("--release-version", type=Version, help="Include this stable release during deployment")
    parser.add_argument("--output", type=Path, default=DOCS / "build" / "migration-guide")
    args = parser.parse_args()

    source = ROOT / RELEASES
    published = None if args.preview else published_versions(strict=True)
    if args.release_version is not None:
        version = args.release_version
        if version != Version(version.base_version):
            parser.error("--release-version must be an exact stable version")
        if not (source / str(version)).is_dir():
            tag = run(["git", "show-ref", "--verify", "--quiet", f"refs/tags/{version}"], cwd=ROOT)
            if tag.returncode != 0:
                parser.error(f"No release directory or tag found for {version}")
        published = (published or set()) | {version}

    with TemporaryDirectory(prefix="bokeh-migration-") as directory:
        staging = Path(directory)
        if published is not None:
            staged_sources = copytree(source, staging / "releases")
            import_tagged_recipes(staged_sources, published)
            source = staged_sources
        assemble_migration(source, staging / "pages", published=published)
        status = sphinx_main(["-W", "-b", "dirhtml", "-c", str(DOCS / "migration-source"),
                              "-d", str(staging / ".doctrees"), str(staging / "pages"), str(args.output)])
        if status == 0:
            for page in args.output.glob("[0-9]*.[0-9]*/index.html"):
                if not (staging / "pages" / page.parent.name / "index.rst").exists():
                    page.unlink()
                    rst = args.output / "_sources" / page.parent.name / "index.rst.txt"
                    rst.unlink(missing_ok=True)
        return status


if __name__ == "__main__":
    raise SystemExit(main())
