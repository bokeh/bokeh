#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------
import asyncio
import gc
import gzip
import weakref
from contextvars import ContextVar
from io import BytesIO
from threading import Event, get_ident
from typing import cast
from unittest import mock

import numpy as np
import pytest

from bokeh.core.properties import Int
from bokeh.document import Document
from bokeh.document.origin import Setter
from bokeh.io import curdoc
from bokeh.model import Model
from bokeh.models import ColumnDataSource
from bokeh.protocol import (
    apply_patch,
    patch_doc,
    pull_doc_req,
    reconstruct_complete,
    reconstruct_decline,
    reconstruct_doc,
    replace_document,
)
from bokeh.protocol.message import Message
from bokeh.server.connection import ServerConnection
from bokeh.server.executor import _ServerExecutor
from bokeh.server.limits import DecompressionLimiter, DecompressionResourceError

# Module under test
import bokeh.server.session as bss # isort:skip

#-----------------------------------------------------------------------------
# Setup
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

class SomeModelInTestServerSession(Model):
    value = Int(default=0)
    derived = Int(default=0)

class TrackingConstructor:

    def __init__(self, constructor, started: Event | None = None, release: Event | None = None) -> None:
        self.constructor = constructor
        self.started = started
        self.release = release
        self.thread_ids: list[int] = []
        self.current_documents: list[Document] = []

    def __call__(self, *args, **kwargs):
        self.thread_ids.append(get_ident())
        self.current_documents.append(curdoc())
        if self.started is not None:
            self.started.set()
        if self.release is not None:
            assert self.release.wait(timeout=2)
        return self.constructor(*args, **kwargs)

class RecordingSocket:

    def __init__(self, block_first: bool = False) -> None:
        self.messages = []
        self.thread_ids: list[int] = []
        self.started = asyncio.Event()
        self.release = asyncio.Event()
        if not block_first:
            self.release.set()

    async def send_message(self, message) -> None:
        self.thread_ids.append(get_ident())
        self.started.set()
        await self.release.wait()
        self.messages.append(message)

def make_connection(document: Document, executor: _ServerExecutor) -> tuple[bss.ServerSession, RecordingSocket, ServerConnection]:
    session = bss.ServerSession("some-id", document, executor=executor)
    socket = RecordingSocket()
    connection = ServerConnection(socket, session)
    return session, socket, connection

def test_creation() -> None:
    d = Document()
    s = bss.ServerSession('some-id', d, 'ioloop')
    assert s.id == 'some-id'
    assert s.document == d
    assert s.destroyed is False
    assert s.expiration_requested is False
    assert s.expiration_blocked == 0

@pytest.mark.parametrize("message_type", ["PATCH-DOC", "PUSH-DOC"])
async def test_decompression_capacity_remains_reserved_until_cancelled_worker_finishes(message_type, monkeypatch) -> None:
    limiter = DecompressionLimiter(max_decompressed_bytes=16)
    limiter._max_inflight_decompressed_bytes = 8
    session = bss.ServerSession("first", Document())
    connection = ServerConnection(RecordingSocket(), session, decompression_limiter=limiter)
    other_session = bss.ServerSession("second", Document())
    started = Event()
    release = Event()

    def apply(message, document, *, decompression_budget, setter=None):
        with gzip.GzipFile(fileobj=BytesIO(gzip.compress(b"abcdefgh"))) as stream:
            assert decompression_budget.read(stream, 8) == b"abcdefgh"
        started.set()
        assert release.wait(timeout=5)

    monkeypatch.setattr(bss, "apply_patch_with_origin" if message_type == "PATCH-DOC" else "replace_document", apply)
    message = Message(Message.create_header(message_type), {})
    task = asyncio.create_task(connection.handle(message))
    try:
        async with asyncio.timeout(2):
            while not started.is_set():
                await asyncio.sleep(0)
        task.cancel()
        await asyncio.sleep(0)
        assert not task.done()
        with limiter.budget(other_session) as budget:
            with gzip.GzipFile(fileobj=BytesIO(gzip.compress(b"x"))) as stream:
                with pytest.raises(DecompressionResourceError):
                    budget.read(stream, 1)
    finally:
        release.set()
        with pytest.raises(asyncio.CancelledError):
            await task

    with limiter.budget(other_session) as budget:
        with gzip.GzipFile(fileobj=BytesIO(gzip.compress(b"x"))) as stream:
            assert budget.read(stream, 1) == b"x"

def test_failed_decompression_clears_payloads_before_releasing_capacity() -> None:
    limiter = DecompressionLimiter(max_decompressed_bytes=8)
    session = bss.ServerSession("first", Document())
    connection = ServerConnection(RecordingSocket(), session, decompression_limiter=limiter)
    payload_ref = None

    def apply(message, document, *, decompression_budget):
        nonlocal payload_ref
        with gzip.GzipFile(fileobj=BytesIO(gzip.compress(b"abcdefgh"))) as stream:
            payload = np.frombuffer(decompression_budget.read(stream, 8), dtype="uint8")
        payload_ref = weakref.ref(payload)
        raise ValueError("invalid content after a decoded array")

    was_enabled = gc.isenabled()
    gc.disable()
    try:
        with pytest.raises(ValueError):
            session._apply_document_message(apply, Message(Message.create_header("PATCH-DOC"), {}), connection)
        assert payload_ref is not None and payload_ref() is None
        assert limiter._inflight == 0
    finally:
        if was_enabled:
            gc.enable()

def test_reconstruction_starts_without_session_callbacks() -> None:
    document = Document()
    document.add_periodic_callback(lambda: None, 100)

    session = bss.ServerSession("some-id", document, "ioloop", reconstruction_pending=True)

    assert session.reconstruction_pending
    assert not session._session_callbacks_started

def test_subscribe() -> None:
    d = Document()
    s = bss.ServerSession('some-id', d, 'ioloop')
    assert s.connection_count == 0
    s.subscribe('connection1')
    assert s.connection_count == 1
    s.subscribe('connection2')
    assert s.connection_count == 2
    s.unsubscribe('connection1')
    assert s.connection_count == 1
    s.unsubscribe('connection2')
    assert s.connection_count == 0

def test_destroy_calls() -> None:
    d = Document()
    s = bss.ServerSession('some-id', d, 'ioloop')
    with mock.patch('bokeh.document.modules.DocumentModuleManager.destroy') as docdm:
        with mock.patch('bokeh.document.Document.remove_on_change') as docroc:
            s.destroy()
            assert s.destroyed
            docroc.assert_called_with(s)
        docdm.assert_called_once()

async def test_patch_serialization_runs_off_loop_and_freezes_buffers() -> None:
    main_thread = get_ident()
    executor = _ServerExecutor(max_workers=1)
    document = Document()
    source = ColumnDataSource(data={"a": np.array([0.0])})
    document.add_root(source)
    document.to_json()
    constructor = TrackingConstructor(bss.patch_doc)
    session, socket, _ = make_connection(document, executor)
    array = np.array([1.0, 2.0])

    try:
        with mock.patch.object(bss, "patch_doc", constructor):
            await session.with_document_locked(lambda: setattr(source, "data", {"a": array}))
        [message] = socket.messages
        [buffer] = message.buffers
        expected = buffer.data

        assert constructor.thread_ids and constructor.thread_ids[0] != main_thread
        assert constructor.current_documents == [document]
        assert socket.thread_ids == [main_thread]
        assert isinstance(expected, bytes)
        assert message.envelope_json == message._envelope_json

        array[0] = 10.0
        assert buffer.data == expected
    finally:
        executor.shutdown()

async def test_patch_cancellation_waits_for_serialization_and_write() -> None:
    executor = _ServerExecutor(max_workers=1)
    started = Event()
    release = Event()
    document = Document()
    root = SomeModelInTestServerSession()
    document.add_root(root)
    document.to_json()
    constructor = TrackingConstructor(bss.patch_doc, started, release)
    session, socket, _ = make_connection(document, executor)

    with mock.patch.object(bss, "patch_doc", constructor):
        task = asyncio.create_task(session.with_document_locked(lambda: setattr(root, "value", 1)))
        try:
            async with asyncio.timeout(1):
                while not started.is_set():
                    await asyncio.sleep(0)

            task.cancel()
            await asyncio.sleep(0)
            assert not task.done()
            assert not socket.messages
        finally:
            release.set()

        with pytest.raises(asyncio.CancelledError):
            await task
        assert len(socket.messages) == 1

    executor.shutdown()

async def test_patch_cancellation_waits_for_application() -> None:
    from bokeh.document.events import ModelChangedEvent
    from bokeh.protocol import patch_doc

    executor = _ServerExecutor(max_workers=1)
    started = Event()
    release = Event()
    context = ContextVar("patch_context", default=None)
    document = Document()
    root = SomeModelInTestServerSession()
    document.add_root(root)
    document.to_json()
    session, origin, connection = make_connection(document, executor)
    peer = RecordingSocket()
    ServerConnection(peer, session)
    apply_patch = bss.apply_patch_with_origin
    observed_context = []

    def apply(*args, **kwargs) -> None:
        observed_context.append(context.get())
        started.set()
        assert release.wait(timeout=2)
        apply_patch(*args, **kwargs)

    token = context.set("request")
    try:
        with mock.patch.object(bss, "apply_patch_with_origin", apply):
            task = asyncio.create_task(connection.handle(patch_doc([ModelChangedEvent(document, root, "value", 1)])))
            async with asyncio.timeout(1):
                while not started.is_set():
                    await asyncio.sleep(0)

            task.cancel()
            await asyncio.sleep(0)
            assert not task.done()
            assert root.value == 0
            later = asyncio.create_task(session.with_document_locked(lambda: root.value))
            await asyncio.sleep(0)
            assert not later.done()
            release.set()

            with pytest.raises(asyncio.CancelledError):
                await task
            assert await later == 1
            assert observed_context == ["request"]
            assert origin.messages == []
            assert len(peer.messages) == 1
    finally:
        release.set()
        context.reset(token)
        executor.shutdown()

async def test_patch_application_does_not_use_response_executor() -> None:
    from bokeh.document.events import ModelChangedEvent
    from bokeh.protocol import patch_doc

    executor = _ServerExecutor(max_workers=1)
    started = Event()
    release = Event()
    document = Document()
    root = SomeModelInTestServerSession()
    document.add_root(root)
    document.to_json()
    _, _, connection = make_connection(document, executor)

    def block() -> None:
        started.set()
        assert release.wait(timeout=5)

    busy = asyncio.create_task(executor.run(block))
    try:
        async with asyncio.timeout(1):
            while not started.is_set():
                await asyncio.sleep(0)
            await connection.handle(patch_doc([ModelChangedEvent(document, root, "value", 1)]))
        assert root.value == 1
    finally:
        release.set()
        await busy
        executor.shutdown()

async def test_patch_messages_preserve_event_order() -> None:
    executor = _ServerExecutor(max_workers=1)
    document = Document()
    root = SomeModelInTestServerSession()
    document.add_root(root)
    document.to_json()
    constructor = TrackingConstructor(bss.patch_doc)
    session, socket, _ = make_connection(document, executor)

    def update() -> None:
        root.value = 1
        root.value = 2

    try:
        with mock.patch.object(bss, "patch_doc", constructor):
            await session.with_document_locked(update)
        assert [
            message.content["events"][0]["new"]
            for message in socket.messages
        ] == [1, 2]
    finally:
        executor.shutdown()

async def test_pull_reply_precedes_later_patch_and_is_cancellation_safe() -> None:
    executor = _ServerExecutor(max_workers=1)
    document = Document()
    root = SomeModelInTestServerSession()
    document.add_root(root)
    constructor = TrackingConstructor(bss.pull_doc_reply)
    session = bss.ServerSession("some-id", document, executor=executor)
    socket = RecordingSocket(block_first=True)
    connection = ServerConnection(socket, session)
    request = pull_doc_req()

    with mock.patch.object(bss, "pull_doc_reply", constructor):
        pull = asyncio.create_task(connection.handle(request))
        try:
            await asyncio.wait_for(socket.started.wait(), timeout=1)
            pull.cancel()
            patch = asyncio.create_task(session.with_document_locked(lambda: setattr(root, "value", 1)))
            await asyncio.sleep(0)

            assert not pull.done()
            assert not patch.done()

            socket.release.set()
            with pytest.raises(asyncio.CancelledError):
                await pull
            await patch

            assert [message.msgtype for message in socket.messages] == ["PULL-DOC-REPLY", "PATCH-DOC"]
            assert all(thread_id == get_ident() for thread_id in socket.thread_ids)
            assert constructor.thread_ids and constructor.thread_ids[0] != get_ident()
            assert constructor.current_documents == [document]
        finally:
            executor.shutdown()

async def test_reconstruction_state_machine_preserves_server_models() -> None:
    executor = _ServerExecutor(max_workers=1)

    def make_document(value: int) -> Document:
        from bokeh.util.serialization import session_model_ids
        with session_model_ids("some-id"):
            document = Document()
            document.add_root(SomeModelInTestServerSession(value=value))
            return document

    client = make_document(10)
    server = make_document(1)
    server_root = server.roots[0]
    session = bss.ServerSession("some-id", server, executor=executor, reconstruction_pending=True)
    socket = RecordingSocket()
    connection = ServerConnection(socket, session, subscribe_session=False)

    try:
        assert session.claim_reconstruction(connection)
        reply = await connection.handle(reconstruct_doc(client))
        assert reply is not None and reply.msgtype == "OK"
        assert session.reconstruction_confirmation_pending
        assert server.roots[0] is server_root
        assert cast(SomeModelInTestServerSession, server_root).value == 10
        assert session.connection_count == 0

        assert await connection.handle(reconstruct_complete()) is None
        assert [message.msgtype for message in socket.messages] == ["OK"]
        assert not session.reconstruction_in_progress
        assert session._session_callbacks_started
        assert session.connection_count == 1
    finally:
        executor.shutdown()

async def test_reconstruction_applies_journaled_patch_before_confirmation() -> None:
    def make_document(value: int) -> Document:
        from bokeh.util.serialization import session_model_ids
        with session_model_ids("some-id"):
            document = Document()
            document.add_root(SomeModelInTestServerSession(value=value))
            return document

    client = make_document(10)
    snapshot = reconstruct_doc(client)
    events = []
    client.on_change(events.append)
    cast(SomeModelInTestServerSession, client.roots[0]).value = 11
    patch = patch_doc(events)
    server = make_document(1)
    session = bss.ServerSession("some-id", server, reconstruction_pending=True)
    observed_on_activation: list[int] = []
    start_callbacks = session._start_session_callbacks
    def observe_and_start_callbacks() -> None:
        observed_on_activation.append(cast(SomeModelInTestServerSession, server.roots[0]).value)
        start_callbacks()
    session._start_session_callbacks = observe_and_start_callbacks
    connection = ServerConnection(RecordingSocket(), session, subscribe_session=False)
    assert session.claim_reconstruction(connection)

    snapshot_reply = await connection.handle(snapshot)
    patch_reply = await connection.handle(patch)
    assert snapshot_reply is not None and snapshot_reply.msgtype == "OK"
    assert patch_reply is not None and patch_reply.msgtype == "OK"
    assert cast(SomeModelInTestServerSession, server.roots[0]).value == 11
    assert await connection.handle(reconstruct_complete()) is None
    assert observed_on_activation == [11]

async def test_reconstruction_returns_callback_derived_changes_during_journal_replay() -> None:
    def make_document(value: int) -> Document:
        from bokeh.util.serialization import session_model_ids
        with session_model_ids("some-id"):
            document = Document()
            document.add_root(SomeModelInTestServerSession(value=value))
            return document

    client = make_document(10)
    server = make_document(1)
    session = bss.ServerSession("some-id", server, reconstruction_pending=True)
    socket = RecordingSocket()
    connection = ServerConnection(socket, session, subscribe_session=False)
    assert session.claim_reconstruction(connection)
    assert (await connection.handle(reconstruct_doc(client))) is not None
    await connection.handle(pull_doc_req())
    replace_document(socket.messages[-1], client)
    server_root = cast(SomeModelInTestServerSession, server.roots[0])
    server_root.on_change("value", lambda _attr, _old, new: setattr(server_root, "derived", new * 2))

    events = []
    client.on_change(events.append)
    cast(SomeModelInTestServerSession, client.roots[0]).value = 11
    reply = await connection.handle(patch_doc(events))

    assert reply is not None and reply.msgtype == "OK"
    derived_patch = socket.messages[-1]
    assert derived_patch.msgtype == "PATCH-DOC"
    apply_patch(derived_patch, client)
    assert cast(SomeModelInTestServerSession, client.roots[0]).derived == 22
    assert server_root.derived == 22
    assert await connection.handle(reconstruct_complete()) is None

async def test_reconstruction_decline_activates_fresh_document_after_confirmation() -> None:
    document = Document()
    session = bss.ServerSession("some-id", document, reconstruction_pending=True)
    socket = RecordingSocket()
    connection = ServerConnection(socket, session, subscribe_session=False)
    assert session.claim_reconstruction(connection)

    reply = await connection.handle(reconstruct_decline())
    assert reply is not None and reply.msgtype == "OK"
    assert session.reconstruction_confirmation_pending
    assert await connection.handle(reconstruct_complete()) is None
    assert session.connection_count == 1

async def test_reconstruction_completion_cancels_timeout_before_reply_write() -> None:
    session = bss.ServerSession(
        "some-id",
        Document(),
        reconstruction_pending=True,
        reconstruction_timeout_seconds=0.05,
    )
    socket = RecordingSocket(block_first=True)
    connection = ServerConnection(socket, session, subscribe_session=False)
    assert session.claim_reconstruction(connection)
    assert (await connection.handle(reconstruct_decline())) is not None

    completion = asyncio.create_task(connection.handle(reconstruct_complete()))
    await asyncio.wait_for(socket.started.wait(), 1)
    await asyncio.sleep(0.06)

    assert not session.expiration_requested
    assert not session.reconstruction_in_progress
    socket.release.set()
    assert await completion is None

def test_reconstruction_claim_is_released_on_disconnect() -> None:
    session = bss.ServerSession("some-id", Document(), reconstruction_pending=True)
    first = ServerConnection(RecordingSocket(), session, subscribe_session=False)
    second = ServerConnection(RecordingSocket(), session, subscribe_session=False)

    assert session.claim_reconstruction(first)
    assert session.expiration_blocked
    assert not session.claim_reconstruction(second)
    first.detach_session()
    assert not session.expiration_blocked
    assert session.claim_reconstruction(second)

def test_reconstruction_signature_is_available_when_snapshot_limit_is_lower_than_server_graph() -> None:
    document = Document()
    document.add_root(SomeModelInTestServerSession())
    document.add_root(SomeModelInTestServerSession())
    session = bss.ServerSession(
        "some-id",
        document,
        reconstruction_pending=True,
        reconstruction_max_models=1,
    )

    assert len(session.reconstruction_signature) == 64

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------


@pytest.mark.parametrize("attr", ["indices", "line_indices", "multiline_indices"])
@pytest.mark.parametrize("hold", [False, True])
async def test_held_selection_container_mutations_reach_clients(attr: str, hold: bool) -> None:
    from bokeh.models import Selection

    multiline = attr == "multiline_indices"
    initial = {7: [1]} if multiline else [1]
    selection = Selection(**{attr: initial})
    held = getattr(selection, attr)
    document = Document()
    document.add_root(selection)
    clients = [Document.from_json(document.to_json()) for _ in range(2)]
    executor = _ServerExecutor(max_workers=1)
    session, origin, _ = make_connection(document, executor)
    peer = RecordingSocket()
    ServerConnection(peer, session)
    changes = []

    def snapshot(value):
        return {key: list(indices) for key, indices in value.items()} if multiline else list(value)

    def callback(attr, old, new):
        assert getattr(selection, attr) is held
        changes.append((snapshot(old), snapshot(new)))

    selection.on_change(attr, callback)
    first = {7: [1, 5]} if multiline else [1, 5]
    second = {2: [9], 7: [1, 5]} if multiline else [1, 5, 7]
    try:
        for step, expected in enumerate([first, second]):
            if hold:
                await session.with_document_locked(document.hold)

            def mutate():
                if multiline:
                    if step == 0:
                        held[7] = [5, 1, 5]
                    else:
                        held[2] = [9, 9]
                else:
                    held.append(5 if step == 0 else 7)

            await session.with_document_locked(mutate)
            if hold:
                assert len(changes) == len(origin.messages) == len(peer.messages) == step
                await session.with_document_locked(document.unhold)
            assert getattr(selection, attr) is held
            assert snapshot(held) == expected
            for socket, client in zip([origin, peer], clients):
                assert len(socket.messages) == step + 1
                message = socket.messages[-1]
                assert len(message.buffers) == 1
                client.apply_json_patch(message.payload)
                assert snapshot(getattr(client.roots[0], attr)) == expected
        assert changes == [(initial, first), (first, second)]

        def unchanged_mutation():
            if multiline:
                held[7] = [5, 1, 5]
            else:
                held.append(7)

        await session.with_document_locked(unchanged_mutation)
        assert len(changes) == len(origin.messages) == len(peer.messages) == 2
    finally:
        executor.shutdown()


@pytest.mark.parametrize("attr", ["indices", "line_indices", "multiline_indices"])
@pytest.mark.parametrize("hold", [False, True])
async def test_selection_patch_callbacks_forwarding_and_setter_suppression(attr: str, hold: bool) -> None:
    from bokeh.core.serialization import Deserializer, Serialized
    from bokeh.document.events import ModelChangedEvent
    from bokeh.models import Selection
    from bokeh.protocol import patch_doc, pull_doc_reply

    def value(indices):
        return {7: indices, 42: []} if attr == "multiline_indices" else indices

    selection = Selection()
    document = Document()
    document.add_root(selection)
    executor = _ServerExecutor(max_workers=1)
    session, origin, connection = make_connection(document, executor)
    peer = RecordingSocket()
    ServerConnection(peer, session)
    changes = []
    selection.on_change(attr, lambda attr, old, new: changes.append((old, new)))
    expected = value(list(range(300)))
    incoming = patch_doc([ModelChangedEvent(document, selection, attr, expected)])
    try:
        if hold:
            await session.with_document_locked(document.hold)
        reply = await connection.handle(incoming)
        assert reply.msgtype == "OK"
        if hold:
            assert changes == []
            assert peer.messages == []
            await session.with_document_locked(document.unhold)
        assert len(changes) == 1
        actual = getattr(selection, attr)
        assert actual == expected
        assert isinstance(actual[7] if attr == "multiline_indices" else actual, list)
        # A hold released after the request retains the originating connection.
        assert origin.messages == []
        assert len(peer.messages) == 1
        message = peer.messages[0]
        assert len(message.buffers) == 1
        event = Deserializer([selection]).deserialize(message.payload)["events"][0]
        assert event["new"] == expected
        # Replaying the same set does not notify or forward another patch.
        await connection.handle(incoming)
        assert len(changes) == len(peer.messages) == 1
        origin.messages.clear()
        # A callback's server-side update must reach both clients.
        def callback(attr, old, new):
            selection.image_indices = [dict(index=0, i=1, j=2, flat_index=3)]
        selection.on_change(attr, callback)
        await connection.handle(patch_doc([ModelChangedEvent(document, selection, attr, value([1, 9]))]))
        assert len(changes) == 2
        assert [m.content["events"][0]["attr"] for m in origin.messages] == ["image_indices"]
        assert [m.content["events"][0]["attr"] for m in peer.messages[1:]] == ["image_indices", attr]
        # Full pull replies also restore ordinary public values.
        reply = pull_doc_reply("request", document)
        restored = Document.from_json(Serialized(reply.content["doc"], reply.buffers))
        assert getattr(restored.roots[0], attr) == value([1, 9])
    finally:
        executor.shutdown()


@pytest.mark.parametrize("kind", ["stream", "patch"])
async def test_source_change_origin_survives_hold(kind: str) -> None:
    from bokeh.document.events import ColumnsPatchedEvent, ColumnsStreamedEvent
    from bokeh.protocol import patch_doc

    source = ColumnDataSource(data=dict(x=[1]))
    document = Document()
    document.add_root(source)
    executor = _ServerExecutor(max_workers=1)
    session, origin, connection = make_connection(document, executor)
    peer = RecordingSocket()
    ServerConnection(peer, session)
    event = (ColumnsStreamedEvent(document, source, "data", dict(x=[2])) if kind == "stream" else
             ColumnsPatchedEvent(document, source, "data", dict(x=[(0, 2)])))
    try:
        await session.with_document_locked(document.hold)
        await connection.handle(patch_doc([event]))
        await session.with_document_locked(document.unhold)
        assert origin.messages == []
        assert len(peer.messages) == 1
        assert source.data["x"] == ([1, 2] if kind == "stream" else [2])
    finally:
        executor.shutdown()


async def test_held_changes_from_different_connections_reach_both_clients() -> None:
    from bokeh.document.events import ModelChangedEvent
    from bokeh.protocol import patch_doc

    model = SomeModelInTestServerSession()
    document = Document()
    document.add_root(model)
    executor = _ServerExecutor(max_workers=1)
    session, first, first_connection = make_connection(document, executor)
    second = RecordingSocket()
    second_connection = ServerConnection(second, session)
    try:
        await session.with_document_locked(document.hold)
        await first_connection.handle(patch_doc([ModelChangedEvent(document, model, "value", 1)]))
        await second_connection.handle(patch_doc([ModelChangedEvent(document, model, "value", 2)]))
        await session.with_document_locked(document.unhold)
        assert [message.content["events"][0]["new"] for message in first.messages] == [2]
        assert [message.content["events"][0]["new"] for message in second.messages] == [2]
    finally:
        executor.shutdown()


async def test_held_titles_from_different_connections_reach_both_clients() -> None:
    from bokeh.document.events import TitleChangedEvent
    from bokeh.protocol import patch_doc

    document = Document()
    executor = _ServerExecutor(max_workers=1)
    session, first, first_connection = make_connection(document, executor)
    second = RecordingSocket()
    second_connection = ServerConnection(second, session)
    try:
        await session.with_document_locked(document.hold)
        await first_connection.handle(patch_doc([TitleChangedEvent(document, "first")]))
        await second_connection.handle(patch_doc([TitleChangedEvent(document, "second")]))
        await session.with_document_locked(document.unhold)
        assert document.title == "second"
        assert [message.content["events"][0]["title"] for message in first.messages] == ["second"]
        assert [message.content["events"][0]["title"] for message in second.messages] == ["second"]
    finally:
        executor.shutdown()


async def test_held_changes_from_same_connection_combine() -> None:
    from bokeh.document.events import ModelChangedEvent
    from bokeh.protocol import patch_doc

    model = SomeModelInTestServerSession()
    document = Document()
    document.add_root(model)
    executor = _ServerExecutor(max_workers=1)
    session, origin, connection = make_connection(document, executor)
    peer = RecordingSocket()
    ServerConnection(peer, session)
    try:
        await session.with_document_locked(document.hold)
        await connection.handle(patch_doc([ModelChangedEvent(document, model, "value", 1)]))
        await connection.handle(patch_doc([ModelChangedEvent(document, model, "value", 2)]))
        await session.with_document_locked(document.unhold)
        assert origin.messages == []
        assert [message.content["events"][0]["new"] for message in peer.messages] == [2]
    finally:
        executor.shutdown()


def test_patch_origin_equality() -> None:
    document = Document()
    executor = _ServerExecutor(max_workers=1)
    session, _, connection = make_connection(document, executor)
    other_connection = ServerConnection(RecordingSocket(), session)
    try:
        assert Setter(session, connection) == Setter(session, connection)
        assert Setter(session, connection) != Setter(session, other_connection)
        bare = Setter()
        assert bare == bare
        assert Setter() != Setter()
        assert bare != Setter(session, connection)
    finally:
        executor.shutdown()
