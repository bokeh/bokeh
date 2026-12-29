#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations # isort:skip

import pytest ; pytest

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------

# Standard library imports
import logging
from collections.abc import Callable
from types import SimpleNamespace
from typing import Any, Generator
from unittest import mock

# External imports
from tornado.httpclient import HTTPClientError, HTTPRequest
from tornado.httpserver import HTTPServer
from tornado.ioloop import IOLoop
from tornado.websocket import WebSocketClosedError, websocket_connect

# Bokeh imports
from bokeh.application import Application
from bokeh.application.handlers.function import FunctionHandler
from bokeh.core.serialization import Serializer
from bokeh.core.types import ID
from bokeh.models import Div
from bokeh.protocol.exceptions import ProtocolError
from bokeh.protocol.message import Message
from bokeh.protocol.messages.patch_doc import patch_doc
from tests.support.util.websocket import receive_message, send_inline_message
from bokeh.server.tornado import BokehTornado
from bokeh.server.views.auth_request_handler import AuthRequestHandler
from bokeh.util.logconfig import basicConfig
from bokeh.util.token import generate_jwt_token, generate_session_id

# Module under test
from bokeh.server.views.ws import WSHandler # isort:skip

#-----------------------------------------------------------------------------
# Setup
#-----------------------------------------------------------------------------

# needed for caplog tests to function
basicConfig()

pytestmark = [
    pytest.mark.filterwarnings("ignore:pytest-asyncio detected an unclosed event loop:DeprecationWarning"),
    pytest.mark.filterwarnings("ignore:clear_current is deprecated:DeprecationWarning"),
]

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

async def test_send_message_raises(caplog: pytest.LogCaptureFixture) -> None:
    class ExcMessage:
        def send(self, handler):
            raise WebSocketClosedError()
    # TODO: assert len(caplog.records) == 0
    with caplog.at_level(logging.WARN):
        # fake self not great but much easier than setting up a real view
        ret = await WSHandler.send_message("self", ExcMessage())
        assert ret is None
        # TODO: assert len(caplog.records) == 1
        # TODO: assert caplog.text.endswith("Failed sending message as connection was closed\n")
        # XXX: caplog collects stray messages from previously unawaited async function calls,
        # resulting in varying number of messages, depending on the tests run and their order
        assert len([msg for msg in caplog.messages if "Failed sending message as connection was closed" in msg]) == 1


def test_uses_auth_request_handler() -> None:
    assert issubclass(WSHandler, AuthRequestHandler)


GOOD_ORIGIN_CASES = (
    pytest.param(["*"],                "http://example.com",      id="global wildcard"),
    pytest.param(["example.*"],        "http://example.com",      id="partial wildcard"),
    pytest.param(["example.com:*"],    "http://example.com",      id="port wildcard"),
    pytest.param(["*:81"],             "http://example.com:81",   id="host wildcard"),
    pytest.param(["example.com:80"],   "http://example.com",      id="implicit port 80"),
    pytest.param(["example.com:8080"], "http://example.com:8080", id="explicit port"),
    pytest.param(["example.com"],      "http://example.com",      id="exact match"),
)


@pytest.mark.parametrize(("allowed_origins", "request_origin"), GOOD_ORIGIN_CASES)
async def test_ws_handler_accepts_allowed_origins(
    websocket_url_factory: Callable[[list[str]], str],
    allowed_origins: list[str],
    request_origin: str,
) -> None:
    ws_url = websocket_url_factory(allowed_origins)
    request = build_ws_request(ws_url, request_origin)
    connection = await websocket_connect(request)
    connection.close()


BAD_ORIGIN_CASES = (
    pytest.param(["example.com"],    "http://example.com.bad.com", id="subdomain rejection"),
    pytest.param(["example.com"],    "http://foo.com",             id="exact host mismatch"),
    pytest.param(["example.com:80"], "http://foo.com:80",          id="exact host mismatch with port"),
    pytest.param(["example.com.*"],  "http://example.com",         id="pattern mismatch"),
    pytest.param(["example.com:80"], "http://example.com:8080",    id="port mismatch with exact host"),
    pytest.param(["*:81"],           "http://example.com:8080",    id="port mismatch with wildcard host"),
)


@pytest.mark.parametrize(("allowed_origins", "request_origin"), BAD_ORIGIN_CASES)
async def test_ws_handler_rejects_disallowed_origins(
    websocket_url_factory: Callable[[list[str]], str],
    allowed_origins: list[str],
    request_origin: str,
    caplog: pytest.LogCaptureFixture,
) -> None:
    ws_url = websocket_url_factory(allowed_origins)
    request = build_ws_request(ws_url, request_origin)

    with caplog.at_level(logging.ERROR):
        with pytest.raises(HTTPClientError) as e:
            await websocket_connect(request)

    assert e.value.code == 403
    assert f"Refusing websocket connection from Origin {request_origin!r}" in caplog.text
    assert f"currently we allow origins {set(allowed_origins)!r}" in caplog.text


def test_open_rejects_invalid_signed_token_before_payload() -> None:
    handler = object.__new__(WSHandler)
    handler._token = generate_jwt_token("bad-session", signed=True, secret_key="bar", extra_payload=dict(foo="bar"))
    handler.application = SimpleNamespace(
        sign_sessions=True,
        secret_key="foo",
        io_loop=SimpleNamespace(add_callback=mock.Mock()),
    )
    handler.close = mock.Mock()

    with (
        mock.patch.object(WSHandler, "selected_subprotocol", new_callable=mock.PropertyMock, return_value="bokeh"),
        mock.patch("bokeh.server.views.ws.get_token_payload") as get_token_payload,
        pytest.raises(ProtocolError, match="Invalid token signature"),
    ):
        WSHandler.open.__wrapped__(handler)

    handler.close.assert_called_once()
    get_token_payload.assert_not_called()


@pytest.mark.parametrize("lengths", [(17,), (9, 8)], ids=["single", "aggregate"])
async def test_websocket_rejects_expanded_patch_and_recovers(unused_tcp_port: int, lengths: tuple[int, ...]) -> None:
    root = Div(text="original")
    app = BokehTornado(Application(FunctionHandler(lambda doc: doc.add_root(root))),
                       max_decompressed_bytes=16, extra_websocket_origins=[f"localhost:{unused_tcp_port}"])
    app.initialize(IOLoop.current())
    server = HTTPServer(app)
    server.listen(unused_tcp_port, address="localhost")
    connection = None

    def request(lengths: tuple[int, ...], text: str) -> Message[Any]:
        events = [
            {"kind": "ModelChanged", "model": {"id": root.id}, "attr": "text", "new": text},
            {"kind": "ModelChanged", "model": {"id": root.id}, "attr": "tags",
             "new": Serializer(deferred=False).encode([b"x"*n for n in lengths])},
        ]
        return patch_doc(patch_doc.create_header(), {}, {"events": events})

    try:
        connection = await websocket_connect(build_ws_request(
            f"ws://localhost:{unused_tcp_port}/ws", f"http://localhost:{unused_tcp_port}"))

        assert (await receive_message(connection)).msgtype == "ACK"
        rejected = request(lengths, "rejected")
        await send_inline_message(connection, rejected)
        error = await receive_message(connection)
        assert error.msgtype == "ERROR"
        assert error.header["reqid"] == rejected.header["msgid"]
        assert error.content["text"] == "Maximum decompressed byte limit exceeded"
        assert root.text == "original" and root.tags == []

        accepted = request((16,), "accepted")
        await send_inline_message(connection, accepted)
        ok = await receive_message(connection)
        assert ok.msgtype == "OK" and ok.header["reqid"] == accepted.header["msgid"]
        assert root.text == "accepted" and root.tags == [b"x"*16]
    finally:
        if connection is not None:
            connection.close()
        server.stop()
        await server.close_all_connections()
        await app.stop_async()


async def test_websocket_repeated_inline_data_is_limited_after_reconnect(
    monkeypatch: pytest.MonkeyPatch, unused_tcp_port: int,
) -> None:
    monkeypatch.setattr("bokeh.server.limits.monotonic", lambda: 0.0)
    payload = Serializer(deferred=False).encode([b"x"*8])
    charge = 3*len(payload[0]["data"])//4 + 8
    monkeypatch.setattr("bokeh.server.limits._SESSION_RATE", 2*charge + 1)
    app = BokehTornado(Application(FunctionHandler(lambda doc: doc.add_root(Div()))),
                       max_decompressed_bytes=16,
                       extra_websocket_origins=[f"localhost:{unused_tcp_port}"])
    app.initialize(IOLoop.current())
    server = HTTPServer(app)
    server.listen(unused_tcp_port, address="localhost")
    session_id = generate_session_id()
    url = f"ws://localhost:{unused_tcp_port}/ws"
    origin = f"http://localhost:{unused_tcp_port}"

    async def exchange(count: int) -> list[str]:
        connection = await websocket_connect(build_ws_request(url, origin, session_id=session_id))

        try:
            assert (await receive_message(connection)).msgtype == "ACK"
            [root] = app.get_session("/", session_id).document.roots
            request = patch_doc(patch_doc.create_header(), {}, {"events": [
                {"kind": "ModelChanged", "model": {"id": root.id}, "attr": "tags", "new": payload},
            ]})
            results = []
            for _ in range(count):
                await send_inline_message(connection, request)
                response = await receive_message(connection)
                results.append(response.msgtype)
                if response.msgtype == "ERROR":
                    assert response.content["text"] == "Decompression rate or capacity limit exceeded"
            return results
        finally:
            connection.close()

    try:
        assert (await exchange(3)) == ["OK", "OK", "ERROR"]
        assert (await exchange(1)) == ["ERROR"]
    finally:
        server.stop()
        await server.close_all_connections()
        await app.stop_async()

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

@pytest.fixture
def websocket_url_factory(unused_tcp_port_factory) -> Generator[Callable[[list[str]], str], None, None]:
    servers: list[HTTPServer] = []

    def start(allowed_origins: list[str]) -> str:
        port = unused_tcp_port_factory()
        app = Application
        tornado_app = BokehTornado({"/": app}, extra_websocket_origins=allowed_origins)
        server = HTTPServer(tornado_app)
        server.listen(port, address="localhost")
        servers.append(server)
        return f"ws://localhost:{port}/ws"

    yield start

    for server in servers:
        server.stop()

def build_ws_request(url: str, origin: str, *, session_id: ID | None = None) -> HTTPRequest:
    if session_id is None:
        session_id = generate_session_id()
    token = generate_jwt_token(session_id)
    return HTTPRequest(
        url=url,
        headers={
            "Origin": origin,
            "Sec-WebSocket-Protocol": f"bokeh, {token}",
        },
    )

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------


#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
