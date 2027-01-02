# -----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
# -----------------------------------------------------------------------------

"""Add missing TRIAGE labels to new Bokeh issues from outside the dev team."""

from __future__ import annotations

import json
import os
import subprocess
from pathlib import Path
from typing import Any


def api(token: str, *args: str) -> Any:
    if not token:
        raise ValueError("Missing GitHub token")
    env = dict(os.environ, GH_TOKEN=token)
    return json.loads(subprocess.check_output(["gh", "api", *args], env=env))


def get_all(token: str, path: str) -> list[dict[str, Any]]:
    pages = api(token, "--paginate", "--slurp", f"{path}?per_page=100")
    if not pages or not all(isinstance(page, list) for page in pages):
        raise ValueError(f"Invalid response from {path}")
    return [item for page in pages for item in page]


def main() -> None:
    issue = json.loads(Path(os.environ["GITHUB_EVENT_PATH"]).read_bytes())["issue"]
    author = issue["user"]["id"]
    if type(author) is not int or type(issue["number"]) is not int:
        raise ValueError("Invalid issue author or number")

    # A per-user 404 can also mean the team is inaccessible. Require the full roster.
    members = get_all(os.environ.pop("MEMBERS_TOKEN"), "orgs/bokeh/teams/dev/members")
    if not members or not all(type(member["id"]) is int for member in members):
        raise ValueError("Missing or invalid @bokeh/dev roster")
    if any(member["id"] == author for member in members):
        return

    # A delayed or repeated run must respect an earlier TRIAGE removal.
    token = os.environ["GH_TOKEN"]
    path = f"repos/{os.environ['GITHUB_REPOSITORY']}/issues/{issue['number']}"
    for event in get_all(token, f"{path}/events"):
        if event["event"] in ("labeled", "unlabeled") and event["label"]["name"] == "TRIAGE":
            return

    labels = api(token, "--method", "POST", f"{path}/labels", "-f", "labels[]=TRIAGE")
    if not any(label["name"] == "TRIAGE" for label in labels):
        raise RuntimeError("GitHub did not add TRIAGE")


if __name__ == "__main__":
    main()
