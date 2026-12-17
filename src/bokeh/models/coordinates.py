#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations

# pyright: reportArgumentType=false

import logging # isort:skip
log = logging.getLogger(__name__)

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------

from ..core.enums import AngleUnits, CardinalDirection, Direction
from ..core.has_props import abstract
from ..core.property.either import Either
from ..core.property.enum import Enum
from ..core.property.instance import Instance, InstanceDefault
from ..core.property.numeric import NonNegative
from ..core.property.primitive import Number
from ..model import Model
from .ranges import DataRange1d, Range
from .scales import LinearScale, Scale

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    "CartesianMapping",
    "CoordinateMapping",
    "PlotMapping",
    "PolarMapping",
)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

@abstract
class PlotMapping(Model):
    """ Range-free configuration for a plot's runtime coordinate transform.

    Concrete plots supply the source ranges and scales. This model does not
    own ranges, scales, or a reference back to the plot.
    """

    @property
    def is_separable(self) -> bool:
        raise NotImplementedError

class CartesianMapping(PlotMapping):
    """ Map independent Cartesian coordinates using the plot's scales.

    Named ranges and scales are selected by the renderer. Replacing a plot's
    ranges or scales rebinds the runtime transform.
    """

    @property
    def is_separable(self) -> bool:
        return True

class CoordinateMapping(Model):
    """ A mapping between two coordinate systems. """

    def get_mapping(self, parent: PlotMapping) -> PlotMapping:
        return parent

    x_source = Instance(Range, default=InstanceDefault(DataRange1d), help="""
    The source range of the horizontal dimension of the new coordinate space.
    """)

    y_source = Instance(Range, default=InstanceDefault(DataRange1d), help="""
    The source range of the vertical dimension of the new coordinate space.
    """)

    x_scale = Instance(Scale, default=InstanceDefault(LinearScale), help="""
    What kind of scale to use to convert x-coordinates from the source (data)
    space into x-coordinates in the target (possibly screen) coordinate space.
    """)

    y_scale = Instance(Scale, default=InstanceDefault(LinearScale), help="""
    What kind of scale to use to convert y-coordinates from the source (data)
    space into y-coordinates in the target (possibly screen) coordinate space.
    """)

    x_target = Instance(Range, help="""
    The horizontal range to map x-coordinates in the target coordinate space.
    """)

    y_target = Instance(Range, help="""
    The vertical range to map y-coordinates in the target coordinate space.
    """)

class PolarMapping(PlotMapping):
    """ Configure a polar transform using ranges owned by a PolarPlot.

    Polar glyph radius values represent distances and theta values represent
    angles in ``angle_units``. This mapping owns orientation and padding settings.
    """

    @property
    def is_separable(self) -> bool:
        return False

    angle_units = Enum(AngleUnits, default="deg", help="""
    Units for input angles and angular range bounds.
    """)

    zero_angle = Either(Enum(CardinalDirection), Number, default="east", help="""
    Position of angle zero. Accepts a cardinal name or a numeric angle in
    angle_units, measured counterclockwise from east, independently of direction.
    """)

    direction = Enum(Direction, default="anticlock", help="""
    Direction of increasing angles.
    """)

    padding = NonNegative(Number, default=40, help="""
    Space in screen pixels reserved inside the frame for polar tick labels.
    Increase this for long labels or larger fonts. Labels are clipped at the
    frame boundary. Sectors retain the full-circle center and radius.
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
