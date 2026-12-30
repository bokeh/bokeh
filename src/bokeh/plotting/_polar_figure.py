#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
""" High-level plotting for polar coordinates. """
from __future__ import annotations

from typing import Any, Final

from ..core.property.override import Override
from ..models import (
    AdaptiveTicker,
    AngularAxis,
    CategoricalTicker,
    CategoricalTickFormatter,
    FactorRange,
    PolarGrid,
    PolarPlot,
    RadialAxis,
    Range1d,
)
from ._tools import BaseFigureOptions, configure_tools
from .polar_glyph_api import PolarGlyphAPI

__all__ = ("polar_figure",)

DEFAULT_TOOLS: Final = "pan,wheel_zoom,hover,save,reset,help"

class PolarFigureOptions(BaseFigureOptions):
    """ Shared plotting options with defaults for polar figures. """

    tools = Override(default=DEFAULT_TOOLS)

class polar_figure(PolarPlot, PolarGlyphAPI):
    """ Create a polar plot with radial and angular ranges and native polar glyphs.

    Ranges belong to the plot. Configure angle units and orientation on its
    construction-fixed ``coordinate_system`` mapping.

    .. bokeh-options:: PolarFigureOptions
        :module: bokeh.plotting._polar_figure
    """

    __view_model__ = "PolarFigure"

    def __init__(self, **kwargs: Any) -> None:
        opts = PolarFigureOptions(kwargs)

        for name in ("radial_range", "angular_range"):
            value = kwargs.get(name)
            if isinstance(value, (tuple, list)):
                kwargs[name] = Range1d(*value)

        if opts.tools is None:
            kwargs.setdefault("toolbar_location", None)
        kwargs.setdefault("outline_line_color", None)

        super().__init__(**kwargs)

        radial_axis = RadialAxis()
        angular_axis = AngularAxis()
        if isinstance(self.angular_range, FactorRange):
            angular_axis.ticker = CategoricalTicker()
            angular_axis.formatter = CategoricalTickFormatter()
        elif self.coordinate_system.angle_units == "deg":
            angular_axis.ticker = AdaptiveTicker(mantissas=[1, 1.5, 3, 4.5])

        self.renderers.extend([
            PolarGrid(axis=radial_axis), radial_axis,
            PolarGrid(axis=angular_axis), angular_axis,
        ])

        configure_tools(self, opts, default_tooltips=[("radius", "$radius"), ("theta", "$theta")])

    @property
    def plot(self) -> polar_figure:
        return self

    @property
    def coordinates(self) -> None:
        return None
