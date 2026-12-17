#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

from typing import Sequence, Unpack

from ..._specs import ColorSpec, DataSpec
from ..._types import Color
from ...core.enums import LocationType, TooltipFieldFormatterType
from ...core.property_mixins import ScalarTextProps, ScalarTextPropsInit
from ...model.model import ModelInit
from ..axes import Axis
from ._glyph_attachment import GlyphAttachment
from .attached_labels import AttachmentAnchorType
from .renderer import Renderer

__all__ = ("CrosshairAxisLabel", "GlyphAxisLabel")

type GlyphAxisLabelAt = AttachmentAnchorType | DataSpec[list[float]]
type AxisLabelSide = LocationType

class AxisLabelStyleOptions(ModelInit, ScalarTextPropsInit, total=False):
    visible: bool
    formatters: dict[str, TooltipFieldFormatterType]
    avoid_overlap: bool
    inside: bool
    angle: float
    padding: float
    background_fill_color: Color | None
    background_fill_alpha: float

class GlyphAxisLabelRendererOptions(AxisLabelStyleOptions, total=False):
    at: GlyphAxisLabelAt
    rows: Sequence[int] | None
    color: ColorSpec

class GlyphAxisLabelOptions(GlyphAxisLabelRendererOptions, total=False):
    axis: Axis | None
    side: AxisLabelSide | None
    template: str

class CrosshairAxisLabelOptions(AxisLabelStyleOptions, total=False):
    axis: Axis | None
    side: AxisLabelSide | None
    template: str

class _AxisLabelProps(ScalarTextProps):
    axis: Axis | None = ...
    side: AxisLabelSide | None = ...
    template: str = ...
    formatters: dict[str, TooltipFieldFormatterType] = ...
    avoid_overlap: bool = ...
    inside: bool = ...
    angle: float = ...
    padding: float = ...
    background_fill_color: Color | None = ...
    background_fill_alpha: float = ...

class GlyphAxisLabel(GlyphAttachment, _AxisLabelProps):
    def __init__(self, **kwargs: Unpack[GlyphAxisLabelOptions]) -> None: ...
    at: GlyphAxisLabelAt = ...
    rows: list[int] | None = ...
    visible: bool = ...
    color: ColorSpec = ...

class CrosshairAxisLabel(Renderer, _AxisLabelProps):
    def __init__(self, **kwargs: Unpack[CrosshairAxisLabelOptions]) -> None: ...
