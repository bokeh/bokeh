#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

from __future__ import annotations

from threading import Event, Thread, current_thread

import pytest

from bokeh.core.property.descriptors import UnsetValueError
from bokeh.document import Document
from bokeh.embed import HostTheme, HostTokens
from bokeh.models import Button, Div, LinearColorMapper
from bokeh.plotting import figure
from bokeh.themes import Theme, default

# Module under test
import bokeh.embed._util as beu # isort:skip


def test_embed_applies_explicit_default_theme_and_restores_source() -> None:
    model = Button()
    source = Document(theme=Theme(json={"attrs": {"Button": {"button_type": "danger"}}}))
    source.add_root(model)

    result = beu.embed(model, theme=default)

    root = result.source["documents"][0]["roots"][0]
    assert root.get("button_type", "default") == "default"
    assert model.button_type == "danger"
    assert model.document is source


def test_host_theme_is_a_mount_setting() -> None:
    plot = figure()
    plot.line([0, 1], [1, 0])
    options = {"variables": {"surface": "--app-panel"}, "contrast_variables": {"text": "--app-strong-text"}}
    result = beu.embed(plot, theme="caliber", host_theme=options)
    assert result.metadata["embedding"]["host_theme"] == options
    assert "host" not in result.source["documents"][0]["theme"]
    assert beu.embed(plot, host_theme=False).metadata["embedding"]["host_theme"] is False
    assert "host_theme" not in beu.embed(plot).metadata["embedding"]
    with pytest.raises(beu.EmbedBuildError, match="invalid host_theme setting"):
        beu.embed(plot, host_theme={"variables": {"surface": "app-panel"}})


def test_mui_preset_is_portable_to_both_embed_entry_points() -> None:
    plot = figure()
    assert beu.embed(plot, host_theme="mui").metadata["embedding"]["host_theme"] == "mui"
    server = beu.embed_server("http://localhost:5006", host_theme="mui")
    assert server.metadata["embedding"]["host_theme"] == "mui"
    with pytest.raises(beu.EmbedBuildError, match="host_theme"):
        beu.embed(plot, host_theme="unknown")


def test_typed_host_theme_uses_the_same_options_for_each_embed() -> None:
    plot = figure()
    host = HostTheme(
        surface="--app-panel", muted_text="--app-muted", series={"observed": "--app-series", "0": "--app-primary"},
        success="--app-success", success_text="--app-on-success", focus="--app-focus", active_text="--app-selected-text",
        contrast_variables=HostTokens(text="--app-strong-text"), follow_scheme=False,
    )
    expected = {
        "variables": {"surface": "--app-panel", "muted-text": "--app-muted", "series-observed": "--app-series",
                      "series-0": "--app-primary", "success": "--app-success", "success-text": "--app-on-success",
                      "focus": "--app-focus", "active-text": "--app-selected-text"},
        "contrast_variables": {"text": "--app-strong-text"},
        "follow_scheme": False,
    }
    results = (beu.embed(plot, host_theme=host), beu.embed_protocol(plot, host_theme=host), beu.embed_server(host_theme=host))
    assert all(result.metadata["embedding"]["host_theme"] == expected for result in results)
    assert beu.embed(plot, host_theme=HostTheme()).metadata["embedding"]["host_theme"] == {}

    with pytest.raises(TypeError, match="sufrace"):
        HostTheme(**{"sufrace": "--app-panel"})
    with pytest.raises(beu.EmbedBuildError, match="invalid host_theme setting 'variables'"):
        beu.embed(plot, host_theme=HostTheme(surface="app-panel"))


def test_embedding_restores_a_required_value_supplied_by_the_theme() -> None:
    mapper = LinearColorMapper(theme_role="load")
    theme = Theme(json={"roles": {"load": {"palette": ["red", "blue"]}}})
    result = beu.embed(mapper, theme=theme)
    assert "palette" not in result.source["documents"][0]["roots"][0]
    assert mapper.document is None
    with pytest.raises(UnsetValueError):
        assert mapper.palette

    doc = Document(theme=theme)
    doc.add_root(mapper)
    assert mapper.palette
    doc.remove_root(mapper)
    with pytest.raises(UnsetValueError):
        assert mapper.palette


def test_overlapping_embeds_preserve_model_ownership(monkeypatch: pytest.MonkeyPatch) -> None:
    model = Div(text="initial")
    source = Document()
    source.add_root(model)
    first_entered = Event()
    second_started = Event()
    second_entered = Event()
    first_finished = Event()
    errors: list[BaseException] = []
    original = Document.to_static_json

    def serialize(document, *args, **kwargs):
        if current_thread().name == "first-embed":
            first_entered.set()
            assert second_started.wait(5)
            second_entered.wait(0.5)
        else:
            second_entered.set()
            assert first_finished.wait(5)
        return original(document, *args, **kwargs)

    def run() -> None:
        if current_thread().name == "second-embed":
            second_started.set()
        try:
            beu.embed(model)
        except BaseException as error:
            errors.append(error)
        finally:
            if current_thread().name == "first-embed":
                first_finished.set()

    monkeypatch.setattr(Document, "to_static_json", serialize)
    first = Thread(target=run, name="first-embed")
    second = Thread(target=run, name="second-embed")
    first.start()
    assert first_entered.wait(5)
    second.start()
    first.join(5)
    second.join(5)

    assert not first.is_alive() and not second.is_alive()
    assert errors == []
    assert model.document is source
    changes = []
    source.on_change(changes.append)
    model.text = "changed"
    assert len(changes) == 1


def test_is_tex_string() -> None:
    assert beu.is_tex_string("$$test$$") is True
    assert beu.is_tex_string("$$test$$  ") is False
    assert beu.is_tex_string("  $$test$$") is False
    assert beu.is_tex_string("\\[test\\]") is True
    assert beu.is_tex_string("\\(test\\)") is True
    assert beu.is_tex_string("test$$") is False
    assert beu.is_tex_string("$$test") is False
    assert beu.is_tex_string("$$tex$$text$$tex$$") is True
    assert beu.is_tex_string("""$$
      cos(x)
    $$""") is True


def test_contains_tex_string() -> None:
    assert beu.contains_tex_string("$$test$$") is True
    assert beu.contains_tex_string("\\[test\\]") is True
    assert beu.contains_tex_string("\\(test\\)") is True
    assert beu.contains_tex_string("HTML <b>text</b> $$sin(x)$$") is True
    assert beu.contains_tex_string("test$$") is False
    assert beu.contains_tex_string("$$test") is False
    assert beu.contains_tex_string("$$tex$$text$$tex$$") is True
