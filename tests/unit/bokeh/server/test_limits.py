#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
from __future__ import annotations

# Standard library imports
import gzip
from io import BytesIO
from unittest.mock import Mock, patch

# External imports
import pytest

# Bokeh imports
from bokeh.core.serialization import (
    Buffer,
    BytesRep,
    DeserializationLimitError,
    Deserializer,
    Serializer,
)
from bokeh.server.limits import DecompressionLimiter, DecompressionResourceError


class Session:
    pass


class Clock:
    now = 0.0

    def __call__(self) -> float:
        return self.now


def test_actual_output_limit_is_aggregate_and_checked_before_unbounded_inflate() -> None:
    limiter = DecompressionLimiter(max_decompressed_bytes=8)
    session = Session()
    encoder = Serializer(deferred=False)
    read1 = gzip.GzipFile.read1
    sizes: list[int] = []

    def bounded_read(stream: gzip.GzipFile, size: int) -> bytes:
        sizes.append(size)
        return read1(stream, size)

    with patch("bokeh.core.serialization.gzip.decompress", side_effect=AssertionError("unbounded inflate")), \
            patch.object(gzip.GzipFile, "read1", bounded_read):
        buffer = Buffer(id="binary", data=b"binary")
        with limiter.budget(session) as budget:
            decoder = Deserializer(decompression_budget=budget)
            assert decoder.decode(BytesRep(type="bytes", data=buffer.ref), [buffer]) is buffer.data
            assert decoder.decode(encoder.encode([b"abcd", b"efgh"])) == [b"abcd", b"efgh"]
        with limiter.budget(session) as budget, pytest.raises(DeserializationLimitError):
            Deserializer(decompression_budget=budget).decode(encoder.encode([b"abcd", b"e"*65536]))
        with limiter.budget(session) as budget:
            assert Deserializer(decompression_budget=budget).decode(encoder.encode(b"abcdefgh")) == b"abcdefgh"

    assert sizes and max(sizes) <= 9


def test_malformed_base64_is_charged_before_decode(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr("bokeh.server.limits._SESSION_RATE", 4)
    limiter = DecompressionLimiter(max_decompressed_bytes=8)
    with limiter.budget(Session()) as budget, \
            patch("bokeh.core.serialization.base64.b64decode", side_effect=AssertionError("decoded first")), \
            pytest.raises(DecompressionResourceError):
        Deserializer(decompression_budget=budget).decode(BytesRep(type="bytes", data="!"*64))


@pytest.mark.parametrize("scope", ["session", "global"])
def test_rate_limit_survives_new_message_leases_and_refills(scope: str, monkeypatch: pytest.MonkeyPatch) -> None:
    clock = Clock()
    monkeypatch.setattr("bokeh.server.limits._SESSION_RATE", 4 if scope == "session" else 1024)
    monkeypatch.setattr("bokeh.server.limits._GLOBAL_RATE", 4 if scope == "global" else 1024)
    limiter = DecompressionLimiter(max_decompressed_bytes=8, _clock=clock)
    session = Session()
    with limiter.budget(session) as budget:
        budget.charge_input(limiter._session_burst if scope == "session" else limiter._global_burst)
    with limiter.budget(session if scope == "session" else Session()) as budget:
        with pytest.raises(DecompressionResourceError):
            budget.charge_input(1)
        clock.now += 0.25
        budget.charge_input(1)
    if scope == "session":
        with limiter.budget(Session()) as budget:
            budget.charge_input(1)


@pytest.mark.parametrize("limit_mib", [64, 128])
def test_global_burst_leaves_room_for_another_session(limit_mib: int) -> None:
    limit = limit_mib*1024*1024
    limiter = DecompressionLimiter(max_decompressed_bytes=limit, _clock=Clock())
    first, second = Session(), Session()
    with limiter.budget(first) as budget:
        budget.charge_input(2*limit)
    with limiter.budget(second) as budget:
        budget.charge_input(5*1024*1024)


def test_capacity_is_reserved_before_decode_and_released_after_message() -> None:
    limiter = DecompressionLimiter(max_decompressed_bytes=8)
    limiter._max_inflight_decompressed_bytes = 8
    first, second = Session(), Session()
    with limiter.budget(first) as active, limiter.budget(second) as other:
        with gzip.GzipFile(fileobj=BytesIO(gzip.compress(b"abcdefgh"))) as stream:
            assert active.read(stream, 8) == b"abcdefgh"
        blocked = Mock(spec=gzip.GzipFile)
        with pytest.raises(DecompressionResourceError):
            other.read(blocked, 1)
        blocked.read1.assert_not_called()
    assert limiter._inflight == 0
