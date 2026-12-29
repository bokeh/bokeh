#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
"""Default server options, which can be imported without importing the server."""

from __future__ import annotations

DEFAULT_CHECK_UNUSED_MS = 17_000
DEFAULT_MAX_DECOMPRESSED_BYTES = 64*1024*1024
DEFAULT_STATS_LOG_FREQ_MS = 15_000
DEFAULT_UNUSED_LIFETIME_MS = 15_000
DEFAULT_SESSION_TOKEN_EXPIRATION = 300
DEFAULT_WEBSOCKET_MAX_MESSAGE_SIZE_BYTES = 20*1024*1024

__all__ = (
    "DEFAULT_CHECK_UNUSED_MS",
    "DEFAULT_MAX_DECOMPRESSED_BYTES",
    "DEFAULT_SESSION_TOKEN_EXPIRATION",
    "DEFAULT_STATS_LOG_FREQ_MS",
    "DEFAULT_UNUSED_LIFETIME_MS",
    "DEFAULT_WEBSOCKET_MAX_MESSAGE_SIZE_BYTES",
)
