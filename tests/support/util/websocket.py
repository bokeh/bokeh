#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
from __future__ import annotations

# Standard library imports
import asyncio
from typing import Any

# External imports
from tornado.websocket import WebSocketClientConnection

# Bokeh imports
from bokeh.protocol import Protocol
from bokeh.protocol.message import Message
from bokeh.protocol.receiver import Receiver


async def receive_message(connection: WebSocketClientConnection) -> Message[Any]:
    receiver = Receiver(Protocol())
    while True:
        frame = await asyncio.wait_for(connection.read_message(), timeout=5)
        assert frame is not None
        if (message := await receiver.consume(frame)) is not None:
            return message


async def send_inline_message(connection: WebSocketClientConnection, message: Message[Any]) -> None:
    assert not message.buffers
    for frame in (message.header_json, message.metadata_json, message.content_json):
        await connection.write_message(frame)
