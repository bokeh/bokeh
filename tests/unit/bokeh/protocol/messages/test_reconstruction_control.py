#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

from __future__ import annotations

# Bokeh imports
from bokeh.protocol import (
    ack,
    error,
    reconstruct_complete,
    reconstruct_decline,
    session_token,
)


def test_ack_can_request_client_reconstruction() -> None:
    message = ack(
        session_reconstruction=True,
        reconstruction_max_bytes=1024,
        reconstruction_max_models=100,
    )

    assert message.msgtype == "ACK"
    assert message.content == {
        "session_reconstruction": True,
        "reconstruction_max_bytes": 1024,
        "reconstruction_max_models": 100,
    }

def test_ack_can_advertise_reconstruction_without_requesting_a_snapshot() -> None:
    assert ack(reconstruction_enabled=True).content == {"reconstruction_enabled": True}
    assert ack(reconstruction_enabled=True, reconstruction_code="resource_limit").content == {
        "reconstruction_enabled": True, "reconstruction_code": "resource_limit",
    }

def test_ack_omits_disabled_reconstruction_fields() -> None:
    assert ack().content == {}
    assert ack(session_token="renewed").content == {"session_token": "renewed"}

def test_error_can_report_safe_reconstruction_fallback() -> None:
    message = error(
        "request",
        "The document is incompatible",
        reconstruction_code="incompatible_graph",
        reconstruction_fallback=True,
    )

    assert message.content == {
        "text": "The document is incompatible",
        "traceback": None,
        "reconstruction_code": "incompatible_graph",
        "reconstruction_fallback": True,
    }

def test_reconstruction_control_messages_are_empty_requests() -> None:
    assert reconstruct_decline().msgtype == "RECONSTRUCT-DECLINE"
    assert reconstruct_decline().content == {}
    assert reconstruct_complete().msgtype == "RECONSTRUCT-COMPLETE"
    assert reconstruct_complete().content == {}

def test_session_token_message_carries_a_rotated_token() -> None:
    message = session_token("renewed")

    assert message.msgtype == "SESSION-TOKEN"
    assert message.content == {"token": "renewed"}
