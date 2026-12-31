#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
''' Resource accounting for incoming inline compressed data. '''

from __future__ import annotations

# Standard library imports
import gzip
import threading
from dataclasses import dataclass
from time import monotonic
from typing import Callable
from weakref import WeakKeyDictionary

# Bokeh imports
from ..core.serialization import DecompressionBudget, DeserializationLimitError

DEFAULT_MAX_DECOMPRESSED_BYTES = 64*1024*1024
_SESSION_RATE = 64*1024*1024
_GLOBAL_RATE = 4*_SESSION_RATE

__all__ = (
    "DEFAULT_MAX_DECOMPRESSED_BYTES",
    "DecompressionLimiter",
    "DecompressionResourceError",
)

class DecompressionResourceError(DeserializationLimitError):
    ''' The rate or concurrent decompression allowance has been exhausted. '''

    def __init__(self) -> None:
        super().__init__("Decompression rate or capacity limit exceeded")

@dataclass
class _Bucket:
    tokens: float
    updated: float

class DecompressionLimiter:
    ''' Share decompression rate and capacity limits across server connections.

    Rate limits count estimated compressed input (at least one byte per value)
    and expanded output. Session buckets survive reconnects while the session
    exists. The shared bucket and concurrent capacity belong to this instance.
    '''

    def __init__(self, *, max_decompressed_bytes: int = DEFAULT_MAX_DECOMPRESSED_BYTES,
            _clock: Callable[[], float] | None = None) -> None:
        if not isinstance(max_decompressed_bytes, int) or max_decompressed_bytes <= 0:
            raise ValueError("max_decompressed_bytes must be a positive integer")

        self._max_decompressed_bytes = max_decompressed_bytes
        self._decompression_rate_limit = _SESSION_RATE
        self._decompression_global_rate_limit = _GLOBAL_RATE
        self._max_inflight_decompressed_bytes = 4*max_decompressed_bytes
        self._session_burst = max(2*max_decompressed_bytes, self._decompression_rate_limit)
        # One session's full burst leaves room for other sessions.
        self._global_burst = max(4*max_decompressed_bytes, self._decompression_global_rate_limit)
        self._clock = monotonic if _clock is None else _clock
        self._lock = threading.Lock()
        self._sessions: WeakKeyDictionary[object, _Bucket] = WeakKeyDictionary()
        self._global = _Bucket(self._global_burst, self._clock())
        self._inflight = 0

    def budget(self, session: object) -> _DecompressionLease:
        ''' Create a message lease using the persistent bucket for a session. '''
        with self._lock:
            bucket = self._sessions.get(session)
            if bucket is None:
                bucket = _Bucket(self._session_burst, self._clock())
                self._sessions[session] = bucket
            return _DecompressionLease(self, bucket)

    def _refill(self, session: _Bucket) -> None:
        now = self._clock()
        for bucket, rate, burst in (
            (session, self._decompression_rate_limit, self._session_burst),
            (self._global, self._decompression_global_rate_limit, self._global_burst),
        ):
            elapsed = max(0.0, now - bucket.updated)
            bucket.tokens = min(burst, bucket.tokens + elapsed*rate)
            bucket.updated = now

class _DecompressionLease(DecompressionBudget):
    def __init__(self, limiter: DecompressionLimiter, session: _Bucket) -> None:
        self._limiter = limiter
        self._session = session
        self._held = 0
        self._decompressed = 0
        self._closed = False

    def __enter__(self) -> _DecompressionLease:
        self._check_open()
        return self

    def __exit__(self, *args: object) -> None:
        self.close()

    def _check_open(self) -> None:
        if self._closed:
            raise RuntimeError("decompression budget is closed")

    def charge_input(self, size: int) -> None:
        limiter = self._limiter
        size = max(1, size)
        with limiter._lock:
            self._check_open()
            limiter._refill(self._session)
            if size > min(self._session.tokens, limiter._global.tokens):
                raise DecompressionResourceError()
            self._session.tokens -= size
            limiter._global.tokens -= size

    def read(self, stream: gzip.GzipFile, size: int) -> bytes:
        limiter = self._limiter
        remaining = limiter._max_decompressed_bytes - self._decompressed
        with limiter._lock:
            self._check_open()
            limiter._refill(self._session)
            # The extra byte distinguishes an exact fit from excess output.
            granted = int(min(size, remaining + 1, self._session.tokens, limiter._global.tokens,
                              limiter._max_inflight_decompressed_bytes - limiter._inflight))
            if granted <= 0:
                raise DecompressionResourceError()
            self._session.tokens -= granted
            limiter._global.tokens -= granted
            limiter._inflight += granted
            self._held += granted

        # read1() avoids repeated raw reads to fill the requested size.
        # Failed reads retain their rate charge and reservation.
        result: bytes | None = None
        try:
            result = stream.read1(granted)
            if len(result) > remaining:
                raise DeserializationLimitError(f"decompressed inline bytes exceed limit of {limiter._max_decompressed_bytes}")
            self._decompressed += len(result)
            return result
        finally:
            with limiter._lock:
                if result is not None:
                    unused = granted - len(result)
                    self._session.tokens = min(limiter._session_burst, self._session.tokens + unused)
                    limiter._global.tokens = min(limiter._global_burst, limiter._global.tokens + unused)
                    limiter._inflight -= unused
                    self._held -= unused

    def close(self) -> None:
        limiter = self._limiter
        with limiter._lock:
            if not self._closed:
                self._closed = True
                limiter._inflight -= self._held
                self._held = 0
