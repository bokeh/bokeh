#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
''' Display a variety of visual shapes whose attributes can be associated
with data columns from ``ColumnDataSources``.

All these glyphs share a minimal common interface through their base class
``Glyph``:

.. autoclass:: Glyph
    :members:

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

from typing import Any

from ..core.has_props import HasProps, abstract
from ..core.property.color import Color
from ..core.property.container import Dict, List
from ..core.property.instance import Instance
from ..core.property.nullable import Nullable
from ..core.property.primitive import Int, String
from ..model import Model
from .graphics import PathPlacement

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    'ConnectedXYGlyph',
    'FillGlyph',
    'Glyph',
    'HatchGlyph',
    'LineGlyph',
    'RadialGlyph',
    'SupportsPathMarking',
    'TextGlyph',
    'XYGlyph',
)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

@abstract
class Glyph(Model):
    ''' Base class for all glyph models.

    '''

    generated_colors = Dict(String, Color, help="""
    Colors chosen by the plotting API as defaults for this glyph. An authored
    property value takes precedence over both the theme and these defaults.
    """)

    series_index = Nullable(Int, help="""
    The position of this series in the plot's theme color cycle, if assigned
    by the plotting API.
    """)

    def instance_default(self, name: str, fallback: Any) -> Any:
        if name == "generated_colors":
            return fallback
        return self.generated_colors.get(name, fallback)

@abstract
class XYGlyph(Glyph):
    ''' Base class of glyphs with `x` and `y` coordinate attributes.

    '''

@abstract
class RadialGlyph(XYGlyph):
    ''' Base class of glyphs with `x` and `y` coordinate attributes and
    a radius specification.

    '''

@abstract
class ConnectedXYGlyph(XYGlyph):
    ''' Base class of glyphs with `x` and `y` coordinate attributes and
    a connected topology.

    '''

@abstract
class LineGlyph(HasProps):
    ''' Glyphs with line properties

    '''

@abstract
class FillGlyph(HasProps):
    ''' Glyphs with fill properties

    '''

@abstract
class TextGlyph(HasProps):
    ''' Glyphs with text properties

    '''

@abstract
class HatchGlyph(HasProps):
    ''' Glyphs with Hatch properties

    '''

@abstract
class SupportsPathMarking(HasProps):
    """Glyph capability for placing markings along paths."""

    path_markings = List(Instance(PathPlacement), default=[], help="""
    Markings attached to the glyph's paths, such as arrowheads.

    Use ``GlyphRenderer.add_path_marking()`` to configure supported path glyphs
    and their renderer states. Use this property when finer control is needed.
    Path markings participate in hit testing and select their host glyph item.
    """)

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
