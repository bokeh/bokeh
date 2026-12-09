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

from math import isfinite, pi
from numbers import Real
from typing import TYPE_CHECKING, Any

from ..core.enums import AngleUnits, CardinalDirection, Direction
from ..core.has_props import abstract
from ..core.property.either import Either
from ..core.property.enum import Enum
from ..core.property.instance import Instance, InstanceDefault
from ..core.property.numeric import NonNegative
from ..core.property.primitive import Float
from ..core.property.readonly import Readonly
from ..core.validation import error
from ..core.validation.errors import INVALID_PROPERTY_VALUE
from ..model import Model
from .ranges import DataRange1d, FactorRange, Range, Range1d
from .scales import LinearScale, Scale

if TYPE_CHECKING:
    from ..document.origin import Setter

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    "CartesianMapping",
    "CoordinateMapping",
    "CoordinateContext",
    "PolarSubplot",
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

class CartesianMapping(PlotMapping):
    """ Map independent Cartesian coordinates using the plot's scales.

    Named ranges and scales are selected by the renderer. Replacing a plot's
    ranges or scales rebinds the runtime transform.
    """

@abstract
class CoordinateContext(Model):
    """ A source owner embedded in a Cartesian plot's target rectangle. """

    x_target = Instance(Range, help="Horizontal target range in parent data coordinates.")
    y_target = Instance(Range, help="Vertical target range in parent data coordinates.")

class CoordinateMapping(CoordinateContext):
    """ A Cartesian mapping between source and target coordinate spaces. """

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

class PolarMapping(PlotMapping):
    """ Configure a polar transform using ranges owned by a PolarPlot.

    Glyph x values represent radii and y values represent angles in
    ``angle_units``. This mapping owns orientation and padding settings.
    """

    angle_units = Enum(AngleUnits, default="deg", help="""
    Units for input angles and angular range bounds.
    """)

    zero_angle = Either(Enum(CardinalDirection), Float, default="east", help="""
    Position of angle zero. Accepts a cardinal name or a numeric angle in
    angle_units, measured counterclockwise from east, independently of direction.
    """)

    direction = Enum(Direction, default="anticlock", help="""
    Direction of increasing angles.
    """)

    padding = NonNegative(Float, default=40, help="""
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


def mapping_theme_guard(property_values: dict[str, Any], kind: str) -> None:
    if "coordinate_system" in property_values:
        raise RuntimeError(f"{kind}.coordinate_system is a readonly property. Set it during construction")


def mapping_json_guard(owner: Model, name: str, kind: str) -> None:
    if name == "coordinate_system" and any(name in values for values in (
        owner._property_values, owner._materialized_defaults, owner._materialized_themed_defaults,
    )):
        raise RuntimeError(f"{kind}.coordinate_system is a readonly property. Set it during construction")


def polar_range_error(r: Range1d, a: Range1d | FactorRange, mapping: PolarMapping, kind: str, owner: Model) -> str | None:
    if isinstance(a, FactorRange):
        if not a.factors or not all(isinstance(factor, str) for factor in a.factors):
            return f"{kind} angular factors must be nonempty and flat [{owner}]"
    values = (r.start, r.end) if isinstance(a, FactorRange) else (r.start, r.end, a.start, a.end)
    if not all(isinstance(value, Real) for value in values):
        return f"{kind} range limits must be numeric [{owner}]"
    limits = tuple(float(value) for value in values)
    r0, r1 = limits[:2]
    period = dict(deg=360, rad=2*pi, grad=400, turn=1)[mapping.angle_units]
    if not all(isfinite(v) for v in limits):
        return f"{kind} range limits must be finite [{owner}]"
    if r0 < 0 or r1 <= r0:
        return f"{kind} radial limits must be nonnegative and increasing [{owner}]"
    if isinstance(a, FactorRange):
        return None
    a0, a1 = limits[2:]
    if not 0 < a1 - a0 <= period*(1 + 1e-10):
        return (f"{kind} angular limits must increase and span at most one revolution in angle_units. "
                f"Set angular_range explicitly when changing angle_units [{owner}]")
    return None


class PolarSubplot(CoordinateContext):
    """ Local polar ranges embedded in a Cartesian parent rectangle.

    This context owns its ranges and a construction-fixed, range-free mapping.
    It has no canvas, toolbar, or independent view camera.
    """

    coordinate_system = Readonly(Instance(PolarMapping), default=InstanceDefault(PolarMapping))
    radial_range = Instance(Range1d, default=InstanceDefault(Range1d, start=0, end=1))
    angular_range = Instance(Range1d, default=InstanceDefault(Range1d, start=0, end=360))

    def __init__(self, **kwargs: Any) -> None:
        super().__init__(**kwargs)
        _ = self.coordinate_system

    def apply_theme(self, property_values: dict[str, Any]) -> None:
        mapping_theme_guard(property_values, "PolarSubplot")
        super().apply_theme(property_values)

    def _set_from_json(self, name: str, value: Any, *, setter: Setter | None = None) -> None:
        mapping_json_guard(self, name, "PolarSubplot")
        super()._set_from_json(name, value, setter=setter)

    @error(INVALID_PROPERTY_VALUE)
    def _check_polar_ranges(self) -> str | None:
        return polar_range_error(self.radial_range, self.angular_range, self.coordinate_system, "PolarSubplot", self)
