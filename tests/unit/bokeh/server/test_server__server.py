#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------
import asyncio
import inspect
import logging
import os
import re
import ssl
import subprocess
import sys
import tempfile
from contextlib import nullcontext
from datetime import timedelta
from pathlib import Path
from unittest import mock

import pytest
import tornado
from _util_server import (
    http_get,
    url,
    websocket_open,
    ws_url,
)
from tornado.httpclient import AsyncHTTPClient, HTTPError, HTTPRequest
from tornado.httpserver import HTTPServer
from tornado.ioloop import IOLoop

from bokeh.application import Application
from bokeh.application.handlers import Handler
from bokeh.client import pull_session
from bokeh.core.properties import List, String
from bokeh.core.types import ID
from bokeh.embed.resources import extension_dirs
from bokeh.model import Model
from bokeh.server.auth_provider import AuthModule, NullAuth
from bokeh.server.server import BaseServer, Server
from bokeh.server.tornado import BokehTornado
from bokeh.settings import settings
from bokeh.util.token import (
    check_token_signature,
    generate_jwt_token,
    get_session_id,
    get_token_payload,
)
from tests.support.plugins import managed_server_loop
from tests.support.plugins.managed_server_loop import MSL

# Module under test
import bokeh.server.server as server # isort:skip

#-----------------------------------------------------------------------------
# Setup
#-----------------------------------------------------------------------------

logging.basicConfig(level=logging.DEBUG)

async def async_value(value):
    await asyncio.sleep(0) # this ensures we actually return to the loop
    return value

class HookListModel(Model):
    hooks = List(String)

class HookTestHandler(Handler):
    def __init__(self) -> None:
        super().__init__()
        self.load_count = 0
        self.unload_count = 0
        self.session_creation_async_value = 0
        self.hooks = []
        self.periodic_remover = None

    def modify_document(self, doc):
        # checks that session created hook has run, and session destroyed has not.
        assert self.session_creation_async_value == 3
        doc.title = "Modified"
        doc.roots[0].hooks.append("modify")
        self.hooks.append("modify")

        doc.add_next_tick_callback(self.on_next_tick)
        doc.add_timeout_callback(self.on_timeout, 2)
        periodic_cb = doc.add_periodic_callback(self.on_periodic, 3)
        self.periodic_remover = lambda: doc.remove_periodic_callback(periodic_cb)

    def on_server_loaded(self, server_context):
        assert len(server_context.sessions) == 0
        self.load_count += 1
        self.hooks.append("server_loaded")

    def on_server_unloaded(self, server_context):
        self.unload_count += 1
        self.hooks.append("server_unloaded")

    # important to test that this can be async
    async def on_session_created(self, session_context):
        async def setup_document(doc):
            # session creation hook is allowed to init the document before modify_document
            from bokeh.document import DEFAULT_TITLE
            hook_list = HookListModel()
            assert doc.title == DEFAULT_TITLE
            assert len(doc.roots) == 0
            hook_list.hooks.append("session_created")
            doc.add_root(hook_list)

            self.session_creation_async_value = await async_value(1)
            self.session_creation_async_value = await async_value(2)
            self.session_creation_async_value = await async_value(3)

        await session_context.with_locked_document(setup_document)

        self.hooks.append("session_created")

    # this has to be async too
    async def on_session_destroyed(self, session_context):
        # this should be no-op'd, because the session is already destroyed
        async def shutdown_document(doc):
            doc.roots[0].hooks.append("session_destroyed")
            self.session_creation_async_value = await async_value(4)
            self.session_creation_async_value = await async_value(5)
            self.session_creation_async_value = await async_value(6)
        await session_context.with_locked_document(shutdown_document)

        self.hooks.append("session_destroyed")

    def on_next_tick(self):
        self.hooks.append("next_tick")

    def on_timeout(self):
        self.hooks.append("timeout")

    def on_periodic(self):
        self.hooks.append("periodic")
        self.periodic_remover()

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

@pytest.mark.parametrize("raise_in_context", [False, True])
@pytest.mark.free_threading
async def test_managed_server_loop_finishes_shutdown(
    monkeypatch: pytest.MonkeyPatch, raise_in_context: bool,
) -> None:
    application = Application()
    destroyed = []

    async def on_destroyed(context):
        await asyncio.sleep(0)
        destroyed.append(context)

    monkeypatch.setattr(application, "on_session_destroyed", on_destroyed)
    fixture = inspect.unwrap(managed_server_loop.ManagedServerLoop)()
    factory = await anext(fixture)
    try:
        with pytest.raises(RuntimeError, match="test body") if raise_in_context else nullcontext():
            with factory(application) as server:
                session = await server._tornado.applications['/'].create_session_if_needed("test")
                if raise_in_context:
                    raise RuntimeError("test body")
        assert not server._stop_task.done()
    finally:
        await fixture.aclose()

    assert server._stop_task.done()
    assert session.destroyed
    assert len(destroyed) == 1


@pytest.mark.free_threading
def test_server_loop_is_closed() -> None:
    fixture = inspect.unwrap(managed_server_loop.server_loop)()
    loop = next(fixture)
    fixture.close()
    assert loop.asyncio_loop.is_closed()


def test_prefix(ManagedServerLoop: MSL) -> None:
    application = Application()
    with ManagedServerLoop(application) as server:
        assert server.prefix == ""

    with ManagedServerLoop(application, prefix="foo") as server:
        assert server.prefix == "/foo"

def test_index(ManagedServerLoop: MSL) -> None:
    application = Application()
    with ManagedServerLoop(application) as server:
        assert server.index is None

    with ManagedServerLoop(application, index="foo") as server:
        assert server.index == "foo"

async def test_get_sessions(ManagedServerLoop: MSL) -> None:
    application = Application()
    with ManagedServerLoop(application) as server:
        server_sessions = server.get_sessions('/')
        assert len(server_sessions) == 0

        await http_get(server.io_loop, url(server))
        server_sessions = server.get_sessions('/')
        assert len(server_sessions) == 1

        await http_get(server.io_loop, url(server))
        server_sessions = server.get_sessions('/')
        assert len(server_sessions) == 2

        server_sessions = server.get_sessions()
        assert len(server_sessions) == 2

        with pytest.raises(ValueError):
            server.get_sessions("/foo")

    with ManagedServerLoop({"/foo": application, "/bar": application}) as server:
        await http_get(server.io_loop, url(server) + "foo")
        server_sessions = server.get_sessions('/foo')
        assert len(server_sessions) == 1
        server_sessions = server.get_sessions('/bar')
        assert len(server_sessions) == 0
        server_sessions = server.get_sessions()
        assert len(server_sessions) == 1


        await http_get(server.io_loop, url(server) + "foo")
        server_sessions = server.get_sessions('/foo')
        assert len(server_sessions) == 2
        server_sessions = server.get_sessions('/bar')
        assert len(server_sessions) == 0
        server_sessions = server.get_sessions()
        assert len(server_sessions) == 2

        await http_get(server.io_loop, url(server) + "bar")
        server_sessions = server.get_sessions('/foo')
        assert len(server_sessions) == 2
        server_sessions = server.get_sessions('/bar')
        assert len(server_sessions) == 1
        server_sessions = server.get_sessions()
        assert len(server_sessions) == 3

token_in_json = re.compile("""["']token["'] *: *["']([^"]+)["']""")
def extract_token_from_json(html):
    if not isinstance(html, str):
        import codecs
        html = codecs.decode(html, 'utf-8')
    match = token_in_json.search(html)
    return match.group(1)

def embed_url(server):
    return url(server) + "embed.json?"

def test_use_xheaders(ManagedServerLoop: MSL) -> None:
    application = Application()
    with ManagedServerLoop(application, use_xheaders=True) as server:
        assert server._http.xheaders is True

def test_ssl_args_plumbing(ManagedServerLoop: MSL) -> None:
    with mock.patch.object(ssl, 'SSLContext'):
        with ManagedServerLoop({}, ssl_certfile="foo") as server:
            assert server._http.ssl_options.load_cert_chain.call_args[0] == ()
            assert server._http.ssl_options.load_cert_chain.call_args[1] == dict(certfile='foo', keyfile=None, password=None)

    with mock.patch.object(ssl, 'SSLContext'):
        with ManagedServerLoop({}, ssl_certfile="foo", ssl_keyfile="baz") as server:
            assert server._http.ssl_options.load_cert_chain.call_args[0] == ()
            assert server._http.ssl_options.load_cert_chain.call_args[1] == dict(certfile='foo', keyfile="baz", password=None)

    with mock.patch.object(ssl, 'SSLContext'):
        with ManagedServerLoop({}, ssl_certfile="foo", ssl_keyfile="baz", ssl_password="bar") as server:
            assert server._http.ssl_options.load_cert_chain.call_args[0] == ()
            assert server._http.ssl_options.load_cert_chain.call_args[1] == dict(certfile='foo', keyfile="baz", password="bar")

def test_show_url(ManagedServerLoop: MSL) -> None:
    with ManagedServerLoop({}, prefix="foo") as server:
        with mock.patch("bokeh.util.browser.get_browser_controller") as get_browser_controller:
            server.show("/app")
        controller = get_browser_controller.return_value
        assert controller.open.call_count == 1
        assert controller.open.call_args[0][0] == f"http://localhost:{server.port}/foo/app"

def test_show_url_with_ssl(ManagedServerLoop: MSL) -> None:
    with mock.patch.object(ssl, 'SSLContext'):
        with ManagedServerLoop({}, ssl_certfile="foo") as server:
            with mock.patch("bokeh.util.browser.get_browser_controller") as get_browser_controller:
                server.show("/")
            controller = get_browser_controller.return_value
            assert controller.open.call_count == 1
            assert controller.open.call_args[0][0] == f"https://localhost:{server.port}/"

@pytest.mark.parametrize(("address", "url_host"), [
    ("::1", "[::1]"),
    ("[::1]", "[::1]"),
    ("2001:db8::1", "[2001:db8::1]"),
    ("[2001:db8::1]", "[2001:db8::1]"),
    ("192.168.1.10", "192.168.1.10"),
    ("example.com", "example.com"),
])
def test_show_url_with_address(ManagedServerLoop: MSL, address: str, url_host: str) -> None:
    with ManagedServerLoop({}) as server:
        with (
            mock.patch.object(Server, "address", new_callable=mock.PropertyMock, return_value=address),
            mock.patch("bokeh.util.browser.get_browser_controller") as get_browser_controller,
        ):
            server.show("/")
        controller = get_browser_controller.return_value
        assert controller.open.call_count == 1
        assert controller.open.call_args[0][0] == f"http://{url_host}:{server.port}/"

def test_base_server(server_loop: IOLoop) -> None:
    app = BokehTornado(Application())
    httpserver = HTTPServer(app)
    httpserver.start()

    loop = server_loop

    server = BaseServer(loop, app, httpserver)
    server.start()

    assert server.io_loop == loop
    assert server._tornado.io_loop == loop

    httpserver.stop()
    server.stop()

async def test_server_applications_callable_arg(ManagedServerLoop: MSL) -> None:
    def modify_doc(doc):
        doc.title = "Hello, world!"

    with ManagedServerLoop(modify_doc, port=0) as server:
        await http_get(server.io_loop, url(server))
        session = server.get_sessions('/')[0]
        assert session.document.title == "Hello, world!"

    with ManagedServerLoop({"/foo": modify_doc}, port=0) as server:
        await http_get(server.io_loop, url(server) + "foo")
        session = server.get_sessions('/foo')[0]
        assert session.document.title == "Hello, world!"

async def test__token_arguments(ManagedServerLoop: MSL) -> None:
    application = Application()
    with ManagedServerLoop(application) as server:
        response = await http_get(server.io_loop, url(server) + "?foo=10")
        html = response.body
        token = extract_token_from_json(html)
        payload = get_token_payload(token)
        assert 'arguments' in payload
        assert payload['arguments'] == {'foo': [b'10']}

async def test__include_headers(ManagedServerLoop: MSL) -> None:
    application = Application()
    with ManagedServerLoop(application, include_headers=['Custom']) as server:
        sessions = server.get_sessions('/')
        assert 0 == len(sessions)

        response = await http_get(server.io_loop, url(server), headers={'Custom': 'Test'})
        html = response.body
        token = extract_token_from_json(html)
        payload = get_token_payload(token)
        assert 'headers' in payload
        assert payload['headers'] == {'Custom': 'Test'}

async def test__exclude_headers(ManagedServerLoop: MSL) -> None:
    application = Application()
    with ManagedServerLoop(application, exclude_headers=['Connection', 'Host']) as server:
        sessions = server.get_sessions('/')
        assert 0 == len(sessions)

        response = await http_get(server.io_loop, url(server))
        html = response.body
        token = extract_token_from_json(html)
        payload = get_token_payload(token)
        assert 'headers' in payload
        assert payload["headers"].get("Accept-Encoding") == "gzip"

async def test__include_cookies(ManagedServerLoop: MSL) -> None:
    application = Application()
    with ManagedServerLoop(application, include_cookies=['custom']) as server:
        sessions = server.get_sessions('/')
        assert 0 == len(sessions)

        response = await http_get(server.io_loop, url(server), headers={'Cookie': 'custom = test ; custom2 = test2'})
        html = response.body
        token = extract_token_from_json(html)
        payload = get_token_payload(token)
        assert 'cookies' in payload
        assert payload['cookies'] == {'custom': 'test'}

async def test__exclude_cookies(ManagedServerLoop: MSL) -> None:
    application = Application()
    with ManagedServerLoop(application, exclude_cookies=['custom']) as server:
        sessions = server.get_sessions('/')
        assert 0 == len(sessions)

        response = await http_get(server.io_loop, url(server), headers={'Cookie': 'custom = test ; custom2 = test2'})
        html = response.body
        token = extract_token_from_json(html)
        payload = get_token_payload(token)
        assert 'cookies' in payload
        assert payload['cookies'] == {'custom2': 'test2'}

def test__from_settings_uses_envvars() -> None:
    with tempfile.NamedTemporaryFile(suffix='.py', delete=False) as f:
        auth_path = f.name
    try:
        with mock.patch('bokeh.server.server.settings') as mock_settings:
            mock_settings.auth_module.return_value = auth_path
            mock_settings.sign_sessions.return_value = True
            mock_settings.secret_key_bytes.return_value = b'0' * 32
            mock_settings.ssl_certfile.return_value = '/path/to/cert.pem'
            mock_settings.ssl_keyfile.return_value = '/path/to/key.pem'
            mock_settings.ssl_password.return_value = 'hunter2'
            mock_settings.cookie_secret.return_value = 'verysecret'
            mock_settings.xsrf_cookies.return_value = True
            mock_settings.ico_path.return_value = None
            with mock.patch.object(Server, '__init__', return_value=None) as init:
                Server.from_settings(Application())
                _, kwargs = init.call_args
    finally:
        os.unlink(auth_path)
    assert isinstance(kwargs['auth_provider'], AuthModule)
    assert kwargs['sign_sessions']
    assert kwargs['secret_key'] is not None
    assert kwargs['ssl_certfile'] == '/path/to/cert.pem'
    assert kwargs['ssl_keyfile'] == '/path/to/key.pem'
    assert kwargs['ssl_password'] == 'hunter2'
    assert kwargs['cookie_secret'] == 'verysecret'
    assert kwargs['xsrf_cookies']

def test__from_settings_kwarg_overrides_envvar() -> None:
    """Ensure that a kwarg to Server.from_settings overrides the equivalent envvar setting, if present."""
    null_auth = NullAuth()
    with mock.patch('bokeh.server.server.settings') as mock_settings:
        mock_settings.auth_module.return_value = '/some/auth.py'
        mock_settings.sign_sessions.return_value = False
        mock_settings.secret_key_bytes.return_value = None
        mock_settings.ssl_certfile.return_value = None
        mock_settings.ssl_keyfile.return_value = None
        mock_settings.ssl_password.return_value = None
        mock_settings.cookie_secret.return_value = None
        mock_settings.xsrf_cookies.return_value = False
        mock_settings.ico_path.return_value = None
        with mock.patch.object(Server, '__init__', return_value=None) as init:
            Server.from_settings(Application(), auth_provider=null_auth)
            _, kwargs = init.call_args
    assert kwargs['auth_provider'] is null_auth

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

@pytest.mark.skipif(sys.platform == "win32",
                    reason="Lifecycle hooks order different on Windows (TODO open issue)")
def test__lifecycle_hooks(ManagedServerLoop: MSL) -> None:
    application = Application()
    handler = HookTestHandler()
    application.add(handler)
    with ManagedServerLoop(application, check_unused_sessions_milliseconds=30) as server:
        client_session = pull_session(session_id=ID("test__lifecycle_hooks"),
                                      url=url(server),
                                      io_loop=server.io_loop)
        client_doc = client_session.document
        assert len(client_doc.roots) == 1

        server_session = server.get_session('/', client_session.id)
        server_doc = server_session.document
        assert len(server_doc.roots) == 1

        # save for later, since doc.roots will be emptied after the session is closed
        client_hook_list = list(client_doc.roots[0].hooks)
        server_hook_list = list(server_doc.roots[0].hooks)

        client_session.close()

        # expire the session quickly rather than after the usual timeout
        server_session.request_expiration()

        server.io_loop.call_later(0.1, lambda: server.io_loop.stop())

        server.io_loop.start()

    assert handler.hooks == [
        "server_loaded",
        "session_created",
        "modify",
        "next_tick",
        "timeout",
        "periodic",
        "session_destroyed",
        "server_unloaded",
    ]

    assert handler.load_count == 1
    assert handler.unload_count == 1

    # 3 instead of 6, because locked callbacks on destroyed sessions become no-ops
    assert handler.session_creation_async_value == 3
    assert client_doc.title == "Modified"
    assert server_doc.title == "Modified"

    # only the handler sees "session_destroyed" since the session is shut down at that point.
    assert client_hook_list == ["session_created", "modify"]
    assert server_hook_list == ["session_created", "modify"]

async def test__request_in_session_context(ManagedServerLoop: MSL) -> None:
    application = Application()
    with ManagedServerLoop(application) as server:
        response = await http_get(server.io_loop, url(server) + "?foo=10")
        html = response.body
        token = extract_token_from_json(html)
        sessionid = get_session_id(token)

        server_session = server.get_session('/', sessionid)
        server_doc = server_session.document
        session_context = server_doc.session_context
        # do we have a request
        assert session_context.request is not None

async def test__request_in_session_context_has_arguments(ManagedServerLoop: MSL) -> None:
    application = Application()
    with ManagedServerLoop(application) as server:
        response = await http_get(server.io_loop, url(server) + "?foo=10")
        html = response.body
        token = extract_token_from_json(html)
        sessionid = get_session_id(token)

        server_session = server.get_session('/', sessionid)
        server_doc = server_session.document
        session_context = server_doc.session_context
        # test if we can get the argument from the request
        assert session_context.request.arguments['foo'] == [b'10']

async def test__no_request_arguments_in_session_context(ManagedServerLoop: MSL) -> None:
    application = Application()
    with ManagedServerLoop(application) as server:
        response = await http_get(server.io_loop, url(server))
        html = response.body
        token = extract_token_from_json(html)
        sessionid = get_session_id(token)

        server_session = server.get_session('/', sessionid)
        server_doc = server_session.document
        session_context = server_doc.session_context
        # if we do not pass any arguments to the url, the request arguments
        # should be empty
        assert len(session_context.request.arguments) == 0

async def test__embed_bootstrap_is_versioned_data_only(ManagedServerLoop: MSL) -> None:
    application = Application()
    with ManagedServerLoop(application) as server:
        response = await http_get(server.io_loop, embed_url(server))
        body = response.body.decode("utf-8")
        assert '"schema": "bokeh.embed-server/v1"' in body
        assert '"token"' in body
        assert "static/js" not in body

async def test__autocreate_session_embed(ManagedServerLoop: MSL) -> None:
    application = Application()
    with ManagedServerLoop(application) as server:
        sessions = server.get_sessions('/')
        assert 0 == len(sessions)

        response = await http_get(server.io_loop, embed_url(server))
        js = response.body
        token = extract_token_from_json(js)
        sessionid = get_session_id(token)

        sessions = server.get_sessions('/')
        assert 1 == len(sessions)
        assert sessionid == sessions[0].id

async def test__embed_credentialed_cors_rejects_unlisted_origin(ManagedServerLoop: MSL) -> None:
    application = Application()
    with ManagedServerLoop(application, allow_websocket_origin=["trusted.example:80"]) as server:
        with pytest.raises(HTTPError) as error:
            await http_get(server.io_loop, embed_url(server), headers={
                "Cookie": "custom=test",
                "Origin": "http://evil.example",
            })

        assert error.value.code == 403

async def test__embed_credentialed_cors_allows_websocket_origin(ManagedServerLoop: MSL) -> None:
    application = Application()
    with ManagedServerLoop(application, allow_websocket_origin=["trusted.example:80"]) as server:
        response = await http_get(server.io_loop, embed_url(server), headers={
            "Cookie": "custom=test",
            "Origin": "http://trusted.example",
        })

        assert response.headers["Access-Control-Allow-Origin"] == "http://trusted.example"
        assert response.headers["Vary"] == "Origin"

async def test__embed_cors_allows_websocket_origin_without_cookie(ManagedServerLoop: MSL) -> None:
    application = Application()
    with ManagedServerLoop(application, allow_websocket_origin=["trusted.example:80"]) as server:
        response = await http_get(server.io_loop, embed_url(server), headers={
            "Origin": "http://trusted.example",
        })

        assert response.headers["Access-Control-Allow-Origin"] == "http://trusted.example"
        assert response.headers["Vary"] == "Origin"

async def test__embed_cors_uses_allowed_ws_origin_setting(ManagedServerLoop: MSL) -> None:
    application = Application()
    settings.allowed_ws_origin.set_value(["settings.example:80"])
    try:
        with ManagedServerLoop(application, allow_websocket_origin=["trusted.example:80"]) as server:
            response = await http_get(server.io_loop, embed_url(server), headers={
                "Origin": "http://settings.example",
            })

            assert response.headers["Access-Control-Allow-Origin"] == "http://settings.example"
            assert response.headers["Vary"] == "Origin"
    finally:
        settings.allowed_ws_origin.unset_value()

async def test__embed_cors_options_allows_websocket_origin(ManagedServerLoop: MSL) -> None:
    application = Application()
    with ManagedServerLoop(application, allow_websocket_origin=["trusted.example:80"]) as server:
        request = HTTPRequest(embed_url(server), method="OPTIONS", headers={
            "Origin": "http://trusted.example",
        })
        response = await AsyncHTTPClient().fetch(request)

        assert response.headers["Access-Control-Allow-Origin"] == "http://trusted.example"
        assert response.headers["Access-Control-Allow-Credentials"] == "true"
        assert response.headers["Vary"] == "Origin"


async def test__application_static_reserves_bokeh_and_extension_assets(
    ManagedServerLoop: MSL,
    tmp_path: Path,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    static = tmp_path / "static"
    extension = tmp_path / "extension"
    (static / "js").mkdir(parents=True)
    extension.mkdir()
    (static / "js" / "app.js").write_text("globalThis.app_static = true")
    (static / "js" / "bokeh.min.js").write_text("not Bokeh")
    (extension / "extension.js").write_text("globalThis.extension = true")
    monkeypatch.setitem(extension_dirs, "example", extension)

    class StaticPathHandler(Handler):
        def static_path(self) -> str:
            return str(static)

    application = Application(StaticPathHandler())
    with ManagedServerLoop({"/directory": application}) as server:
        app_js = await http_get(server.io_loop, url(server) + "directory/static/js/app.js")
        bokeh_js = await http_get(server.io_loop, url(server) + "directory/static/js/bokeh.min.js")
        extension_js = await http_get(
            server.io_loop, url(server) + "directory/static/extensions/example/extension.js",
        )

        assert app_js.body == b"globalThis.app_static = true"
        assert b"Bokeh Contributors" in bokeh_js.body
        assert extension_js.body == b"globalThis.extension = true"

async def test__autocreate_session_doc(ManagedServerLoop: MSL) -> None:
    application = Application()
    with ManagedServerLoop(application) as server:
        sessions = server.get_sessions('/')
        assert 0 == len(sessions)

        response = await http_get(server.io_loop, url(server))
        html = response.body
        token = extract_token_from_json(html)
        sessionid = get_session_id(token)

        sessions = server.get_sessions('/')
        assert 1 == len(sessions)
        assert sessionid == sessions[0].id

async def test__no_autocreate_session_websocket(ManagedServerLoop: MSL) -> None:
    application = Application()
    with ManagedServerLoop(application) as server:
        sessions = server.get_sessions('/')
        assert 0 == len(sessions)

        token = generate_jwt_token("")
        await websocket_open(server.io_loop, ws_url(server), subprotocols=["bokeh", token])

        sessions = server.get_sessions('/')
        assert 0 == len(sessions)

async def test__use_provided_session_embed(ManagedServerLoop: MSL) -> None:
    application = Application()
    with ManagedServerLoop(application) as server:
        sessions = server.get_sessions('/')
        assert 0 == len(sessions)

        expected = 'foo'
        response = await http_get(server.io_loop, embed_url(server) + "&bokeh-session-id=" + expected)
        js = response.body
        token = extract_token_from_json(js)
        sessionid = get_session_id(token)
        assert expected == sessionid

        sessions = server.get_sessions('/')
        assert 1 == len(sessions)
        assert expected == sessions[0].id

async def test__use_provided_session_header_embed(ManagedServerLoop: MSL) -> None:
    application = Application()
    with ManagedServerLoop(application) as server:
        sessions = server.get_sessions('/')
        assert 0 == len(sessions)

        expected = 'foo'
        response = await http_get(server.io_loop, embed_url(server), headers={'Bokeh-Session-Id': expected})
        js = response.body
        token = extract_token_from_json(js)
        sessionid = get_session_id(token)
        assert expected == sessionid

        sessions = server.get_sessions('/')
        assert 1 == len(sessions)
        assert expected == sessions[0].id

async def test__use_provided_session_embed_token(ManagedServerLoop: MSL) -> None:
    application = Application()
    with ManagedServerLoop(application) as server:
        sessions = server.get_sessions('/')
        assert 0 == len(sessions)

        expected = 'foo'
        expected_token = generate_jwt_token(expected)
        response = await http_get(server.io_loop, embed_url(server), headers={'Bokeh-Token': expected_token})
        js = response.body
        token = extract_token_from_json(js)
        assert expected_token == token
        sessionid = get_session_id(token)
        assert expected == sessionid

        sessions = server.get_sessions('/')
        assert 1 == len(sessions)
        assert expected == sessions[0].id


async def test__reject_session_token_in_embed_query(ManagedServerLoop: MSL) -> None:
    application = Application()
    with ManagedServerLoop(application) as server:
        token = generate_jwt_token('foo')

        with pytest.raises(HTTPError) as info:
            await http_get(server.io_loop, embed_url(server) + "&bokeh-token=" + token)

        assert info.value.code == 403
        assert not server.get_sessions('/')

async def test__use_provided_session_doc(ManagedServerLoop: MSL) -> None:
    application = Application()
    with ManagedServerLoop(application) as server:
        sessions = server.get_sessions('/')
        assert 0 == len(sessions)

        expected = 'foo'
        response = await http_get(server.io_loop, url(server) + "?bokeh-session-id=" + expected)
        html = response.body
        token = extract_token_from_json(html)
        sessionid = get_session_id(token)
        assert expected == sessionid

        sessions = server.get_sessions('/')
        assert 1 == len(sessions)
        assert expected == sessions[0].id

async def test__use_provided_session_websocket(ManagedServerLoop: MSL) -> None:
    application = Application()
    with ManagedServerLoop(application) as server:
        sessions = server.get_sessions('/')
        assert 0 == len(sessions)

        expected = 'foo'
        token = generate_jwt_token(expected)
        ws = await websocket_open(server.io_loop, ws_url(server), subprotocols=["bokeh", token], auto_close=False)
        msg = await ws.read_queue.get()
        assert isinstance(msg, str)
        assert 'ACK' in msg
        ws.close()

        sessions = server.get_sessions('/')
        assert 1 == len(sessions)
        assert expected == sessions[0].id

async def test__autocreate_signed_session_embed(ManagedServerLoop: MSL) -> None:
    application = Application()
    with ManagedServerLoop(application, sign_sessions=True, secret_key='foo') as server:
        sessions = server.get_sessions('/')
        assert 0 == len(sessions)

        response = await http_get(server.io_loop, embed_url(server))
        js = response.body
        token = extract_token_from_json(js)
        sessionid = get_session_id(token)

        sessions = server.get_sessions('/')
        assert 1 == len(sessions)
        assert sessionid == sessions[0].id

        assert check_token_signature(token, signed=True, secret_key='foo')

async def test__autocreate_signed_session_doc(ManagedServerLoop: MSL) -> None:
    application = Application()
    with ManagedServerLoop(application, sign_sessions=True, secret_key='foo') as server:
        sessions = server.get_sessions('/')
        assert 0 == len(sessions)

        response = await http_get(server.io_loop, url(server))
        html = response.body
        token = extract_token_from_json(html)
        sessionid = get_session_id(token)

        sessions = server.get_sessions('/')
        assert 1 == len(sessions)
        assert sessionid == sessions[0].id

        assert check_token_signature(token, signed=True, secret_key='foo')

async def test__accept_session_websocket(ManagedServerLoop: MSL) -> None:
    application = Application()
    with ManagedServerLoop(application, session_token_expiration=10) as server:
        sessions = server.get_sessions('/')
        assert 0 == len(sessions)

        response = await http_get(server.io_loop, url(server))
        html = response.body
        token = extract_token_from_json(html)

        ws = await websocket_open(server.io_loop, ws_url(server), subprotocols=["bokeh", token])
        msg = await ws.read_queue.get()
        assert isinstance(msg, str)
        assert 'ACK' in msg

@pytest.mark.parametrize(("allowed_host", "origin_host"), [
    ("[::1]", "[::1]"),
    ("[::1]:5006", "[::1]:5006"),
    ("[0:0:0:0:0:0:0:1]:5006", "[::1]:5006"),
    ("[::1]:5006", "[0:0:0:0:0:0:0:1]:5006"),
])
async def test__accept_ipv6_origin_websocket(ManagedServerLoop: MSL, allowed_host: str, origin_host: str) -> None:
    application = Application()
    with ManagedServerLoop(application, allow_websocket_origin=[allowed_host]) as server:
        token = generate_jwt_token("ipv6-session")
        ws = await websocket_open(server.io_loop, ws_url(server), origin=f"http://{origin_host}", subprotocols=["bokeh", token], auto_close=False)
        try:
            msg = await ws.read_queue.get()
            assert isinstance(msg, str)
            assert "ACK" in msg
        finally:
            ws.close()

@pytest.mark.parametrize("origin_host", ["[::2]:5006", "[::1]:5007"])
async def test__reject_ipv6_origin_websocket(ManagedServerLoop: MSL, origin_host: str) -> None:
    application = Application()
    with ManagedServerLoop(application, allow_websocket_origin=["[::1]:5006"]) as server:
        token = generate_jwt_token("ipv6-session")
        with pytest.raises(HTTPError, match="403"):
            await websocket_open(server.io_loop, ws_url(server), origin=f"http://{origin_host}", subprotocols=["bokeh", token])

async def test__reject_expired_session_websocket(ManagedServerLoop: MSL) -> None:
    application = Application()
    with ManagedServerLoop(application, session_token_expiration=1) as server:
        sessions = server.get_sessions('/')
        assert 0 == len(sessions)

        issued_at = 1_000
        with mock.patch("bokeh.util.token.calendar.timegm", return_value=issued_at):
            response = await http_get(server.io_loop, url(server))
        html = response.body
        token = extract_token_from_json(html)
        expiry = get_token_payload(token)["session_expiry"]
        assert expiry == issued_at + 1

        with mock.patch("bokeh.server.views.ws.calendar.timegm", return_value=expiry):
            ws = await websocket_open(server.io_loop, ws_url(server), subprotocols=["bokeh", token])
        assert await ws.read_queue.get() is None

async def test__reject_wrong_subprotocol_websocket(ManagedServerLoop: MSL) -> None:
    application = Application()
    with ManagedServerLoop(application) as server:
        sessions = server.get_sessions('/')
        assert 0 == len(sessions)

        response = await http_get(server.io_loop, url(server))
        html = response.body
        token = extract_token_from_json(html)

        sessions = server.get_sessions('/')
        assert 1 == len(sessions)

        ws = await websocket_open(server.io_loop, ws_url(server), subprotocols=["foo", token])
        assert await ws.read_queue.get() is None

async def test__reject_no_token_websocket(ManagedServerLoop: MSL) -> None:
    application = Application()
    with ManagedServerLoop(application) as server:
        sessions = server.get_sessions('/')
        assert 0 == len(sessions)

        await http_get(server.io_loop, url(server))

        sessions = server.get_sessions('/')
        assert 1 == len(sessions)

        ws = await websocket_open(server.io_loop, ws_url(server), subprotocols=["foo"])
        assert await ws.read_queue.get() is None

async def test__reject_unsigned_session_embed(ManagedServerLoop: MSL) -> None:
    application = Application()
    with ManagedServerLoop(application, sign_sessions=True, secret_key='bar') as server:
        sessions = server.get_sessions('/')
        assert 0 == len(sessions)

        expected = 'foo'
        with (pytest.raises(HTTPError)) as info:
            await http_get(server.io_loop, embed_url(server) + "&bokeh-session-id=" + expected)
        assert 'Invalid token or session ID' in repr(info.value)

        sessions = server.get_sessions('/')
        assert 0 == len(sessions)

async def test__reject_unsigned_token_embed(ManagedServerLoop: MSL) -> None:
    application = Application()
    with ManagedServerLoop(application, sign_sessions=True, secret_key='bar') as server:
        sessions = server.get_sessions('/')
        assert 0 == len(sessions)

        expected = 'foo'
        token = generate_jwt_token(expected)
        with (pytest.raises(HTTPError)) as info:
            await http_get(server.io_loop, embed_url(server), headers={'Bokeh-Token': token})
        assert 'Invalid token or session ID' in repr(info.value)

        sessions = server.get_sessions('/')
        assert 0 == len(sessions)

async def test__reject_unsigned_session_doc(ManagedServerLoop: MSL) -> None:
    application = Application()
    with ManagedServerLoop(application, sign_sessions=True, secret_key='bar') as server:
        sessions = server.get_sessions('/')
        assert 0 == len(sessions)

        expected = 'foo'
        with (pytest.raises(HTTPError)) as info:
            await http_get(server.io_loop, url(server) + "?bokeh-session-id=" + expected)
        assert 'Invalid token or session ID' in repr(info.value)

        sessions = server.get_sessions('/')
        assert 0 == len(sessions)

async def test__reject_unsigned_session_header_doc(ManagedServerLoop: MSL) -> None:
    application = Application()
    with ManagedServerLoop(application, sign_sessions=True, secret_key='bar') as server:
        sessions = server.get_sessions('/')
        assert 0 == len(sessions)

        expected = 'foo'
        with (pytest.raises(HTTPError)) as info:
            await http_get(server.io_loop, url(server), headers={"Bokeh-Session-Id": expected})
        assert 'Invalid token or session ID' in repr(info.value)

        sessions = server.get_sessions('/')
        assert 0 == len(sessions)

async def test__reject_unsigned_session_websocket(ManagedServerLoop: MSL) -> None:
    application = Application()
    with ManagedServerLoop(application, sign_sessions=True, secret_key='bar') as server:
        sessions = server.get_sessions('/')
        assert 0 == len(sessions)

        expected = 'foo'
        token = generate_jwt_token(expected)
        await websocket_open(server.io_loop, ws_url(server), subprotocols=["bokeh", token])

        sessions = server.get_sessions('/')
        assert 0 == len(sessions)

async def test__no_generate_session_embed(ManagedServerLoop: MSL) -> None:
    application = Application()
    with ManagedServerLoop(application, generate_session_ids=False) as server:
        sessions = server.get_sessions('/')
        assert 0 == len(sessions)

        with (pytest.raises(HTTPError)) as info:
            await http_get(server.io_loop, embed_url(server))
        assert 'No bokeh-session-id provided' in repr(info.value)

        sessions = server.get_sessions('/')
        assert 0 == len(sessions)

async def test__no_generate_session_doc(ManagedServerLoop: MSL) -> None:
    application = Application()
    with ManagedServerLoop(application, generate_session_ids=False) as server:
        sessions = server.get_sessions('/')
        assert 0 == len(sessions)

        with (pytest.raises(HTTPError)) as info:
            await http_get(server.io_loop, url(server))
        assert 'No bokeh-session-id provided' in repr(info.value)

        sessions = server.get_sessions('/')
        assert 0 == len(sessions)

@pytest.mark.skipif(sys.platform == "win32",
                    reason="multiple processes not supported on Windows")
def test__server_multiple_processes(server_loop: IOLoop) -> None:

    # Don't pass an explicit io_loop with num_procs > 1.
    with mock.patch('tornado.httpserver.HTTPServer.add_sockets'):
        with mock.patch('tornado.process.fork_processes') as tornado_fp:
            application = Application()
            instance = server.Server(application, num_procs=3, port=0)

        instance.unlisten()
        instance.stop()

        assert tornado_fp.mock_calls == [
            mock.call(3, None)
            if tornado.version_info >= (6,)
            else mock.call(3),
        ]

def test__existing_ioloop_with_multiple_processes_exception(ManagedServerLoop: MSL) -> None:
    application = Application()
    loop = IOLoop.current()
    with pytest.raises(RuntimeError):
        with ManagedServerLoop(application, io_loop=loop, num_procs=3):
            pass

async def test__actual_port_number(ManagedServerLoop: MSL) -> None:
    application = Application()
    with ManagedServerLoop(application, port=0) as server:
        port = server.port
        assert port is not None and port > 0
        await http_get(server.io_loop, url(server))

def test__ioloop_not_forcibly_stopped(server_loop: IOLoop) -> None:
    # Issue #5494
    application = Application()
    loop = server_loop
    server = Server(application, io_loop=loop, port=0)
    server.start()
    result = []

    def f():
        server.unlisten()
        server.stop()
        # If server.stop() were to stop the Tornado IO loop,
        # g() wouldn't be called and `result` would remain empty.
        loop.add_timeout(timedelta(seconds=0.01), g)

    def g():
        result.append(None)
        loop.stop()

    loop.add_callback(f)
    loop.start()
    loop.run_sync(server.wait_until_stopped)
    assert result == [None]


async def test__stop_on_running_ioloop_has_completion_barrier() -> None:
    loop = IOLoop.current()
    tornado_app = mock.Mock()
    release = asyncio.Event()

    async def stop_async() -> None:
        await release.wait()

    tornado_app.stop_async = mock.AsyncMock(side_effect=stop_async)
    http_server = mock.Mock()
    base_server = BaseServer(loop, tornado_app, http_server)

    base_server.stop()

    http_server.stop.assert_called_once_with()
    assert base_server._stop_task is not None
    assert not base_server._stop_task.done()

    release.set()
    await base_server.wait_until_stopped()
    tornado_app.stop_async.assert_awaited_once_with()

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------


@pytest.mark.skipif(sys.platform == "win32", reason="SIGTERM handling is POSIX-only")
def test_run_until_shutdown_does_not_break_sigterm_in_forked_children() -> None:
    script = """
import multiprocessing as mp
import os
import time

from bokeh.application import Application
from bokeh.application.handlers import FunctionHandler
from bokeh.server.server import Server

def worker(started):
    started.set()
    time.sleep(60)

def check_child():
    ctx = mp.get_context("fork")
    started = ctx.Event()
    process = ctx.Process(target=worker, args=(started,))
    process.start()
    started.wait(5)
    process.terminate()
    process.join(timeout=3)
    alive = process.is_alive()
    if alive:
        process.kill()
        process.join()
    os._exit(1 if alive else 0)

app = Application(FunctionHandler(lambda doc: None))
server = Server({"app": app}, port=0)
server.io_loop.call_later(0.05, check_child)
server.run_until_shutdown()
"""
    result = subprocess.run([sys.executable, "-c", script], timeout=20, capture_output=True, text=True)
    assert result.returncode == 0, f"stdout:\n{result.stdout}\nstderr:\n{result.stderr}"
