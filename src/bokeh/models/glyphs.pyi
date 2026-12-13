#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

from abc import abstractmethod
from typing import Sequence, Unpack

from .._specs import (
    AngleSpec,
    DataSpec,
    DistanceSpec,
    FloatSpec,
    GeometrySpec,
    MarkerSpec,
    NullDistanceSpec,
    NumberSpec,
    SizeSpec,
    StringSpec,
)
from .._types import NonNegative
from ..core.enums import (
    AngleUnitsType as AngleUnits,
    DirectionType as Direction,
    GeometryFamilyType as GeometryFamily,
    HexTileOrientationType as HexTileOrientation,
    ImageOriginType as ImageOrigin,
    OutlineShapeNameType as OutlineShapeName,
    PaletteType as Palette,
    RadiusDimensionType as RadiusDimension,
    StepModeType as StepMode,
    TeXDisplayType as TeXDisplay,
)
from ..core.property_aliases import (
    AnchorType as Anchor,
    BorderRadiusType as BorderRadius,
    PaddingType as Padding,
    TextAnchorType as TextAnchor,
)
from ..core.property_mixins import (
    BackgroundFillProps,
    BackgroundHatchProps,
    BorderLineProps,
    FillProps,
    HatchProps,
    ImageProps,
    LineProps,
    ScalarFillProps,
    ScalarHatchProps,
    ScalarLineProps,
    TextProps,
    _BackgroundFillPropsInit,
    _BackgroundHatchPropsInit,
    _BorderLinePropsInit,
    _FillPropsInit,
    _HatchPropsInit,
    _ImagePropsInit,
    _LinePropsInit,
    _ScalarFillPropsInit,
    _ScalarHatchPropsInit,
    _ScalarLinePropsInit,
    _TextPropsInit,
)
from .callbacks import CustomJS
from .glyph import (
    ConnectedGlyph as ConnectedGlyph,
    Glyph as Glyph,
    RadialGlyph,
    RThetaGlyph as RThetaGlyph,
    SupportsHitDilation,
    SupportsPathMarking,
    SupportsPathMarkingInit,
    SupportsStrokeHitDilation,
    XYGlyph as XYGlyph,
    _GlyphInit,
    _RadialGlyphInit,
    _XYGlyphInit,
)
from .mappers import ColorMapper, StackColorMapper

class _BaseLineInit(_GlyphInit, _ScalarLinePropsInit, SupportsPathMarkingInit, total=False):
    hit_dilation: NonNegative[float]

class BaseLine(ConnectedGlyph, ScalarLineProps, SupportsPathMarking, SupportsStrokeHitDilation):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_BaseLineInit]) -> None: ...

class _BasePatchInit(_GlyphInit, _ScalarLinePropsInit, _ScalarFillPropsInit, _ScalarHatchPropsInit, total=False):
    ...

class BasePatch(ConnectedGlyph, ScalarLineProps, ScalarFillProps, ScalarHatchProps):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_BasePatchInit]) -> None: ...

class _BaseMultiLineInit(_GlyphInit, _LinePropsInit, SupportsPathMarkingInit, total=False):
    hit_dilation: NonNegative[float]

class BaseMultiLine(Glyph, LineProps, SupportsPathMarking, SupportsStrokeHitDilation):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_BaseMultiLineInit]) -> None: ...

class _BaseTextGlyphInit(_GlyphInit, _TextPropsInit, _BackgroundFillPropsInit, _BackgroundHatchPropsInit, _BorderLinePropsInit, total=False):
    text: StringSpec
    angle: AngleSpec
    x_offset: FloatSpec
    y_offset: FloatSpec
    anchor: DataSpec[TextAnchor]
    padding: Padding
    border_radius: BorderRadius
    outline_shape: DataSpec[OutlineShapeName]

class BaseTextGlyph(Glyph, TextProps, BackgroundFillProps, BackgroundHatchProps, BorderLineProps):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_BaseTextGlyphInit]) -> None: ...

    text: StringSpec = ...
    angle: AngleSpec = ...
    x_offset: FloatSpec = ...
    y_offset: FloatSpec = ...
    anchor: DataSpec[TextAnchor] = ...
    padding: Padding = ...
    border_radius: BorderRadius = ...
    outline_shape: DataSpec[OutlineShapeName] = ...

class _BaseScatterInit(_GlyphInit, _LinePropsInit, _FillPropsInit, _HatchPropsInit, total=False):
    hit_dilation: NonNegative[float]
    size: SizeSpec
    angle: AngleSpec
    marker: MarkerSpec
    defs: dict[str, CustomJS]

class BaseScatter(Glyph, LineProps, FillProps, HatchProps, SupportsHitDilation):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_BaseScatterInit]) -> None: ...

    size: SizeSpec = ...
    angle: AngleSpec = ...
    marker: MarkerSpec = ...
    defs: dict[str, CustomJS] = ...

class _MarkerInit(_BaseScatterInit, total=False):
    x: NumberSpec
    y: NumberSpec

class Marker(BaseScatter, XYGlyph):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_MarkerInit]) -> None: ...

class _PolarMarkerInit(_BaseScatterInit, total=False):
    radius: NumberSpec
    theta: NumberSpec

class PolarMarker(BaseScatter, RThetaGlyph):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_PolarMarkerInit]) -> None: ...

    radius: NumberSpec = ...
    theta: NumberSpec = ...

class _LRTBGlyphInit(_GlyphInit, _LinePropsInit, _FillPropsInit, _HatchPropsInit, total=False):
    border_radius: BorderRadius

class LRTBGlyph(Glyph, LineProps, FillProps, HatchProps):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_LRTBGlyphInit]) -> None: ...

    border_radius: BorderRadius = ...

class _AnnularWedgeInit(_XYGlyphInit, _LinePropsInit, _FillPropsInit, _HatchPropsInit, total=False):
    x: NumberSpec
    y: NumberSpec
    inner_radius: DistanceSpec
    outer_radius: DistanceSpec
    start_angle: AngleSpec
    end_angle: AngleSpec
    direction: Direction

class AnnularWedge(XYGlyph, LineProps, FillProps, HatchProps):
    def __init__(self, **kwargs: Unpack[_AnnularWedgeInit]) -> None: ...

    inner_radius: DistanceSpec = ...
    outer_radius: DistanceSpec = ...
    start_angle: AngleSpec = ...
    end_angle: AngleSpec = ...
    direction: Direction = ...

class _AnnulusInit(_XYGlyphInit, _LinePropsInit, _FillPropsInit, _HatchPropsInit, total=False):
    x: NumberSpec
    y: NumberSpec
    inner_radius: DistanceSpec
    outer_radius: DistanceSpec

class Annulus(XYGlyph, LineProps, FillProps, HatchProps):
    def __init__(self, **kwargs: Unpack[_AnnulusInit]) -> None: ...

    inner_radius: DistanceSpec = ...
    outer_radius: DistanceSpec = ...

class _ArcInit(_XYGlyphInit, _LinePropsInit, SupportsPathMarkingInit, total=False):
    hit_dilation: NonNegative[float]
    x: NumberSpec
    y: NumberSpec
    radius: DistanceSpec
    start_angle: AngleSpec
    end_angle: AngleSpec
    direction: Direction

class Arc(XYGlyph, LineProps, SupportsPathMarking, SupportsStrokeHitDilation):
    def __init__(self, **kwargs: Unpack[_ArcInit]) -> None: ...

    radius: DistanceSpec = ...
    start_angle: AngleSpec = ...
    end_angle: AngleSpec = ...
    direction: Direction = ...

class _BezierInit(_GlyphInit, _LinePropsInit, SupportsPathMarkingInit, total=False):
    hit_dilation: NonNegative[float]
    x0: NumberSpec
    y0: NumberSpec
    x1: NumberSpec
    y1: NumberSpec
    cx0: NumberSpec
    cy0: NumberSpec
    cx1: NumberSpec
    cy1: NumberSpec

class Bezier(Glyph, LineProps, SupportsPathMarking, SupportsStrokeHitDilation):
    def __init__(self, **kwargs: Unpack[_BezierInit]) -> None: ...

    x0: NumberSpec = ...
    y0: NumberSpec = ...
    x1: NumberSpec = ...
    y1: NumberSpec = ...
    cx0: NumberSpec = ...
    cy0: NumberSpec = ...
    cx1: NumberSpec = ...
    cy1: NumberSpec = ...

class _BlockInit(_LRTBGlyphInit, total=False):
    x: NumberSpec
    y: NumberSpec
    width: DistanceSpec
    height: DistanceSpec

class Block(LRTBGlyph):
    def __init__(self, **kwargs: Unpack[_BlockInit]) -> None: ...

    x: NumberSpec = ...
    y: NumberSpec = ...
    width: DistanceSpec = ...
    height: DistanceSpec = ...

class _CircleInit(_RadialGlyphInit, _LinePropsInit, _FillPropsInit, _HatchPropsInit, total=False):
    x: NumberSpec
    y: NumberSpec
    radius: DistanceSpec
    radius_dimension: RadiusDimension
    hit_dilation: NonNegative[float]

class Circle(RadialGlyph, LineProps, FillProps, HatchProps, SupportsHitDilation):
    def __init__(self, **kwargs: Unpack[_CircleInit]) -> None: ...

    radius: DistanceSpec = ...
    radius_dimension: RadiusDimension = ...

class _EllipseInit(_XYGlyphInit, _LinePropsInit, _FillPropsInit, _HatchPropsInit, total=False):
    x: NumberSpec
    y: NumberSpec
    width: DistanceSpec
    height: DistanceSpec
    angle: AngleSpec

class Ellipse(XYGlyph, LineProps, FillProps, HatchProps):
    def __init__(self, **kwargs: Unpack[_EllipseInit]) -> None: ...

    width: DistanceSpec = ...
    height: DistanceSpec = ...
    angle: AngleSpec = ...

class _GeometryInit(_GlyphInit, _LinePropsInit, _FillPropsInit, _HatchPropsInit, SupportsPathMarkingInit, total=False):
    geometry: GeometrySpec
    geometry_types: Sequence[GeometryFamily]
    size: SizeSpec
    angle: AngleSpec
    angle_units: AngleUnits
    marker: MarkerSpec
    defs: dict[str, CustomJS]

class Geometry(Glyph, LineProps, FillProps, HatchProps, SupportsPathMarking):
    def __init__(self, **kwargs: Unpack[_GeometryInit]) -> None: ...
    geometry: GeometrySpec = ...
    geometry_types: Sequence[GeometryFamily] = ...
    size: SizeSpec = ...
    angle: AngleSpec = ...
    angle_units: AngleUnits = ...
    marker: MarkerSpec = ...
    defs: dict[str, CustomJS] = ...

class _HAreaInit(_GlyphInit, _ScalarFillPropsInit, _ScalarHatchPropsInit, total=False):
    x1: NumberSpec
    x2: NumberSpec
    y: NumberSpec

class HArea(Glyph, ScalarFillProps, ScalarHatchProps):
    def __init__(self, **kwargs: Unpack[_HAreaInit]) -> None: ...

    x1: NumberSpec = ...
    x2: NumberSpec = ...
    y: NumberSpec = ...

class _HAreaStepInit(_GlyphInit, _ScalarFillPropsInit, _ScalarHatchPropsInit, total=False):
    x1: NumberSpec
    x2: NumberSpec
    y: NumberSpec
    step_mode: StepMode

class HAreaStep(Glyph, ScalarFillProps, ScalarHatchProps):
    def __init__(self, **kwargs: Unpack[_HAreaStepInit]) -> None: ...

    x1: NumberSpec = ...
    x2: NumberSpec = ...
    y: NumberSpec = ...
    step_mode: StepMode = ...

class _HBarInit(_LRTBGlyphInit, total=False):
    y: NumberSpec
    height: DistanceSpec
    left: NumberSpec
    right: NumberSpec

class HBar(LRTBGlyph):
    def __init__(self, **kwargs: Unpack[_HBarInit]) -> None: ...

    y: NumberSpec = ...
    height: DistanceSpec = ...
    left: NumberSpec = ...
    right: NumberSpec = ...

class _HSpanInit(_GlyphInit, _LinePropsInit, total=False):
    hit_dilation: NonNegative[float]
    y: NumberSpec

class HSpan(Glyph, LineProps, SupportsStrokeHitDilation):
    def __init__(self, **kwargs: Unpack[_HSpanInit]) -> None: ...

    y: NumberSpec = ...

class _HStripInit(_GlyphInit, _LinePropsInit, _FillPropsInit, _HatchPropsInit, total=False):
    y0: NumberSpec
    y1: NumberSpec

class HStrip(Glyph, LineProps, FillProps, HatchProps):
    def __init__(self, **kwargs: Unpack[_HStripInit]) -> None: ...

    y0: NumberSpec = ...
    y1: NumberSpec = ...

class _HexTileInit(_GlyphInit, _LinePropsInit, _FillPropsInit, _HatchPropsInit, total=False):
    size: float
    aspect_scale: float
    r: NumberSpec
    q: NumberSpec
    scale: NumberSpec
    orientation: HexTileOrientation

class HexTile(Glyph, LineProps, FillProps, HatchProps):
    def __init__(self, **kwargs: Unpack[_HexTileInit]) -> None: ...

    size: float = ...
    aspect_scale: float = ...
    r: NumberSpec = ...
    q: NumberSpec = ...
    scale: NumberSpec = ...
    orientation: HexTileOrientation = ...

class _ImageBaseInit(_XYGlyphInit, _ImagePropsInit, total=False):
    x: NumberSpec
    y: NumberSpec
    dw: DistanceSpec
    dh: DistanceSpec
    dilate: bool
    origin: ImageOrigin
    anchor: Anchor

class ImageBase(XYGlyph, ImageProps):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_ImageBaseInit]) -> None: ...

    dw: DistanceSpec = ...
    dh: DistanceSpec = ...
    dilate: bool = ...
    origin: ImageOrigin = ...
    anchor: Anchor = ...

class _ImageInit(_ImageBaseInit, total=False):
    image: NumberSpec
    color_mapper: ColorMapper | Palette

class Image(ImageBase):
    def __init__(self, **kwargs: Unpack[_ImageInit]) -> None: ...

    image: NumberSpec = ...

    @property
    def color_mapper(self) -> ColorMapper: ...
    @color_mapper.setter
    def color_mapper(self, color_mapper: ColorMapper | Palette) -> None: ...

class _ImageRGBAInit(_ImageBaseInit, total=False):
    image: NumberSpec

class ImageRGBA(ImageBase):
    def __init__(self, **kwargs: Unpack[_ImageRGBAInit]) -> None: ...

    image: NumberSpec = ...

class _ImageStackInit(_ImageBaseInit, total=False):
    image: NumberSpec
    color_mapper: StackColorMapper

class ImageStack(ImageBase):
    def __init__(self, **kwargs: Unpack[_ImageStackInit]) -> None: ...

    image: NumberSpec = ...
    color_mapper: StackColorMapper = ...

class _ImageURLInit(_XYGlyphInit, total=False):
    url: StringSpec
    x: NumberSpec
    y: NumberSpec
    w: NullDistanceSpec
    h: NullDistanceSpec
    angle: AngleSpec
    global_alpha: NumberSpec
    dilate: bool
    anchor: Anchor
    retry_attempts: int
    retry_timeout: int

class ImageURL(XYGlyph):
    def __init__(self, **kwargs: Unpack[_ImageURLInit]) -> None: ...

    url: StringSpec = ...
    w: NullDistanceSpec = ...
    h: NullDistanceSpec = ...
    angle: AngleSpec = ...
    global_alpha: NumberSpec = ...
    dilate: bool = ...
    anchor: Anchor = ...
    retry_attempts: int = ...
    retry_timeout: int = ...

class _LineInit(_BaseLineInit, total=False):
    x: NumberSpec
    y: NumberSpec

class Line(BaseLine, XYGlyph):
    def __init__(self, **kwargs: Unpack[_LineInit]) -> None: ...

class _MultiLineInit(_BaseMultiLineInit, total=False):
    xs: NumberSpec
    ys: NumberSpec

class MultiLine(BaseMultiLine):
    def __init__(self, **kwargs: Unpack[_MultiLineInit]) -> None: ...

    xs: NumberSpec = ...
    ys: NumberSpec = ...

class _MultiPolygonsInit(_GlyphInit, _LinePropsInit, _FillPropsInit, _HatchPropsInit, total=False):
    xs: NumberSpec
    ys: NumberSpec

class MultiPolygons(Glyph, LineProps, FillProps, HatchProps):
    def __init__(self, **kwargs: Unpack[_MultiPolygonsInit]) -> None: ...

    xs: NumberSpec = ...
    ys: NumberSpec = ...

class _MultiScatterInit(_GlyphInit, _LinePropsInit, _FillPropsInit, _HatchPropsInit, total=False):
    xs: NumberSpec
    ys: NumberSpec
    hit_dilation: NonNegative[float]
    size: SizeSpec
    angle: AngleSpec
    angle_units: AngleUnits
    marker: MarkerSpec

class MultiScatter(Glyph, LineProps, FillProps, HatchProps, SupportsHitDilation):
    def __init__(self, **kwargs: Unpack[_MultiScatterInit]) -> None: ...

    xs: NumberSpec = ...
    ys: NumberSpec = ...
    size: SizeSpec = ...
    angle: AngleSpec = ...
    angle_units: AngleUnits = ...
    marker: MarkerSpec = ...

class _NgonInit(_RadialGlyphInit, _LinePropsInit, _FillPropsInit, _HatchPropsInit, total=False):
    x: NumberSpec
    y: NumberSpec
    radius: DistanceSpec
    angle: AngleSpec
    n: NumberSpec
    radius_dimension: RadiusDimension

class Ngon(RadialGlyph, LineProps, FillProps, HatchProps):
    def __init__(self, **kwargs: Unpack[_NgonInit]) -> None: ...

    radius: DistanceSpec = ...
    angle: AngleSpec = ...
    n: NumberSpec = ...
    radius_dimension: RadiusDimension = ...

class _PatchInit(_BasePatchInit, total=False):
    x: NumberSpec
    y: NumberSpec

class Patch(BasePatch, XYGlyph):
    def __init__(self, **kwargs: Unpack[_PatchInit]) -> None: ...

class _PatchesInit(_GlyphInit, _LinePropsInit, _FillPropsInit, _HatchPropsInit, total=False):
    xs: NumberSpec
    ys: NumberSpec

class Patches(Glyph, LineProps, FillProps, HatchProps):
    def __init__(self, **kwargs: Unpack[_PatchesInit]) -> None: ...

    xs: NumberSpec = ...
    ys: NumberSpec = ...

class PolarScatter(PolarMarker):
    def __init__(self, **kwargs: Unpack[_PolarMarkerInit]) -> None: ...

class _PolarLineInit(_BaseLineInit, total=False):
    radius: NumberSpec
    theta: NumberSpec

class PolarLine(BaseLine, RThetaGlyph):
    def __init__(self, **kwargs: Unpack[_PolarLineInit]) -> None: ...

    radius: NumberSpec = ...
    theta: NumberSpec = ...

class _PolarPatchInit(_BasePatchInit, total=False):
    radius: NumberSpec
    theta: NumberSpec

class PolarPatch(BasePatch, RThetaGlyph):
    def __init__(self, **kwargs: Unpack[_PolarPatchInit]) -> None: ...

    radius: NumberSpec = ...
    theta: NumberSpec = ...

class _PolarMultiLineInit(_BaseMultiLineInit, total=False):
    radius: NumberSpec
    theta: NumberSpec

class PolarMultiLine(BaseMultiLine):
    def __init__(self, **kwargs: Unpack[_PolarMultiLineInit]) -> None: ...

    radius: NumberSpec = ...
    theta: NumberSpec = ...

class _PolarTextInit(_BaseTextGlyphInit, total=False):
    radius: NumberSpec
    theta: NumberSpec

class PolarText(BaseTextGlyph, RThetaGlyph):
    def __init__(self, **kwargs: Unpack[_PolarTextInit]) -> None: ...

    radius: NumberSpec = ...
    theta: NumberSpec = ...

class _PolarSectorInit(_GlyphInit, _LinePropsInit, _FillPropsInit, _HatchPropsInit, total=False):
    inner_radius: NumberSpec
    outer_radius: NumberSpec
    start_angle: NumberSpec
    end_angle: NumberSpec

class PolarSector(Glyph, LineProps, FillProps, HatchProps):
    def __init__(self, **kwargs: Unpack[_PolarSectorInit]) -> None: ...
    inner_radius: NumberSpec = ...
    outer_radius: NumberSpec = ...
    start_angle: NumberSpec = ...
    end_angle: NumberSpec = ...

class _QuadInit(_LRTBGlyphInit, total=False):
    left: NumberSpec
    right: NumberSpec
    bottom: NumberSpec
    top: NumberSpec

class Quad(LRTBGlyph):
    def __init__(self, **kwargs: Unpack[_QuadInit]) -> None: ...

    left: NumberSpec = ...
    right: NumberSpec = ...
    bottom: NumberSpec = ...
    top: NumberSpec = ...

class _QuadraticInit(_GlyphInit, _LinePropsInit, total=False):
    x0: NumberSpec
    y0: NumberSpec
    x1: NumberSpec
    y1: NumberSpec
    cx: NumberSpec
    cy: NumberSpec

class Quadratic(Glyph, LineProps):
    def __init__(self, **kwargs: Unpack[_QuadraticInit]) -> None: ...

    x0: NumberSpec = ...
    y0: NumberSpec = ...
    x1: NumberSpec = ...
    y1: NumberSpec = ...
    cx: NumberSpec = ...
    cy: NumberSpec = ...

class _RayInit(_XYGlyphInit, _LinePropsInit, total=False):
    x: NumberSpec
    y: NumberSpec
    angle: AngleSpec
    length: DistanceSpec

class Ray(XYGlyph, LineProps):
    def __init__(self, **kwargs: Unpack[_RayInit]) -> None: ...

    angle: AngleSpec = ...
    length: DistanceSpec = ...

class _RectInit(_XYGlyphInit, _LinePropsInit, _FillPropsInit, _HatchPropsInit, total=False):
    x: NumberSpec
    y: NumberSpec
    width: DistanceSpec
    height: DistanceSpec
    angle: AngleSpec
    border_radius: BorderRadius
    dilate: bool

class Rect(XYGlyph, LineProps, FillProps, HatchProps):
    def __init__(self, **kwargs: Unpack[_RectInit]) -> None: ...

    width: DistanceSpec = ...
    height: DistanceSpec = ...
    angle: AngleSpec = ...
    border_radius: BorderRadius = ...
    dilate: bool = ...

class Scatter(Marker):
    def __init__(self, **kwargs: Unpack[_MarkerInit]) -> None: ...

class _SegmentInit(_GlyphInit, _LinePropsInit, SupportsPathMarkingInit, total=False):
    hit_dilation: NonNegative[float]
    x0: NumberSpec
    y0: NumberSpec
    x1: NumberSpec
    y1: NumberSpec

class Segment(Glyph, LineProps, SupportsPathMarking, SupportsStrokeHitDilation):
    def __init__(self, **kwargs: Unpack[_SegmentInit]) -> None: ...

    x0: NumberSpec = ...
    y0: NumberSpec = ...
    x1: NumberSpec = ...
    y1: NumberSpec = ...

class _StepInit(_XYGlyphInit, _ScalarLinePropsInit, total=False):
    hit_dilation: NonNegative[float]
    x: NumberSpec
    y: NumberSpec
    mode: StepMode
    pad_before: NonNegative[float]
    pad_after: NonNegative[float]

class Step(XYGlyph, ScalarLineProps, SupportsStrokeHitDilation):
    def __init__(self, **kwargs: Unpack[_StepInit]) -> None: ...

    mode: StepMode = ...
    pad_before: NonNegative[float] = ...
    pad_after: NonNegative[float] = ...

class _TextInit(_BaseTextGlyphInit, total=False):
    x: NumberSpec
    y: NumberSpec

class Text(BaseTextGlyph, XYGlyph):
    def __init__(self, **kwargs: Unpack[_TextInit]) -> None: ...

class _MathTextGlyphInit(_TextInit, total=False):
    ...

class MathTextGlyph(Text):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_MathTextGlyphInit]) -> None: ...

class _MathMLGlyphInit(_MathTextGlyphInit, total=False):
    ...

class MathMLGlyph(MathTextGlyph):
    def __init__(self, **kwargs: Unpack[_MathMLGlyphInit]) -> None: ...

class _TeXGlyphInit(_MathTextGlyphInit, total=False):
    macros: dict[str, str | tuple[str, int]]
    display: TeXDisplay

class TeXGlyph(MathTextGlyph):
    def __init__(self, **kwargs: Unpack[_TeXGlyphInit]) -> None: ...

    macros: dict[str, str | tuple[str, int]] = ...
    display: TeXDisplay = ...

class _VAreaInit(_GlyphInit, _ScalarFillPropsInit, _ScalarHatchPropsInit, total=False):
    x: NumberSpec
    y1: NumberSpec
    y2: NumberSpec

class VArea(Glyph, ScalarFillProps, ScalarHatchProps):
    def __init__(self, **kwargs: Unpack[_VAreaInit]) -> None: ...

    x: NumberSpec = ...
    y1: NumberSpec = ...
    y2: NumberSpec = ...

class _VAreaStepInit(_GlyphInit, _ScalarFillPropsInit, _ScalarHatchPropsInit, total=False):
    x: NumberSpec
    y1: NumberSpec
    y2: NumberSpec
    step_mode: StepMode

class VAreaStep(Glyph, ScalarFillProps, ScalarHatchProps):
    def __init__(self, **kwargs: Unpack[_VAreaStepInit]) -> None: ...

    x: NumberSpec = ...
    y1: NumberSpec = ...
    y2: NumberSpec = ...
    step_mode: StepMode = ...

class _VBarInit(_LRTBGlyphInit, total=False):
    x: NumberSpec
    width: DistanceSpec
    bottom: NumberSpec
    top: NumberSpec

class VBar(LRTBGlyph):
    def __init__(self, **kwargs: Unpack[_VBarInit]) -> None: ...

    x: NumberSpec = ...
    width: DistanceSpec = ...
    bottom: NumberSpec = ...
    top: NumberSpec = ...

class _VSpanInit(_GlyphInit, _LinePropsInit, total=False):
    hit_dilation: NonNegative[float]
    x: NumberSpec

class VSpan(Glyph, LineProps, SupportsStrokeHitDilation):
    def __init__(self, **kwargs: Unpack[_VSpanInit]) -> None: ...

    x: NumberSpec = ...

class _VStripInit(_GlyphInit, _LinePropsInit, _FillPropsInit, _HatchPropsInit, total=False):
    x0: NumberSpec
    x1: NumberSpec

class VStrip(Glyph, LineProps, FillProps, HatchProps):
    def __init__(self, **kwargs: Unpack[_VStripInit]) -> None: ...

    x0: NumberSpec = ...
    x1: NumberSpec = ...

class _WedgeInit(_XYGlyphInit, _LinePropsInit, _FillPropsInit, _HatchPropsInit, total=False):
    x: NumberSpec
    y: NumberSpec
    radius: DistanceSpec
    start_angle: AngleSpec
    end_angle: AngleSpec
    direction: Direction

class Wedge(XYGlyph, LineProps, FillProps, HatchProps):
    def __init__(self, **kwargs: Unpack[_WedgeInit]) -> None: ...

    radius: DistanceSpec = ...
    start_angle: AngleSpec = ...
    end_angle: AngleSpec = ...
    direction: Direction = ...
