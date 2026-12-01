#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
''' Provides the ``ServerSession`` class.

'''

#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations

import logging # isort:skip
log = logging.getLogger(__name__)

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------

import asyncio
import hashlib
import inspect
import json
import threading
import time
import traceback
from copy import copy
from dataclasses import dataclass
from functools import partial, wraps
from typing import (
    TYPE_CHECKING,
    Any,
    Awaitable,
    Callable,
    cast,
)

from ..document.callbacks import invoke_with_curdoc
from ..document.origin import Setter
from ..events import ConnectionLost
from ..io.doc import patch_curdoc
from ..protocol import (
    patch_doc,
    pull_doc_reply,
    reconstruct_document,
    replace_document,
)
from ..protocol.exceptions import SessionReconstructionError
from ..protocol.messages import apply_patch_with_origin
from ..util.asyncio import Loop, _asyncio_loop, _run_in_executor
from ..util.token import generate_jwt_token
from .callbacks import DocumentCallbackGroup
from .executor import _await_cancellation_safe

if TYPE_CHECKING:
    from ..core.types import ID
    from ..document.document import Document
    from ..document.events import (
        DocumentPatchedEvent,
        SessionCallbackAdded,
        SessionCallbackRemoved,
    )
    from ..protocol.message import Message
    from .callbacks import Callback, SessionCallback
    from .connection import ServerConnection
    from .contexts import ReconstructionLimiter, ReconstructionPermit
    from .executor import _ServerExecutor

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    'current_time',
    'ServerSession',
)

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

@dataclass(frozen=True)
class _PendingPatch:
    event: DocumentPatchedEvent
    connections: tuple[ServerConnection, ...]

def _serialize_patches(pending: list[_PendingPatch]) -> list[tuple[Message[Any], tuple[ServerConnection, ...]]]:
    messages: list[tuple[Message[Any], tuple[ServerConnection, ...]]] = []
    for patch in pending:
        with patch_curdoc(patch.event.document):
            message = patch_doc([patch.event])
            message.prepare()
        messages.append((message, patch.connections))
    return messages

def _serialize_pull_reply(request_id: ID, document: Document) -> Message[Any]:
    with patch_curdoc(document):
        message = pull_doc_reply(request_id, document)
        message.prepare()
    return message

def _log_connection_lost_error(task: asyncio.Task[Any]) -> None:
    if not task.cancelled() and (error := task.exception()) is not None:
        log.error("Failed to notify connection loss: %s", error, exc_info=error)

def _log_reconstruction_close_error(task: asyncio.Task[Any]) -> None:
    if not task.cancelled() and (error := task.exception()) is not None:
        log.error("Failed to close timed-out reconstruction: %s", error, exc_info=error)

def _needs_document_lock[**P](
    func: Callable[P, Any],
    *,
    offload: bool = True,
) -> Callable[P, Awaitable[Any]]:
    '''Decorator that adds the necessary locking and post-processing
       to manipulate the session's document. Expects to decorate a
       method on ServerSession and transforms it into a coroutine
       if it wasn't already.
    '''
    @wraps(func)
    async def _needs_document_lock_wrapper(self: ServerSession, *args: Any, **kwargs: Any) -> Any:
        # while we wait for and hold the lock, prevent the session
        # from being discarded. This avoids potential weirdness
        # with the session vanishing in the middle of some async
        # task.
        if self.destroyed:
            log.debug("Ignoring locked callback on already-destroyed session.")
            return None
        self.block_expiration()
        try:
            async with self._lock:
                if self._pending_writes is not None:
                    raise RuntimeError("internal class invariant violated: _pending_writes " + \
                                       "should be None if lock is not held")
                self._pending_writes = []
                error: BaseException | None = None
                result: Any = None
                try:
                    callback = cast(Callable[..., Any], func)
                    if offload:
                        result = await _run_in_executor(callback, self, *args, **kwargs)
                    else:
                        result = callback(self, *args, **kwargs)
                    if inspect.isawaitable(result):
                        # Async callbacks continue on the event loop while
                        # retaining the document lock across awaits.
                        result = await result
                except BaseException as callback_error:
                    error = callback_error
                finally:
                    pending_writes = self._pending_writes
                    self._pending_writes = None
                try:
                    # Finish response generation and writes before releasing
                    # the document lock, even if the callback was cancelled.
                    if pending_writes:
                        await _await_cancellation_safe(self._send_pending_patches(pending_writes))
                except BaseException as write_error:
                    if error is None:
                        error = write_error
                if error is not None:
                    raise error
            return result
        finally:
            self.unblock_expiration()
    return cast(Callable[P, Awaitable[Any]], _needs_document_lock_wrapper)

def _needs_document_lock_on_loop[**P](
    func: Callable[P, Any],
) -> Callable[P, Awaitable[Any]]:
    return _needs_document_lock(func, offload=False)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

def current_time() -> float:
    '''Return the time in milliseconds since the epoch as a floating
       point number.
    '''
    return time.monotonic() * 1000

class ServerSession:
    ''' Hosts an application "instance" (an instantiated Document) for one or more connections.

    '''

    _subscribed_connections: set[ServerConnection]
    _pending_writes: list[_PendingPatch] | None

    def __init__(self, session_id: ID, document: Document, io_loop: Loop | None = None,
            token: str | None = None, executor: _ServerExecutor | None = None,
            reconstruction_pending: bool = False, reconstruction_max_models: int = 100_000,
            reconstruction_timeout_seconds: float = 30.0,
            reconstruction_limiter: ReconstructionLimiter | None = None,
            reconstruction_permit: ReconstructionPermit | None = None) -> None:
        if session_id is None:
            raise ValueError("Sessions must have an id")
        if document is None:
            raise ValueError("Sessions must have a document")
        self._id = session_id
        self._token = token
        self._document = document
        self._loop = io_loop
        self._executor = executor
        self._subscribed_connections = set()
        self._connections_lock = threading.Lock()
        self._last_unsubscribe_time = current_time()
        self._lock = asyncio.Lock()
        self._document.callbacks.on_change_dispatch_to(self)
        self._callbacks = DocumentCallbackGroup(cast(Any, io_loop))
        self._pending_writes = None
        self._destroyed = False
        self._expiration_requested = False
        self._expiration_blocked_count = 0
        self._reconstruction_pending = reconstruction_pending
        self._reconstruction_confirmation_pending = False
        self._reconstruction_restored = False
        self._reconstruction_snapshot_attempted = False
        self._reconstruction_signature_cache: str | None = None
        self._reconstruction_connection: ServerConnection | None = None
        self._reconstruction_max_models = reconstruction_max_models
        self._reconstruction_timeout_seconds = reconstruction_timeout_seconds
        self._reconstruction_timeout_handle: asyncio.TimerHandle | None = None
        self._reconstruction_deadline: float | None = None
        self._reconstruction_started_at: float | None = None
        self._reconstruction_claim_blocks_expiration = False
        self._reconstruction_limiter = reconstruction_limiter
        self._reconstruction_permit = reconstruction_permit
        self._session_callbacks_started = False

        if not reconstruction_pending:
            self._start_session_callbacks()

    @property
    def document(self) -> Document:
        return self._document

    @property
    def id(self) -> ID:
        return self._id

    @property
    def reconstruction_pending(self) -> bool:
        return self._reconstruction_pending

    @property
    def reconstruction_confirmation_pending(self) -> bool:
        return self._reconstruction_confirmation_pending

    @property
    def reconstruction_in_progress(self) -> bool:
        return self._reconstruction_pending or self._reconstruction_confirmation_pending

    @property
    def reconstruction_signature(self) -> str:
        if self._reconstruction_signature_cache is None:
            graph = sorted((model.id, model.__qualified_model__) for model in self.document.models)
            payload = json.dumps(graph, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
            self._reconstruction_signature_cache = hashlib.sha256(payload).hexdigest()
        return self._reconstruction_signature_cache

    @property
    def reconstruction_remaining_seconds(self) -> float | None:
        with self._connections_lock:
            if self._reconstruction_deadline is None:
                return None
            return max(0.0, self._reconstruction_deadline - time.monotonic())

    @property
    def token(self) -> str:
        ''' A JWT token to authenticate the session. '''
        if self._token:
            return self._token
        return generate_jwt_token(self.id)

    @property
    def destroyed(self) -> bool:
        return self._destroyed

    @property
    def expiration_requested(self) -> bool:
        return self._expiration_requested

    @property
    def expiration_blocked(self) -> bool:
        return self._expiration_blocked_count > 0

    @property
    def expiration_blocked_count(self) -> int:
        return self._expiration_blocked_count

    def destroy(self) -> None:
        self._destroyed = True

        if self._reconstruction_permit is not None:
            self._reconstruction_permit.release()
            self._reconstruction_permit = None

        self._document.destroy(self)
        del self._document

        self._callbacks.remove_all_callbacks()
        del self._callbacks

    def _stop_callbacks(self) -> None:
        """Prevent new document callbacks while orderly shutdown takes the lock."""
        self._callbacks.remove_all_callbacks()

    def request_expiration(self) -> None:
        """ Used in test suite for now. Forces immediate expiration if no connections."""
        self._expiration_requested = True

    def block_expiration(self) -> None:
        self._expiration_blocked_count += 1

    def unblock_expiration(self) -> None:
        if self._expiration_blocked_count <= 0:
            raise RuntimeError("mismatched block_expiration / unblock_expiration")
        self._expiration_blocked_count -= 1

    def subscribe(self, connection: ServerConnection) -> None:
        """This should only be called by ``ServerConnection.subscribe_session`` or our book-keeping will be broken"""
        with self._connections_lock:
            self._subscribed_connections.add(connection)

    def unsubscribe(self, connection: ServerConnection) -> None:
        """This should only be called by ``ServerConnection.unsubscribe_session`` or our book-keeping will be broken"""
        with self._connections_lock:
            self._subscribed_connections.discard(connection)
            if self._reconstruction_connection is connection:
                self._reconstruction_connection = None
                self._release_reconstruction_claim_locked()
                if self._reconstruction_confirmation_pending:
                    self._reconstruction_confirmation_pending = False
                    self._reconstruction_pending = True
                    self._reconstruction_restored = False
            self._last_unsubscribe_time = current_time()

    def claim_reconstruction(self, connection: ServerConnection) -> bool:
        claimed = False
        with self._connections_lock:
            if not self.reconstruction_in_progress:
                return False
            if self._reconstruction_connection is None:
                if self._reconstruction_permit is None and self._reconstruction_limiter is not None:
                    self._reconstruction_permit = self._reconstruction_limiter.acquire()
                    if self._reconstruction_permit is None:
                        return False
                self._reconstruction_connection = connection
                self._reconstruction_started_at = time.monotonic()
                self._expiration_blocked_count += 1
                self._reconstruction_claim_blocks_expiration = True
                claimed = True
            owns = self._reconstruction_connection is connection
        if claimed:
            self._start_reconstruction_timeout(connection)
        return owns

    def owns_reconstruction(self, connection: ServerConnection) -> bool:
        with self._connections_lock:
            return self._reconstruction_connection is connection

    def abandon_unstarted_reconstruction(self) -> bool:
        with self._connections_lock:
            if not self._reconstruction_pending or self._reconstruction_connection is not None \
                    or self._reconstruction_snapshot_attempted:
                return False
            self._reconstruction_pending = False
            self._release_reconstruction_claim_locked()
        session_context = self.document.session_context
        if session_context is not None and hasattr(session_context, "_reconstructing"):
            cast(Any, session_context)._reconstructing = False
        self._start_session_callbacks()
        return True

    def _start_reconstruction_timeout(self, connection: ServerConnection) -> None:
        try:
            loop = asyncio.get_running_loop()
        except RuntimeError:
            return

        def timed_out() -> None:
            if not self.owns_reconstruction(connection):
                return
            log.warning("Session reconstruction timed out for session %r", self.id)
            self.request_expiration()
            task = loop.create_task(connection.close(4000, "Session reconstruction timed out"))
            task.add_done_callback(_log_reconstruction_close_error)

        with self._connections_lock:
            self._reconstruction_deadline = time.monotonic() + self._reconstruction_timeout_seconds
        self._reconstruction_timeout_handle = loop.call_later(
            self._reconstruction_timeout_seconds,
            timed_out,
        )

    def _release_reconstruction_claim_locked(self) -> None:
        if self._reconstruction_timeout_handle is not None:
            self._reconstruction_timeout_handle.cancel()
            self._reconstruction_timeout_handle = None
        self._reconstruction_deadline = None
        self._reconstruction_started_at = None
        if self._reconstruction_claim_blocks_expiration:
            if self._expiration_blocked_count <= 0:
                raise RuntimeError("mismatched reconstruction expiration block")
            self._expiration_blocked_count -= 1
            self._reconstruction_claim_blocks_expiration = False
        if self._reconstruction_permit is not None:
            self._reconstruction_permit.release()
            self._reconstruction_permit = None

    @property
    def connection_count(self) -> int:
        with self._connections_lock:
            return len(self._subscribed_connections)

    @property
    def milliseconds_since_last_unsubscribe(self) -> float:
        with self._connections_lock:
            return current_time() - self._last_unsubscribe_time

    @_needs_document_lock
    def with_document_locked[T](self, func: Callable[..., T], *args: Any, **kwargs: Any) -> T:
        ''' Asynchronously locks the document and runs the function with it locked.'''
        return func(*args, **kwargs)

    def _wrap_document_callback(self, callback: Callback) -> Callback:
        if getattr(callback, "nolock", False):
            @wraps(callback)
            async def unlocked_callback(*args: Any, **kwargs: Any) -> Any:
                result = await _run_in_executor(callback, *args, **kwargs)
                if inspect.isawaitable(result):
                    await result
                return None
            return unlocked_callback
        def locked_callback(*args: Any, **kwargs: Any) -> Any:
            return self.with_document_locked(callback, *args, **kwargs)
        return locked_callback

    def _wrap_session_callback(self, callback: SessionCallback) -> SessionCallback:
        wrapped = copy(callback)
        wrapped._callback = self._wrap_document_callback(callback.callback)
        return wrapped

    def _document_patched(self, event: DocumentPatchedEvent) -> None:
        origin = event.setter
        origin_connection = origin.connection if origin is not None and origin.session is self else None

        if self._pending_writes is None:
            raise RuntimeError("_pending_writes should be non-None when we have a document lock, and we should have the lock when the document changes")

        # TODO (havocp): our "change sync" protocol is flawed because if both
        # sides change the same attribute at the same time, they will each end
        # up with the state of the other and their final states will differ.
        with self._connections_lock:
            connections = tuple(
                connection for connection in self._subscribed_connections
                if connection is not origin_connection
            )
        if connections:
            self._pending_writes.append(_PendingPatch(event, connections))

    async def _run_in_executor[T](self, func: Callable[..., T], *args: Any) -> T:
        if self._executor is not None:
            return await self._executor.run(func, *args)

        loop = asyncio.get_running_loop()
        return await loop.run_in_executor(None, partial(func, *args))

    async def _send_pending_patches(self, pending: list[_PendingPatch]) -> None:
        messages = await self._run_in_executor(_serialize_patches, pending)
        for message, connections in messages:
            for connection in connections:
                await connection.send_message(message)

    @_needs_document_lock_on_loop
    async def _handle_pull(self, message: Message[Any], connection: ServerConnection) -> None:
        log.debug(f"Sending pull-doc-reply from session {self.id!r}")
        async def send_reply() -> None:
            reply = await self._run_in_executor(
                _serialize_pull_reply,
                message.header["msgid"],
                self.document,
            )
            await connection.send_message(reply)

        await _await_cancellation_safe(send_reply())
        if self._reconstruction_confirmation_pending and self.owns_reconstruction(connection):
            # The canonical pull is now fully on the wire. Subscribe before
            # journal replay so callback-derived server changes are returned
            # to the reconstructing browser, while session callbacks remain paused.
            connection.subscribe_session()

    def _session_callback_added(self, event: SessionCallbackAdded) -> None:
        if not self._session_callbacks_started:
            return
        wrapped = self._wrap_session_callback(event.callback)
        self._callbacks.add_session_callback(wrapped)

    def _session_callback_removed(self, event: SessionCallbackRemoved) -> None:
        if self._session_callbacks_started:
            self._callbacks.remove_session_callback(event.callback)

    def _apply_document_message(self, func: Callable[..., None], message: Message[Any],
            connection: ServerConnection) -> None:
        # Keep reservations until the worker finishes, including cancellation.
        with connection.decompression_limiter.budget(self) as budget:
            try:
                func(message, self.document, decompression_budget=budget)
            except BaseException as error:
                # Failed decoders may retain expanded data in traceback frames.
                # Clear those frames before making their capacity available again.
                seen: set[int] = set()
                pending = [error]
                while pending:
                    current_error = pending.pop()
                    if id(current_error) in seen:
                        continue
                    seen.add(id(current_error))
                    traceback.clear_frames(current_error.__traceback__)
                    if current_error.__cause__ is not None:
                        pending.append(current_error.__cause__)
                    if current_error.__context__ is not None:
                        pending.append(current_error.__context__)
                    if isinstance(current_error, BaseExceptionGroup):
                        pending.extend(current_error.exceptions)
                raise

    @_needs_document_lock_on_loop
    async def _handle_push(self, message: Message[Any], connection: ServerConnection) -> Message[Any]:
        log.debug(f"pushing doc to session {self.id!r}")
        await _run_in_executor(self._apply_document_message, replace_document, message, connection)
        return connection.ok(message)

    @_needs_document_lock_on_loop
    async def _handle_reconstruct(self, message: Message[Any], connection: ServerConnection) -> Message[Any]:
        if not self._reconstruction_pending or not self.owns_reconstruction(connection):
            raise SessionReconstructionError("not_pending", "This session is not waiting for reconstruction")

        log.debug(f"reconstructing doc for session {self.id!r}")
        self._reconstruction_snapshot_attempted = True
        try:
            await self._run_in_executor(
                reconstruct_document,
                message,
                self.document,
                Setter(self, connection),
                self._reconstruction_max_models,
            )
        except SessionReconstructionError as error:
            self._await_reconstruction_confirmation(restored=False)
            raise SessionReconstructionError(error.code, error.text, fallback=True) from error
        except Exception as error:
            self.request_expiration()
            raise SessionReconstructionError(
                "application_error",
                "The application could not reconstruct this session",
            ) from error
        self._await_reconstruction_confirmation(restored=True)
        return connection.ok(message)

    @_needs_document_lock_on_loop
    async def _handle_reconstruct_decline(self, message: Message[Any], connection: ServerConnection) -> Message[Any]:
        if not self._reconstruction_pending or not self.owns_reconstruction(connection):
            raise SessionReconstructionError("not_pending", "This session is not waiting for reconstruction")
        self._await_reconstruction_confirmation(restored=False)
        return connection.ok(message)

    @_needs_document_lock_on_loop
    async def _handle_reconstruct_complete(self, message: Message[Any], connection: ServerConnection) -> Message[Any]:
        if not self._reconstruction_confirmation_pending or not self.owns_reconstruction(connection):
            raise SessionReconstructionError("not_pending", "This session is not waiting for reconstruction confirmation")
        return connection.ok(message)

    @_needs_document_lock_on_loop
    async def finalize_reconstruction(self, connection: ServerConnection) -> None:
        if not self._reconstruction_confirmation_pending or not self.owns_reconstruction(connection):
            raise SessionReconstructionError("not_pending", "This session is not waiting for reconstruction confirmation")
        self._reconstruction_confirmation_pending = False
        restored = self._reconstruction_restored
        duration = None if self._reconstruction_started_at is None else time.monotonic() - self._reconstruction_started_at
        with self._connections_lock:
            self._reconstruction_connection = None
            self._release_reconstruction_claim_locked()
        session_context = self.document.session_context
        if session_context is not None and hasattr(session_context, "_reconstructing"):
            cast(Any, session_context)._reconstructing = False
        self._start_session_callbacks()
        connection.subscribe_session()
        log.info(
            "Session reconstruction completed for session %r: restored=%s duration_seconds=%s",
            self.id,
            restored,
            None if duration is None else round(duration, 3),
        )

    @_needs_document_lock_on_loop
    async def _handle_patch(self, message: Message[Any], connection: ServerConnection) -> Message[Any]:
        origin = Setter(self, connection)
        apply = partial(apply_patch_with_origin, setter=origin)
        await _run_in_executor(self._apply_document_message, apply, message, connection)

        return connection.ok(message)

    def notify_connection_lost(self) -> None:
        ''' Notify the document that the connection was lost. '''
        event = ConnectionLost()

        def notify() -> None:
            invoke_with_curdoc(self.document,
                               lambda: self.document.callbacks.trigger_event(event))

        assert self._loop is not None
        loop = _asyncio_loop(self._loop)

        async def notify_locked() -> None:
            await self.with_document_locked(notify)

        def schedule() -> None:
            task = loop.create_task(notify_locked())
            task.add_done_callback(_log_connection_lost_error)

        loop.call_soon_threadsafe(schedule)

    def _start_session_callbacks(self) -> None:
        if self._session_callbacks_started:
            return
        self._session_callbacks_started = True
        wrapped_callbacks = [self._wrap_session_callback(cb) for cb in self._document.session_callbacks]
        self._callbacks.add_session_callbacks(wrapped_callbacks)

    def _await_reconstruction_confirmation(self, *, restored: bool) -> None:
        self._reconstruction_pending = False
        self._reconstruction_confirmation_pending = True
        self._reconstruction_restored = restored

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
