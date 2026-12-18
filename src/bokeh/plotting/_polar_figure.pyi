from typing import Unpack

from .._specs import AngleArg, MarkerArg, NumberArg, PositionArg, SizeArg
from ..models.coordinates import PolarMapping
from ..models.glyphs import PolarScatter
from ..models.plots import PlotInit, PolarPlot
from ..models.ranges import FactorRange, Range1d
from ..models.renderers import GlyphRenderer
from ..models.sources import ColumnDataSource, DataDictLike, IndexedDataSource
from ._figure import BaseFigureOptions
from .glyph_api_types import ScatterArgs

class PolarFigureOptions(BaseFigureOptions, PlotInit, total=False):
    radial_range: Range1d | tuple[float, float]
    angular_range: Range1d | FactorRange | tuple[float, float]
    coordinate_system: PolarMapping

class polar_figure(PolarPlot):
    def __init__(self, **kwargs: Unpack[PolarFigureOptions]) -> None: ...
    def scatter[SourceType: IndexedDataSource = ColumnDataSource](self,
        radius: NumberArg = "radius",
        theta: PositionArg = "theta",
        size: SizeArg = 4,
        angle: AngleArg = 0.0,
        marker: MarkerArg = "circle",
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[ScatterArgs],
    ) -> GlyphRenderer[PolarScatter, SourceType]: ...
    @property
    def plot(self) -> polar_figure: ...
    @property
    def coordinates(self) -> None: ...
