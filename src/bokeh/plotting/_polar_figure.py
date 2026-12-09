#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
""" High-level plotting for polar coordinates. """
from __future__ import annotations

from typing import TYPE_CHECKING, Any, Final

from ..core.property.override import Override
from ..models import (
    AdaptiveTicker,
    AngularAxis,
    CategoricalTicker,
    CategoricalTickFormatter,
    FactorRange,
    Line,
    MultiLine,
    Patch,
    Plot,
    PolarGrid,
    PolarMapping,
    PolarPlot,
    PolarSector,
    PolarSubplot,
    RadialAxis,
    Range1d,
    Scatter,
    Text,
)
from ._decorators import glyph_method
from ._tools import BaseFigureOptions, configure_tools
from .glyph_api import resolve_marker_shortcut

if TYPE_CHECKING:
    from .._specs import NumberArg
    from ..models.renderers import GlyphRenderer

__all__ = ("polar_figure",)

DEFAULT_TOOLS: Final = "pan,wheel_zoom,hover,save,reset,help"

class PolarFigureOptions(BaseFigureOptions):
    """ Shared plotting options with defaults for polar figures. """

    tools = Override(default=DEFAULT_TOOLS)

def process_polar_guides(plot: Plot, system: PolarMapping, coordinates: PolarSubplot | None = None,
                         angular_range: Range1d | FactorRange | None = None) -> None:
    for dimension in ("radial", "angular"):
        axis = RadialAxis(coordinates=coordinates) if dimension == "radial" else AngularAxis(coordinates=coordinates)
        if dimension == "angular":
            if isinstance(angular_range, FactorRange):
                axis.ticker = CategoricalTicker()
                axis.formatter = CategoricalTickFormatter()
            elif system.angle_units == "deg":
                axis.ticker = AdaptiveTicker(mantissas=[1, 1.5, 3, 4.5])
        plot.renderers.extend([PolarGrid(axis=axis, coordinates=coordinates), axis])


def normalize_polar_coordinates(kwargs: dict[str, Any]) -> None:
    if "radius" in kwargs or "theta" in kwargs:
        if "x" in kwargs or "y" in kwargs:
            raise ValueError("Use either radius and theta or x and y for polar coordinates")
        if "radius" not in kwargs or "theta" not in kwargs:
            raise ValueError("Polar glyph requires radius and theta together")
        kwargs["x"] = kwargs.pop("radius")
        kwargs["y"] = kwargs.pop("theta")


def normalize_polar_scatter(kwargs: dict[str, Any]) -> None:
    normalize_polar_coordinates(kwargs)
    resolve_marker_shortcut(kwargs)


class PolarGlyphAPI:
    """ The supported polar glyph API, shared by figures and local contexts. """

    def __init__(self, plot: Plot | None = None, coordinates: PolarSubplot | None = None) -> None:
        self._plot = plot
        self._coordinates = coordinates

    @property
    def plot(self) -> Plot:
        if self._plot is None:
            raise ValueError("Polar glyphs require a parent plot")
        return self._plot

    @property
    def coordinates(self) -> PolarSubplot | None:
        return self._coordinates

    @glyph_method(Scatter, preprocess=normalize_polar_scatter)
    def scatter(self, *args: NumberArg, **kwargs: Any) -> GlyphRenderer[Scatter]:
        """ Add screen-sized markers at radius and theta positions. Use angle for marker rotation. """
        raise NotImplementedError

    @glyph_method(Text, preprocess=normalize_polar_coordinates)
    def text(self, *args: object, **kwargs: Any) -> GlyphRenderer[Text]:
        """ Draw screen-sized text at radius and theta positions. Use angle for text rotation. """
        raise NotImplementedError

    @glyph_method(Line, preprocess=normalize_polar_coordinates)
    def line(self, *args: NumberArg, **kwargs: Any) -> GlyphRenderer[Line]:
        """ Join polar vertices with straight screen-space chords. """
        raise NotImplementedError

    @glyph_method(Patch, preprocess=normalize_polar_coordinates)
    def patch(self, *args: NumberArg, **kwargs: Any) -> GlyphRenderer[Patch]:
        """ Fill polar subpaths joined by straight screen-space chords. """
        raise NotImplementedError

    @glyph_method(MultiLine)
    def multi_line(self, *args: object, **kwargs: Any) -> GlyphRenderer[MultiLine]:
        """ Draw independent trajectories from matching radius and theta rows. """
        raise NotImplementedError

    @glyph_method(PolarSector)
    def polar_sector(self, *args: NumberArg, **kwargs: Any) -> GlyphRenderer[PolarSector]:
        """ Draw annular cells using the context's polar ranges and mapping. """
        raise NotImplementedError


class polar_figure(PolarPlot, PolarGlyphAPI):
    """ Create a polar plot with radial and angular ranges and scatter glyphs.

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

        process_polar_guides(self, self.coordinate_system, angular_range=self.angular_range)

        configure_tools(self, opts, default_tooltips=[("radius", "$x"), ("theta", "$y")])

    @property
    def plot(self) -> polar_figure:
        return self

    @property
    def coordinates(self) -> None:
        return None
