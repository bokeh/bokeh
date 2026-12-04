#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
""" Various kinds of panels. """

#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations

import logging # isort:skip
log = logging.getLogger(__name__)

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------

from typing import TYPE_CHECKING

from ...core.property.auto import Auto
from ...core.property.either import Either
from ...core.property.instance import Instance
from ...core.property.primitive import Int
from ...core.property.required import Required
from ...core.property_aliases import Anchor
from ..nodes import Coordinate, Node
from .panes import Pane

# <generated: tools/codegen/inits.py>
if TYPE_CHECKING:
    from typing import Unpack

    from ...inits import PanelInit
# </generated>

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    "Panel",
)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

class Panel(Pane):
    """ A DOM-based UI element that allows for controlling its bounding box. """

    position = Required(Instance(Coordinate), help="""
    A computed coordinate representing the position of this panel, either
    with respect to its parent or the viewport of a web browser.
    """)

    anchor = Anchor(default="top_left", help="""
    The anchor point this panel is positioned at.

    This can be either a named anchor like ``"top_left"`` or ``"center"``,
    or a tuple of named positions or percentages along the axes of the panel
    """)

    width = Either(Auto, Int, Instance(Node), help="""
    A computed value defining the width of the panel.

    Use ``"auto"`` to let CSS determine the width (based on a stylesheet).
    """)

    height = Either(Auto, Int, Instance(Node), help="""
    A computed value defining the height of the panel.

    Use ``"auto"`` to let CSS determine the height (based on a stylesheet).
    """)

    # <generated: tools/codegen/inits.py>
    if TYPE_CHECKING:
        def __init__(self, **kwargs: Unpack[PanelInit]) -> None: ...
    # </generated>

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
