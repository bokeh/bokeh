#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

from typing import Unpack

from ...core.enums import LocationType as Location
from ...core.property_aliases import CSSLengthType as CSSLength
from .panes import Pane, _PaneInit

class _DrawerInit(_PaneInit, total=False):
    location: Location
    open: bool
    size: float | CSSLength
    resizable: bool

class Drawer(Pane):
    def __init__(self, **kwargs: Unpack[_DrawerInit]) -> None: ...

    location: Location = ...
    open: bool = ...
    size: float | CSSLength = ...
    resizable: bool = ...
