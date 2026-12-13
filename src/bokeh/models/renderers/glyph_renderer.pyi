#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

from typing import (
    Any,
    Literal,
    Protocol,
    Required,
    Sequence,
    TypedDict,
    Unpack,
    overload,
)

from ..._specs import (
    AngleSpec,
    FieldDict,
    FloatArray,
    IntArray,
    NumberSpec,
    VectorLike,
)
from ...core.enums import AngleReferenceType as AngleReference, AutoType as Auto
from ...core.property.vectorization import Field
from ..annotations import ArrowHead, ColorBar
from ..axes import Axis
from ..coordinates import PlotMapping
from ..glyph import Glyph, RThetaGlyph, SupportsPathMarking, XYGlyph
from ..glyphs import (
    BaseMultiLine,
    Bezier,
    Geometry,
    LRTBGlyph,
    MultiLine,
    Segment,
)
from ..graphics import Marking, PathPlacement
from ..sources import (
    AjaxDataSource,
    ColumnarDataSource,
    ColumnDataSource,
    GeoJSONDataSource,
    GeometryDataSource,
    IndexedDataSource,
    IndexedSubset,
    RecordDataSource,
    ServerSentDataSource,
    WebDataSource,
)
from ._glyph_attachment import GlyphAttachment
from .attached_labels import (
    AttachedLabels,
    AttachedLabelsOptions,
)
from .axis_label import GlyphAxisLabel, GlyphAxisLabelRendererOptions
from .renderer import DataRenderer, _DataRendererInit

__all__ = ("GlyphRenderer",)

# A read-only host allows receivers with supported glyph subclasses and unions.
class _RendererOf[Host](Protocol):
    @property
    def glyph(self) -> Host: ...

class EditableRenderer[G: Glyph](_RendererOf[G], Protocol):
    @property
    def data_source(self) -> ColumnarDataSource: ...

type _AxisLabelHost = LRTBGlyph | XYGlyph | MultiLine | Segment | Bezier | Geometry
type _RowAttachmentHost = _AxisLabelHost | RThetaGlyph | BaseMultiLine
type _PathRenderer = _RendererOf[SupportsPathMarking]
type _FractionalPlacement = float | Sequence[float] | FloatArray | IntArray | Field | FieldDict[list[float]]

type _Endpoint = Literal["start", "end"]
type _Placement = _Endpoint | Literal["middle"] | _FractionalPlacement

class _PathMarkingOptions(TypedDict, total=False):
    angle: AngleSpec
    angle_reference: AngleReference
    selection_marking: Auto | Marking | None
    nonselection_marking: Auto | Marking | None
    hover_marking: Auto | Marking | None
    muted_marking: Auto | Marking | None

class _GlyphRendererInit[GlyphType: Glyph, SourceType: IndexedDataSource](_DataRendererInit, total=False):
    data_source: Required[SourceType]
    view: IndexedSubset
    glyph: GlyphType
    selection_glyph: Auto | GlyphType | None
    nonselection_glyph: Auto | GlyphType | None
    hover_glyph: GlyphType | None
    muted_glyph: Auto | GlyphType | None
    muted: bool
    attachments: Sequence[GlyphAttachment]

class GlyphRenderer[GlyphType: Glyph, SourceType: IndexedDataSource = IndexedDataSource](DataRenderer):
    def __init__(self, **kwargs: Unpack[_GlyphRendererInit[GlyphType, SourceType]]) -> None: ...

    def coordinate_error(self, mapping: PlotMapping) -> str | None: ...

    @property
    def data_source(self) -> SourceType: ...
    view: IndexedSubset = ...
    glyph: GlyphType = ...
    selection_glyph: Auto | GlyphType | None = ...
    nonselection_glyph: Auto | GlyphType | None = ...
    hover_glyph: GlyphType | None = ...
    muted_glyph: Auto | GlyphType | None = ...
    muted: bool = ...
    attachments: list[GlyphAttachment] = ...

    @overload
    def add_path_marking(self: _PathRenderer, marking: Marking, *,
        at: _Endpoint, inset: NumberSpec, **options: Unpack[_PathMarkingOptions]) -> PathPlacement: ...

    @overload
    def add_path_marking(self: _PathRenderer, marking: Marking, *,
        at: _Placement, **options: Unpack[_PathMarkingOptions]) -> PathPlacement: ...

    def add_arrowheads(self: _PathRenderer, *, at: Literal["start", "middle", "end"] | _FractionalPlacement = ...,
        head: ArrowHead | Auto = ...,
        angle: AngleSpec = ..., angle_reference: AngleReference = ...) -> PathPlacement: ...

    def add_labels(self: _RendererOf[_RowAttachmentHost], text: str | VectorLike[str | None] | None,
        **kwargs: Unpack[AttachedLabelsOptions]) -> AttachedLabels: ...

    def add_axis_labels(self: _RendererOf[_AxisLabelHost], *, axis: Axis | None = ...,
        side: Literal["left", "right", "above", "below"] | None = ...,
        template: str = ..., **kwargs: Unpack[GlyphAxisLabelRendererOptions]) -> GlyphAxisLabel: ...

    def construct_color_bar(self, **kwargs: Any) -> ColorBar: ...

# These aliases are available to type checkers through this module.
type ColumnSourceRenderer[G: Glyph] = GlyphRenderer[G, ColumnDataSource]
type ColumnarSourceRenderer[G: Glyph] = GlyphRenderer[G, ColumnarDataSource]
type RecordSourceRenderer[G: Glyph] = GlyphRenderer[G, RecordDataSource]
type GeometrySourceRenderer[G: Glyph] = GlyphRenderer[G, GeometryDataSource]
type GeoJSONSourceRenderer[G: Glyph] = GlyphRenderer[G, GeoJSONDataSource]
type WebSourceRenderer[G: Glyph] = GlyphRenderer[G, WebDataSource]
type AjaxSourceRenderer[G: Glyph] = GlyphRenderer[G, AjaxDataSource]
type ServerSentSourceRenderer[G: Glyph] = GlyphRenderer[G, ServerSentDataSource]
