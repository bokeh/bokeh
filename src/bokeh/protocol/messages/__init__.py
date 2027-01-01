#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
'''Construct and apply the messages used by the Bokeh server protocol.'''

from __future__ import annotations

from typing import TYPE_CHECKING, Any, NotRequired, TypedDict

from ...core.serialization import Serialized, Serializer
from ...document.callbacks import invoke_with_curdoc
from ...document.events import ModelChangedEvent
from ...document.json import PatchJson
from ..exceptions import ProtocolError
from ..message import Empty, Message
from .reconstruction import reconstruct_document

if TYPE_CHECKING:
    from ...core.serialization import DecompressionBudget
    from ...core.types import ID
    from ...document.document import Document
    from ...document.events import DocumentPatchedEvent
    from ...document.json import DocJson
    from ...document.origin import Setter

__all__ = (
    'ack',
    'apply_patch',
    'error',
    'ok',
    'patch_doc',
    'pull_doc_reply',
    'pull_doc_req',
    'push_doc',
    'reconstruct_complete',
    'reconstruct_decline',
    'reconstruct_doc',
    'reconstruct_document',
    'replace_document',
    'session_token',
    'sync',
)

class _Ack(TypedDict):
    session_token: NotRequired[str]
    session_reconstruction: NotRequired[bool]
    reconstruction_enabled: NotRequired[bool]
    reconstruction_code: NotRequired[str]
    reconstruction_max_bytes: NotRequired[int]
    reconstruction_max_models: NotRequired[int]

class _Error(TypedDict):
    text: str
    traceback: str | None
    reconstruction_code: NotRequired[str]
    reconstruction_fallback: NotRequired[bool]

class _PullDoc(TypedDict):
    doc: DocJson

class _PushDoc(TypedDict):
    doc: DocJson

class _ReconstructDoc(TypedDict):
    doc: DocJson

class _SessionToken(TypedDict):
    token: str

def ack(*, session_token: str | None = None, session_reconstruction: bool = False,
        reconstruction_enabled: bool = False, reconstruction_code: str | None = None,
        reconstruction_max_bytes: int | None = None, reconstruction_max_models: int | None = None) -> Message[_Ack]:
    content = _Ack()
    if session_token is not None:
        content["session_token"] = session_token
    if session_reconstruction:
        content["session_reconstruction"] = True
    if reconstruction_enabled:
        content["reconstruction_enabled"] = True
    if reconstruction_code is not None:
        content["reconstruction_code"] = reconstruction_code
    if reconstruction_max_bytes is not None:
        content["reconstruction_max_bytes"] = reconstruction_max_bytes
    if reconstruction_max_models is not None:
        content["reconstruction_max_models"] = reconstruction_max_models
    return Message(Message.create_header("ACK"), content)

def error(
    request_id: ID,
    text: str,
    *,
    traceback: str | None = None,
    reconstruction_code: str | None = None,
    reconstruction_fallback: bool | None = None,
) -> Message[_Error]:
    content = _Error(text=text, traceback=traceback)
    if reconstruction_code is not None:
        content["reconstruction_code"] = reconstruction_code
    if reconstruction_fallback is not None:
        content["reconstruction_fallback"] = reconstruction_fallback
    return Message(Message.create_header("ERROR", request_id), content)

def ok(request_id: ID) -> Message[Empty]:
    return Message(Message.create_header("OK", request_id), Empty())

def patch_doc(events: list[DocumentPatchedEvent]) -> Message[PatchJson]:
    if not events:
        raise ValueError("PATCH-DOC message requires at least one event")

    docs = {event.document for event in events}
    if len(docs) != 1:
        raise ValueError("PATCH-DOC message configured with events for more than one document")

    [doc] = docs
    serializer = Serializer(references=doc.models.synced_references)
    content = PatchJson(events=serializer.encode(events))
    doc.models.take_in_published((event.model for event in events if isinstance(event, ModelChangedEvent)), serializer.has_ref)
    doc.models.flush_synced(lambda model: not serializer.has_ref(model))
    return Message(Message.create_header("PATCH-DOC"), content, serializer.buffers)

def apply_patch(message: Message[Any], document: Document) -> None:
    apply_patch_with_origin(message, document)

def apply_patch_with_origin(message: Message[Any], document: Document, *, setter: Setter | None = None,
        decompression_budget: DecompressionBudget | None = None) -> None:
    invoke_with_curdoc(document, lambda: document._apply_json_patch(message.payload, setter=setter,
                                                                   decompression_budget=decompression_budget))

def pull_doc_reply(request_id: ID, document: Document) -> Message[_PullDoc]:
    serialized = document.to_json()
    content = _PullDoc(doc=serialized.content)
    return Message(Message.create_header("PULL-DOC-REPLY", request_id), content, serialized.buffers)

def pull_doc_req() -> Message[Empty]:
    return Message(Message.create_header("PULL-DOC-REQ"), Empty())

def push_doc(document: Document) -> Message[_PushDoc]:
    serialized = document.to_json()
    content = _PushDoc(doc=serialized.content)
    return Message(Message.create_header("PUSH-DOC"), content, serialized.buffers)

def reconstruct_doc(document: Document) -> Message[_ReconstructDoc]:
    serialized = document.to_json()
    content = _ReconstructDoc(doc=serialized.content)
    return Message(Message.create_header("RECONSTRUCT-DOC"), content, serialized.buffers)

def reconstruct_decline() -> Message[Empty]:
    return Message(Message.create_header("RECONSTRUCT-DECLINE"), Empty())

def reconstruct_complete() -> Message[Empty]:
    return Message(Message.create_header("RECONSTRUCT-COMPLETE"), Empty())

def session_token(token: str) -> Message[_SessionToken]:
    return Message(Message.create_header("SESSION-TOKEN"), _SessionToken(token=token))

def replace_document(message: Message[Any], document: Document, *,
        decompression_budget: DecompressionBudget | None = None) -> None:
    if "doc" not in message.content:
        raise ProtocolError(f"No doc in {message.msgtype}")
    document.replace_with_json(Serialized(message.content["doc"], message.buffers),
                               decompression_budget=decompression_budget)

def sync() -> Message[Empty]:
    return Message(Message.create_header("SYNC"), Empty())
