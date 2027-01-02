# -----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
# -----------------------------------------------------------------------------

from __future__ import annotations

import re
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
    assert workflow["permissions"] == {"contents": "read", "issues": "write"}
    checkout, team, label = workflow["jobs"]["triage"]["steps"]
    assert checkout["uses"].startswith("actions/checkout@")
    assert checkout["with"] == {
        "persist-credentials": "false",
        "sparse-checkout": "tools/ci/triage_issue.py",
        "sparse-checkout-cone-mode": "false",
    }
    assert team["id"] == "team"
    assert team["uses"].startswith("actions/create-github-app-token@")
    assert team["with"] == {
        "client-id": "${{ vars.TRIAGE_APP_CLIENT_ID }}",
        "private-key": "${{ secrets.TRIAGE_APP_PRIVATE_KEY }}",
        "owner": "bokeh",
        "permission-members": "read",
    }
    assert label["env"] == {"MEMBERS_TOKEN": "${{ steps.team.outputs.token }}", "GH_TOKEN": "${{ github.token }}"}
    assert label["run"] == "python3 tools/ci/triage_issue.py"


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
