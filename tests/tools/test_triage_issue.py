# -----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
# -----------------------------------------------------------------------------

from __future__ import annotations

import json
import subprocess
from collections.abc import Callable
from pathlib import Path

import pytest

from tools.ci import triage_issue

Triage = Callable[..., list[list[str]]]


@pytest.fixture
def triage(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Triage:
    event = tmp_path / "event.json"
    monkeypatch.setenv("GITHUB_EVENT_PATH", str(event))
    monkeypatch.setenv("GITHUB_REPOSITORY", "bokeh/bokeh")
    monkeypatch.setenv("MEMBERS_TOKEN", "team")
    monkeypatch.setenv("GH_TOKEN", "repo")

    def run(*, members: object, events: object = None, result_labels: tuple[str, ...] = ("TRIAGE",), **issue: object) -> list[list[str]]:
        payload = {"number": 42, "user": {"id": 1}, "labels": [], **issue}
        event.write_text(json.dumps({"action": "opened", "issue": payload, "sender": {"id": 2}}))
        writes: list[list[str]] = []

        def response(data: object) -> str:
            if isinstance(data, Exception):
                raise data
            return json.dumps(data)

        def gh(cmd: list[str], *, env: dict[str, str]) -> str:
            assert cmd[:2] == ["gh", "api"]
            assert "MEMBERS_TOKEN" not in env
            if cmd[2:] == ["--paginate", "--slurp", "orgs/bokeh/teams/dev/members?per_page=100"]:
                assert env["GH_TOKEN"] == "team"
                return response(members)
            assert env["GH_TOKEN"] == "repo"
            if cmd[2:] == ["--paginate", "--slurp", "repos/bokeh/bokeh/issues/42/events?per_page=100"]:
                return response(events)
            writes.append(cmd[2:])
            return json.dumps([{"name": name} for name in result_labels])

        monkeypatch.setattr(subprocess, "check_output", gh)
        triage_issue.main()
        return writes

    return run


@pytest.mark.parametrize("author_type", ["User", "Bot"])
def test_triage_adds_label_for_non_member_authors(triage: Triage, author_type: str) -> None:
    writes = triage(members=[[{"id": 2}]], events=[[]], user={"type": author_type, "id": 1}, labels=[{"name": "other"}])
    assert writes == [["--method", "POST", "repos/bokeh/bokeh/issues/42/labels", "-f", "labels[]=TRIAGE"]]


def test_triage_skips_member_on_later_page(triage: Triage) -> None:
    assert triage(members=[[{"id": 2}], [{"id": 1}]]) == []


def test_triage_fails_without_membership_token(triage: Triage, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("MEMBERS_TOKEN", "")
    with pytest.raises(ValueError, match="Missing GitHub token"):
        triage(members=[[{"id": 2}]], events=[[]])


@pytest.mark.parametrize("event", ["labeled", "unlabeled"])
def test_triage_respects_label_history(triage: Triage, event: str) -> None:
    history = [[{"event": "assigned"}], [{"event": event, "label": {"name": "TRIAGE"}}]]
    assert triage(members=[[{"id": 2}]], events=history) == []


@pytest.mark.parametrize("members", [[[]], [[{"id": None}]], {"message": "Not Found"}])
def test_triage_rejects_ambiguous_roster(triage: Triage, members: object) -> None:
    with pytest.raises(ValueError):
        triage(members=members, events=[[]])


@pytest.mark.parametrize("lookup", ["members", "events"])
def test_triage_propagates_lookup_failure(triage: Triage, lookup: str) -> None:
    responses: dict[str, object] = {"members": [[{"id": 2}]], "events": [[]]}
    responses[lookup] = subprocess.CalledProcessError(1, "gh")
    with pytest.raises(subprocess.CalledProcessError):
        triage(**responses)


def test_triage_fails_if_github_did_not_add_label(triage: Triage) -> None:
    with pytest.raises(RuntimeError, match="GitHub did not add TRIAGE"):
        triage(members=[[{"id": 2}]], events=[[]], result_labels=("other",))
