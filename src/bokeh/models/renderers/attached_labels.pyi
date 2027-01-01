#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

from typing import Literal, Sequence, Unpack

from ..._specs import DataSpecWithUnits, FieldDict, NullStringSpec
from ..._types import Color
from ...core.enums import (
    AnchorType,
    Enumeration,
    SpatialUnitsType,
    TextOrientationType,
)
from ...core.property.vectorization import Field
from ...core.property_mixins import (
    TextProps,
    TextPropsInit,
)
from ...model.model import ModelInit
from ._glyph_attachment import GlyphAttachment

__all__ = ("AttachedLabels",)

AttachmentAnchor: Enumeration[str]

type AttachmentAnchorType = float | AnchorType | Literal["auto", "start", "middle", "end"]
type SignedOffsetSpec = DataSpecWithUnits[float, SpatialUnitsType]

class _RowAttachmentOptions(ModelInit, total=False):
    at: AttachmentAnchorType | Field | FieldDict[float]
    visible: bool
    rows: Sequence[int] | None

class RowAttachment(GlyphAttachment):
    at: AttachmentAnchorType | Field | FieldDict[float] = ...
    rows: list[int] | None = ...
    visible: bool = ...

class AttachedLabelsOptions(_RowAttachmentOptions, TextPropsInit, total=False):
    orientation: TextOrientationType | Field | FieldDict[TextOrientationType]
    keep_upright: bool
    x_offset: SignedOffsetSpec
    x_offset_units: SpatialUnitsType
    y_offset: SignedOffsetSpec
    y_offset_units: SpatialUnitsType
    normal_offset: SignedOffsetSpec
    normal_offset_units: SpatialUnitsType
    baseline_offset: SignedOffsetSpec
    baseline_offset_units: SpatialUnitsType
    background_fill_color: Color | None
    background_fill_alpha: float
    padding: float

class _AttachedLabelsInit(AttachedLabelsOptions, total=False):
    text: NullStringSpec

class AttachedLabels(RowAttachment, TextProps):
    def __init__(self, **kwargs: Unpack[_AttachedLabelsInit]) -> None: ...

    orientation: TextOrientationType | Field | FieldDict[TextOrientationType] = ...
    keep_upright: bool = ...

    text: NullStringSpec = ...
    x_offset: SignedOffsetSpec = ...
    x_offset_units: SpatialUnitsType = ...
    y_offset: SignedOffsetSpec = ...
    y_offset_units: SpatialUnitsType = ...
    normal_offset: SignedOffsetSpec = ...
    normal_offset_units: SpatialUnitsType = ...
    baseline_offset: SignedOffsetSpec = ...
    baseline_offset_units: SpatialUnitsType = ...
    background_fill_color: Color | None = ...
    background_fill_alpha: float = ...
    padding: float = ...
