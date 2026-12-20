#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
""" Text attached to glyph rows. """

from __future__ import annotations

from typing import Any

from ...core import enums
from ...core.enums import (
    Anchor,
    TextOrientation,
    enumeration,
)
from ...core.has_props import abstract
from ...core.property.color import Color
from ...core.property.container import List, Seq
from ...core.property.dataspec import DataSpec, NullStringSpec, NumberSpec
from ...core.property.either import Either
from ...core.property.enum import Enum
from ...core.property.exceptions import ValidationError
from ...core.property.nullable import Nullable
from ...core.property.numeric import NonNegative, Percent
from ...core.property.override import Override
from ...core.property.primitive import Bool, Float, Int, Null, Number
from ...core.property.vectorization import Value
from ...core.property_aliases import SpatialUnits
from ...core.property_mixins import TextProps
from ...util.dataclasses import Unspecified
from ._glyph_attachment import GlyphAttachment

__all__ = ("AttachedLabels",)

AttachmentAnchor = enumeration("auto", "start", "middle", "end", *Anchor)


class NamedSpec(DataSpec):
    def transform(self, value: Any) -> Any:
        result = super().transform(value)
        if (isinstance(result, Value) and isinstance(result.value, str) and
                result.transform is Unspecified and result.units is Unspecified):
            return result.value
        return result


class AttachmentAnchorSpec(NamedSpec):
    def __init__(self, *, default: str = "auto", help: str | None = None) -> None:
        super().__init__(Either(Enum(AttachmentAnchor), Percent), default=default, help=help)

    def validate(self, value: Any, detail: bool = True) -> None:
        if isinstance(value, str) and value not in AttachmentAnchor:
            raise ValidationError(f"unknown attachment anchor {value!r}. Use field({value!r}) for a source column")
        super().validate(value, detail)


class TextOrientationSpec(NamedSpec):
    def __init__(self, *, default: str = "screen", help: str | None = None) -> None:
        super().__init__(Enum(TextOrientation), default=default, help=help)

    def validate(self, value: Any, detail: bool = True) -> None:
        if isinstance(value, str) and not self.value_type.is_valid(value):
            raise ValidationError(f"unknown label orientation {value!r}. Use field({value!r}) for a source column")
        super().validate(value, detail)


class NullNumberSpec(NumberSpec):
    def __init__(self, default: Any = None, *, help: str | None = None) -> None:
        super().__init__(default=default, help=help)
        self.value_type = Nullable(Float)
        self._type_params = [Null(), *self._type_params]


class SignedOffsetSpec(NumberSpec):
    _units_alias = "SpatialUnits"
    _units_enum = enums.SpatialUnits


@abstract
class RowAttachment(GlyphAttachment):
    """ Base for attachments that apply to individual source rows. """

    rows = Nullable(List(NonNegative(Int)), help="""
    Source row indices to decorate. By default all rows in the renderer's view
    are eligible.
    """).accepts(Seq(NonNegative(Int)), lambda rows: [int(row) for row in rows])

    visible = Bool(default=True, help="Whether to draw this attachment.")

    at = AttachmentAnchorSpec(help="""
    Anchor on the host glyph. By default, use the end of a bar, the midpoint
    of a path, or the point at the source row. On Line, Step,
    and Patch glyphs, each source row is a vertex. Bars and quads also accept
    screen-side and corner names.
    Bars, segments, multi-lines, Geometry lines, arcs, wedges, annular wedges and Bézier curves
    accept start, middle and end. Paths also accept a fraction from 0 to 1
    measured along the mapped screen path. Wedges and annular wedges use their
    outer circular boundary for path placement. Use ``field()`` to take path
    fractions from a source column. Rows with null or invalid fractions are skipped.

    For example, on labels returned by ``add_labels()``::

        path_labels.at = "end"  # path endpoint
        path_labels.at = 0.5    # halfway along the mapped path
        bar_labels.at = "top"   # top edge of a bar
    """)


class AttachedLabels(RowAttachment, TextProps):
    """ Labels anchored to rows of a glyph renderer. """

    orientation = TextOrientationSpec(help="""
    Keep text horizontal or follow the local tangent of a segment, multi-line,
    Geometry line, arc, wedge, annular wedge or Bézier path. Other glyphs use horizontal text.
    Use ``field()`` for per-row orientations. Null or invalid values skip the row.
    """)

    keep_upright = Bool(default=True, help="""
    Flip path-oriented text when its tangent would make it upside down.
    """)

    text = NullStringSpec(default=None, help="""
    Text to draw. A column name selects per-row text. Use `value()` to supply
    literal text. Empty or null entries are skipped.
    """)

    x = NullNumberSpec(help="Explicit x-coordinate in data units, or a source field. Supply together with y.")
    y = NullNumberSpec(help="Explicit y-coordinate in data units, or a source field. Supply together with x.")

    x_offset = SignedOffsetSpec(default=0, help="Horizontal offset in screen pixels or data units.")
    x_offset_units = SpatialUnits(default="screen")

    y_offset = SignedOffsetSpec(default=0, help="Vertical offset in screen pixels or data units.")
    y_offset_units = SpatialUnits(default="screen")

    normal_offset = SignedOffsetSpec(default=0, help="""
    Offset from a path along its local screen normal. Positive values move to
    the left of the directed path from start to end. Screen units measure pixels.
    Data units measure Euclidean distance in x/y data coordinates at the anchor.
    The direction is obtained by inverse-mapping a one-pixel screen normal.
    Nonlinear scales map the full data displacement. Offsets are combined in
    data coordinates before screen-pixel offsets are added. This is independent
    of text orientation and keep_upright. It has no effect on glyphs without
    a path tangent.
    """)
    normal_offset_units = SpatialUnits(default="screen")

    background_fill_color = Nullable(Color, help="Color of the label background.")

    background_fill_alpha = Percent(default=1, help="Opacity of the label background.")

    padding = NonNegative(Number, default=3, help="Padding around the text, in pixels.")

    _text_font_size = Override(default="10pt")
    _text_align = Override(default="center")
    _text_baseline = Override(default="middle")

    def __init__(self, **kwargs: Any) -> None:
        if ("x" in kwargs) != ("y" in kwargs):
            raise ValueError("AttachedLabels x and y coordinates must be supplied together.")
        super().__init__(**kwargs)
