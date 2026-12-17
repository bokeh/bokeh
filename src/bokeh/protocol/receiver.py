#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
'''Assemble a JSON envelope and its ordered binary payloads into a message.'''

from __future__ import annotations

from time import monotonic
from typing import Any, Callable

from ..core.serialization import Buffer
from ..core.types import ID
from .exceptions import MessageSizeError, ProtocolError, ValidationError
from .message import Header, Message

__all__ = (
    'Receiver',
)

type Fragment = str | bytes

class Receiver:
    '''Receive one message envelope followed by its declared binary payloads.

    The receiver checks the reconstruction deadline when fragments arrive.
    The transport must time out a stalled read if no more fragments arrive.
    '''

    _current_consumer: Callable[[Fragment], Message[Any] | None]
    _header: Header | None
    _content: dict[str, Any] | None
    _buffer_ids: list[ID]
    _buffers: list[Buffer]
    _reconstruction_bytes: int
    _reconstruction_deadline: float | None

    def __init__(self, *, max_reconstruction_bytes: int | None = None,
            reconstruction_timeout_seconds: float | None = None,
            expect_reconstruction: bool = False) -> None:
        self._max_reconstruction_bytes = max_reconstruction_bytes
        self._reconstruction_timeout_seconds = reconstruction_timeout_seconds
        self._expect_reconstruction = expect_reconstruction
        self._reset()

    def _reset(self) -> None:
        self._current_consumer = self._ENVELOPE
        self._header = None
        self._content = None
        self._buffer_ids = []
        self._buffers = []
        self._reconstruction_bytes = 0
        self._reconstruction_deadline = None

    def consume(self, fragment: Fragment) -> Message[Any] | None:
        '''Consume an envelope or binary payload and return a completed message.'''
        try:
            return self._current_consumer(fragment)
        except ProtocolError:
            self._reset()
            raise

    def _ENVELOPE(self, fragment: Fragment) -> Message[Any] | None:
        envelope = self._assume_text(fragment)
        if self._expect_reconstruction:
            self._measure_reconstruction_envelope(envelope)
        header, content, buffer_ids = Message.decode(envelope)
        reconstruct_doc = header["msgtype"] == "RECONSTRUCT-DOC"
        if reconstruct_doc:
            if not self._expect_reconstruction:
                self._measure_reconstruction_envelope(envelope)
            if self._reconstruction_timeout_seconds is not None:
                self._reconstruction_deadline = monotonic() + self._reconstruction_timeout_seconds
        if not buffer_ids:
            message = Message(header, content)
            if self._expect_reconstruction:
                self._expect_reconstruction = False
            self._reset()
            return message

        self._header = header
        self._content = content
        self._buffer_ids = buffer_ids
        self._current_consumer = self._BUFFER_PAYLOAD
        return None

    def _BUFFER_PAYLOAD(self, fragment: Fragment) -> Message[Any] | None:
        payload = self._assume_binary(fragment)
        if self._reconstruction_deadline is not None and monotonic() >= self._reconstruction_deadline:
            raise ProtocolError("Session reconstruction message timed out")
        if self._reconstruction_bytes:
            self._reconstruction_bytes += len(payload)
            self._check_reconstruction_size()
        buffer_id = self._buffer_ids[len(self._buffers)]
        self._buffers.append(Buffer(buffer_id, payload))

        if len(self._buffers) != len(self._buffer_ids):
            return None

        if self._header is None or self._content is None:
            raise ValidationError("buffer payload received without a message envelope")
        message = Message(self._header, self._content, self._buffers)
        if self._expect_reconstruction:
            self._expect_reconstruction = False
        self._reset()
        return message

    def _assume_text(self, fragment: Fragment) -> str:
        if not isinstance(fragment, str):
            raise ValidationError(f"expected text fragment but received binary fragment for {self._current_consumer.__name__}")
        return fragment

    def _check_reconstruction_size(self) -> None:
        if self._max_reconstruction_bytes is not None and self._reconstruction_bytes > self._max_reconstruction_bytes:
            raise MessageSizeError(
                f"Session reconstruction message exceeds the {self._max_reconstruction_bytes} byte limit",
            )

    def _measure_reconstruction_envelope(self, envelope: str) -> None:
        if self._max_reconstruction_bytes is not None and len(envelope) > self._max_reconstruction_bytes:
            raise MessageSizeError(
                f"Session reconstruction message exceeds the {self._max_reconstruction_bytes} byte limit",
            )
        self._reconstruction_bytes = len(envelope.encode("utf-8"))
        self._check_reconstruction_size()

    def _assume_binary(self, fragment: Fragment) -> bytes:
        if not isinstance(fragment, bytes):
            raise ValidationError(f"expected binary fragment but received text fragment for {self._current_consumer.__name__}")
        return fragment
