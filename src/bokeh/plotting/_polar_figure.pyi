from typing import Unpack

from ..models.coordinates import PolarMapping
from ..models.plots import PlotInit, PolarPlot
from ..models.ranges import FactorRange, Range1d
from ._figure import BaseFigureOptions
from .polar_glyph_api import PolarGlyphAPI

class PolarFigureOptions(BaseFigureOptions, PlotInit, total=False):
    radial_range: Range1d | tuple[float, float]
    angular_range: Range1d | FactorRange | tuple[float, float]
    coordinate_system: PolarMapping

class polar_figure(PolarPlot, PolarGlyphAPI):
    def __init__(self, **kwargs: Unpack[PolarFigureOptions]) -> None: ...
    @property
    def plot(self) -> polar_figure: ...
    @property
    def coordinates(self) -> None: ...
