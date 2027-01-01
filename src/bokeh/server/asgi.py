#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc. and contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
''' A framework-neutral ASGI frontend for Bokeh server applications. '''

from __future__ import annotations

import asyncio
import binascii
import calendar
import datetime as dt
import html
import json
import logging
import mimetypes
import random
import re
import zlib
from dataclasses import replace
from email.utils import format_datetime, parsedate_to_datetime
from functools import cache
from http.cookies import SimpleCookie
from pathlib import Path
from typing import TYPE_CHECKING, Any
from urllib.parse import parse_qs, urlparse

from .. import __version__
from ..core.types import ID
from ..embed._util import server_page_for_session
from ..embed.resources import (
    ResourceRequirements,
    extension_dirs,
    resolve_server_extensions,
    server_extension_model_types,
    server_extension_resources,
)
from ..protocol import ack, session_token as session_token_message
from ..protocol.exceptions import MessageSizeError, ProtocolError
from ..protocol.message import Message
from ..protocol.receiver import Receiver
from ..settings import settings
from ..util.token import (
    TokenDecodeError,
    check_session_id_signature,
    check_token_signature,
    generate_jwt_token,
    get_session_id,
    get_token_payload,
)
from ._static import is_bokeh_js_path, static_file_info
from .auth import AuthPolicy
from .core import BokehServerCore, SessionError
from .request import Cookie, Headers, ServerRequest
from .util import check_allowlist, create_hosts_allowlist

if TYPE_CHECKING:
    from collections.abc import Awaitable, Callable, Mapping

    from ..application import Application
    from ..application.handlers.function import ModifyDoc
    from ..core.types import PathLike
    from ..document import Document
    from .connection import ServerConnection
    from .contexts import ApplicationContext
    from .session import ServerSession

    type Scope = dict[str, Any]
    type Event = dict[str, Any]
    type Receive = Callable[[], Awaitable[Event]]
    type Send = Callable[[Event], Awaitable[None]]

log = logging.getLogger(__name__)

__all__ = ("BokehASGI",)

_STATIC_MAX_AGE = 86400 * 365 * 10


def _not_modified(request: ServerRequest, etag: str, modified: dt.datetime) -> bool:
    if tags := request.headers.get("If-None-Match"):
        return tags.strip() == "*" or etag in re.findall(r'"[^"]*"', tags)

    if since := request.headers.get("If-Modified-Since"):
        try:
            date = parsedate_to_datetime(since)
        except (ValueError, OverflowError):
            return False
        if date.tzinfo is None:
            date = date.replace(tzinfo=dt.UTC)
        return modified <= date
    return False


class _ASGIWebSocketTransport:
    def __init__(self, send: Send, *, supports_close_reason: bool) -> None:
        self._send = send
        self._supports_close_reason = supports_close_reason
        self._write_lock = asyncio.Lock()
        self.closed = False

    async def send_message(self, message: Message[Any]) -> None:
        '''Send a protocol message over the ASGI WebSocket.

        Args:
            message: The Bokeh protocol message to send.
        '''
        try:
            async with self._write_lock:
                if not self.closed:
                    for fragment, binary in message.fragments():
                        if binary:
                            data = fragment if isinstance(fragment, bytes) else fragment.encode("utf-8")
                            await self._send({"type": "websocket.send", "bytes": data})
                        else:
                            text = fragment.decode("utf-8") if isinstance(fragment, bytes) else fragment
                            await self._send({"type": "websocket.send", "text": text})
        except OSError:
            # ASGI servers raise OSError when the peer has disconnected.
            # The corresponding websocket.disconnect event may still be
            # waiting for the application to receive it.
            self.closed = True

    async def close(self, code: int = 1000, reason: str = "") -> None:
        '''Close the ASGI WebSocket connection.

        Args:
            code: The WebSocket close code.
            reason: An optional human-readable close reason.
        '''
        async with self._write_lock:
            if not self.closed:
                self.closed = True
                event: Event = {"type": "websocket.close", "code": code}
                if self._supports_close_reason:
                    event["reason"] = reason
                try:
                    await self._send(event)
                except OSError:
                    log.debug("Could not send websocket close after peer disconnected", exc_info=True)


class BokehASGI:
    ''' Host one or more Bokeh applications using the standard ASGI protocol.

    This class does not depend on an ASGI framework or server. It can be
    served directly by Uvicorn or Hypercorn, or mounted in another ASGI app.
    Applications may be supplied as :class:`~bokeh.application.application.Application`
    objects, document-modifying callables, or paths to Bokeh application
    scripts or directories. Script and directory applications are executed
    once for every new session. Supply an :class:`~bokeh.server.auth.AuthPolicy`
    to authenticate dynamic HTTP and websocket requests without depending on
    an ASGI framework. WebSocket keepalive is configured on the ASGI server,
    because ASGI does not expose portable ping-frame operations.

    ``max_decompressed_bytes`` limits expanded inline bytes per incoming
    document message to 64 MiB by default. Sustained estimated compressed
    input plus expanded output is limited to 64 MiB/s per session and
    256 MiB/s per instance. The setting must be a positive integer. See
    :ref:`ug_server_decompressed_bytes` for details.

    Set ``client_session_reconstruction=True`` to let a reconnecting browser
    restore its document as of disconnection when it reaches a process that
    does not already hold the session. This is a single-client continuity
    feature and does not provide distributed session ownership or fencing.
    The ``session_reconstruction_max_models``,
    ``session_reconstruction_max_bytes``,
    ``session_reconstruction_timeout_seconds``, and
    ``session_reconstruction_max_concurrent`` keyword arguments bound its
    resource use. They are forwarded to :class:`BokehServerCore`.
    '''

    def __init__(
        self,
        applications: Mapping[str, Application | ModifyDoc | PathLike] | Application | ModifyDoc | PathLike,
        *,
        prefix: str | None = None,
        redirect_root: bool = True,
        auth_policy: AuthPolicy | None = None,
        **kwargs: Any,
    ) -> None:
        if auth_policy is not None and auth_policy.logout_url is not None:
            kwargs.setdefault("logout_url", auth_policy.logout_url)
        if kwargs.get("extra_websocket_origins"):
            kwargs["extra_websocket_origins"] = create_hosts_allowlist(kwargs["extra_websocket_origins"], None)
        self._core = BokehServerCore(applications, prefix=prefix, **kwargs)
        self._redirect_root = redirect_root
        self._auth_policy = auth_policy
        self._start_lock: asyncio.Lock | None = None
        self._version_lock = asyncio.Lock()

    @property
    def core(self) -> BokehServerCore:
        return self._core

    async def update_sessions(
        self,
        app_path: str,
        update_document: Callable[[Document], None | Awaitable[None]],
    ) -> None:
        ''' Update every active session document for an application.

        This is a convenience wrapper for
        :meth:`~bokeh.server.core.BokehServerCore.update_sessions`.

        Args:
            app_path:
                The configured application path whose sessions are updated.

            update_document:
                A synchronous or asynchronous callable that receives one
                session :class:`~bokeh.document.document.Document` with its
                document lock held.

        '''
        await self._core.update_sessions(app_path, update_document)

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        scope_type = scope["type"]
        if scope_type == "lifespan":
            await self._lifespan(receive, send)
        elif scope_type == "http":
            await self._ensure_started()
            await self._http(scope, send)
        elif scope_type == "websocket":
            await self._ensure_started()
            await self._websocket(scope, receive, send)
        else:
            raise RuntimeError(f"Unsupported ASGI scope type {scope_type!r}")

    async def _ensure_started(self) -> None:
        if self._start_lock is None:
            self._start_lock = asyncio.Lock()
        async with self._start_lock:
            await self._core.start()

    async def _lifespan(self, receive: Receive, send: Send) -> None:
        while True:
            event = await receive()
            if event["type"] == "lifespan.startup":
                try:
                    await self._ensure_started()
                except Exception as error:
                    await send({"type": "lifespan.startup.failed", "message": str(error)})
                    return
                await send({"type": "lifespan.startup.complete"})
            elif event["type"] == "lifespan.shutdown":
                await self._core.stop()
                self._start_lock = None
                self._version_lock = asyncio.Lock()
                await send({"type": "lifespan.shutdown.complete"})
                return

    async def _http(self, scope: Scope, send: Send) -> None:
        request = self._request(scope)
        route = self._route_path(scope)

        if not route:
            await self._not_found(request, send)
            return
        if route.startswith("/static/"):
            await self._global_static(route, request, send)
            return
        if route == "/" and "/" not in self._core.applications:
            await self._root(request, send)
            return

        resolved = self._resolve_application(route)
        if resolved is None:
            await self._not_found(request, send)
            return
        context, suffix = resolved

        if suffix in ("", "/"):
            await self._document(context, request, send)
        elif suffix == "/metadata":
            await self._metadata(context, request, send)
        elif suffix == "/embed.json":
            await self._embed_json(context, request, send)
        elif suffix == "/renew.json" and self._core.client_session_reconstruction:
            await self._renew_token(context, request, send)
        elif suffix.startswith("/static/"):
            await self._application_static(context, suffix, request, send)
        else:
            await self._not_found(request, send)

    async def _global_static(self, route: str, request: ServerRequest, send: Send) -> None:
        method = request.method.upper()
        if method not in ("GET", "HEAD"):
            await self._method_not_allowed(send, ("GET", "HEAD"))
            return

        relative = route.removeprefix("/static/")
        if relative.startswith("extensions/"):
            await self._serve_extension_static(send, relative.removeprefix("extensions/"), request)
        elif self._is_bokeh_static(relative):
            await self._serve_static(send, Path(settings.bokehjs_path()), relative, request)
        else:
            root_context = self._core.applications.get("/")
            root = root_context.application.static_path if root_context is not None else None
            await self._serve_static(send, root or settings.bokehjs_path(), relative, request)

    async def _application_static(
        self,
        context: ApplicationContext,
        suffix: str,
        request: ServerRequest,
        send: Send,
    ) -> None:
        method = request.method.upper()
        if method not in ("GET", "HEAD"):
            await self._method_not_allowed(send, ("GET", "HEAD"))
            return
        relative = suffix.removeprefix("/static/")
        if relative.startswith("extensions/"):
            await self._serve_extension_static(send, relative.removeprefix("extensions/"), request)
        elif self._is_bokeh_static(relative):
            await self._serve_static(send, Path(settings.bokehjs_path()), relative, request)
        else:
            await self._serve_static(send, context.application.static_path, relative, request)

    async def _document(self, context: ApplicationContext, request: ServerRequest, send: Send) -> None:
        method = request.method.upper()
        head = method == "HEAD"
        if method not in ("GET", "HEAD"):
            await self._method_not_allowed(send, ("GET", "HEAD"))
            return
        if not await self._authenticate_http(request, send, head=head):
            return
        if not await self._request_owner_valid(context, request):
            await self._response(send, 403, b"Session owner mismatch", "text/plain", head=head)
            return
        try:
            session = await self._core.create_session(context, request)
        except SessionError as error:
            await self._response(send, error.status, error.reason.encode(), "text/plain", head=head)
            return
        try:
            self._bind_authenticated_token(context, request, session)
        except SessionError as error:
            await self._response(send, error.status, error.reason.encode(), "text/plain", head=head)
            return
        resources = self._core.resources(root_path=request.root_path)
        if resources.path_versioner is not None and not settings.dev:
            # Keep even stat calls and missing-file fallbacks off the loop during rendering.
            resources = replace(resources, path_versioner=cache(resources.path_versioner))
            async with self._version_lock:
                await asyncio.to_thread(resources.resolve, ResourceRequirements.dynamic_server())
        page = server_page_for_session(
            session,
            resources=resources,
            title=session.document.title,
            template=session.document.template,
            template_variables=session.document.template_variables,
        )
        await self._response(send, 200, page.encode(), "text/html; charset=UTF-8", head=head)

    async def _metadata(self, context: ApplicationContext, request: ServerRequest, send: Send) -> None:
        method = request.method.upper()
        head = method == "HEAD"
        if method not in ("GET", "HEAD"):
            await self._method_not_allowed(send, ("GET", "HEAD"))
            return
        if not await self._authenticate_http(request, send, head=head):
            return
        data = context.application.metadata
        if callable(data):
            data = data()
        body = json.dumps({"url": context.url, "data": data or {}}).encode()
        await self._response(send, 200, body, "application/json", head=head)

    async def _embed_json(self, context: ApplicationContext, request: ServerRequest, send: Send) -> None:
        method = request.method.upper()
        security_headers = self._embed_security_headers()
        if request.headers.get("origin") is not None and not self._origin_allowed(request):
            await self._response(
                send, 403, b"Origin is not allowed", "text/plain", head=method == "HEAD",
                extra_headers=security_headers,
            )
            return
        response_headers = [*self._cors_headers(request), *security_headers]
        if method == "OPTIONS":
            await self._response(
                send, 204, b"", "text/plain",
                extra_headers=response_headers,
            )
            return
        head = method == "HEAD"
        if method not in ("GET", "HEAD"):
            await self._method_not_allowed(
                send, ("GET", "HEAD", "OPTIONS"), extra_headers=response_headers,
            )
            return
        if not await self._authenticate_http(request, send, head=head, extra_headers=response_headers):
            return
        if not await self._request_owner_valid(context, request):
            await self._response(send, 403, b"Session owner mismatch", "text/plain", head=head,
                                 extra_headers=response_headers)
            return
        resource_path = request.root_path.rstrip("/") + self._core.prefix
        try:
            policy = server_extension_resources(
                self._core.resources(root_path=request.root_path),
                mode=request.headers.get("Bokeh-Resource-Mode"),
                minified=request.headers.get("Bokeh-Resource-Minified"),
                root_url=resource_path or "/",
            )
        except ValueError as error:
            await self._response(
                send, 409, str(error).encode(), "text/plain", head=head,
                extra_headers=response_headers,
            )
            return
        try:
            session = await self._core.create_session(context, request)
        except SessionError as error:
            await self._response(
                send, error.status, error.reason.encode(), "text/plain", head=head,
                extra_headers=response_headers,
            )
            return
        try:
            self._bind_authenticated_token(context, request, session)
        except SessionError as error:
            await self._response(send, error.status, error.reason.encode(), "text/plain", head=head,
                                 extra_headers=response_headers)
            return
        try:
            if policy.mode in ("inline", "offline"):
                model_types = await session.with_document_locked(
                    server_extension_model_types, policy, session.document,
                )
                if model_types is None:
                    await self._response(
                        send, 403, b"Session no longer available", "text/plain", head=head,
                        extra_headers=response_headers,
                    )
                    return
            else:
                model_types = server_extension_model_types(policy, session.document)
            extensions = await asyncio.to_thread(resolve_server_extensions, policy, model_types)
        except ValueError as error:
            await self._response(
                send, 409, str(error).encode(), "text/plain", head=head,
                extra_headers=response_headers,
            )
            return
        if self._core.client_session_reconstruction:
            token = self._core.renew_session_token(session.token)
            session.update_token(token)
        else:
            token = session.token
        body = json.dumps({
            "schema": "bokeh.embed-server/v1",
            "bokeh_version": __version__,
            "token": token,
            "requires": extensions.requirements.to_dict(),
            "resources": {
                "mode": "resolved",
                "root_url": resource_path or "/",
                "assets": [asset.to_dict() for asset in extensions.assets],
            },
        }).encode()
        await self._response(
            send, 200, body, "application/json", head=head,
            extra_headers=response_headers,
        )

    async def _root(self, request: ServerRequest, send: Send) -> None:
        method = request.method.upper()
        head = method == "HEAD"
        if method not in ("GET", "HEAD"):
            await self._method_not_allowed(send, ("GET", "HEAD"))
            return
        if not await self._authenticate_http(request, send, head=head):
            return
        paths = sorted(self._core.app_paths)
        base = request.root_path.rstrip("/") + self._core.prefix
        if self._redirect_root and len(paths) == 1:
            await self._response(send, 302, b"", "text/plain", head=head, extra_headers=[(b"location", (base + paths[0]).encode())])
            return
        items = "".join(
            f'<li><a href="{html.escape(base + path)}">{html.escape(path)}</a></li>' for path in paths
        )
        body = f"<!doctype html><title>Bokeh applications</title><h1>Bokeh applications</h1><ul>{items}</ul>".encode()
        await self._response(send, 200, body, "text/html; charset=UTF-8", head=head)

    async def _serve_static(
        self,
        send: Send,
        root: str | Path | None,
        relative: str,
        request: ServerRequest | None = None,
        *,
        head: bool | None = None,
    ) -> None:
        if head is None:
            head = request is not None and request.method.upper() == "HEAD"
        if root is None or not relative:
            await self._response(send, 404, b"Not found", "text/plain", head=head)
            return
        root_path = Path(root).resolve()
        path = (root_path / relative).resolve()
        if not path.is_relative_to(root_path) or not path.is_file():
            await self._response(send, 404, b"Not found", "text/plain", head=head)
            return
        content_type = mimetypes.guess_type(path.name)[0] or "application/octet-stream"
        info, version = await asyncio.to_thread(static_file_info, path)
        etag = f'"{version}"'
        modified = dt.datetime.fromtimestamp(int(info.st_mtime), dt.UTC)
        headers = [(b"etag", etag.encode()), (b"last-modified", format_datetime(modified, usegmt=True).encode())]
        if request is not None and "v" in request.arguments:
            expires = dt.datetime.now(dt.UTC) + dt.timedelta(seconds=_STATIC_MAX_AGE)
            headers.extend([
                (b"cache-control", f"max-age={_STATIC_MAX_AGE}".encode()),
                (b"expires", format_datetime(expires, usegmt=True).encode()),
            ])
        if request is not None and _not_modified(request, etag, modified):
            await self._response(send, 304, b"", content_type, extra_headers=headers)
            return

        headers.extend([(b"content-type", content_type.encode()), (b"content-length", str(info.st_size).encode())])
        await send({"type": "http.response.start", "status": 200, "headers": headers})
        if head:
            await send({"type": "http.response.body", "body": b""})
            return

        stream = await asyncio.to_thread(path.open, "rb")
        try:
            while chunk := await asyncio.to_thread(stream.read, 64*1024):
                await send({"type": "http.response.body", "body": chunk, "more_body": True})
        finally:
            await asyncio.to_thread(stream.close)
        await send({"type": "http.response.body", "body": b""})

    async def _serve_extension_static(
        self,
        send: Send,
        relative: str,
        request: ServerRequest | None = None,
        *,
        head: bool | None = None,
    ) -> None:
        name, separator, artifact = relative.partition("/")
        await self._serve_static(send, extension_dirs.get(name), artifact if separator else "", request, head=head)

    @staticmethod
    def _is_bokeh_static(relative: str) -> bool:
        return is_bokeh_js_path(relative)

    async def _websocket(self, scope: Scope, receive: Receive, send: Send) -> None:
        transport = _ASGIWebSocketTransport(
            send,
            supports_close_reason=self._supports_websocket_close_reason(scope),
        )
        event = await receive()
        if event["type"] == "websocket.disconnect":
            return
        if event["type"] != "websocket.connect":
            await transport.close(1002, "Expected websocket.connect")
            return

        route = self._route_path(scope)
        if not route:
            await transport.close(1008, "Unknown Bokeh application")
            return
        resolved = self._resolve_application(route)
        if resolved is None or resolved[1] != "/ws":
            await transport.close(1008, "Unknown Bokeh application")
            return
        context, _ = resolved
        subprotocols = scope.get("subprotocols", [])
        if len(subprotocols) != 2 or subprotocols[0] != "bokeh":
            await transport.close(1002, "Bokeh subprotocol and token required")
            return
        token = subprotocols[1]
        if not self._valid_websocket_token(token):
            await transport.close(1008, "Invalid or expired token")
            return
        request = self._request(scope)
        if not self._origin_allowed(request):
            await transport.close(1008, "Origin is not allowed")
            return
        if not await self._authenticate(request):
            await transport.close(1008, "Authentication required")
            return
        payload = get_token_payload(token)
        owned = self._owner_matches(payload, request.user, context.url)
        if (owned and self._core.client_session_reconstruction and self._core.sign_sessions
                and self._auth_policy is not None and context.has_session(get_session_id(token))):
            session = await context.create_session_if_needed(get_session_id(token))
            owned = self._owner_matches(get_token_payload(session.token), request.user, context.url)
        if (self._core.client_session_reconstruction and self._core.sign_sessions
                and self._auth_policy is not None and not owned):
            await transport.close(1008, "Session owner mismatch")
            return

        try:
            await send({"type": "websocket.accept", "subprotocol": "bokeh"})
        except OSError:
            transport.closed = True
            return
        connection: ServerConnection | None = None
        token_refresh_task: asyncio.Task[None] | None = None
        try:
            session_id = get_session_id(token)
            reconnect = request.arguments.get("bokeh-reconnect", [b""])[-1] == b"true"
            reconstruct = self._core.client_session_reconstruction and reconnect
            missing = reconstruct and not context.has_session(session_id)
            if self._core.client_session_reconstruction:
                token = self._core.renew_session_token(token)
            session = await self._core.create_session_if_needed(
                context,
                session_id,
                request,
                token,
                reconstruct=reconstruct,
            )
            if (self._core.client_session_reconstruction and self._core.sign_sessions
                    and self._auth_policy is not None and
                    not self._owner_matches(get_token_payload(session.token), request.user, context.url)):
                await transport.close(1008, "Session owner mismatch")
                return
            if self._core.client_session_reconstruction:
                session.update_token(token)
            reconstructing = session.reconstruction_in_progress
            limited = missing and not reconstructing
            connection = self._core.new_connection(transport, session, subscribe_session=not reconstructing)
            if reconstructing and not session.claim_reconstruction(connection):
                if session.abandon_unstarted_reconstruction():
                    reconstructing = False
                    limited = True
                    connection.subscribe_session()
                else:
                    raise ProtocolError("Another client is reconstructing this session")
            receiver = Receiver(
                max_reconstruction_bytes=self._core.session_reconstruction_max_bytes,
                reconstruction_timeout_seconds=self._core.session_reconstruction_timeout_seconds,
                expect_reconstruction=reconstructing,
            )
            await transport.send_message(ack(
                session_token=token if self._core.client_session_reconstruction else None,
                session_reconstruction=reconstructing,
                reconstruction_enabled=self._core.client_session_reconstruction,
                reconstruction_code="resource_limit" if limited else None,
                reconstruction_max_bytes=self._core.session_reconstruction_max_bytes if reconstructing else None,
                reconstruction_max_models=self._core.session_reconstruction_max_models if reconstructing else None,
            ))
            if self._core.client_session_reconstruction:
                token_refresh_task = asyncio.create_task(self._refresh_session_token(connection, transport, token))
            while True:
                remaining = session.reconstruction_remaining_seconds
                try:
                    event = await asyncio.wait_for(receive(), timeout=remaining) if remaining is not None else await receive()
                except TimeoutError:
                    await transport.close(4000, "Session reconstruction timed out")
                    break
                if event["type"] == "websocket.disconnect":
                    break
                if event["type"] != "websocket.receive":
                    continue
                fragment = event.get("bytes")
                if fragment is None:
                    fragment = event.get("text")
                if fragment is None:
                    continue
                message = receiver.consume(fragment)
                if message is not None:
                    reply = await connection.handle(message)
                    if reply is not None:
                        await transport.send_message(reply)
        except MessageSizeError as error:
            log.error("Bokeh websocket message too large: %s", error)
            await transport.close(1009, str(error))
        except ProtocolError as error:
            log.error("Bokeh websocket protocol error: %s", error)
            await transport.close(1002, str(error))
        except Exception:
            log.exception("Bokeh websocket internal error")
            await transport.close(1011, "Bokeh server internal error")
        finally:
            if token_refresh_task is not None:
                token_refresh_task.cancel()
                try:
                    await token_refresh_task
                except asyncio.CancelledError:
                    pass
            transport.closed = True
            if connection is not None and getattr(connection, "_session", None) is not None:
                if connection.subscribed:
                    connection.session.notify_connection_lost()
                self._core.client_lost(connection)

    async def _refresh_session_token(self, connection: ServerConnection,
            transport: _ASGIWebSocketTransport, token: str) -> None:
        while True:
            delay = max(0.1, self._core.session_token_expiration * random.uniform(0.35, 0.45))
            await asyncio.sleep(delay)
            if not connection.attached:
                return
            token = self._core.renew_session_token(token)
            connection.session.update_token(token)
            await transport.send_message(session_token_message(token))

    def _bind_authenticated_token(self, context: ApplicationContext,
            request: ServerRequest, session: ServerSession) -> None:
        if not (self._core.client_session_reconstruction and self._core.sign_sessions
                and self._auth_policy is not None):
            return
        payload = get_token_payload(session.token)
        if (owner := payload.get("bokeh_asgi_owner")) is not None and owner != request.user:
            raise SessionError(403, "Session owner mismatch")
        if not isinstance(request.user, str):
            return
        payload["bokeh_asgi_owner"] = request.user
        payload["bokeh_asgi_app"] = context.url
        payload.pop("session_expiry", None)
        session.update_token(generate_jwt_token(
            session.id, secret_key=self._core.secret_key, signed=True,
            expiration=self._core.session_token_expiration, extra_payload=payload,
        ))

    @staticmethod
    def _owner_matches(payload: dict[str, Any], user: Any, app_path: str | None) -> bool:
        owner = payload.get("bokeh_asgi_owner")
        if owner is None:
            return not isinstance(user, str)
        return (isinstance(owner, str) and owner == user and isinstance(app_path, str)
                and payload.get("bokeh_asgi_app") == app_path)

    async def _request_owner_valid(self, context: ApplicationContext, request: ServerRequest) -> bool:
        if not (self._core.client_session_reconstruction and self._core.sign_sessions
                and self._auth_policy is not None):
            return True
        session_id = request.headers.get("Bokeh-Session-Id")
        if session_id is None:
            values = request.arguments.get("bokeh-session-id")
            session_id = values[-1].decode("latin-1") if values else None
        if session_id is not None:
            try:
                if not check_session_id_signature(session_id, secret_key=self._core.secret_key, signed=True):
                    return False
            except (TypeError, ValueError):
                return False
            session_id = ID(session_id)
            if context.has_session(session_id):
                session = await context.create_session_if_needed(session_id)
                payload = get_token_payload(session.token)
                return self._owner_matches(payload, request.user, context.url)
            return True
        token = request.headers.get("Bokeh-Token")
        if token is None:
            return True
        try:
            payload = get_token_payload(token)
            return (check_token_signature(token, signed=True, secret_key=self._core.secret_key)
                    and self._owner_matches(payload, request.user, context.url))
        except (TokenDecodeError, TypeError, ValueError):
            return False

    async def _renew_token(self, context: ApplicationContext,
            request: ServerRequest, send: Send) -> None:
        if request.method.upper() != "POST":
            await self._method_not_allowed(send, ("POST",))
            return
        token = request.headers.get("Bokeh-Token")
        if token is None or not self._core.sign_sessions or self._auth_policy is None:
            await self._response(send, 403, b"Token renewal unavailable", "text/plain")
            return
        if not await self._authenticate(request):
            await self._response(send, 403, b"Authentication required", "text/plain")
            return
        try:
            valid = check_token_signature(token, signed=True, secret_key=self._core.secret_key)
            payload = get_token_payload(token)
            owner = payload.get("bokeh_asgi_owner")
            allowed = (valid and isinstance(owner, str) and owner == request.user
                       and payload.get("bokeh_asgi_app") == context.url)
        except (TokenDecodeError, TypeError, ValueError):
            allowed = False
        if not allowed:
            await self._response(send, 403, b"Session owner mismatch", "text/plain")
            return
        renewed = self._core.renew_session_token(token)
        await self._response(send, 200, json.dumps({"token": renewed}).encode(), "application/json")

    def _request(self, scope: Scope) -> ServerRequest:
        header_values: dict[str, str] = {}
        for raw_name, raw_value in scope.get("headers", []):
            # ASGI requires response header names to be lower-case and strongly
            # recommends the same for request headers, but applications can be
            # hosted behind adapters that preserve their original casing. Use
            # a canonical key so repeated headers are combined regardless of
            # how those adapters cased each occurrence.
            name = raw_name.decode("latin-1").lower()
            value = raw_value.decode("latin-1")
            separator = "; " if name == "cookie" else ", "
            header_values[name] = separator.join(filter(None, (header_values.get(name), value)))
        headers = Headers(header_values)
        cookie = SimpleCookie()
        if value := headers.get("cookie"):
            cookie.load(value)
        cookies = {name: Cookie(morsel.value) for name, morsel in cookie.items()}
        query_bytes = scope.get("query_string", b"")
        query = query_bytes.decode("latin-1")
        arguments = {
            name: [value.encode("latin-1") for value in values]
            for name, values in parse_qs(
                query,
                keep_blank_values=True,
                encoding="latin-1",
                errors="strict",
            ).items()
        }
        path = scope.get("path", "/")
        client = scope.get("client")
        host = headers.get("host", "")
        return ServerRequest(
            method=scope.get("method", "GET"),
            uri=f"{path}?{query}" if query else path,
            path=path,
            arguments=arguments,
            headers=headers,
            cookies=cookies,
            remote_ip=client[0] if client else None,
            protocol=scope.get("scheme", "http"),
            host=host,
            query=query,
            root_path=scope.get("root_path", ""),
            user=scope.get("user"),
            state=scope.get("state") or {},
        )

    async def _authenticate(self, request: ServerRequest) -> bool:
        if self._auth_policy is None:
            return True
        request.user = await self._auth_policy.authenticate(request)
        return request.user is not None

    async def _authenticate_http(
        self,
        request: ServerRequest,
        send: Send,
        *,
        head: bool,
        extra_headers: list[tuple[bytes, bytes]] | None = None,
    ) -> bool:
        if await self._authenticate(request):
            return True
        assert self._auth_policy is not None
        if (login_url := await self._auth_policy.get_login_url_async(request)) is not None:
            await self._response(
                send,
                302,
                b"",
                "text/plain",
                head=head,
                extra_headers=[(b"location", login_url.encode()), *(extra_headers or ())],
            )
        else:
            await self._response(
                send, 401, b"Authentication required", "text/plain", head=head,
                extra_headers=extra_headers,
            )
        return False

    def _route_path(self, scope: Scope) -> str:
        path = scope.get("path", "/")
        root_path = scope.get("root_path", "").rstrip("/")
        if root_path and (path == root_path or path.startswith(root_path + "/")):
            path = path[len(root_path):] or "/"
        prefix = self._core.prefix
        if prefix:
            if path == prefix:
                return "/"
            if not path.startswith(prefix + "/"):
                return ""
            path = path[len(prefix):]
        return path or "/"

    def _resolve_application(self, route: str) -> tuple[ApplicationContext, str] | None:
        for path in sorted(self._core.applications, key=len, reverse=True):
            base = "" if path == "/" else path
            if route == base or route == base + "/" or route.startswith(base + "/"):
                return self._core.applications[path], route[len(base):]
        return None

    def _valid_websocket_token(self, token: str) -> bool:
        try:
            if not check_token_signature(token, signed=self._core.sign_sessions, secret_key=self._core.secret_key):
                return False
            session_id = get_session_id(token)
            payload = get_token_payload(token)
        except (AttributeError, binascii.Error, json.JSONDecodeError, KeyError, TokenDecodeError, TypeError, UnicodeError, zlib.error):
            return False
        expiry = payload.get("session_expiry")
        now = calendar.timegm(dt.datetime.now(tz=dt.UTC).timetuple())
        return isinstance(session_id, str) and bool(session_id) and isinstance(expiry, int) and now < expiry

    @staticmethod
    def _supports_websocket_close_reason(scope: Scope) -> bool:
        version = scope.get("asgi", {}).get("spec_version", "2.0")
        try:
            major, minor = (int(part) for part in version.split(".", 1))
        except (AttributeError, TypeError, ValueError):
            return False
        return (major, minor) >= (2, 3)

    def _origin_allowed(self, request: ServerRequest) -> bool:
        origin = request.headers.get("origin")
        if origin is None:
            return True
        origin_host = urlparse(origin).netloc.lower()
        allowed = set(settings.allowed_ws_origin()) or self._core.websocket_origins
        if not allowed:
            return origin_host == request.host.lower()
        return check_allowlist(origin_host, [pattern.lower() for pattern in allowed])

    def _cors_headers(self, request: ServerRequest) -> list[tuple[bytes, bytes]]:
        origin = request.headers.get("origin")
        headers = [
            (b"access-control-allow-methods", b"GET, HEAD, OPTIONS"),
        ]
        if origin is not None:
            requested_headers = request.headers.get(
                "access-control-request-headers",
                "Bokeh-Session-Id, Bokeh-Token, Bokeh-Resource-Mode, Bokeh-Resource-Minified, Content-Type",
            )
            headers.extend([
                (b"access-control-allow-origin", origin.encode()),
                (b"access-control-allow-headers", requested_headers.encode()),
                (b"access-control-allow-credentials", b"true"),
                (b"vary", b"Origin"),
            ])
        return headers

    @staticmethod
    def _embed_security_headers() -> list[tuple[bytes, bytes]]:
        return [
            (b"cache-control", b"no-store"),
            (b"pragma", b"no-cache"),
            (b"x-content-type-options", b"nosniff"),
        ]

    @staticmethod
    def _argument(request: ServerRequest, name: str) -> str | None:
        values = request.arguments.get(name)
        return values[-1].decode("utf-8") if values else None

    @staticmethod
    async def _not_found(request: ServerRequest, send: Send) -> None:
        await BokehASGI._response(
            send,
            404,
            b"Not found",
            "text/plain",
            head=request.method.upper() == "HEAD",
        )

    @staticmethod
    async def _method_not_allowed(
        send: Send,
        allowed: tuple[str, ...],
        *,
        extra_headers: list[tuple[bytes, bytes]] | None = None,
    ) -> None:
        await BokehASGI._response(
            send,
            405,
            b"Method not allowed",
            "text/plain",
            extra_headers=[(b"allow", ", ".join(allowed).encode()), *(extra_headers or ())],
        )

    @staticmethod
    async def _response(
        send: Send,
        status: int,
        body: bytes,
        content_type: str,
        *,
        head: bool = False,
        extra_headers: list[tuple[bytes, bytes]] | None = None,
    ) -> None:
        headers: list[tuple[bytes, bytes]] = []
        if not (100 <= status < 200 or status in (204, 304)):
            headers.extend([
                (b"content-type", content_type.encode()),
                (b"content-length", str(len(body)).encode()),
            ])
        headers.extend(extra_headers or ())
        await send({"type": "http.response.start", "status": status, "headers": headers})
        await send({"type": "http.response.body", "body": b"" if head else body})
