#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
""" Types of keyword arguments accepted by the glyph methods of ``GlyphAPI``.

"""

#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations

import logging # isort:skip
log = logging.getLogger(__name__)

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------

from collections.abc import Sequence
from typing import TYPE_CHECKING, TypedDict

if TYPE_CHECKING:
    from .._specs import (
        AlphaArg,
        AngleArg,
        ColorArg,
        DashPatternArg,
        FloatArg,
        FontSizeArg,
        FontStyleArg,
        HatchPatternArg,
        IntArg,
        LineCapArg,
        LineJoinArg,
        MarkerArg,
        NumberArg,
        OutlineShapeNameArg,
        SizeArg,
        StringArg,
        TextAlignArg,
        TextAnchorArg,
        TextBaselineArg,
    )
    from .._types import Color, NonNegative
    from ..core.enums import (
        AnchorType as Anchor,
        AngleUnitsType as AngleUnits,
        GeometryFamilyType as GeometryFamily,
        PaletteType as Palette,
        RadiusDimensionType as RadiusDimension,
        RenderLevelType as RendererLevel,
        SpatialUnitsType as SpatialUnits,
        StepModeType as StepMode,
        TeXDisplayType as TeXDisplay,
    )
    from ..core.property_aliases import (
        BorderRadiusType as BorderRadius,
        PaddingType as Padding,
    )
    from ..models.annotations import Legend
    from ..models.callbacks import CustomJS
    from ..models.coordinates import CoordinateMapping
    from ..models.graphics import PathPlacement
    from ..models.sources import (
        ColumnarDataSource,
        DataDictLike,
        IndexedDataSource,
        IndexedSubset,
    )
    from ..models.textures import Texture

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    "AuxVisuals",
    "AuxHatchVisuals",
    "AuxFillVisuals",
    "AuxImageVisuals",
    "AuxLineVisuals",
    "AuxTextVisuals",
    "FillVisuals",
    "HatchVisuals",
    "ImageVisuals",
    "LineVisuals",
    "TextVisuals",
    "AuxBackgroundFillVisuals",
    "AuxBackgroundHatchVisuals",
    "AuxBorderLineVisuals",
    "BackgroundFillVisuals",
    "BackgroundHatchVisuals",
    "BorderLineVisuals",
    "AuxRendererArgs",
    "AuxGlyphArgs",
    "GlyphArgs",
    "AnnularWedgeArgs",
    "AnnulusArgs",
    "ArcArgs",
    "BezierArgs",
    "BlockArgs",
    "CircleArgs",
    "EllipseArgs",
    "GeometryArgs",
    "HAreaArgs",
    "HAreaStepArgs",
    "HBarArgs",
    "HSpanArgs",
    "HStripArgs",
    "HexTileArgs",
    "ImageArgs",
    "ImageRGBAArgs",
    "ImageStackArgs",
    "ImageURLArgs",
    "LineArgs",
    "MarkerArgs",
    "MathMLArgs",
    "MultiLineArgs",
    "MultiPolygonsArgs",
    "MultiScatterArgs",
    "NgonArgs",
    "PatchArgs",
    "PatchesArgs",
    "PolarSectorArgs",
    "QuadArgs",
    "QuadraticArgs",
    "RayArgs",
    "RectArgs",
    "ScatterArgs",
    "SegmentArgs",
    "StepArgs",
    "TeXArgs",
    "TextArgs",
    "VAreaArgs",
    "VAreaStepArgs",
    "VBarArgs",
    "VSpanArgs",
    "VStripArgs",
    "WedgeArgs",
)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

class AuxVisuals(TypedDict, total=False):
    color: ColorArg
    alpha: AlphaArg

    selection_color: ColorArg
    selection_alpha: AlphaArg

    nonselection_color: ColorArg
    nonselection_alpha: AlphaArg

    hover_color: ColorArg
    hover_alpha: AlphaArg

    muted_color: ColorArg
    muted_alpha: AlphaArg

class AuxHatchVisuals(TypedDict, total=False):
    selection_hatch_color: ColorArg
    selection_hatch_alpha: AlphaArg

    nonselection_hatch_color: ColorArg
    nonselection_hatch_alpha: AlphaArg

    hover_hatch_color: ColorArg
    hover_hatch_alpha: AlphaArg

    muted_hatch_color: ColorArg
    muted_hatch_alpha: AlphaArg

class AuxFillVisuals(TypedDict, total=False):
    selection_fill_color: ColorArg
    selection_fill_alpha: AlphaArg

    nonselection_fill_color: ColorArg
    nonselection_fill_alpha: AlphaArg

    hover_fill_color: ColorArg
    hover_fill_alpha: AlphaArg

    muted_fill_color: ColorArg
    muted_fill_alpha: AlphaArg

class AuxImageVisuals(TypedDict, total=False):
    pass

class AuxLineVisuals(TypedDict, total=False):
    selection_line_color: ColorArg
    selection_line_alpha: AlphaArg

    nonselection_line_color: ColorArg
    nonselection_line_alpha: AlphaArg

    hover_line_color: ColorArg
    hover_line_alpha: AlphaArg
    hover_line_width: FloatArg

    muted_line_color: ColorArg
    muted_line_alpha: AlphaArg

class AuxTextVisuals(TypedDict, total=False):
    selection_text_color: ColorArg
    selection_text_alpha: AlphaArg

    nonselection_text_color: ColorArg
    nonselection_text_alpha: AlphaArg

    hover_text_color: ColorArg
    hover_text_alpha: AlphaArg

    muted_text_color: ColorArg
    muted_text_alpha: AlphaArg

class FillVisuals(AuxFillVisuals, total=False):
    fill_color: ColorArg
    fill_alpha: AlphaArg

class HatchVisuals(AuxHatchVisuals, total=False):
    hatch_color: ColorArg
    hatch_alpha: AlphaArg
    hatch_scale: FloatArg
    hatch_pattern: HatchPatternArg
    hatch_weight: FloatArg
    hatch_extra: dict[str, Texture]

class ImageVisuals(AuxImageVisuals, total=False):
    global_alpha: AlphaArg

class LineVisuals(AuxLineVisuals, total=False):
    line_color: ColorArg
    line_alpha: AlphaArg
    line_width: FloatArg
    line_join: LineJoinArg
    line_cap: LineCapArg
    line_dash: DashPatternArg
    line_dash_offset: IntArg

class TextVisuals(AuxTextVisuals, total=False):
    text_color: ColorArg
    text_outline_color: ColorArg
    text_alpha: AlphaArg
    text_font: StringArg
    text_font_size: FontSizeArg
    text_font_style: FontStyleArg
    text_align: TextAlignArg
    text_baseline: TextBaselineArg
    text_line_height: NumberArg

class AuxBackgroundFillVisuals(TypedDict, total=False):
    selection_background_fill_color: ColorArg
    selection_background_fill_alpha: AlphaArg

    nonselection_background_fill_color: ColorArg
    nonselection_background_fill_alpha: AlphaArg

    hover_background_fill_color: ColorArg
    hover_background_fill_alpha: AlphaArg

    muted_background_fill_color: ColorArg
    muted_background_fill_alpha: AlphaArg

class AuxBackgroundHatchVisuals(TypedDict, total=False):
    selection_background_hatch_color: ColorArg
    selection_background_hatch_alpha: AlphaArg

    nonselection_background_hatch_color: ColorArg
    nonselection_background_hatch_alpha: AlphaArg

    hover_background_hatch_color: ColorArg
    hover_background_hatch_alpha: AlphaArg

    muted_background_hatch_color: ColorArg
    muted_background_hatch_alpha: AlphaArg

class AuxBorderLineVisuals(TypedDict, total=False):
    selection_border_line_color: ColorArg
    selection_border_line_alpha: AlphaArg

    nonselection_border_line_color: ColorArg
    nonselection_border_line_alpha: AlphaArg

    hover_border_line_color: ColorArg
    hover_border_line_alpha: AlphaArg

    muted_border_line_color: ColorArg
    muted_border_line_alpha: AlphaArg

class BackgroundFillVisuals(AuxBackgroundFillVisuals, total=False):
    background_fill_color: ColorArg
    background_fill_alpha: AlphaArg

class BackgroundHatchVisuals(AuxBackgroundHatchVisuals, total=False):
    background_hatch_color: ColorArg
    background_hatch_alpha: AlphaArg
    background_hatch_scale: FloatArg
    background_hatch_pattern: HatchPatternArg
    background_hatch_weight: FloatArg
    background_hatch_extra: dict[str, Texture]

class BorderLineVisuals(AuxBorderLineVisuals, total=False):
    border_line_color: ColorArg
    border_line_alpha: AlphaArg
    border_line_width: FloatArg
    border_line_join: LineJoinArg
    border_line_cap: LineCapArg
    border_line_dash: DashPatternArg
    border_line_dash_offset: IntArg

class AuxRendererArgs(TypedDict, total=False):
    # Model
    name: str | None

    # Renderer
    coordinates: CoordinateMapping | None
    x_range_name: str
    y_range_name: str
    level: RendererLevel
    visible: bool

    # GlyphRenderer
    view: IndexedSubset
    muted: bool

    legend: Legend
    legend_name: str
    legend_label: str
    legend_field: str
    legend_group: str

class AuxGlyphArgs(AuxRendererArgs, total=False):
    source: IndexedDataSource | DataDictLike

class GlyphArgs(AuxGlyphArgs, AuxVisuals, total=False):
    pass

class AnnularWedgeArgs(GlyphArgs, LineVisuals, FillVisuals, HatchVisuals, total=False):
    # x: PositionArg
    # y: PositionArg
    # inner_radius: DistanceArg
    inner_radius_units: SpatialUnits
    # outer_radius: DistanceArg
    outer_radius_units: SpatialUnits
    # start_angle: AngleArg
    start_angle_units: AngleUnits
    # end_angle: AngleArg
    end_angle_units: AngleUnits
    # direction: Direction

class AnnulusArgs(GlyphArgs, LineVisuals, FillVisuals, HatchVisuals, total=False):
    # x: PositionArg
    # y: PositionArg
    # inner_radius: DistanceArg
    inner_radius_units: SpatialUnits
    # outer_radius: DistanceArg
    outer_radius_units: SpatialUnits

class ArcArgs(GlyphArgs, LineVisuals, total=False):
    hit_dilation: NonNegative[float]
    # x: PositionArg
    # y: PositionArg
    # radius: DistanceArg
    radius_units: SpatialUnits
    # start_angle: AngleArg
    start_angle_units: AngleUnits
    # end_angle: AngleArg
    end_angle_units: AngleUnits
    # direction: Direction

class BezierArgs(GlyphArgs, LineVisuals, total=False):
    hit_dilation: NonNegative[float]
    # x0: PositionArg
    # y0: PositionArg
    # x1: PositionArg
    # y1: PositionArg
    # cx0: PositionArg
    # cy0: PositionArg
    # cx1: PositionArg
    # cy1: PositionArg

class BlockArgs(GlyphArgs, LineVisuals, FillVisuals, HatchVisuals, total=False):
    # x: PositionArg
    # y: PositionArg
    # width: DistanceArg
    width_units: SpatialUnits
    # height: DistanceArg
    height_units: SpatialUnits

class CircleArgs(GlyphArgs, LineVisuals, FillVisuals, HatchVisuals, total=False):
    # x: PositionArg
    # y: PositionArg
    # radius: DistanceArg
    radius_units: SpatialUnits
    radius_dimension: RadiusDimension
    hit_dilation: NonNegative[float]

class EllipseArgs(GlyphArgs, LineVisuals, FillVisuals, HatchVisuals, total=False):
    # x: PositionArg
    # y: PositionArg
    # width: DistanceArg
    width_units: SpatialUnits
    # height: DistanceArg
    height_units: SpatialUnits
    # angle: AngleArg
    angle_units: AngleUnits

class GeometryArgs(GlyphArgs, LineVisuals, FillVisuals, HatchVisuals, total=False):
    geometry_types: Sequence[GeometryFamily]
    path_markings: list[PathPlacement]
    size: SizeArg
    angle: AngleArg
    angle_units: AngleUnits
    marker: MarkerArg
    defs: dict[str, CustomJS]

class HAreaArgs(GlyphArgs, FillVisuals, HatchVisuals, total=False):
    # x1: PositionArg
    # x2: PositionArg
    # y: PositionArg
    pass

class HAreaStepArgs(GlyphArgs, FillVisuals, HatchVisuals, total=False):
    # x1: PositionArg
    # x2: PositionArg
    # y: PositionArg
    step_mode: StepMode

class HBarArgs(GlyphArgs, LineVisuals, FillVisuals, HatchVisuals, total=False):
    # y: PositionArg
    # height: DistanceArg
    height_units: SpatialUnits
    # left: PositionArg
    # right: PositionArg

class HSpanArgs(GlyphArgs, LineVisuals, total=False):
    # y: PositionArg
    hit_dilation: NonNegative[float]

class HStripArgs(GlyphArgs, LineVisuals, FillVisuals, HatchVisuals, total=False):
    # y0: PositionArg
    # y1: PositionArg
    pass

class HexTileArgs(GlyphArgs, LineVisuals, FillVisuals, HatchVisuals, total=False):
    # r: NumberArg
    # q: NumberArg
    size: float
    aspect_scale: float
    scale: NumberArg
    orientation: str

class ImageArgs(GlyphArgs, total=False):
    # image: Image2dArg
    # x: PositionArg
    # y: PositionArg
    # dw: DistanceArg
    # dh: DistanceArg
    # dilate: bool
    palette: Palette | list[Color]

class ImageRGBAArgs(GlyphArgs, total=False):
    # image: Image2dArg
    # x: PositionArg
    # y: PositionArg
    # dw: DistanceArg
    # dh: DistanceArg
    # dilate: bool
    pass

class ImageStackArgs(GlyphArgs, total=False):
    # image: Image3dArg
    # x: PositionArg
    # y: PositionArg
    # dw: DistanceArg
    # dh: DistanceArg
    # dilate: bool
    pass

class ImageURLArgs(GlyphArgs, total=False):
    # url: StringArg
    # x: PositionArg
    # y: PositionArg
    # w: NullDistanceArg
    w_units: SpatialUnits
    # h: NullDistanceArg
    h_units: SpatialUnits
    # angle: AngleArg
    angle_units: AngleUnits
    global_alpha: NumberArg
    # dilate: bool
    anchor: Anchor
    retry_attempts: int
    retry_timeout: int

class LineArgs(GlyphArgs, LineVisuals, total=False):
    # x: PositionArg
    # y: PositionArg
    hit_dilation: NonNegative[float]

class MarkerArgs(GlyphArgs, LineVisuals, FillVisuals, HatchVisuals, total=False):
    # x: PositionArg
    # y: PositionArg
    # size: SizeArg
    # angle: AngleArg
    hit_dilation: NonNegative[float]

class TextArgs(GlyphArgs, TextVisuals, BackgroundFillVisuals, BackgroundHatchVisuals, BorderLineVisuals, total=False):
    # x: PositionArg
    # y: PositionArg
    # text: StringArg
    # angle: AngleArg
    angle_units: AngleUnits
    # x_offset: FloatArg
    # y_offset: FloatArg
    anchor: TextAnchorArg
    padding: Padding
    border_radius: BorderRadius
    outline_shape: OutlineShapeNameArg

class MathMLArgs(TextArgs, total=False):
    pass

class MultiLineArgs(GlyphArgs, LineVisuals, total=False):
    # xs: Position1dArg
    # ys: Position1dArg
    hit_dilation: NonNegative[float]

class MultiPolygonsArgs(GlyphArgs, LineVisuals, FillVisuals, HatchVisuals, total=False):
    # xs: Number3dArg
    # ys: Number3dArg
    pass

class MultiScatterArgs(AuxRendererArgs, AuxVisuals, LineVisuals, FillVisuals, HatchVisuals, total=False):
    source: ColumnarDataSource | DataDictLike
    hit_dilation: NonNegative[float]
    angle_units: AngleUnits

class NgonArgs(GlyphArgs, LineVisuals, FillVisuals, HatchVisuals, total=False):
    # x: PositionArg
    # y: PositionArg
    # radius: DistanceArg
    radius_units: SpatialUnits
    # angle: AngleArg
    angle_units: AngleUnits
    n: NumberArg
    radius_dimension: RadiusDimension

class PatchArgs(GlyphArgs, LineVisuals, FillVisuals, HatchVisuals, total=False):
    # x: PositionArg
    # y: PositionArg
    pass

class PatchesArgs(GlyphArgs, LineVisuals, FillVisuals, HatchVisuals, total=False):
    # xs: Position1dArg
    # ys: Position1dArg
    pass

class PolarSectorArgs(GlyphArgs, LineVisuals, FillVisuals, HatchVisuals, total=False):
    # inner_radius: NumberArg
    # outer_radius: NumberArg
    # start_angle: NumberArg
    # end_angle: NumberArg
    pass

class QuadArgs(GlyphArgs, LineVisuals, FillVisuals, HatchVisuals, total=False):
    # left: PositionArg
    # right: PositionArg
    # bottom: PositionArg
    # top: PositionArg
    pass

class QuadraticArgs(GlyphArgs, LineVisuals, total=False):
    # x0: PositionArg
    # y0: PositionArg
    # x1: PositionArg
    # y1: PositionArg
    # cx: PositionArg
    # cy: PositionArg
    pass

class RayArgs(GlyphArgs, LineVisuals, total=False):
    # x: PositionArg
    # y: PositionArg
    # length: DistanceArg
    length_units: SpatialUnits
    # angle: AngleArg
    angle_units: AngleUnits

class RectArgs(GlyphArgs, LineVisuals, FillVisuals, HatchVisuals, total=False):
    # x: PositionArg
    # y: PositionArg
    # width: DistanceArg
    width_units: SpatialUnits
    # height: DistanceArg
    height_units: SpatialUnits
    # angle: AngleArg
    angle_units: AngleUnits
    # dilate: bool
    border_radius: BorderRadius

class ScatterArgs(MarkerArgs, total=False):
    # marker: MarkerArg
    defs: dict[str, CustomJS]

class SegmentArgs(GlyphArgs, LineVisuals, total=False):
    # x0: PositionArg
    # y0: PositionArg
    # x1: PositionArg
    # y1: PositionArg
    hit_dilation: NonNegative[float]

class StepArgs(GlyphArgs, LineVisuals, total=False):
    # x: PositionArg
    # y: PositionArg
    mode: StepMode
    hit_dilation: NonNegative[float]

class TeXArgs(TextArgs, total=False):
    macros: dict[str, str | tuple[str, int]]
    display: TeXDisplay

class VAreaArgs(GlyphArgs, FillVisuals, HatchVisuals, total=False):
    # x: PositionArg
    # y1: PositionArg
    # y2: PositionArg
    pass

class VAreaStepArgs(GlyphArgs, FillVisuals, HatchVisuals, total=False):
    # x: PositionArg
    # y1: PositionArg
    # y2: PositionArg
    step_mode: StepMode

class VBarArgs(GlyphArgs, LineVisuals, FillVisuals, HatchVisuals, total=False):
    # x: PositionArg
    # width: DistanceArg
    width_units: SpatialUnits
    # bottom: PositionArg
    # top: PositionArg

class VSpanArgs(GlyphArgs, LineVisuals, total=False):
    # x: PositionArg
    hit_dilation: NonNegative[float]

class VStripArgs(GlyphArgs, LineVisuals, FillVisuals, HatchVisuals, total=False):
    # x0: PositionArg
    # x1: PositionArg
    pass

class WedgeArgs(GlyphArgs, LineVisuals, FillVisuals, HatchVisuals, total=False):
    # x: PositionArg
    # y: PositionArg
    # radius: DistanceArg
    radius_units: SpatialUnits
    # start_angle: AngleArg
    start_angle_units: AngleUnits
    # end_angle: AngleArg
    end_angle_units: AngleUnits
    # direction: Direction

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
