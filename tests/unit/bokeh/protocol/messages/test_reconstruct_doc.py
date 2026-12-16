#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

from __future__ import annotations

# Standard library imports
from copy import deepcopy
from itertools import pairwise
from typing import Any, cast
from unittest import mock

# External imports
import numpy as np
import pytest

# Bokeh imports
from bokeh.core.properties import Instance, Int
from bokeh.core.serialization import Buffer, Deserializer
from bokeh.document import Document
from bokeh.events import DocumentReady
from bokeh.model import Model
from bokeh.models import (
    Column,
    ColumnDataSource,
    CustomJS,
    FileInput,
    GlyphRenderer,
    Line,
    Scatter,
    Slider,
    TextInput,
)
from bokeh.plotting import figure
from bokeh.protocol import reconstruct_doc, reconstruct_document
from bokeh.protocol.exceptions import SessionReconstructionError
from bokeh.protocol.receiver import Receiver
from bokeh.util.serialization import session_model_ids


class ReconstructionChild(Model):
    value = Int()

class ReconstructionRoot(Model):
    value = Int()
    child = Instance(ReconstructionChild)

def make_document(session_id: str) -> Document:
    with session_model_ids(session_id):
        document = Document(title="Initial")
        child = ReconstructionChild(value=2)
        root = ReconstructionRoot(value=1, child=child)
        document.add_root(root)
        return document

def find_model_representation(value: Any, model_id: str) -> dict[str, Any] | None:
    if isinstance(value, dict):
        if value.get("$type") is not None and value.get("$id") == model_id:
            return value
        for child in value.values():
            if (found := find_model_representation(child, model_id)) is not None:
                return found
    elif isinstance(value, list):
        for child in value:
            if (found := find_model_representation(child, model_id)) is not None:
                return found
    return None

def test_reconstruct_doc_merges_state_without_replacing_models_or_callbacks() -> None:
    client = make_document("session")
    server = make_document("session")
    server_root = cast(ReconstructionRoot, server.roots[0])
    changes: list[tuple[str, Any, Any]] = []
    server_root.on_change("value", lambda attr, old, new: changes.append((attr, old, new)))

    client_root = cast(ReconstructionRoot, client.roots[0])
    client_root.update(value=10)
    client_root.child.update(value=20)
    client.title = "Reconstructed"

    reconstruct_document(reconstruct_doc(client), server)

    assert server.roots[0] is server_root
    assert server_root.value == 10
    assert server_root.child.value == 20
    assert server.title == "Reconstructed"
    assert changes == [("value", 1, 10)]

def test_reconstruct_doc_rejects_a_different_application_graph() -> None:
    with pytest.raises(SessionReconstructionError, match="does not match") as error:
        reconstruct_document(reconstruct_doc(make_document("client")), make_document("server"))

    assert error.value.code == "incompatible_graph"

def test_reconstruct_doc_rejects_missing_document_content() -> None:
    message = reconstruct_doc(make_document("session"))
    cast(dict[str, Any], message.content).clear()

    with pytest.raises(SessionReconstructionError, match="has no document"):
        reconstruct_document(message, make_document("session"))

@pytest.mark.parametrize(("field", "value"), [
    ("roots", None),
    ("roots", [{"$ref": "missing"}]),
    ("title", None),
])
def test_reconstruct_doc_rejects_invalid_document_fields(field: str, value: Any) -> None:
    client = make_document("session")
    cast(ReconstructionRoot, client.roots[0]).value = 10
    message = reconstruct_doc(client)
    cast(Any, message.content["doc"])[field] = value
    server = make_document("session")

    with pytest.raises(SessionReconstructionError, match=f"invalid {field}") as error:
        reconstruct_document(message, server)

    assert error.value.code == "invalid_snapshot"
    assert cast(ReconstructionRoot, server.roots[0]).value == 1

def test_reconstruct_doc_rejects_duplicate_model_ids() -> None:
    message = reconstruct_doc(make_document("session"))
    doc_json = cast(Any, message.content["doc"])
    doc_json["roots"].append(deepcopy(doc_json["roots"][0]))

    with pytest.raises(SessionReconstructionError, match="duplicate model ID"):
        reconstruct_document(message, make_document("session"))

@pytest.mark.parametrize("mutation", ["missing", "unknown"])
def test_reconstruct_doc_rejects_missing_or_unknown_models(mutation: str) -> None:
    message = reconstruct_doc(make_document("session"))
    root = cast(Any, message.content["doc"])["roots"][0]
    if mutation == "missing":
        model_id = root.pop("child")["$id"]
    else:
        model_id = "untrusted-model"
        root["tags"] = [{"$type": root["child"]["$type"], "$id": model_id}]

    with pytest.raises(SessionReconstructionError) as error:
        reconstruct_document(message, make_document("session"))

    assert error.value.code == "incompatible_graph"
    assert f"{mutation} model IDs: [{model_id!r}]" in error.value.text

def test_reconstruct_doc_rejects_changed_model_types() -> None:
    message = reconstruct_doc(make_document("session"))
    cast(Any, message.content["doc"])["roots"][0]["$type"] = "UnexpectedModel"

    with pytest.raises(SessionReconstructionError, match=r"has type.*expected"):
        reconstruct_document(message, make_document("session"))

def test_reconstruct_doc_rejects_changed_root_topology() -> None:
    message = reconstruct_doc(make_document("session"))
    doc_json = cast(Any, message.content["doc"])
    root = doc_json["roots"][0]
    child = root["child"]
    doc_json["roots"] = [child]

    with pytest.raises(SessionReconstructionError, match="root topology") as error:
        reconstruct_document(message, make_document("session"))

    assert error.value.code == "incompatible_graph"

def test_reconstruct_doc_accepts_a_root_already_defined_as_a_child() -> None:
    client = make_document("shared")
    server = make_document("shared")
    for doc in (client, server):
        doc.add_root(cast(ReconstructionRoot, doc.roots[0]).child)
    cast(ReconstructionChild, client.roots[1]).value = 23

    reconstruct_document(reconstruct_doc(client), server)

    child = cast(ReconstructionRoot, server.roots[0]).child
    assert server.roots[1] is child
    assert child.value == 23

def test_reconstruct_doc_rejects_unknown_properties() -> None:
    message = reconstruct_doc(make_document("session"))
    cast(Any, message.content["doc"])["roots"][0]["server_secret"] = "untrusted"

    with pytest.raises(SessionReconstructionError, match="unknown property 'server_secret'"):
        reconstruct_document(message, make_document("session"))

def test_reconstruct_doc_can_initialize_an_unset_property() -> None:
    with session_model_ids("slider"):
        client = Document()
        client.add_root(Slider(start=0, end=10, value=5))
    with session_model_ids("slider"):
        server = Document()
        slider = Slider(start=0, end=10)
        server.add_root(slider)

    reconstruct_document(reconstruct_doc(client), server)

    assert slider.value == 5

def test_reconstruct_doc_restores_browser_reported_readonly_values() -> None:
    with session_model_ids("inputs"):
        document = Document()
        text = TextInput(value="committed")
        upload = FileInput()
        document.add_root(text)
        document.add_root(upload)
    message = reconstruct_doc(document)
    # BokehJS includes readonly properties once the browser has populated them.
    text_rep, upload_rep = cast(Any, message.content["doc"])["roots"]
    text_rep["value_input"] = "typing"
    upload_rep.update(value="YQ==", filename="a.txt", mime_type="text/plain")

    reconstruct_document(message, document)

    assert text.value == "committed"
    assert text.value_input == "typing"
    assert (upload.value, upload.filename, upload.mime_type) == ("YQ==", "a.txt", "text/plain")

def test_reconstruct_doc_preserves_readonly_model_bindings() -> None:
    document = Document()
    source = ColumnDataSource(data=dict(x=[1, 2]))
    other = ColumnDataSource(data=dict(x=[3, 4]))
    document.add_root(source)
    document.add_root(other)
    selection = source.selected
    message = reconstruct_doc(document)
    first, second = cast(Any, message.content["doc"])["roots"]
    first["selected"]["indices"] = [1]
    first["selected"], second["selected"] = second["selected"], first["selected"]

    reconstruct_document(message, document)

    assert source.selected is selection
    assert selection.indices == [1]
    assert other.selected.indices == []

def test_reconstruct_doc_ignores_known_nonserialized_properties() -> None:
    def make_scatter_document(name: str, angle_units: str) -> Document:
        with session_model_ids("scatter-session"):
            document = Document()
            document.add_root(Scatter(x=0, y=0, name=name, angle_units=angle_units))
            return document

    client = make_scatter_document("client", "deg")
    message = reconstruct_doc(client)
    root = cast(Any, message.content["doc"])["roots"][0]
    root["angle_units"] = "deg"
    server = make_scatter_document("server", "rad")

    reconstruct_document(message, server)

    server_scatter = cast(Scatter, server.roots[0])
    assert server_scatter.name == "client"
    assert server_scatter.angle_units == "rad"

@pytest.mark.parametrize(("value", "reason"), [
    ("invalid", "invalid 'value' value"),
    ({"$ref": "missing"}, "invalid property values"),
])
def test_reconstruct_doc_validates_all_values_before_mutating(value: Any, reason: str) -> None:
    client = make_document("session")
    cast(ReconstructionRoot, client.roots[0]).value = 10
    message = reconstruct_doc(client)
    child = cast(Any, message.content["doc"])["roots"][0]["child"]
    child["value"] = value
    server = make_document("session")
    server_root = cast(ReconstructionRoot, server.roots[0])

    with pytest.raises(SessionReconstructionError, match=reason) as error:
        reconstruct_document(message, server)

    assert error.value.code == "invalid_snapshot"
    assert server_root.value == 1
    assert server_root.child.value == 2

def test_reconstruct_doc_does_not_restore_server_owned_properties() -> None:
    client = make_document("session")
    cast(ReconstructionRoot, client.roots[0]).update(value=10, syncable=False)
    server = make_document("session")

    reconstruct_document(reconstruct_doc(client), server)

    server_root = cast(ReconstructionRoot, server.roots[0])
    assert server_root.value == 10
    assert server_root.syncable is True

def test_reconstruct_doc_does_not_restore_unsyncable_server_models() -> None:
    client = make_document("session")
    server = make_document("session")
    cast(ReconstructionRoot, client.roots[0]).value = 10
    cast(ReconstructionRoot, server.roots[0]).syncable = False

    reconstruct_document(reconstruct_doc(client), server)

    assert cast(ReconstructionRoot, server.roots[0]).value == 1

def test_reconstruct_doc_restores_binary_values() -> None:
    def make_data_document() -> Document:
        with session_model_ids("binary-session"):
            document = Document()
            document.add_root(ColumnDataSource(data={"x": np.array([1.0, 2.0])}))
            return document

    client = make_data_document()
    server = make_data_document()
    cast(ColumnDataSource, client.roots[0]).data = {"x": np.array([3.0, 4.0])}

    reconstruct_document(reconstruct_doc(client), server)

    assert np.array_equal(cast(ColumnDataSource, server.roots[0]).data["x"], np.array([3.0, 4.0]))

def test_unchanged_columns_preserve_dtypes_and_callbacks() -> None:
    def make_data_document() -> Document:
        with session_model_ids("unchanged-columns"):
            document = Document()
            document.add_root(ColumnDataSource(data={
                "dates": np.array(["2025-01-01", "2025-01-02"], dtype="datetime64[ns]"),
                "integers": np.array([1, 2], dtype=np.int64),
            }))
            document.add_root(ReconstructionRoot(value=1, child=ReconstructionChild(value=2)))
            return document

    client = make_data_document()
    server = make_data_document()
    cast(ReconstructionRoot, client.roots[1]).value = 10
    source = cast(ColumnDataSource, server.roots[0])
    changes: list[str] = []
    source.on_change("data", lambda attr, old, new: changes.append(attr))

    message = reconstruct_doc(client)
    representation = find_model_representation(message.content["doc"], source.id)
    assert representation is not None
    for _, column in representation["data"]["entries"]:
        data = column["array"]["data"]
        assert isinstance(data, Buffer)
        column["array"]["data"] = {"id": data.id}

    reconstruct_document(message, server)

    assert source.data["dates"].dtype == np.dtype("datetime64[ns]")
    assert source.data["integers"].dtype == np.dtype("int64")
    assert changes == []
    assert cast(ReconstructionRoot, server.roots[1]).value == 10

def test_reconstruct_doc_rejects_nested_model_without_id() -> None:
    message = reconstruct_doc(make_document("session"))
    root = cast(Any, message.content["doc"])["roots"][0]
    root["child"] = {"$type": root["child"]["$type"], "value": 9}
    server = make_document("session")
    models = set(server.models)

    with pytest.raises(SessionReconstructionError, match="model ID") as error:
        reconstruct_document(message, server)

    assert error.value.code == "invalid_snapshot"
    assert set(server.models) == models

def test_reconstruct_doc_loads_buffers_once_for_all_properties() -> None:
    def make_data_document() -> Document:
        with session_model_ids("single-decode"):
            document = Document()
            document.add_root(ColumnDataSource(data={"x": np.array([1.0])}, name="initial"))
            return document

    client = make_data_document()
    server = make_data_document()
    cast(ColumnDataSource, client.roots[0]).data = {"x": np.array([2.0])}
    cast(ColumnDataSource, client.roots[0]).name = "changed"
    message = reconstruct_doc(client)
    assert len(message.buffers) > 0
    decode = Deserializer.decode
    calls: list[int] = []

    def spy(self: Deserializer, value: Any, buffers: Any = None) -> Any:
        calls.append(len(buffers) if buffers is not None else -1)
        return decode(self, value, buffers)

    with mock.patch.object(Deserializer, "decode", spy):
        reconstruct_document(message, server)

    assert calls == [len(message.buffers)]

def test_reconstruct_doc_unwraps_bokehjs_scalar_spec_values() -> None:
    def make_plot_document() -> Document:
        with session_model_ids("plot-session"):
            document = Document()
            plot = figure()
            plot.line([1, 2], [3, 4])
            document.add_root(plot)
            return document

    client = make_plot_document()
    server = make_plot_document()
    client_renderer = next(model for model in client.models if isinstance(model, GlyphRenderer))
    client_glyph = cast(Line, client_renderer.glyph)
    message = reconstruct_doc(client)

    representation = find_model_representation(message.content["doc"], client_glyph.id)
    assert representation is not None
    representation.update(
        line_color={"type": "value", "value": "red"},
        line_width={"type": "value", "value": 4.0},
    )

    reconstruct_document(message, server)

    server_renderer = next(model for model in server.models if isinstance(model, GlyphRenderer))
    server_glyph = cast(Line, server_renderer.glyph)
    assert server_glyph.line_color == "red"
    assert server_glyph.line_width == 4.0

def test_reconstruct_doc_rejects_lossy_scalar_spec_values() -> None:
    with session_model_ids("plot-session"):
        client = Document()
        client_plot = figure()
        client_renderer = client_plot.line([1, 2], [3, 4])
        client.add_root(client_plot)
    with session_model_ids("plot-session"):
        server = Document()
        server_plot = figure()
        server_plot.line([1, 2], [3, 4])
        server.add_root(server_plot)

    message = reconstruct_doc(client)
    representation = find_model_representation(message.content["doc"], client_renderer.glyph.id)
    assert representation is not None
    representation["line_color"] = {
        "type": "value",
        "value": "red",
        "units": "screen",
    }

    with pytest.raises(SessionReconstructionError, match="invalid 'line_color' value"):
        reconstruct_document(message, server)

def test_reconstruct_doc_preserves_document_javascript_callbacks() -> None:
    client = make_document("callback-session")
    server = make_document("callback-session")
    client.js_on_event(DocumentReady, CustomJS(code="console.log('client')"))
    server.js_on_event(DocumentReady, CustomJS(code="console.log('server')"))
    server_callbacks = server.callbacks.js_event_callbacks.copy()

    reconstruct_document(reconstruct_doc(client), server)

    assert server.callbacks.js_event_callbacks == server_callbacks

@pytest.mark.parametrize("wire", [False, True])
def test_reconstruct_doc_preserves_model_callbacks_and_restores_their_arguments(wire: bool) -> None:
    def make_callback_document(code: str, value: int) -> tuple[Document, CustomJS, ReconstructionChild]:
        with session_model_ids("callback"):
            doc = Document()
            root = ReconstructionChild(value=1)
            arg = ReconstructionChild(value=value)
            callback = CustomJS(code=code, args={"child": arg})
            root.js_on_change("value", callback)
            doc.add_root(root)
            return doc, callback, arg

    client, _, _ = make_callback_document("client()", 10)
    server, callback, arg = make_callback_document("server()", 2)
    message = reconstruct_doc(client)
    if wire:
        decoded = Receiver().consume(message.envelope_json)
        assert decoded is not None
        message = decoded

    reconstruct_document(message, server)

    assert callback.code == "server()"
    assert callback.args["child"] is arg
    assert arg.value == 10

def test_reconstruct_doc_preserves_an_application_hold() -> None:
    client = make_document("held")
    server = make_document("held")
    cast(ReconstructionRoot, client.roots[0]).value = 10
    root = cast(ReconstructionRoot, server.roots[0])
    changes: list[int] = []
    root.on_change("value", lambda attr, old, new: changes.append(new))
    server.hold("collect")
    root.value = 3

    reconstruct_document(reconstruct_doc(client), server)

    assert root.value == 10
    assert changes == []
    server.unhold()
    assert changes == [3, 10]

def test_reconstruct_doc_preserves_callback_failure_and_releases_hold() -> None:
    client = make_document("session")
    server = make_document("session")
    cast(ReconstructionRoot, client.roots[0]).value = 10
    failure = ValueError("application callback failed")

    def fail(attr: str, old: int, new: int) -> None:
        raise failure

    server.roots[0].on_change("value", fail)
    with pytest.raises(RuntimeError, match="could not be applied") as error:
        reconstruct_document(reconstruct_doc(client), server)

    assert error.value.__cause__ is failure
    assert server.callbacks.hold_value is None

def test_reconstruct_doc_enforces_model_limit() -> None:
    with pytest.raises(SessionReconstructionError) as error:
        reconstruct_document(reconstruct_doc(make_document("session")), make_document("session"), max_models=1)

    assert error.value.code == "resource_limit"

def test_reconstruct_doc_accepts_deep_chains_of_shallow_models() -> None:
    def linked_sliders() -> tuple[Document, Slider]:
        with session_model_ids("linked"):
            document = Document()
            sliders = [Slider(start=0, end=10, value=1) for _ in range(12)]
            for slider, other in pairwise(sliders):
                slider.js_on_change("value", CustomJS(args={"other": other}, code="// change"))
            document.add_root(Column(children=sliders))
            return document, sliders[-1]

    client, last = linked_sliders()
    server, restored = linked_sliders()
    last.value = 7

    reconstruct_document(reconstruct_doc(client), server)

    assert restored.value == 7

def test_reconstruct_doc_enforces_nesting_limit() -> None:
    message = reconstruct_doc(make_document("session"))
    nested: list[Any] = []
    value = nested
    for _ in range(101):
        child: list[Any] = []
        value.append(child)
        value = child
    cast(Any, message.content["doc"])["nested"] = nested

    with pytest.raises(SessionReconstructionError, match="nesting depth") as error:
        reconstruct_document(message, make_document("session"))

    assert error.value.code == "resource_limit"
