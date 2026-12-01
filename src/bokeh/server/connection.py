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

import inspect
from typing import TYPE_CHECKING, Any, Awaitable

# Bokeh imports
from ..core.serialization import DeserializationLimitError
from ..protocol import error, ok
from ..protocol.exceptions import ProtocolError, SessionReconstructionError
from ..protocol.message import Message
from .limits import DecompressionLimiter, DecompressionResourceError

if TYPE_CHECKING:
    from .session import ServerSession
    from .transport import WebSocketTransport

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    'ServerConnection',
)

_DEFAULT_DECOMPRESSION_LIMITER = DecompressionLimiter()

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

class ServerConnection:
    ''' Wraps a websocket connection to a client.

    '''

    _session: ServerSession | None

    def __init__(self, transport: WebSocketTransport, session: ServerSession, *,
            decompression_limiter: DecompressionLimiter | None = None, subscribe_session: bool = True) -> None:
        self._transport = transport
        self._session = session
        self._decompression_limiter = decompression_limiter if decompression_limiter is not None else _DEFAULT_DECOMPRESSION_LIMITER
        self._subscribed = False
        if subscribe_session:
            self.subscribe_session()

    @property
    def decompression_limiter(self) -> DecompressionLimiter:
        return self._decompression_limiter

    @property
    def session(self) -> ServerSession:
        assert self._session is not None
        return self._session

    def subscribe_session(self) -> None:
        if self._session is not None and not self._subscribed:
            self._session.subscribe(self)
            self._subscribed = True

    @property
    def subscribed(self) -> bool:
        return self._subscribed

    @property
    def attached(self) -> bool:
        return self._session is not None

    def detach_session(self) -> None:
        """Allow the session to be discarded and don't get change notifications from it anymore"""
        if self._session is not None:
            self._session.unsubscribe(self)
            self._subscribed = False
            self._session = None

    def ok(self, message: Message[Any]) -> Message[Any]:
        return ok(message.header['msgid'])

    def error(self, message: Message[Any], text: str, *, reconstruction_code: str | None = None,
            reconstruction_fallback: bool | None = None) -> Message[Any]:
        return error(
            message.header['msgid'],
            text,
            reconstruction_code=reconstruction_code,
            reconstruction_fallback=reconstruction_fallback,
        )

    async def handle(self, message: Message[Any]) -> Message[Any] | None:
        '''Handle a client request and return its reply.'''
        session = self.session
        if getattr(session, "expiration_requested", False):
            raise ProtocolError("Session is being discarded")
        if getattr(session, "reconstruction_pending", False) and message.msgtype not in {"RECONSTRUCT-DOC", "RECONSTRUCT-DECLINE"}:
            raise ProtocolError("Session reconstruction requires RECONSTRUCT-DOC or RECONSTRUCT-DECLINE")
        if getattr(session, "reconstruction_confirmation_pending", False) and message.msgtype not in {
            "PULL-DOC-REQ", "RECONSTRUCT-COMPLETE",
        }:
            raise ProtocolError("Session reconstruction requires reconciliation and RECONSTRUCT-COMPLETE")
        if message.msgtype not in {
            "PULL-DOC-REQ",
            "PUSH-DOC",
            "RECONSTRUCT-DOC",
            "RECONSTRUCT-DECLINE",
            "RECONSTRUCT-COMPLETE",
            "PATCH-DOC",
            "SYNC",
        }:
            raise ProtocolError(f"{message} not expected on server")

        try:
            if message.msgtype == "PULL-DOC-REQ":
                return await session._handle_pull(message, self)
            elif message.msgtype == "PUSH-DOC":
                return await session._handle_push(message, self)
            elif message.msgtype == "RECONSTRUCT-DOC":
                return await session._handle_reconstruct(message, self)
            elif message.msgtype == "RECONSTRUCT-DECLINE":
                return await session._handle_reconstruct_decline(message, self)
            elif message.msgtype == "RECONSTRUCT-COMPLETE":
                reply = await session._handle_reconstruct_complete(message, self)
                await session.finalize_reconstruction(self)
                await self.send_message(reply)
                return None
            elif message.msgtype == "PATCH-DOC":
                return await session._handle_patch(message, self)
            else:
                return self.ok(message)
        except DecompressionResourceError:
            log.warning("Rejected %s message: decompression rate or capacity limit exceeded", message.msgtype)
            return self.error(message, "Decompression rate or capacity limit exceeded")
        except DeserializationLimitError:
            log.warning("Rejected %s message: maximum decompressed byte limit exceeded", message.msgtype)
            return self.error(message, "Maximum decompressed byte limit exceeded")
        except SessionReconstructionError as reconstruction_error:
            log.warning(
                "Session reconstruction failed for session %r: code=%s fallback=%s: %s",
                session.id,
                reconstruction_error.code,
                reconstruction_error.fallback,
                reconstruction_error.text,
            )
            return self.error(
                message,
                reconstruction_error.text,
                reconstruction_code=reconstruction_error.code,
                reconstruction_fallback=reconstruction_error.fallback,
            )
        except Exception:
            log.exception("error handling %s message", message.msgtype)
            text = "Unexpected session reconstruction failure" if message.msgtype == "RECONSTRUCT-DOC" \
                else f"Error handling {message.msgtype} message"
            return self.error(message, text)

    def send_message(self, message: Message[Any]) -> Awaitable[None]:
        return self._transport.send_message(message)

    async def close(self, code: int = 1000, reason: str = "") -> None:
        result = self._transport.close(code, reason)
        if inspect.isawaitable(result):
            await result

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
