#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
'''Merge client state into a freshly initialized server document.'''

from __future__ import annotations

# Standard library imports
from typing import TYPE_CHECKING, Any

# Bokeh imports
from ...core.property.vectorization import Value
from ...core.serialization import Buffer, Deserializer, Serializer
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

def reconstruct_document(
    message: Message[Any],
    document: Document,
    setter: Setter | None = None,
    max_models: int = 100_000,
) -> None:
    '''Apply a client snapshot without replacing server models or Python callbacks.'''
    if "doc" not in message.content or not isinstance(doc_json := message.content["doc"], dict):
        raise SessionReconstructionError("invalid_snapshot", "The reconstruction snapshot has no document")

    representations = _collect_models(doc_json, max_models)

    def replace_objects_with_refs(value: Any) -> Any:
        if isinstance(value, dict):
            if isinstance(value.get("$type"), str) and isinstance(model_id := value.get("$id"), str):
                return {"$ref": model_id}
            return {key: replace_objects_with_refs(item) for key, item in value.items()}
        elif isinstance(value, (list, tuple)):
            return [replace_objects_with_refs(item) for item in value]
        else:
            return value

    client_roots = doc_json.get("roots")
    if not isinstance(client_roots, list):
        raise SessionReconstructionError("invalid_snapshot", "The reconstruction snapshot has invalid roots")
    client_root_ids: list[str] = []
    for root in client_roots:
        # A root already serialized under another root is a reference.
        if isinstance(root, dict) and isinstance(root.get("$type"), str):
            client_root_ids.append(root["$id"])
        elif isinstance(root, dict) and len(root) == 1 and isinstance(ref := root.get("$ref"), str) and ref in representations:
            client_root_ids.append(ref)
        else:
            raise SessionReconstructionError("invalid_snapshot", "The reconstruction snapshot has invalid roots")
    server_root_ids = [root.id for root in document.roots]
    if client_root_ids != server_root_ids:
        raise SessionReconstructionError(
            "incompatible_graph",
            "The client document root topology does not match the initialized application",
        )

    models: dict[str, Model] = {model.id: model for model in document.models}
    client_ids = set(representations)
    server_ids = set(models)
    if client_ids != server_ids:
        unknown = sorted(client_ids - server_ids)
        missing = sorted(server_ids - client_ids)
        raise SessionReconstructionError(
            "incompatible_graph",
            "The client document does not match the initialized application "
            f"(unknown model IDs: {unknown[:5]!r}, missing model IDs: {missing[:5]!r})",
        )

    deserializer = Deserializer(tuple(models.values()), setter=setter)
    serializer = Serializer(references=set(models.values()))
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
        model = models[model_id]
        if representation.get("$type") != model.__qualified_model__:
            raise SessionReconstructionError(
                "incompatible_graph",
                f"Client model {model_id!r} has type {representation.get('$type')!r}, "
                f"expected {model.__qualified_model__!r}",
            )

        if not model.syncable or isinstance(model, Callback):
            continue

        properties = model.properties()
        for name, value_representation in representation.items():
            if name in {"$type", "$id"} or name in _SERVER_OWNED_PROPERTIES:
                continue
            if name not in properties:
                raise SessionReconstructionError(
                    "invalid_snapshot",
                    f"Client model {model_id!r} has unknown property {name!r}",
                )
            descriptor = model.lookup(name)
            if descriptor.readonly:
                # The browser supplies readonly values such as file uploads, while
                # the application owns bindings such as a data source's selection.
                if descriptor.property.has_ref:
                    continue
            elif not descriptor.serialized:
                continue
            value_representation = replace_objects_with_refs(value_representation)
            # A browser may change the Python dtype of an unchanged value on round-trip.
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

    title = doc_json.get("title")
    if not isinstance(title, str):
        raise SessionReconstructionError("invalid_snapshot", "The reconstruction snapshot has an invalid title")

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
