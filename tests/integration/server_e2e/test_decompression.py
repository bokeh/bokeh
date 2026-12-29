#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
from __future__ import annotations

# Standard library imports
import asyncio
import os
from typing import Any

# External imports
import pytest
from tornado.httpclient import HTTPRequest
from tornado.websocket import websocket_connect

uvicorn = pytest.importorskip("uvicorn")

# External imports
from tests.support.util.websocket import receive_message, send_inline_message

# Bokeh imports
from bokeh.core.serialization import Serializer
from bokeh.core.types import ID
from bokeh.models import Div
from bokeh.protocol.message import Message
from bokeh.protocol.messages.patch_doc import patch_doc
from bokeh.server.asgi import BokehASGI
from bokeh.util.token import generate_jwt_token

pytestmark = pytest.mark.skipif(os.environ.get("BOKEH_SERVER_E2E") != "1", reason="requires the server E2E job")


async def test_live_asgi_websocket_limits_inline_decompression(unused_tcp_port: int) -> None:
    root = Div(text="original")
    changes: list[str] = []
    root.on_change("text", lambda attr, old, new: changes.append(new))
    app = BokehASGI(lambda doc: doc.add_root(root), max_decompressed_bytes=64*1024)

    def patch(length: int, text: str) -> Message[Any]:
        return patch_doc(patch_doc.create_header(), {}, {"events": [
            {"kind": "ModelChanged", "model": {"id": root.id}, "attr": "text", "new": text},
            {"kind": "ModelChanged", "model": {"id": root.id}, "attr": "tags",
             "new": Serializer(deferred=False).encode([b"x"*length])},
        ]})

    server = uvicorn.Server(uvicorn.Config(app, host="127.0.0.1", port=unused_tcp_port,
                                           lifespan="off", log_level="warning"))
    running = asyncio.create_task(server.serve())
    connection = None
    try:
        async with asyncio.timeout(5):
            while not server.started:
                assert not running.done()
                await asyncio.sleep(0.01)
        origin = f"http://127.0.0.1:{unused_tcp_port}"
        token = generate_jwt_token(ID("session"), expiration=300)
        connection = await websocket_connect(HTTPRequest(
            f"ws://127.0.0.1:{unused_tcp_port}/ws",
            headers={"Origin": origin, "Sec-WebSocket-Protocol": f"bokeh, {token}"},
        ))

        assert (await receive_message(connection)).msgtype == "ACK"
        rejected = patch(1024*1024, "rejected")
        assert len(rejected.content_json) < 8192
        await send_inline_message(connection, rejected)
        error = await receive_message(connection)
        assert error.msgtype == "ERROR" and error.header["reqid"] == rejected.header["msgid"]
        assert error.content["text"] == "Maximum decompressed byte limit exceeded"
        assert root.text == "original" and root.tags == [] and changes == []

        accepted = patch(8, "accepted")
        await send_inline_message(connection, accepted)
        ok = await receive_message(connection)
        assert ok.msgtype == "OK" and ok.header["reqid"] == accepted.header["msgid"]
        assert root.text == "accepted" and root.tags == [b"x"*8] and changes == ["accepted"]
    finally:
        if connection is not None:
            connection.close()
        server.should_exit = True
        await asyncio.wait_for(running, timeout=5)
        await app.core.stop()
