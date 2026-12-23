#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

# pyright: reportIncompatibleVariableOverride=false

from typing import (
    TYPE_CHECKING,
    Any,
    Literal,
    Sequence,
    TypedDict,
    Unpack,
)

import cartopy.crs as ccrs
import numpy as np
import numpy.typing as npt

if TYPE_CHECKING: # to work around ruff(TID253)
    from narwhals.stable.v1.typing import IntoDataFrame, IntoSeries
    from pandas import DataFrame
    from pandas.core.groupby import GroupBy

from .._types import (
    Color,
    Datetime,
    TextLike,
    TimeDelta,
)
from ..core.enums import (
    AutoType as Auto,
    HexTileOrientationType as HexTileOrientation,
    HorizontalLocationType as HorizontalLocation,
    PaletteType as Palette,
    VerticalLocationType as VerticalLocation,
)
from ..models.dom import Template
from ..models.glyphs import (
    Geometry,
    HArea,
    HBar,
    HexTile,
    Line,
    VArea,
    VBar,
)
from ..models.graphs import LayoutProvider
from ..models.plots import XYPlot, _XYPlotInit
from ..models.ranges import Range
from ..models.renderers import ContourRenderer, GlyphRenderer, GraphRenderer
from ..models.renderers.glyph_renderer import ColumnSourceRenderer
from ..models.scales import Scale
from ..models.sources import (
    ColumnDataSource,
    DataDictLike,
    GraphEdges,
    GraphNodes,
    IndexedDataSource,
)
from ..models.tools import (
    Drag,
    GestureTool,
    InspectTool,
    Scroll,
    Tap,
    Tool,
)
from ..util.datatypes import SequenceLike
from ._geo_feature import GeoGeometryArgs
from .glyph_api import GlyphAPI
from .glyph_api_types import LineArgs, MultiLineArgs

type EagerDataFrame = IntoDataFrame
type EagerSeries = IntoSeries

class BaseFigureOptions(TypedDict, total=False):
    tools: str | Sequence[str | Tool] | None
    active_drag: Auto | str | Drag | None
    active_inspect: Auto | str | InspectTool | Sequence[InspectTool] | None
    active_scroll: Auto | str | Scroll | None
    active_tap: Auto | str | Tap | None
    active_multi: Auto | str | GestureTool | None
    tooltips: Template | str | list[tuple[str, str]] | None

class CartesianFigureOptions(BaseFigureOptions, _XYPlotInit, total=False):
    x_minor_ticks: Auto | int
    y_minor_ticks: Auto | int
    x_axis_location: VerticalLocation | None
    y_axis_location: HorizontalLocation | None
    x_axis_label: TextLike | None
    y_axis_label: TextLike | None

type RangeLike = (
    Range |
    tuple[float, float] |
    tuple[Datetime, Datetime] |
    tuple[TimeDelta, TimeDelta] |
    Sequence[str] |
    EagerSeries |
    GroupBy[Any]
)

type AxisType = Auto | Literal["linear", "log", "datetime", "timedelta", "mercator"] | None

class FigureOptions(CartesianFigureOptions, total=False):
    # Widening XYPlot's ``Range`` is safe, because these options are only consumed.
    x_range: RangeLike  # type: ignore[misc]
    y_range: RangeLike  # type: ignore[misc]
    x_axis_type: AxisType
    y_axis_type: AxisType

class figure(XYPlot, GlyphAPI):
    def __init__(self, **kwargs: Unpack[FigureOptions]) -> None: ...

    def subplot(self,
        *,
        x_source: Range | None = ...,
        y_source: Range | None = ...,
        x_scale: Scale | None = ...,
        y_scale: Scale | None = ...,
        x_target: Range,
        y_target: Range,
    ) -> GlyphAPI: ...

    def hexbin(self,
        x: npt.NDArray[np.floating],
        y: npt.NDArray[np.floating],
        size: float,
        orientation: HexTileOrientation = "pointytop",
        palette: Palette = "Viridis256",
        line_color: Color | None = None,
        fill_color: Color | None = None,
        aspect_scale: float = 1,
        **kwargs: Any, # TODO Unpack[HexTileArgs]
    ) -> tuple[ColumnSourceRenderer[HexTile], DataFrame]: ...

    def harea_stack[SourceType: IndexedDataSource = ColumnDataSource](self, stackers: SequenceLike[str], *,
        source: SourceType | DataDictLike | None = None, **kw: Any) -> list[GlyphRenderer[HArea, SourceType]]: ...

    def varea_stack[SourceType: IndexedDataSource = ColumnDataSource](self, stackers: SequenceLike[str], *,
        source: SourceType | DataDictLike | None = None, **kw: Any) -> list[GlyphRenderer[VArea, SourceType]]: ...

    def hbar_stack[SourceType: IndexedDataSource = ColumnDataSource](self, stackers: SequenceLike[str], *,
        source: SourceType | DataDictLike | None = None, **kw: Any) -> list[GlyphRenderer[HBar, SourceType]]: ...

    def vbar_stack[SourceType: IndexedDataSource = ColumnDataSource](self, stackers: SequenceLike[str], *,
        source: SourceType | DataDictLike | None = None, **kw: Any) -> list[GlyphRenderer[VBar, SourceType]]: ...

    def hline_stack[SourceType: IndexedDataSource = ColumnDataSource](self, stackers: SequenceLike[str], *,
        source: SourceType | DataDictLike | None = None, **kw: Any) -> list[GlyphRenderer[Line, SourceType]]: ...

    def vline_stack[SourceType: IndexedDataSource = ColumnDataSource](self, stackers: SequenceLike[str], *,
        source: SourceType | DataDictLike | None = None, **kw: Any) -> list[GlyphRenderer[Line, SourceType]]: ...

    def graph(self, node_source: GraphNodes, edge_source: GraphEdges, layout_provider: LayoutProvider, **kwargs: Any) -> GraphRenderer: ...

    def contour(self,
        x: npt.ArrayLike | None = None,
        y: npt.ArrayLike | None = None,
        z: npt.ArrayLike | np.ma.MaskedArray[Any, Any] | None = None,
        levels: npt.ArrayLike | None = None,
        **visuals: Any,
    ) -> ContourRenderer[Geometry]: ...

    def borders(
        self,
        projection: ccrs.Projection,
        scale: str = "110m",
        **line_kwargs: Unpack[MultiLineArgs],
    ) -> None: ...

    def coastlines(
        self,
        projection: ccrs.Projection,
        scale: str = "110m",
        **line_kwargs: Unpack[MultiLineArgs],
    ) -> None: ...

    def land(
        self,
        projection: ccrs.Projection,
        scale: str = "110m",
        **poly_kwargs: Unpack[GeoGeometryArgs],
    ) -> None: ...

    def lakes(
        self,
        projection: ccrs.Projection,
        scale: str = "110m",
        **poly_kwargs: Unpack[GeoGeometryArgs],
    ) -> None: ...

    def ocean(
        self,
        projection: ccrs.Projection,
        scale: str = "110m",
        **poly_kwargs: Unpack[GeoGeometryArgs],
    ) -> None: ...

    def rivers(
        self,
        projection: ccrs.Projection,
        scale: str = "110m",
        **line_kwargs: Unpack[MultiLineArgs],
    ) -> None: ...

    def projection_boundary(
        self,
        projection: ccrs.Projection,
        **line_kwargs: Unpack[LineArgs],
    ) -> None: ...

    def provinces(
        self,
        projection: ccrs.Projection,
        scale: str = "110m",
        **line_kwargs: Unpack[MultiLineArgs],
    ) -> None: ...

    def states(
        self,
        projection: ccrs.Projection,
        scale: str = "110m",
        **poly_kwargs: Unpack[GeoGeometryArgs],
    ) -> None: ...


def markers() -> None: ...
