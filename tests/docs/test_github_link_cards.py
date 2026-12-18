from __future__ import annotations

import json
from subprocess import CompletedProcess
from typing import Any

import pytest

from docs.bokeh.scripts import refresh_github_link_cards as cards


@pytest.mark.parametrize("types, expected", [
    (["Bug", "Task"], "BUG"),
    (["Feature", "Bug"], "FEAT"),
    (["Task", "Bug", "Feature"], "FEAT"),
])
def test_mixed_closing_issue_types(types: list[str], expected: str) -> None:
    node: dict[str, Any] = {"closingIssuesReferences": {"nodes": [{"issueType": {"name": kind}} for kind in types]}}
    assert cards.github_category(node) == expected


def test_legacy_issue_labels_and_pr_labels() -> None:
    issue = {"labels": {"nodes": [{"name": "Type: Feature"}]}}
    node: dict[str, Any] = {"closingIssuesReferences": {"nodes": [issue]}}
    assert cards.github_category(node) == "FEAT"
    node["labels"] = {"nodes": [{"name": "type: task"}]}
    assert cards.github_category(node) == "TASK"


def test_referenced_issues_use_types_and_deduplicate(monkeypatch: pytest.MonkeyPatch) -> None:
    calls = []
    def run(args: list[str], **kwargs: Any) -> Any:
        calls.append(args[-1])
        return CompletedProcess(args, 0, json.dumps({"data": {"repository": {
            "n16016": {"issueType": {"name": "Task"}},
        }}}))
    monkeypatch.setattr(cards, "run", run)
    assert cards.referenced_issues("Refs #16016 and https://github.com/bokeh/bokeh/issues/16016") == [{"issueType": {"name": "Task"}}]
    assert len(calls) == 1
    assert calls[0].count("issueOrPullRequest(number:16016)") == 1
    assert cards.referenced_issues("No references.") == []
    assert cards.referenced_issues("Refs #16016", exclude={16016}) == []
    assert len(calls) == 1


@pytest.mark.parametrize("location", ["direct", "closing", "referenced"])
def test_native_task_type_beats_legacy_feature_labels(location: str) -> None:
    native = {"issueType": {"name": "Task"}, "labels": {"nodes": [{"name": "type: feature"}]}}
    node: dict[str, Any] = {"labels": {"nodes": [{"name": "type: feature"}]}}
    referenced = []
    if location == "direct":
        node.update(native)
    elif location == "closing":
        node["closingIssuesReferences"] = {"nodes": [native]}
    else:
        referenced = [native]
    assert cards.github_category(node, referenced) == "TASK"


@pytest.mark.parametrize("closing, referenced, expected", [
    ("Bug", "Feature", "FEAT"),
    ("Task", "Bug", "BUG"),
    ("Feature", "Task", "FEAT"),
])
def test_native_type_priority_spans_closing_and_referenced_issues(
    closing: str, referenced: str, expected: str,
) -> None:
    node: dict[str, Any] = {
        "labels": {"nodes": [{"name": "type: feature"}]},
        "closingIssuesReferences": {"nodes": [{"issueType": {"name": closing}}]},
    }
    assert cards.github_category(node, [{"issueType": {"name": referenced}}]) == expected


@pytest.mark.parametrize("error_type", ["NOT_FOUND", "FORBIDDEN"])
def test_missing_historical_references_do_not_hide_api_failures(
    monkeypatch: pytest.MonkeyPatch, error_type: str,
) -> None:
    payload = {"data": {"repository": {
        "n11431": None, "n16016": {"issueType": {"name": "Task"}},
    }}, "errors": [{"type": error_type}]}
    monkeypatch.setattr(cards, "run", lambda args, **kwargs: CompletedProcess(args, 1, json.dumps(payload), "API error"))
    if error_type == "NOT_FOUND":
        assert cards.referenced_issues("Refs #11431 and #16016") == [{"issueType": {"name": "Task"}}]
    else:
        with pytest.raises(RuntimeError, match="API error"):
            cards.referenced_issues("Refs #11431 and #16016")
