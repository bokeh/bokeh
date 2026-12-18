#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
"""Shared static-route definitions for Bokeh server frontends."""

from __future__ import annotations

import logging
import re
from functools import lru_cache
from hashlib import file_digest
from os import stat_result
from pathlib import Path

from ..settings import settings

log = logging.getLogger(__name__)

BOKEH_JS_BUNDLE_NAMES = (
    "bokeh",
    "bokeh-api",
    "bokeh-embed-bootstrap",
    "bokeh-gl",
    "bokeh-mathjax",
    "bokeh-tables",
    "bokeh-widgets",
)

BOKEH_JS_ROUTE_PATTERN = (
    rf"js/(?:{'|'.join(re.escape(name) for name in BOKEH_JS_BUNDLE_NAMES)})"
    r"(?:\.esm)?(?:\.min)?\.js"
)


def is_bokeh_js_path(relative: str) -> bool:
    """Return whether a relative static path names a shipped BokehJS bundle."""
    return re.fullmatch(BOKEH_JS_ROUTE_PATTERN, relative) is not None


def static_file_info(path: Path) -> tuple[stat_result, str]:
    info = path.stat()
    return info, _content_version(path, info.st_mtime_ns, info.st_size)


@lru_cache(maxsize=256)
def _content_version(path: Path, mtime_ns: int, size: int) -> str:
    # Match Tornado's SHA-512 version without importing Tornado in the ASGI server.
    del mtime_ns, size
    with path.open("rb") as stream:
        return file_digest(stream, "sha512").hexdigest()


def append_version(path: str) -> str:
    if settings.dev:
        return path
    try:
        _, version = static_file_info(settings.bokehjs_path() / path)
    except OSError as error:
        log.error("Could not version BokehJS asset %s: %s", path, error)
        return path
    return f"{path}?v={version}"


__all__ = ("BOKEH_JS_ROUTE_PATTERN", "append_version", "is_bokeh_js_path", "static_file_info")
