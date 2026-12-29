from __future__ import annotations

from pathlib import Path

import pytest

from tools.release import build, checks
from tools.release.config import Config


@pytest.fixture
def config() -> Config:
    return Config("4.0.0")


@pytest.fixture(autouse=True)
def release_paths(tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(build, "REPO_PATH", tmp_path)
    for module in (build, checks):
        monkeypatch.setattr(module, "DOCS_PATH", tmp_path / "docs/bokeh")
        monkeypatch.setattr(module, "RELEASES_PATH", tmp_path / "docs/bokeh/source/docs/releases")
