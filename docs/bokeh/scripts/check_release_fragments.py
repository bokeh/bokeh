# -----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
# -----------------------------------------------------------------------------
""" Check PR numbering and explicit migration links in release fragments. """

from __future__ import annotations

import argparse
import subprocess
from pathlib import Path

from bokeh.sphinxext._internal.bokeh_release_pages import (
    FRAGMENT,
    read_news_fragment,
    releases,
)

ROOT = Path(__file__).resolve().parents[3]
SOURCE = Path("docs/bokeh/source/docs/releases")


def fragment_number(filename: str) -> str | None:
    path = Path(filename)
    if not path.is_relative_to(SOURCE) or len(path.relative_to(SOURCE).parts) != 2:
        return None
    match = FRAGMENT.fullmatch(path.name)
    return match[1] if match else None


def check_numbers(changes: str, pr: str) -> list[str]:
    fields = iter(changes.rstrip("\0").split("\0")) if changes else iter(())
    errors = []
    for status in fields:
        old_path = next(fields)
        path = next(fields) if status.startswith("R") else old_path
        number = fragment_number(path)
        if number is None:
            continue
        expected = (fragment_number(old_path) or pr) if status.startswith("R") else pr
        if number != expected:
            filename = Path(path).with_name(f"{expected}-{Path(path).name.split('-', 1)[1]}")
            errors.append(f"{path}: use {filename} for this fragment")
    return errors


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--pr", required=True)
    parser.add_argument("--base", required=True, help="Base revision of the PR diff")
    args = parser.parse_args()

    changes = subprocess.check_output(
        ["git", "diff", "--find-renames", "--diff-filter=AR", "--name-status", "-z", args.base, "HEAD"],
        cwd=ROOT, text=True,
    )
    # Bootstrap the historical import only when the base predates this checker.
    # Once installed, every later PR must use its own number for new fragments.
    established = subprocess.run(
        ["git", "cat-file", "-e", f"{args.base}:docs/bokeh/scripts/check_release_fragments.py"],
        cwd=ROOT, stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL, check=False,
    ).returncode == 0
    errors = check_numbers(changes, args.pr) if established else []
    items = releases(ROOT / SOURCE)
    for item in items:
        for _, path in item.fragments("news"):
            try:
                read_news_fragment(path)
            except ValueError as error:
                errors.append(str(error))
    for diagnostic in errors:
        print(diagnostic)
    return int(bool(errors))


if __name__ == "__main__":
    raise SystemExit(main())
