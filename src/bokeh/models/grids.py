#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
''' A guide renderer for displaying grid lines on Bokeh plots.

'''

#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations

# pyright: reportAbstractUsage=false, reportAssignmentType=false

import logging # isort:skip
log = logging.getLogger(__name__)

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------

from ..core.property.auto import Auto
from ..core.property.container import Seq, Tuple
from ..core.property.either import Either
from ..core.property.include import Include
from ..core.property.instance import Instance
from ..core.property.nullable import Nullable
from ..core.property.override import Override
from ..core.property.primitive import Float, Int, Number
from ..core.property_mixins import ScalarFillProps, ScalarHatchProps, ScalarLineProps
from .axes import Axis, PolarAxis
from .renderers import GuideRenderer
from .tickers import FixedTicker, Ticker

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    'Grid',
    'PolarGrid',
)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

class Grid(GuideRenderer):
    ''' Display horizontal or vertical grid lines at locations
    given by a supplied ``Ticker``.

    '''

    dimension = Int(0, help="""
    Which dimension the Axis Grid lines will intersect. The
    x-axis is dimension 0 (vertical Grid lines) and the y-axis
    is dimension 1 (horizontal Grid lines).
    """)

    bounds = Either(Auto, Tuple(Float, Float), help="""
    Bounds for the rendered grid lines. By default, a grid will look for a
    corresponding axis to ask for bounds. If one cannot be found, the grid
    will span the entire visible range.
    """)

    cross_bounds = Either(Auto, Tuple(Float, Float), help="""
    Bounds for the rendered grid lines in the orthogonal direction. By default,
    a grid will span the entire visible range.
    """)

    axis = Nullable(Instance(Axis), help="""
    An Axis to delegate ticking to. If the ticker property is None, then the
    Grid will use the ticker on the specified axis for computing where to draw
    grid lines. Otherwise, it ticker is not None, it will take precedence over
    any Axis.
    """)

    ticker = Nullable(Instance(Ticker), help="""
    A Ticker to use for computing locations for the Grid lines.
    """).accepts(Seq(Number), lambda ticks: FixedTicker(ticks=ticks))

    grid_props = Include(ScalarLineProps, prefix="grid", help="""
    The {prop} of the Grid lines.
    """)

    _grid_line_color = Override(default='#e5e5e5')

    minor_grid_props = Include(ScalarLineProps, prefix="minor_grid", help="""
    The {prop} of the minor Grid lines.
    """)

    _minor_grid_line_color = Override(default=None)

    band_fill_props = Include(ScalarFillProps, prefix="band", help="""
    The {prop} of alternating bands between Grid lines.
    """)

    _band_fill_alpha = Override(default=0)

    _band_fill_color = Override(default=None)

    band_hatch_props = Include(ScalarHatchProps, prefix="band", help="""
    The {prop} of alternating bands between Grid lines.
    """)

    hover_grid_props = Include(ScalarLineProps, prefix="hover_grid", help="""
    The {prop} of the Grid lines when hovered over.

    A grid line is hovered over when the pointer is within a few pixels of it,
    or when the corresponding major tick or tick label of an axis along the same
    dimension and using the same ranges is hovered over.

    Hover visuals replace their regular counterparts when enabled, so all
    relevant hover properties have to be set, not only those that differ.
    """)

    _hover_grid_line_color = Override(default=None)

    hover_minor_grid_props = Include(ScalarLineProps, prefix="hover_minor_grid", help="""
    The {prop} of the minor Grid lines when hovered over.

    A minor grid line is hovered over when the pointer is within a few pixels
    of it, or when the corresponding minor tick of an axis along the same
    dimension and using the same ranges is hovered over.
    """)

    _hover_minor_grid_line_color = Override(default=None)

    hover_band_fill_props = Include(ScalarFillProps, prefix="hover_band", help="""
    The {prop} of the band between Grid lines that is hovered over.
    """)

    _hover_band_fill_color = Override(default=None)

    hover_band_hatch_props = Include(ScalarHatchProps, prefix="hover_band", help="""
    The {prop} of the band between Grid lines that is hovered over.
    """)

    _level = Override(default="underlay")

class PolarGrid(GuideRenderer):
    """ Draw rings or spokes at the major ticks of one polar axis.

    A radial axis produces rings, and an angular axis produces spokes. Use
    separate ``PolarGrid`` instances to style the two independently. Polar
    figures create both, available as ``radial_grid`` and ``angular_grid``.
    """

    axis = Instance(PolarAxis, help="""
    Axis supplying the tick locations and determining the grid shape. A
    RadialAxis produces rings, and an AngularAxis produces spokes.
    """)

    grid_props = Include(ScalarLineProps, prefix="grid", help="""
    Appearance of this grid's lines. Other PolarGrid instances have independent
    visuals, so rings and spokes can have different colors and line styles.
    """)

    _grid_line_color = Override(default="#e5e5e5")
    _level = Override(default="underlay")

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
