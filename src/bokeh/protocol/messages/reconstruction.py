#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
'''Merge client state into a freshly initialized server document.'''

from __future__ import annotations

# Standard library imports
import logging
from collections import deque
from typing import TYPE_CHECKING, Any, NoReturn

# Bokeh imports
from ...core.property.init_only import InitOnly
from ...core.property.vectorization import Value
from ...core.serialization import Buffer, Deserializer, Serializer
from ...model.util import serialized_references
from ...models.callbacks import Callback
from ...util.dataclasses import Unspecified
from ..exceptions import SessionReconstructionError
from ..message import Message

if TYPE_CHECKING:
    from ...document.document import Document
    from ...document.origin import Setter
    from ...model import Model

__all__ = (
    'reconstruct_document',
)

log = logging.getLogger(__name__)

_SERVER_OWNED_PROPERTIES = frozenset({
    "_js_event_callbacks",
    "_js_property_callback_policies",
    "_js_property_callbacks",
    "_subscribed_changes",
    "_subscribed_events",
    "js_event_callbacks",
    "js_property_callbacks",
    "subscribed_events",
    "syncable",
})

def _collect_models(doc_json: dict[str, Any], max_models: int) -> dict[str, dict[str, Any]]:
    representations: dict[str, dict[str, Any]] = {}
    stack = [(value, 1, key in {"config", "roots"}) for key, value in reversed(doc_json.items())]
    while stack:
        value, depth, collect = stack.pop()
        if depth > 100:
            raise SessionReconstructionError(
                "resource_limit",
                "The reconstruction snapshot exceeds the maximum nesting depth",
            )
        if isinstance(value, dict):
            if collect and isinstance(value.get("$type"), str):
                if not isinstance(model_id := value.get("$id"), str):
                    raise SessionReconstructionError(
                        "invalid_snapshot",
                        "The reconstruction snapshot contains a model without a model ID",
                    )
                if model_id in representations:
                    raise SessionReconstructionError(
                        "invalid_snapshot",
                        f"The reconstruction snapshot contains duplicate model ID {model_id!r}",
                    )
                representations[model_id] = value
                if len(representations) > max_models:
                    raise SessionReconstructionError(
                        "resource_limit",
                        f"The reconstruction snapshot exceeds the {max_models} model limit",
                    )
                # Each model's properties are decoded separately from the models they reference.
                depth = 0
            stack.extend((item, depth + 1, collect) for item in reversed(value.values()))
        elif isinstance(value, (list, tuple)):
            stack.extend((item, depth + 1, collect) for item in reversed(value))
    return representations

def _incompatible() -> NoReturn:
    raise SessionReconstructionError(
        "incompatible_graph", "The client model graph does not match the initialized application",
    )

def _model_id(value: Any) -> str:
    if isinstance(value, dict):
        if isinstance(value.get("$type"), str) and isinstance(model_id := value.get("$id"), str):
            return model_id
        if len(value) == 1 and isinstance(ref := value.get("$ref"), str):
            return ref
    raise SessionReconstructionError("invalid_snapshot", "The reconstruction snapshot has an invalid model reference")

def _edges(properties: dict[str, Any]) -> dict[tuple[Any, ...], str]:
    """Index immediate references by property, sequence position and map key."""
    edges: dict[tuple[Any, ...], str] = {}

    def visit(value: Any, path: tuple[Any, ...]) -> None:
        if isinstance(value, (list, tuple)):
            for index, item in enumerate(value):
                visit(item, (*path, index))
        elif isinstance(value, dict):
            if "$type" in value or "$ref" in value:
                edges[path] = _model_id(value)
            elif value.get("type") == "map":
                entries = value.get("entries", [])
                if not isinstance(entries, (list, tuple)):
                    _incompatible()
                seen: set[Any] = set()
                for entry in entries:
                    if not isinstance(entry, (list, tuple)) or len(entry) != 2:
                        _incompatible()
                    key, item = entry
                    if not isinstance(key, (str, int, float, type(None))) or key in seen:
                        _incompatible()
                    seen.add(key)
                    visit(item, (*path, ("key", key)))
            elif value.get("type") != "bytes":
                if "id" in value:
                    # Only canonical model references are valid in a live snapshot.
                    raise SessionReconstructionError("invalid_snapshot", "Unexpected bare model ID")
                for name, item in value.items():
                    visit(item, (*path, name))

    for name, value in properties.items():
        visit(value, (name,))
    return edges

def _match_models(doc_json: dict[str, Any], representations: dict[str, dict[str, Any]],
        document: Document, serializer: Serializer) -> dict[str, Model]:
    """Match both graphs in lockstep. A repeated edge must reach the same model on both sides."""
    roots = doc_json.get("roots")
    if not isinstance(roots, list):
        raise SessionReconstructionError("invalid_snapshot", "The reconstruction snapshot has invalid roots")
    root_ids = [_model_id(root) for root in roots]
    if any(root not in representations for root in root_ids):
        raise SessionReconstructionError("invalid_snapshot", "The reconstruction snapshot has invalid roots")
    server_roots = document.roots
    if len(roots) != len(server_roots):
        raise SessionReconstructionError("incompatible_graph", "The client document root topology does not match")
    server: dict[str, Model] = {model.id: model for model in document.models}
    for reference in server.values():
        serializer.add_ref(reference, serializer.model_ref(reference.ref))

    queue: deque[tuple[str, Model | None]] = deque([(_model_id(doc_json.get("config")), document.config)])
    queue.extend(zip(root_ids, server_roots))
    matched: dict[str, Model] = {}
    client_only: set[str] = set()
    used: set[Model] = set()
    while queue:
        client_id, model = queue.popleft()
        if client_id in matched:
            if model is not None and matched[client_id] is not model:
                _incompatible()
            continue
        if model is None and client_id in client_only:
            continue
        if model in used or client_id not in representations:
            _incompatible()
        representation = representations[client_id]
        client_edges = _edges(representation)
        if any(child not in representations for child in client_edges.values()):
            raise SessionReconstructionError("invalid_snapshot", "The reconstruction snapshot has invalid property values")
        if model is None:
            # A shared model can still match through a server path later.
            client_only.add(client_id)
            queue.extend((child, None) for child in client_edges.values())
            continue

        matched[client_id] = model
        used.add(model)
        if representation["$type"] != model.__qualified_model__:
            raise SessionReconstructionError(
                "incompatible_graph",
                f"Client model {client_id!r} has type {representation['$type']!r}, expected {model.__qualified_model__!r}",
            )

        properties = {}
        for name, value, refs in serialized_references(model):
            if any(not serializer.has_ref(ref) for ref in refs):
                _incompatible()
            properties[name] = serializer.encode(value)
        server_edges = _edges(properties)
        if not server_edges.keys() <= client_edges.keys():
            _incompatible()
        for path, child in client_edges.items():
            if path in server_edges:
                queue.append((child, server[server_edges[path]]))
            elif not model.syncable:
                # Views can add references to non-syncable overlays at render time.
                # Only the server can grant this exception.
                queue.append((child, None))
            else:
                _incompatible()

    if representations.keys() - matched.keys() - client_only or len(used) != len(server):
        _incompatible()
    return matched

def reconstruct_document(
    message: Message[Any],
    document: Document,
    setter: Setter | None = None,
    max_models: int = 100_000,
) -> None:
    '''Apply a client snapshot without replacing server models or Python callbacks.

    Validate the graph and property values before applying changes. Every
    server model must match. Extra references on non-syncable server models
    are ignored, as are unknown properties without model references.
    The server keeps the values it assigned to ``InitOnly`` properties.

    Application callbacks run after the values have been restored and their
    changes take precedence. For example, a country change callback that
    resets a city selection can overwrite the restored city. If a callback
    fails, discard the new session.
    '''
    if "doc" not in message.content or not isinstance(doc_json := message.content["doc"], dict):
        raise SessionReconstructionError("invalid_snapshot", "The reconstruction snapshot has no document")

    title = doc_json.get("title")
    if not isinstance(title, str):
        raise SessionReconstructionError("invalid_snapshot", "The reconstruction snapshot has an invalid title")

    representations = _collect_models(doc_json, max_models)
    serializer = Serializer()
    models = _match_models(doc_json, representations, document, serializer)
    deserializer = Deserializer(tuple(models.values()), setter=setter)

    def replace_objects_with_refs(value: Any) -> Any:
        if isinstance(value, dict):
            if "$type" in value or "$ref" in value:
                if (target := models.get(_model_id(value))) is None:
                    _incompatible()
                return {"$ref": target.id}
            return {key: replace_objects_with_refs(item) for key, item in value.items()}
        elif isinstance(value, (list, tuple)):
            return [replace_objects_with_refs(item) for item in value]
        else:
            return value

    buffers: dict[str, bytes] = {buffer.id: buffer.to_bytes() for buffer in message.buffers}
    pending: list[tuple[Model, str, Any]] = []
    updates: list[tuple[Model, str, Any]] = []

    def comparable(value: Any) -> Any:
        if isinstance(value, Buffer):
            return value.to_bytes()
        if isinstance(value, dict):
            if value.get("type") == "bytes" and isinstance(data := value.get("data"), dict):
                if isinstance(buffer_id := data.get("id"), str):
                    return {"type": "bytes", "data": buffers.get(buffer_id)}
            return {key: comparable(item) for key, item in value.items()}
        if isinstance(value, (list, tuple)):
            return [comparable(item) for item in value]
        return value

    for model_id, representation in representations.items():
        model = models.get(model_id)
        if model is None or not model.syncable or isinstance(model, Callback):
            continue

        properties = model.properties()
        for name, value_representation in representation.items():
            if name in {"$type", "$id"} or name in _SERVER_OWNED_PROPERTIES:
                continue
            if name not in properties:
                log.warning("Skipping unknown property %r on %s during reconstruction", name, model)
                continue
            descriptor = model.lookup(name)
            if descriptor.readonly:
                # The server owns construction values and model bindings.
                # The browser supplies other readonly values such as file uploads.
                if isinstance(descriptor.property, InitOnly) or descriptor.property.has_ref:
                    continue
            elif not descriptor.serialized:
                continue
            value_representation = replace_objects_with_refs(value_representation)
            # Equal wire values can have different Python dtypes after decoding.
            if not descriptor.value_is_unset(model):
                current = serializer.encode(descriptor.get_value(model))
                if comparable(value_representation) == comparable(current):
                    continue
            pending.append((model, name, value_representation))

    try:
        values = deserializer.decode([representation for _, _, representation in pending], message.buffers)
    except Exception as error:
        raise SessionReconstructionError("invalid_snapshot", "The reconstruction snapshot has invalid property values") from error

    for (model, name, _), value in zip(pending, values):
        descriptor = model.lookup(name)
        try:
            try:
                descriptor.property.validate(value)
            except ValueError:
                # BokehJS represents ScalarSpec values with the same
                # ``{type: "value", value: ...}`` envelope used by a
                # Python DataSpec. Plot visual properties are plain scalar
                # properties in Python, so unwrap only the lossless form.
                if not (
                    isinstance(value, Value)
                    and (value.transform is Unspecified or value.transform is None)
                    and (value.units is Unspecified or value.units is None)
                ):
                    raise
                value = value.value
                descriptor.property.validate(value)
        except Exception as error:
            raise SessionReconstructionError(
                "invalid_snapshot",
                f"Client model {model.id!r} has an invalid {name!r} value",
            ) from error
        updates.append((model, name, value))

    try:
        own_hold = document.callbacks.hold_value is None
        if own_hold:
            document.hold("combine")
        try:
            for model, name, value in updates:
                model._set_from_json(name, value, setter=setter)
            document._set_title(title, setter=setter)
        finally:
            if own_hold:
                document.unhold()
    except Exception as error:
        raise RuntimeError("The reconstruction snapshot could not be applied") from error
