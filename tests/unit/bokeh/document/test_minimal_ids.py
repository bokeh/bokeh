#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt.
#-----------------------------------------------------------------------------

from __future__ import annotations

import json
from copy import deepcopy
from pathlib import Path
from typing import Any, Iterator

import pytest

from bokeh import __version__
from bokeh.core.has_props import Local
from bokeh.core.properties import Any as AnyProperty, AnyRef, Instance, NotSerialized
from bokeh.core.property.vectorization import value
from bokeh.core.serialization import ObjectRep, Serializer
from bokeh.document import Document
from bokeh.document.events import ModelChangedEvent
from bokeh.model import DataModel, Model
from bokeh.models import (
    ColumnDataSource,
    CumSum,
    CustomJS,
    Div,
    GlyphRenderer,
    Grid,
    Line,
    LinearAxis,
    SetValue,
    Text,
)
from bokeh.util import serialization as bus

FIXTURE_PATH = Path(__file__).parents[4] / "bokehjs" / "test" / "unit" / "document" / "minimal_ids_fixture.json"


class AnyModel(Model):
    child = AnyProperty()


class NonSerializedRefModel(Model):
    child = NotSerialized(AnyRef())


def _custom_js(id: str, code: str) -> CustomJS:
    callback = CustomJS._new(id)
    assert callback is not None
    callback.__init__()
    callback.code = code
    return callback


def _fixture_document() -> Document:
    shared = _custom_js("shared-callback", "shared")
    cycle_a = _custom_js("cycle-a", "cycle-a")
    cycle_b = _custom_js("cycle-b", "cycle-b")
    cycle_a.args = {"other": cycle_b}
    cycle_b.args = {"other": cycle_a}

    primary = CustomJS(code="primary", args={
        "anonymous": CustomJS(code="anonymous"),
        "shared": shared,
        "cycle": cycle_a,
    })
    primary.name = "semantic-primary"
    secondary = CustomJS(code="secondary", args={"shared": shared})

    document = Document()
    document.add_root(primary)
    document.add_root(secondary)
    document.add_root(ColumnDataSource(data={
        "$value": [1],
        "$expr": [2],
        "type": [3],
        "id": [4],
        "__proto__": [5],
    }))
    return document


def _fixture_case() -> dict[str, Any]:
    fixture = json.loads(FIXTURE_PATH.read_text())
    assert fixture["schema"] == "bokeh.embed.minimal-id-fixtures/v1"
    [case] = fixture["cases"]
    assert case["name"] == "keyed-static-graph"
    return case


def _object_reps(value: Any) -> Iterator[ObjectRep]:
    if isinstance(value, dict):
        if value.get("$type") is not None:
            yield value
        for child in value.values():
            yield from _object_reps(child)
    elif isinstance(value, (list, tuple)):
        for child in value:
            yield from _object_reps(child)


def test_static_definition_omits_unshared_default_id_16128() -> None:
    class Holder(DataModel, Local):
        child = Instance(Div, default=lambda: Div(text="default"))

    document = Document()
    document.add_root(Holder())
    defs = document.to_static_json(deferred=False)["defs"]
    assert defs[0]["properties"][0]["default"] == {"$type": "Div", "text": "default"}
    assert document.to_static_json(deferred=False)["defs"] == defs


def test_static_definition_retains_shared_default_id_16128() -> None:
    shared = Div(text="shared")

    class Holder(DataModel, Local):
        left = Instance(Div, default=lambda: shared)
        right = Instance(Div, default=lambda: shared)

    document = Document()
    document.add_root(Holder())
    [definition] = document.to_static_json(deferred=False)["defs"]
    first, second = definition["properties"]
    assert first["default"]["$id"] == shared.id
    assert second["default"] == {"$ref": shared.id}


def test_static_document_matches_shared_cross_language_fixture() -> None:
    document = _fixture_document()
    actual = document.to_static_json(deferred=False)
    actual["version"] = "__VERSION__"
    json_compatible = json.loads(json.dumps(actual))

    assert json_compatible == _fixture_case()["document"]


def test_static_document_round_trips_keyed_anonymous_shared_and_cyclic_models() -> None:
    case = _fixture_case()
    encoded = deepcopy(case["document"])
    encoded["version"] = __version__

    document = Document.from_json(encoded)
    roots = {root["key"]: document.roots[root["index"]] for root in case["roots"]}

    primary = roots["primary"]
    secondary = roots["secondary"]
    assert isinstance(primary, CustomJS)
    assert isinstance(secondary, CustomJS)

    anonymous = primary.args["anonymous"]
    shared = primary.args["shared"]
    cycle_a = primary.args["cycle"]
    assert isinstance(anonymous, CustomJS)
    assert isinstance(shared, CustomJS)
    assert isinstance(cycle_a, CustomJS)
    assert anonymous.code == "anonymous"
    assert secondary.args["shared"] is shared
    assert shared.id == "shared-callback"

    cycle_b = cycle_a.args["other"]
    assert isinstance(cycle_b, CustomJS)
    assert cycle_b.args["other"] is cycle_a
    assert cycle_a.id == "cycle-a"
    assert cycle_b.id == "cycle-b"
    assert document.get_model_by_name("semantic-primary") is primary

    columns = roots["columns"]
    assert isinstance(columns, ColumnDataSource)
    assert columns.data == {
        "$value": [1],
        "$expr": [2],
        "type": [3],
        "id": [4],
        "__proto__": [5],
    }


def test_static_document_reserves_retained_simple_ids_before_anonymous_decoding(
        monkeypatch: pytest.MonkeyPatch) -> None:
    case = _fixture_case()
    encoded = deepcopy(case["document"])
    encoded["version"] = __version__
    encoded = json.loads(json.dumps(encoded).replace("shared-callback", "p1200"))
    monkeypatch.setattr(bus, "_simple_id", 1199)

    document = Document.from_json(encoded)
    primary, secondary, _ = document.roots
    assert isinstance(primary, CustomJS)
    assert isinstance(secondary, CustomJS)
    shared = primary.args["shared"]
    assert isinstance(shared, CustomJS)

    assert shared.id == "p1200"
    assert secondary.args["shared"] is shared
    assert document.get_model_by_id(shared.id) is shared
    assert len({model.id for model in document.models}) == len(document.models)


def test_static_anonymous_ids_are_runtime_details() -> None:
    source = _fixture_document()
    source_root_ids = [root.id for root in source.roots]

    encoded = source.to_static_json(deferred=False)
    reconstructed = Document.from_json(encoded)

    assert all(root.id != source_id for root, source_id in zip(reconstructed.roots, source_root_ids, strict=True))
    assert reconstructed.get_model_by_name("semantic-primary") is reconstructed.roots[0]


def test_static_document_is_deterministic_and_does_not_force_root_ids() -> None:
    document = _fixture_document()
    first = document.to_static_json(deferred=False)
    second = document.to_static_json(deferred=False)

    assert first == second
    assert "$id" not in first["roots"][0]
    assert "$id" not in first["roots"][1]

    primary, secondary, _ = document.roots
    retained = document.to_static_json(deferred=False, models_with_ids=[primary])
    assert retained["roots"][0]["$id"] == primary.id
    assert "$id" not in retained["roots"][1]
    assert secondary.id != primary.id


def test_static_identity_analysis_traverses_direct_properties_and_mappings() -> None:
    shared = CustomJS(code="shared")
    mapping = CustomJS(code="mapping", args={"shared": shared})
    direct = SetValue(obj=shared, attr="code", value="updated")
    document = Document()
    document.add_root(mapping)
    document.add_root(direct)

    encoded = document.to_static_json(deferred=False)
    retained_ids = {rep["$id"] for rep in _object_reps(encoded) if "$id" in rep}

    assert shared.id in retained_ids
    assert mapping.id not in retained_ids
    assert direct.id not in retained_ids


def test_static_identity_analysis_traverses_any_properties() -> None:
    shared = CustomJS(code="shared")
    first = AnyModel(child=shared)
    second = AnyModel(child=shared)
    document = Document()
    document.add_root(first)
    document.add_root(second)

    first_rep, second_rep = document.to_static_json(deferred=False)["roots"]
    assert first_rep["child"]["$id"] == shared.id
    assert second_rep["child"] == {"$ref": shared.id}

    decoded_first, decoded_second = Document.from_json(document.to_static_json(deferred=False)).roots
    assert decoded_first.child is decoded_second.child


def test_static_identity_analysis_traverses_cycles_in_any_properties() -> None:
    first = AnyModel()
    second = AnyModel(child=first)
    first.child = second
    document = Document()
    document.add_root(first)

    [decoded_first] = Document.from_json(document.to_static_json(deferred=False)).roots
    assert decoded_first.child.child is decoded_first


def test_static_document_does_not_serialize_non_serialized_retained_references() -> None:
    shared = CustomJS(code="shared")
    first = AnyModel(child=shared)
    second = AnyModel(child=shared)
    root = NonSerializedRefModel(child=shared)
    document = Document()
    document.add_root(first)
    document.add_root(second)
    document.add_root(root)

    _, _, encoded = document.to_static_json(deferred=False)["roots"]
    assert "child" not in encoded


def test_models_with_ids_does_not_expand_the_document_graph() -> None:
    document = _fixture_document()
    external = CustomJS(code="outside-document")

    encoded = document.to_static_json(deferred=False, models_with_ids=[external])

    assert external.id not in {rep.get("$id") for rep in _object_reps(encoded)}
    assert all(rep.get("code") != "outside-document" for rep in _object_reps(encoded))


def test_static_document_compacts_literal_specs_and_serializes_column_data_as_a_map() -> None:
    source = ColumnDataSource(data={"x_values": [1, 2], "y_values": [3, 4]})
    glyph = Line(x={"field": "x_values"}, y={"field": "y_values"}, line_color="#6d4aff", line_width=3)
    renderer = GlyphRenderer(data_source=source, glyph=glyph)
    document = Document()
    document.add_root(renderer)

    [encoded] = document.to_static_json(deferred=False)["roots"]
    assert encoded["$type"] == "GlyphRenderer"
    assert encoded["data_source"]["data"] == {
        "type": "map",
        "entries": [("x_values", [1, 2]), ("y_values", [3, 4])],
    }
    assert encoded["glyph"]["line_color"] == "#6d4aff"
    assert encoded["glyph"]["x"] == {"$field": "x_values"}

    [decoded_renderer] = Document.from_json(document.to_static_json(deferred=False)).roots
    assert isinstance(decoded_renderer, GlyphRenderer)
    assert decoded_renderer.data_source.data == {"x_values": [1, 2], "y_values": [3, 4]}
    assert decoded_renderer.glyph.line_color == "#6d4aff"


def test_static_document_marks_explicit_string_values() -> None:
    text = Text(text=value("hello"))
    document = Document()
    document.add_root(text)

    [encoded] = document.to_static_json(deferred=False)["roots"]
    assert encoded["text"] == {"$value": "hello"}

    decoded_document = Document.from_json(document.to_static_json(deferred=False))
    assert decoded_document.to_static_json(deferred=False)["roots"][0]["text"] == {"$value": "hello"}


def test_static_document_omits_default_values() -> None:
    document = Document()
    document.add_root(Line())

    [encoded] = document.to_static_json(deferred=False)["roots"]
    assert "line_width" not in encoded


def test_static_document_compacts_expression_specs_and_retains_shared_expressions() -> None:
    source = ColumnDataSource(data={"x_values": [1, 2], "y_values": [3, 4]})
    expression = CumSum(field="x_values")
    first = GlyphRenderer(data_source=source, glyph=Line(x={"expr": expression}, y={"field": "y_values"}))
    second = GlyphRenderer(data_source=source, glyph=Line(x={"expr": expression}, y={"field": "y_values"}))
    document = Document()
    document.add_root(first)
    document.add_root(second)

    first_rep, second_rep = document.to_static_json(deferred=False)["roots"]
    assert first_rep["glyph"]["x"]["$expr"] == {"$type": "CumSum", "$id": expression.id, "field": "x_values"}
    assert second_rep["glyph"]["x"] == {"$expr": {"$ref": expression.id}}

    first_renderer, second_renderer = Document.from_json(document.to_static_json(deferred=False)).roots
    assert first_renderer.glyph.x["expr"] is second_renderer.glyph.x["expr"]


def test_static_document_serializes_default_retained_references() -> None:
    axis = LinearAxis()
    grid = Grid(dimension=0, ticker=axis.ticker)
    document = Document()
    document.add_root(axis)
    document.add_root(grid)

    encoded_axis, encoded_grid = document.to_static_json(deferred=False)["roots"]
    assert encoded_axis["ticker"] == {"$type": "BasicTicker", "$id": axis.ticker.id}
    assert encoded_grid["ticker"] == {"$ref": axis.ticker.id}

    decoded_axis, decoded_grid = Document.from_json(document.to_static_json(deferred=False)).roots
    assert isinstance(decoded_axis, LinearAxis)
    assert isinstance(decoded_grid, Grid)
    assert decoded_grid.ticker is decoded_axis.ticker


def test_canonical_documents_and_patch_values_remain_id_full() -> None:
    document = _fixture_document()
    canonical = document.to_json(deferred=False)

    object_reps = list(_object_reps(canonical))
    assert object_reps
    assert all("$id" in rep for rep in object_reps)

    primary = document.roots[0]
    assert document.get_model_by_id(primary.id) is primary
    replacement = CustomJS(code="replacement")
    event = ModelChangedEvent(document, primary, "args", {"replacement": replacement})
    serialized = event.to_serializable(Serializer())
    assert serialized["model"] == primary.ref
    [replacement_rep] = list(_object_reps(serialized["new"]))
    assert replacement_rep["$id"] == replacement.id
