#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license text is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
''' Origin of an incoming document patch. '''

from __future__ import annotations

from dataclasses import dataclass, field
from typing import TYPE_CHECKING

if TYPE_CHECKING:
    from ..client.session import ClientSession
    from ..server.connection import ServerConnection
    from ..server.session import ServerSession


@dataclass(frozen=True)
class Setter:
    ''' Identify an incoming patch by its session or an opaque token. '''

    session: ClientSession | ServerSession | None = None
    connection: ServerConnection | None = None
    _token: object | None = field(default=None, init=False)

    def __post_init__(self) -> None:
        if self.session is None:
            object.__setattr__(self, "_token", object())
