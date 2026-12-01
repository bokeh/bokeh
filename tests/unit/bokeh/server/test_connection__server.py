#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc. and contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

from __future__ import annotations

from types import SimpleNamespace
from unittest.mock import AsyncMock, Mock

import pytest

from bokeh.protocol import (
    ack,
    ok,
    pull_doc_req,
    reconstruct_complete,
    reconstruct_decline,
    sync,
)
from bokeh.protocol.exceptions import ProtocolError
from bokeh.protocol.message import Message

# Module under test
from bokeh.server.connection import ServerConnection # isort:skip


def connection() -> tuple[ServerConnection, SimpleNamespace]:
    session = SimpleNamespace(
        subscribe=Mock(),
        unsubscribe=Mock(),
        _handle_pull=AsyncMock(),
        _handle_push=AsyncMock(),
        _handle_patch=AsyncMock(),
        _handle_reconstruct=AsyncMock(),
        _handle_reconstruct_decline=AsyncMock(),
        _handle_reconstruct_complete=AsyncMock(),
        finalize_reconstruction=AsyncMock(),
        expiration_requested=False,
        reconstruction_pending=False,
        reconstruction_confirmation_pending=False,
        id="session",
    )
    transport = SimpleNamespace(send_message=AsyncMock())
    return ServerConnection(transport, session), session


def test_default_decompression_limiter_is_shared() -> None:
    first, _ = connection()
    second, _ = connection()
    assert first.decompression_limiter is second.decompression_limiter


async def test_handle_dispatches_to_session() -> None:
    conn, session = connection()
    request = pull_doc_req()
    expected = ok(request.header["msgid"])
    session._handle_pull.return_value = expected

    reply = await conn.handle(request)

    assert reply is expected
    session._handle_pull.assert_awaited_once_with(request, conn)

async def test_handle_sync_request() -> None:
    conn, _ = connection()
    request = sync()

    reply = await conn.handle(request)

    assert reply is not None
    assert reply.msgtype == "OK"
    assert reply.header["reqid"] == request.header["msgid"]


async def test_handle_rejects_unexpected_message() -> None:
    conn, _ = connection()

    with pytest.raises(ProtocolError, match="not expected on server"):
        await conn.handle(ack())

async def test_handle_dispatches_reconstruction_decline() -> None:
    conn, session = connection()
    request = reconstruct_decline()
    session.reconstruction_pending = True
    expected = ok(request.header["msgid"])
    session._handle_reconstruct_decline.return_value = expected

    reply = await conn.handle(request)

    assert reply is expected
    session._handle_reconstruct_decline.assert_awaited_once_with(request, conn)

async def test_handle_activates_session_before_sending_completion() -> None:
    conn, session = connection()
    calls: list[str] = []
    request = reconstruct_complete()
    session.reconstruction_confirmation_pending = True
    expected = ok(request.header["msgid"])
    session._handle_reconstruct_complete.return_value = expected
    session.finalize_reconstruction.side_effect = lambda _connection: calls.append("finalize")
    conn._transport.send_message.side_effect = lambda _message: calls.append("send")

    reply = await conn.handle(request)

    assert reply is None
    conn._transport.send_message.assert_awaited_once_with(expected)
    session.finalize_reconstruction.assert_awaited_once_with(conn)
    assert calls == ["finalize", "send"]

async def test_pending_reconstruction_rejects_normal_messages() -> None:
    conn, session = connection()
    session.reconstruction_pending = True

    with pytest.raises(ProtocolError, match="requires RECONSTRUCT-DOC"):
        await conn.handle(sync())

async def test_confirmation_accepts_journaled_client_patches_before_completion() -> None:
    conn, session = connection()
    session.reconstruction_confirmation_pending = True
    request = Message(Message.create_header("PATCH-DOC"), {"events": []})
    expected = ok(request.header["msgid"])
    session._handle_patch.return_value = expected

    reply = await conn.handle(request)

    assert reply is expected
    session._handle_patch.assert_awaited_once_with(request, conn)


async def test_handle_does_not_expose_exception_details() -> None:
    conn, session = connection()
    request = pull_doc_req()
    session._handle_pull.side_effect = RuntimeError("private detail")

    reply = await conn.handle(request)

    assert reply is not None
    assert reply.msgtype == "ERROR"
    assert reply.content == {
        "text": "Error handling PULL-DOC-REQ message",
        "traceback": None,
    }
