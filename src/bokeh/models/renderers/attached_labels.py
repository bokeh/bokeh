#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
""" Text attached to glyph rows. """

from __future__ import annotations

from ...core.enums import (
    Anchor,
    TextOrientation,
    enumeration,
)
from ...core.has_props import abstract
from ...core.property.color import Color
from ...core.property.container import List, Seq
from ...core.property.dataspec import NullStringSpec, NumberSpec
from ...core.property.either import Either
from ...core.property.enum import Enum
from ...core.property.nullable import Nullable
from ...core.property.numeric import NonNegative, Percent
from ...core.property.override import Override
from ...core.property.primitive import Bool, Float, Int
from ...core.property_mixins import TextProps
from ._glyph_attachment import GlyphAttachment

__all__ = ("AttachedLabels",)

AttachmentAnchor = enumeration("auto", "start", "middle", "end", *Anchor)


@abstract
class RowAttachment(GlyphAttachment):
    """ Base for attachments that apply to individual source rows. """

    rows = Nullable(List(NonNegative(Int)), help="""
    Source row indices to decorate. By default all rows in the renderer's view
    are eligible.
    """).accepts(Seq(NonNegative(Int)), lambda rows: [int(row) for row in rows])

    visible = Bool(default=True, help="Whether to draw this attachment.")

    at = Either(Enum(AttachmentAnchor), Percent, default="auto", help="""
    Anchor on the host glyph. By default, use the end of a bar or the point at
    the source row. On Line, Step, and Patch glyphs, each source row is a vertex.
    Bars and quads also accept screen-side and corner names. Lines, segments,
    multi-lines, arcs, and Bézier curves accept start, middle, and end. These
    path glyphs also accept a fraction from 0 to 1 measured along the mapped
    screen path.

    For example, on labels returned by ``add_labels()``::

        path_labels.at = "end"  # path endpoint
        path_labels.at = 0.5    # halfway along the mapped path
        bar_labels.at = "top"   # top edge of a bar
    """)


class AttachedLabels(RowAttachment, TextProps):
    """ Labels anchored to rows of a glyph renderer. """

    orientation = Enum(TextOrientation, default="screen", help="""
    Keep text horizontal or follow the local tangent of a segment, multi-line,
    arc or Bézier path. Other glyphs use horizontal text.
    """)

    keep_upright = Bool(default=True, help="""
    Flip path-oriented text when its tangent would make it upside down.
    """)

    text = NullStringSpec(default=None, help="""
    Text to draw. A column name selects per-row text. Use `value()` to supply
    literal text. Empty or null entries are skipped.
    """)

    x_offset = NumberSpec(default=0, help="Horizontal offset in pixels, positive to the right.")

    y_offset = NumberSpec(default=0, help="Vertical offset in pixels, positive upwards.")

    normal_offset = NumberSpec(default=0, help="""
    Offset from a segment, multi-line, arc or Bézier path along its local normal,
    in screen pixels. Positive values move to the left of the directed path
    from start to end. Negative values move to its right. This is independent
    of text orientation and keep_upright, and is added to x_offset and y_offset.
    It has no effect on glyphs without a path tangent.
    """)

    background_fill_color = Nullable(Color, help="Color of the label background.")

    background_fill_alpha = Percent(default=1, help="Opacity of the label background.")

    padding = NonNegative(Float, default=3, help="Padding around the text, in pixels.")

    _text_font_size = Override(default="10pt")
    _text_align = Override(default="center")
    _text_baseline = Override(default="middle")
