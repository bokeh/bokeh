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
    PolarGrid,
    PolarPlot,
    RadialAxis,
    Range1d,
    Line,
    MultiLine,
    Patch,
    Plot,
    PolarMapping,
    PolarSector,
    PolarSubplot,
    Text,
    Scatter,
)
from ._decorators import glyph_method, handle_polar_coordinates
from ._tools import BaseFigureOptions, configure_tools
from .glyph_api import MARKER_SHORTCUTS

if TYPE_CHECKING:
    from .._specs import NumberArg
    from ..models.renderers import GlyphRenderer

__all__ = ("polar_figure",)

DEFAULT_TOOLS: Final = "pan,wheel_zoom,hover,save,reset,help"

class PolarFigureOptions(BaseFigureOptions):
    """ Shared plotting options with defaults for polar figures. """

    tools = Override(default=DEFAULT_TOOLS)

def process_polar_guides(plot: Plot, system: PolarMapping, coordinates: PolarSubplot | None = None) -> None:
    for dimension in ("radial", "angular"):
        axis = RadialAxis(coordinates=coordinates) if dimension == "radial" else AngularAxis(coordinates=coordinates)
        if dimension == "angular" and system.angle_units == "deg":
            axis.ticker = AdaptiveTicker(mantissas=[1, 1.5, 3, 4.5])
        plot.renderers.extend([PolarGrid(axis=axis, coordinates=coordinates), axis])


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

    @glyph_method(Scatter)
    def _scatter(self, **kwargs: Any) -> Any:
        pass

    def scatter(self, *args: Any, **kwargs: Any) -> Any:
        """ Add screen-sized markers at radius and theta positions. """
        handle_polar_coordinates(args, kwargs)
        marker = kwargs.pop("marker", "circle")
        if isinstance(marker, str):
            marker = MARKER_SHORTCUTS.get(marker, marker)
        return self._scatter(*args, marker=marker, **kwargs)

    @glyph_method(Text)
    def _text(self, **kwargs: Any) -> Any:
        pass

    def text(self, *args: Any, **kwargs: Any) -> Any:
        """ Draw screen-sized text at radius and theta positions.

        Use ``angle`` for text rotation, independently of position.
        """
        handle_polar_coordinates(args, kwargs)
        return self._text(*args, **kwargs)

    @glyph_method(Line)
    def _line(self, **kwargs: Any) -> Any:
        pass

    def line(self, *args: Any, **kwargs: Any) -> Any:
        """ Join polar vertices with straight screen-space chords. """
        handle_polar_coordinates(args, kwargs)
        return self._line(*args, **kwargs)

    @glyph_method(Patch)
    def _patch(self, **kwargs: Any) -> Any:
        pass

    def patch(self, *args: Any, **kwargs: Any) -> Any:
        """ Fill polar subpaths joined by straight screen-space chords. """
        handle_polar_coordinates(args, kwargs)
        return self._patch(*args, **kwargs)

    @glyph_method(MultiLine)
    def multi_line(self, *args: Any, **kwargs: Any) -> Any:
        """ Draw independent trajectories from matching radius and angle rows. """
        pass

    @glyph_method(PolarSector)
    def polar_sector(self, *args: Any, **kwargs: Any) -> Any:
        """ Draw annular cells using the context's polar ranges and mapping. """
        pass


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

        process_polar_guides(self, self.coordinate_system)

        configure_tools(self, opts, default_tooltips=[("radius", "$x"), ("theta", "$y")])

    @property
    def plot(self) -> polar_figure:
        return self

    @property
    def coordinates(self) -> None:
        return None

