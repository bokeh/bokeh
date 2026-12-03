#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
""" Text attached to glyph rows. """

from __future__ import annotations

import re
from typing import Any

from ...core import enums
from ...core.enums import (
    Anchor,
    Location,
    TextOrientation,
    TooltipFieldFormatter,
    enumeration,
)
from ...core.has_props import abstract
from ...core.property.color import Color
from ...core.property.container import Dict, List, Seq
from ...core.property.dataspec import ColorSpec, DataSpec, NullStringSpec, NumberSpec
from ...core.property.either import Either
from ...core.property.enum import Enum
from ...core.property.exceptions import ValidationError
from ...core.property.include import Include
from ...core.property.instance import Instance
from ...core.property.nullable import Nullable
from ...core.property.numeric import NonNegative, Percent
from ...core.property.override import Override
from ...core.property.primitive import Bool, Float, Int, String
from ...core.property.vectorization import Value
from ...core.property_aliases import SpatialUnits
from ...core.property_mixins import ScalarFillProps, ScalarTextProps, TextProps
from ...core.validation.decorators import error
from ...core.validation.errors import INVALID_PROPERTY_VALUE
from ...util.dataclasses import Unspecified
from ._glyph_attachment import GlyphAttachment

__all__ = ("AttachedLabels", "AxisLabel")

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
    Bars, segments, multi-lines, arcs, wedges, annular wedges and Bézier curves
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
    arc, wedge, annular wedge or Bézier path. Other glyphs use horizontal text.
    Use ``field()`` for per-row orientations. Null or invalid values skip the row.
    """)

    keep_upright = Bool(default=True, help="""
    Flip path-oriented text when its tangent would make it upside down.
    """)

    text = NullStringSpec(default=None, help="""
    Text to draw. A column name selects per-row text. Use `value()` to supply
    literal text. Empty or null entries are skipped.
    """)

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

    padding = NonNegative(Float, default=3, help="Padding around the text, in pixels.")

    _text_font_size = Override(default="10pt")
    _text_align = Override(default="center")
    _text_baseline = Override(default="middle")


class AxisLabel(GlyphAttachment, ScalarTextProps):
    """A plain-text readout projected onto an axis rule or frame edge.

    Create this model with :meth:`~bokeh.models.GlyphRenderer.add_axis_labels` or
    :meth:`~bokeh.models.CrosshairTool.add_axis_labels`.
    """

    rows = (Nullable(List(NonNegative(Int)), help="Source rows to label. By default use the renderer view.")
        .accepts(Seq(NonNegative(Int)), lambda rows: [int(row) for row in rows]))
    visible = Bool(default=True, help="Whether to show these axis labels.")
    at = DataSpec(Either(Enum(AttachmentAnchor), Percent, List(Percent)), default="auto", help="""
    Host anchor or screen-path fractions. A source field can supply a list of
    fractions for each row.
    """)
    color = ColorSpec(default=None, help="Optional source-backed text color for renderer labels.")

    # Axis imports the renderers package, which imports this module.
    axis = Nullable(Instance("bokeh.models.axes.Axis"), help="Explicit target axis, including a fixed-location axis.")
    side = Nullable(Enum(Location), help="Target frame edge when no axis is specified.")
    inside = Bool(default=False, help="Place the text box inside the frame instead of in the axis area.")

    template = String(default="$value", help="""
    Plain-text template using @field, @{field name}, and $value placeholders.
    A backslash before @ or $ prints that character literally.
    """)
    formatters = Dict(String, Enum(TooltipFieldFormatter), default=dict, help="""
    Built-in formatter for placeholders with a {format} specification.
    """)

    avoid_overlap = Bool(default=False, help="Displace colliding labels along the target rule or edge.")
    angle = Float(default=0, help="Counterclockwise text rotation in radians.")
    padding = NonNegative(Float, default=3, help="Padding around the text in screen pixels.")

    background_fill_props = Include(ScalarFillProps, prefix="background", help="""
    The {prop} values for the text box background.
    """)
    _background_fill_color = Override(default="white")

    _text_font_size = Override(default="10pt")
    _text_align = Override(default="center")
    _text_baseline = Override(default="middle")

    def __init__(self, **kwargs: Any) -> None:
        if kwargs.get("axis") is not None and kwargs.get("side") is not None:
            raise ValueError("axis and side are mutually exclusive")
        super().__init__(**kwargs)

    def validate_crosshair(self) -> None:
        """Reject renderer-only options and source-row placeholders for cursor labels."""
        if not (isinstance(self.at, str) and self.at == "auto") or self.rows is not None or self.color is not None:
            raise ValueError("crosshair axis labels do not accept at, rows, or color")
        if re.search(r"(?<!\\)@(?:\{[^{}]+\}|[\w]+)", self.template):
            raise ValueError("crosshair axis labels cannot use @field placeholders")

    @error(INVALID_PROPERTY_VALUE)
    def _check_axis_and_side(self) -> str | None:
        if self.axis is not None and self.side is not None:
            return "axis and side are mutually exclusive"
        return None
