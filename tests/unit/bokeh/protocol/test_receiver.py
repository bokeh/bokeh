#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

from __future__ import annotations

import json
from unittest import mock

import pytest

from bokeh.core.serialization import Buffer
from bokeh.core.types import ID
from bokeh.protocol import ack
from bokeh.protocol.exceptions import MessageSizeError, ProtocolError, ValidationError

from bokeh.protocol import receiver # isort:skip


def envelope(*, buffers: list[str] | None = None, msgtype: str = "PATCH-DOC") -> str:
    return json.dumps({
        "header": {"msgtype": msgtype, "msgid": "10"},
        "content": {"bar": 10},
        "buffers": buffers or [],
    })

def test_creation() -> None:
    receiver.Receiver()

def test_validation_success() -> None:
    msg = ack()

    complete = receiver.Receiver().consume(msg.envelope_json)

    assert complete is not None
    assert complete.msgtype == msg.msgtype
    assert complete.header == msg.header
    assert complete.content == msg.content

def test_validation_success_with_one_buffer() -> None:
    r = receiver.Receiver()

    assert r.consume(envelope(buffers=["buffer"])) is None
    complete = r.consume(b"payload")

    assert complete is not None
    assert complete.msgtype == "PATCH-DOC"
    assert complete.header == {"msgtype": "PATCH-DOC", "msgid": "10"}
    assert complete.content == {"bar": 10}
    assert complete.buffers == [Buffer(ID("buffer"), b"payload")]

def test_multiple_validation_success_with_multiple_buffers() -> None:
    r = receiver.Receiver()

    for count in range(10):
        buffer_ids = [f"buffer-{index}" for index in range(count)]
        complete = r.consume(envelope(buffers=buffer_ids))
        for index in range(count):
            complete = r.consume(f"payload-{index}".encode())

        assert complete is not None
        assert complete.buffers == [
            Buffer(ID(buffer_id), f"payload-{index}".encode())
            for index, buffer_id in enumerate(buffer_ids)
        ]

def test_binary_envelope_raises_error() -> None:
    with pytest.raises(ValidationError):
        receiver.Receiver().consume(b"envelope")

def test_text_payload_raises_error_and_resets() -> None:
    r = receiver.Receiver()
    r.consume(envelope(buffers=["buffer"]))

    with pytest.raises(ValidationError):
        r.consume("payload")

    assert r.consume(ack().envelope_json) is not None

def test_reconstruction_message_enforces_aggregate_byte_limit() -> None:
    encoded = envelope(buffers=["one", "two"], msgtype="RECONSTRUCT-DOC")
    limit = len(encoded.encode("utf-8")) + len(b"first") + len(b"second")
    r = receiver.Receiver(max_reconstruction_bytes=limit)

    assert r.consume(encoded) is None
    assert r.consume(b"first") is None
    assert r.consume(b"second") is not None

    r = receiver.Receiver(max_reconstruction_bytes=limit - 1)
    assert r.consume(encoded) is None
    assert r.consume(b"first") is None
    with pytest.raises(MessageSizeError, match="byte limit"):
        r.consume(b"second")

    assert r.consume(ack().envelope_json) is not None

def test_reconstruction_message_enforces_envelope_byte_limit() -> None:
    encoded = envelope(msgtype="RECONSTRUCT-DOC")

    with pytest.raises(MessageSizeError, match="byte limit"):
        receiver.Receiver(max_reconstruction_bytes=len(encoded.encode("utf-8")) - 1).consume(encoded)

def test_expected_reconstruction_rejects_oversized_envelope_before_decoding() -> None:
    r = receiver.Receiver(max_reconstruction_bytes=1, expect_reconstruction=True)

    with mock.patch.object(receiver.Message, "decode") as decode:
        with pytest.raises(MessageSizeError, match="byte limit"):
            r.consume("oversized")

    decode.assert_not_called()

@pytest.mark.parametrize("payload", [b"", b"data"])
def test_expected_reconstruction_limit_ends_after_first_message(payload: bytes) -> None:
    snapshot = envelope(msgtype="RECONSTRUCT-DOC", buffers=["one"] if payload else [])
    limit = len(snapshot.encode("utf-8")) + len(payload)
    r = receiver.Receiver(max_reconstruction_bytes=limit, expect_reconstruction=True)

    complete = r.consume(snapshot)
    if payload:
        assert complete is None
        complete = r.consume(payload)
    assert complete is not None

    assert r.consume(envelope(buffers=["large"])) is None
    assert r.consume(b"x" * (limit + 1)) is not None

def test_size_limit_does_not_apply_to_other_messages() -> None:
    encoded = envelope(buffers=["buffer"])
    r = receiver.Receiver(max_reconstruction_bytes=1)

    assert r.consume(encoded) is None
    assert r.consume(b"payload") is not None

def test_reconstruction_message_times_out_during_buffer_assembly() -> None:
    r = receiver.Receiver(reconstruction_timeout_seconds=1)

    with mock.patch("bokeh.protocol.receiver.monotonic", side_effect=[10.0, 11.0]):
        assert r.consume(envelope(buffers=["buffer"], msgtype="RECONSTRUCT-DOC")) is None
        with pytest.raises(ProtocolError, match="timed out"):
            r.consume(b"payload")

    assert r.consume(ack().envelope_json) is not None

@pytest.mark.parametrize("invalid", [
    "not json",
    "[]",
    "{}",
    '{"header": {}, "content": {}, "buffers": []}',
    '{"header": {"msgtype": "NOPE", "msgid": "10"}, "content": {}, "buffers": []}',
    '{"header": {"msgtype": "ACK", "msgid": ""}, "content": {}, "buffers": []}',
    '{"header": {"msgtype": "ACK", "msgid": "10", "num_buffers": 1}, "content": {}, "buffers": []}',
    '{"header": {"msgtype": "ACK", "msgid": "10"}, "content": [], "buffers": []}',
    '{"header": {"msgtype": "ACK", "msgid": "10"}, "content": {}, "buffers": "one"}',
    '{"header": {"msgtype": "ACK", "msgid": "10"}, "content": {}, "buffers": [""]}',
    '{"header": {"msgtype": "ACK", "msgid": "10"}, "content": {}, "buffers": ["x", "x"]}',
])
def test_invalid_envelope_resets_receiver(invalid: str) -> None:
    r = receiver.Receiver()

    with pytest.raises(ProtocolError):
        r.consume(invalid)

    assert r.consume(ack().envelope_json) is not None
