#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

from typing import Literal, Sequence, Unpack

from ..._specs import ColorSpec, DataSpec, NullStringSpec, NumberSpec
from ..._types import Color
from ...core.enums import (
    AnchorType,
    LocationType,
    TextOrientationType,
    TooltipFieldFormatterType,
)
from ...core.property_mixins import (
    ScalarTextProps,
    ScalarTextPropsInit,
    TextProps,
    TextPropsInit,
)
from ...model.model import ModelInit
from ..axes import Axis
from ._glyph_attachment import GlyphAttachment

__all__ = ("AttachedLabels", "AxisLabel")

type AttachmentAnchorType = float | AnchorType | Literal["auto", "start", "middle", "end"]

class _RowAttachmentOptions(ModelInit, total=False):
    at: AttachmentAnchorType
    visible: bool
    rows: Sequence[int] | None

class RowAttachment(GlyphAttachment):
    at: AttachmentAnchorType = ...
    rows: list[int] | None = ...
    visible: bool = ...

class AttachedLabelsOptions(_RowAttachmentOptions, TextPropsInit, total=False):
    orientation: TextOrientationType
    keep_upright: bool
    x_offset: NumberSpec
    y_offset: NumberSpec
    normal_offset: NumberSpec
    background_fill_color: Color | None
    background_fill_alpha: float
    padding: float

class _AttachedLabelsInit(AttachedLabelsOptions, total=False):
    text: NullStringSpec

class AttachedLabels(RowAttachment, TextProps):
    def __init__(self, **kwargs: Unpack[_AttachedLabelsInit]) -> None: ...

    orientation: TextOrientationType = ...
    keep_upright: bool = ...

    text: NullStringSpec = ...
    x_offset: NumberSpec = ...
    y_offset: NumberSpec = ...
    normal_offset: NumberSpec = ...
    background_fill_color: Color | None = ...
    background_fill_alpha: float = ...
    padding: float = ...

type AxisLabelAt = AttachmentAnchorType | DataSpec[list[float]]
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

class AxisLabelRendererOptions(AxisLabelStyleOptions, total=False):
    at: AxisLabelAt
    rows: Sequence[int] | None
    color: ColorSpec

class AxisLabelOptions(AxisLabelRendererOptions, total=False):
    axis: Axis | None
    side: AxisLabelSide | None
    template: str

class AxisLabel(GlyphAttachment, ScalarTextProps):
    def __init__(self, **kwargs: Unpack[AxisLabelOptions]) -> None: ...
    at: AxisLabelAt = ...
    rows: list[int] | None = ...
    visible: bool = ...
    axis: Axis | None = ...
    side: AxisLabelSide | None = ...
    template: str = ...
    formatters: dict[str, TooltipFieldFormatterType] = ...
    avoid_overlap: bool = ...
    inside: bool = ...
    color: ColorSpec = ...
    angle: float = ...
    padding: float = ...
    background_fill_color: Color | None = ...
    background_fill_alpha: float = ...
    def validate_crosshair(self) -> None: ...
