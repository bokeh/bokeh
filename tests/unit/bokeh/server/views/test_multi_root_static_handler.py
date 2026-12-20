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
from pathlib import Path
from typing import Any

# External imports
from tornado.httputil import (
    HTTPConnection,
    HTTPHeaders,
    HTTPServerRequest,
    RequestStartLine,
)

# Bokeh imports
from bokeh.application import Application
from bokeh.util.paths import server_path
from tests.support.plugins.managed_server_loop import MSL

# Module under test
import bokeh.server.views.multi_root_static_handler as bsvm # isort:skip

#-----------------------------------------------------------------------------
# Setup
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

@pytest.mark.parametrize("path", ["js/bokeh.min.js", r"js\bokeh.min.js"])
def test_windows_separators(path: str, tmp_path: Path, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(bsvm.os, "sep", "\\")
    absolute = bsvm.MultiRootStaticHandler.get_absolute_path({"js": tmp_path}, path)
    assert Path(absolute) == tmp_path / "bokeh.min.js"


def test_multi_root_static_handler(ManagedServerLoop: MSL) -> None:
    application = Application()

    static_path = server_path() / "static"
    js_path = static_path / "js"
    lib_path = static_path / "lib"

    assert isinstance(js_path, Path)
    assert isinstance(lib_path, Path)

    url_patterns = [
        (r"/custom/static/(.*)", bsvm.MultiRootStaticHandler, dict(root=dict(js=js_path, lib=lib_path))),
    ]

    class MyHTTPConnection(HTTPConnection):
        def set_close_callback(*args: Any, **kwargs: Any) -> Any:
            pass

    with ManagedServerLoop(application, extra_patterns=url_patterns) as server:
        start = RequestStartLine("GET", "/custom/static/js/bokeh.min.js", "HTTP/1.1")
        headers = HTTPHeaders({"Host": "localhost"})
        request = HTTPServerRequest(start_line=start, headers=headers, connection=MyHTTPConnection())
        dispatcher = server._tornado.find_handler(request)

        cls = dispatcher.handler_class
        assert issubclass(cls, bsvm.MultiRootStaticHandler)

        handler = cls(dispatcher.application, dispatcher.request, **dispatcher.handler_kwargs)
        handler.path = handler.parse_url_path(str(Path("js") / "bokeh.min.js"))
        absolute_path = handler.get_absolute_path(handler.root, handler.path)
        absolute_path = handler.validate_absolute_path(handler.root, absolute_path)

        assert absolute_path is not None
        assert (static_path / "js" / "bokeh.min.js").samefile(absolute_path)

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
