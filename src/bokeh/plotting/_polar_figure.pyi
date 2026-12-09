from typing import Unpack

from .._specs import (
    AngleArg,
    FloatArg,
    MarkerArg,
    NumberArg,
    PositionArg,
    SizeArg,
    StringArg,
)
from ..models.coordinates import PolarMapping, PolarSubplot
from ..models.glyphs import Line, MultiLine, Patch, PolarSector, Scatter, Text
from ..models.plots import Plot, PlotInit, PolarPlot
from ..models.ranges import FactorRange, Range1d
from ..models.renderers import GlyphRenderer
from ._figure import BaseFigureOptions
from .glyph_api_types import (
    FillVisuals,
    GlyphArgs,
    HatchVisuals,
    LineArgs,
    LineVisuals,
    MultiLineArgs,
    PatchArgs,
    ScatterArgs,
    TextArgs,
)

class PolarScatterArgs(ScatterArgs, total=False):
    x: NumberArg
    y: PositionArg
    radius: NumberArg
    theta: PositionArg
    angle: AngleArg
    size: SizeArg
    marker: MarkerArg

class PolarFigureOptions(BaseFigureOptions, PlotInit, total=False):
    radial_range: Range1d | tuple[float, float]
    angular_range: Range1d | FactorRange | tuple[float, float]
    coordinate_system: PolarMapping

class PolarTextArgs(TextArgs, total=False):
    x: NumberArg
    y: PositionArg
    radius: NumberArg
    theta: PositionArg
    angle: AngleArg
    text: StringArg
    x_offset: FloatArg
    y_offset: FloatArg

class PolarLineArgs(LineArgs, total=False):
    x: NumberArg
    y: PositionArg
    radius: NumberArg
    theta: PositionArg

class PolarPatchArgs(PatchArgs, total=False):
    x: NumberArg
    y: PositionArg
    radius: NumberArg
    theta: PositionArg

class PolarSectorArgs(GlyphArgs, LineVisuals, FillVisuals, HatchVisuals, total=False):
    pass

class PolarGlyphAPI:
    def __init__(self, plot: Plot, coordinates: PolarSubplot) -> None: ...
    def scatter(self, *args: NumberArg, **kwargs: Unpack[PolarScatterArgs]) -> GlyphRenderer[Scatter]: ...
    def text(self, *args: object, **kwargs: Unpack[PolarTextArgs]) -> GlyphRenderer[Text]: ...
    def line(self, *args: object, **kwargs: Unpack[PolarLineArgs]) -> GlyphRenderer[Line]: ...
    def patch(self, *args: object, **kwargs: Unpack[PolarPatchArgs]) -> GlyphRenderer[Patch]: ...
    def multi_line(self, xs: object = ..., ys: object = ..., **kwargs: Unpack[MultiLineArgs]) -> GlyphRenderer[MultiLine]: ...
    def polar_sector(self, inner_radius: NumberArg = ..., outer_radius: NumberArg = ...,
                     start_angle: NumberArg = ..., end_angle: NumberArg = ...,
                     **kwargs: Unpack[PolarSectorArgs]) -> GlyphRenderer[PolarSector]: ...
    @property
    def plot(self) -> Plot: ...
    @property
    def coordinates(self) -> PolarSubplot | None: ...

class polar_figure(PolarPlot, PolarGlyphAPI):
    def __init__(self, **kwargs: Unpack[PolarFigureOptions]) -> None: ...
    def scatter(self, *args: PositionArg, **kwargs: Unpack[PolarScatterArgs]) -> GlyphRenderer[Scatter]: ...
    @property
    def plot(self) -> polar_figure: ...
    @property
    def coordinates(self) -> None: ...

def process_polar_guides(plot: Plot, system: PolarMapping, coordinates: PolarSubplot | None = ...) -> None: ...
