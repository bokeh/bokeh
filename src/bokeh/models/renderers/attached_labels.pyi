#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

from abc import abstractmethod
from typing import Literal, Sequence, Unpack

from ..._specs import NullStringSpec, NumberSpec
from ..._types import Color
from ...core.enums import AnchorType, TextOrientationType
from ...core.property_mixins import TextProps, TextPropsInit
from ...model.model import ModelInit
from ._glyph_attachment import GlyphAttachment

__all__ = ("AttachedLabels",)

type AttachmentAnchorType = float | AnchorType | Literal["auto", "start", "middle", "end"]

class _RowAttachmentOptions(ModelInit, total=False):
    at: AttachmentAnchorType
    visible: bool
    rows: Sequence[int] | None

class RowAttachment(GlyphAttachment):
    @abstractmethod
    def __init__(self, **kwargs: Unpack[_RowAttachmentOptions]) -> None: ...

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
