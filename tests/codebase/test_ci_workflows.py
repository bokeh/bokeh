# -----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
# -----------------------------------------------------------------------------

from __future__ import annotations

import json
import re
import runpy
import subprocess
from collections.abc import Callable
from pathlib import Path
from typing import Any

import pytest
import yaml

from tests.support.util.project import TOP_PATH

WORKFLOWS = {
    "bokeh-ci.yml": "Bokeh-CI / result",
    "bokehjs-ci.yml": "BokehJS-CI / result",
}

ROUTED_JOBS = {
    "bokeh-ci.yml": {
        "build": "build",
        "codebase": "codebase",
        "tools": "tools",
        "typing": "typing",
        "examples": "examples",
        "unit-test": "unit_test",
        "minimal-deps": "minimal_deps",
        "core-deps": "core_deps",
        "documentation": "documentation",
    },
    "bokehjs-ci.yml": {
        "test": "bokehjs",
    },
}


def _load_workflow(filename: str) -> dict[str, Any]:
    with open(TOP_PATH / ".github" / "workflows" / filename, encoding="utf-8") as f:
        return yaml.load(f, Loader=yaml.BaseLoader)


def _codecov_step(job: dict[str, Any]) -> dict[str, Any]:
    step, = [step for step in job["steps"] if step.get("uses", "").startswith("codecov/codecov-action@")]
    return step


@pytest.mark.parametrize("filename", WORKFLOWS)
def test_standard_ci_uses_unambiguous_pr_and_merge_group_events(filename: str) -> None:
    workflow = _load_workflow(filename)
    events = workflow["on"]

    assert events["pull_request"]["types"] == ["opened", "synchronize", "reopened"]
    assert events["merge_group"]["types"] == ["checks_requested"]

    concurrency = workflow["concurrency"]
    assert concurrency["group"] == "${{ github.workflow }}-${{ github.event.pull_request.number || github.ref }}"
    assert concurrency["cancel-in-progress"] == "${{ github.event_name == 'pull_request' }}"


@pytest.mark.parametrize(("filename", "result_name"), WORKFLOWS.items())
def test_standard_ci_routes_paths_without_label_overrides(filename: str, result_name: str) -> None:
    workflow = _load_workflow(filename)
    jobs = workflow["jobs"]
    changes = jobs["changes"]
    result = jobs["result"]

    classifier = next(step for step in changes["steps"] if step.get("name") == "Classify changed paths")
    assert classifier["with"]["filters"] == ".github/ci-path-filters.yml"

    select_full = next(step for step in changes["steps"] if step.get("name") == "Select full CI")
    assert "label" not in select_full["if"]
    assert "github.event_name != 'pull_request'" in select_full["if"]
    assert "steps.filter.outputs.full == 'true'" in select_full["if"]
    assert "steps.filter.outputs.ci == 'true'" in select_full["if"]

    for job_name, output in ROUTED_JOBS[filename].items():
        assert f"needs.changes.outputs.{output} == 'true'" in jobs[job_name]["if"]

    assert result["name"] == result_name
    assert set(result["needs"]) == set(jobs) - {"result"}

    aggregate = next(step for step in result["steps"] if step["name"] == "Require every selected job to pass")
    assert 'changes.result == "success"' in aggregate["run"]
    assert 'result == "skipped"' in aggregate["run"]


def test_codeql_runs_for_merge_groups() -> None:
    workflow = _load_workflow("codeql-analysis.yml")

    assert workflow["on"]["merge_group"]["types"] == ["checks_requested"]


def test_codecov_waits_for_explicit_notification() -> None:
    config = yaml.safe_load((TOP_PATH / ".github" / "codecov.yml").read_text(encoding="utf-8"))

    assert "codecov" in config
    assert config["codecov"]["notify"]["manual_trigger"] is True


def test_codecov_selection_matches_python_coverage_jobs() -> None:
    filters = yaml.safe_load((TOP_PATH / ".github" / "ci-path-filters.yml").read_text(encoding="utf-8"))
    jobs = _load_workflow("bokeh-ci.yml")["jobs"]

    assert filters["unit_test"] == filters["minimal_deps"] == filters["core_deps"]
    assert "needs.changes.outputs.unit_test == 'true'" in _codecov_step(jobs["jupyter"])["if"]
    assert any('["codecov", "unit_test"]' in step.get("run", "") for step in jobs["result"]["steps"])


@pytest.mark.parametrize(("filename", "extra_jobs"), [
    ("bokeh-ci.yml", set()),
    ("bokeh-ci-full.yml", {"unit-test-free-threaded"}),
])
def test_codecov_notifies_after_coverage_jobs(filename: str, extra_jobs: set[str]) -> None:
    jobs = _load_workflow(filename)["jobs"]
    assert "codecov" in jobs
    notify = jobs["codecov"]

    assert set(notify["needs"]) == {"unit-test", "jupyter", "minimal-deps", "core-deps"} | extra_jobs
    assert "!cancelled()" in notify["if"]
    assert "!contains(needs.*.result, 'cancelled')" in notify["if"]
    assert "needs.unit-test.result != 'skipped'" in notify["if"]
    assert notify["permissions"]["id-token"] == "write"

    send = _codecov_step(notify)
    assert send["uses"] == _codecov_step(jobs["jupyter"])["uses"]
    assert send["with"]["run_command"] == "send-notifications"
    assert send["with"]["use_oidc"] == "true"
    assert send["with"]["fail_ci_if_error"] == "true"


def test_triage_only_runs_on_new_issues_missing_triage() -> None:
    workflow = _load_workflow("triage-issue.yml")
    assert workflow["on"] == {"issues": {"types": ["opened"]}}
    assert workflow["concurrency"]["group"] == "triage-issue-${{ github.event.issue.number }}"
    job = workflow["jobs"]["triage"]
    assert job["if"] == "github.repository == 'bokeh/bokeh' && !contains(github.event.issue.labels.*.name, 'TRIAGE')"


def test_triage_uses_app_private_key_for_read_only_team_access() -> None:
    workflow = _load_workflow("triage-issue.yml")
    assert workflow["permissions"] == {"issues": "write"}
    team, label = workflow["jobs"]["triage"]["steps"]
    assert team["id"] == "team"
    assert team["uses"].startswith("actions/create-github-app-token@")
    assert team["with"] == {
        "client-id": "${{ vars.TRIAGE_APP_CLIENT_ID }}",
        "private-key": "${{ secrets.TRIAGE_APP_PRIVATE_KEY }}",
        "owner": "bokeh",
        "permission-members": "read",
    }
    assert label["env"] == {"MEMBERS_TOKEN": "${{ steps.team.outputs.token }}", "GH_TOKEN": "${{ github.token }}"}
    assert label["shell"] == "python"
    assert "${{" not in label["run"]


Triage = Callable[..., list[list[str]]]


@pytest.fixture
def triage(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> Triage:
    script = tmp_path / "triage.py"
    script.write_text(_load_workflow("triage-issue.yml")["jobs"]["triage"]["steps"][-1]["run"])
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
        runpy.run_path(str(script))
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


@pytest.mark.parametrize("path", sorted((TOP_PATH / ".github").rglob("*.yml")) + sorted((TOP_PATH / ".github").rglob("*.yaml")))
def test_external_actions_are_pinned_to_commit_shas(path: Path) -> None:
    def check(value: Any) -> None:
        if isinstance(value, dict):
            if "uses" in value:
                action = value["uses"]
                if not action.startswith("./"):
                    assert re.fullmatch(r"[^@\s]+@[0-9a-f]{40}", action), f"{path}: {action} must use a full commit SHA"
            for item in value.values():
                check(item)
        elif isinstance(value, list):
            for item in value:
                check(item)

    check(yaml.load(path.read_text(encoding="utf-8"), Loader=yaml.BaseLoader))
