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

from typing import TYPE_CHECKING

from ..core.has_props import HasProps, abstract
from ..core.property.container import List
from ..core.property.instance import Instance
from ..model import Model
from .graphics import PathPlacement

# <generated: tools/codegen/inits.py>
if TYPE_CHECKING:
    from abc import abstractmethod
    from typing import Unpack

    from ..inits import (
        ConnectedXYGlyphInit,
        FillGlyphInit,
        GlyphInit,
        HatchGlyphInit,
        LineGlyphInit,
        RadialGlyphInit,
        SupportsPathMarkingInit,
        TextGlyphInit,
        XYGlyphInit,
    )
# </generated>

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

    # <generated: tools/codegen/inits.py>
    if TYPE_CHECKING:
        @abstractmethod
        def __init__(self, **kwargs: Unpack[GlyphInit]) -> None: ...
    # </generated>

@abstract
class XYGlyph(Glyph):
    ''' Base class of glyphs with `x` and `y` coordinate attributes.

    '''

    # <generated: tools/codegen/inits.py>
    if TYPE_CHECKING:
        @abstractmethod
        def __init__(self, **kwargs: Unpack[XYGlyphInit]) -> None: ...
    # </generated>

@abstract
class RadialGlyph(XYGlyph):
    ''' Base class of glyphs with `x` and `y` coordinate attributes and
    a radius specification.

    '''

    # <generated: tools/codegen/inits.py>
    if TYPE_CHECKING:
        @abstractmethod
        def __init__(self, **kwargs: Unpack[RadialGlyphInit]) -> None: ...
    # </generated>

@abstract
class ConnectedXYGlyph(XYGlyph):
    ''' Base class of glyphs with `x` and `y` coordinate attributes and
    a connected topology.

    '''

    # <generated: tools/codegen/inits.py>
    if TYPE_CHECKING:
        @abstractmethod
        def __init__(self, **kwargs: Unpack[ConnectedXYGlyphInit]) -> None: ...
    # </generated>

@abstract
class LineGlyph(HasProps):
    ''' Glyphs with line properties

    '''

    # <generated: tools/codegen/inits.py>
    if TYPE_CHECKING:
        @abstractmethod
        def __init__(self, **kwargs: Unpack[LineGlyphInit]) -> None: ...
    # </generated>

@abstract
class FillGlyph(HasProps):
    ''' Glyphs with fill properties

    '''

    # <generated: tools/codegen/inits.py>
    if TYPE_CHECKING:
        @abstractmethod
        def __init__(self, **kwargs: Unpack[FillGlyphInit]) -> None: ...
    # </generated>

@abstract
class TextGlyph(HasProps):
    ''' Glyphs with text properties

    '''

    # <generated: tools/codegen/inits.py>
    if TYPE_CHECKING:
        @abstractmethod
        def __init__(self, **kwargs: Unpack[TextGlyphInit]) -> None: ...
    # </generated>

@abstract
class HatchGlyph(HasProps):
    ''' Glyphs with Hatch properties

    '''

    # <generated: tools/codegen/inits.py>
    if TYPE_CHECKING:
        @abstractmethod
        def __init__(self, **kwargs: Unpack[HatchGlyphInit]) -> None: ...
    # </generated>

@abstract
class SupportsPathMarking(HasProps):
    """Glyph capability for placing markings along paths."""

    path_markings = List(Instance(PathPlacement), default=[], help="""
    Markings attached to the glyph's paths, such as arrowheads.

    Use ``GlyphRenderer.add_path_marking()`` to configure supported path glyphs
    and their renderer states. Use this property when finer control is needed.
    Path markings participate in hit testing and select their host glyph item.
    """)

    # <generated: tools/codegen/inits.py>
    if TYPE_CHECKING:
        @abstractmethod
        def __init__(self, **kwargs: Unpack[SupportsPathMarkingInit]) -> None: ...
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
