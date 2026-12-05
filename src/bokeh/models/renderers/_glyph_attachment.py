#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
""" Models for internal renderer attachments. """

from __future__ import annotations

from typing import TYPE_CHECKING

from ...core.has_props import abstract
from ...core.property.color import Color
from ...core.property.container import Seq
from ...core.property.dataspec import NullStringSpec
from ...core.property.either import Either
from ...core.property.instance import Instance, InstanceDefault
from ...core.property.nullable import Nullable
from ...core.property.numeric import NonNegative, Percent
from ...core.property.override import Override
from ...core.property.primitive import Bool, Float, String
from ...core.property_mixins import ScalarTextProps
from ...model import Model
from ..formatters import PrintfTickFormatter, TickFormatter

# <generated: tools/codegen/inits.py>
if TYPE_CHECKING:
    from abc import abstractmethod
    from typing import Unpack

    from ...inits import (
        ContourLabelsInit,
        GlyphAttachmentInit,
    )
# </generated>

if TYPE_CHECKING:
    from ...core.property.color import ColorType
    from ...inits import GlyphAttachmentInit, ScalarTextPropsInit

    class _ContourLabelStyle(GlyphAttachmentInit, ScalarTextPropsInit, total=False):
        """ Keyword arguments of ``ContourLabels`` that style labels. """
        visible: bool
        background_fill_color: ColorType | None
        background_fill_alpha: float


@abstract
class GlyphAttachment(Model):
    """ Internal base class for models painted by a glyph renderer. """

    # <generated: tools/codegen/inits.py>
    if TYPE_CHECKING:
        @abstractmethod
        def __init__(self, **kwargs: Unpack[GlyphAttachmentInit]) -> None: ...
    # </generated>

class ContourLabels(GlyphAttachment, ScalarTextProps):
    """ Public model for labels on contour lines.

    Use :meth:`~bokeh.models.ContourRenderer.add_labels` to attach the labels to
    a contour renderer, then update the returned model to change their
    formatting, placement, or appearance. Import this model from
    ``bokeh.models``.
    """

    text = NullStringSpec(default=None, help="""
    Text from the contour line source or a literal value. The default formats
    each row's contour level.
    """)

    formatter = Instance(TickFormatter, default=InstanceDefault(PrintfTickFormatter, format="%.3g"), help="""
    Formatter for contour levels when automatic text is used.
    """)

    positions = Nullable(Either(Seq(Percent), String), help="""
    Fractions of the full screen-space path length, from the first vertex (0)
    to the last (1). A sequence applies to every level, or a source column name
    selects one sequence per level. The default chooses positions automatically.
    """)

    visible = Bool(default=True, help="Whether to draw the labels.")

    label_all_paths = Bool(default=False, help="""
    Try to place one label on each visible contour path during automatic
    placement. By default, place at most one label per level.
    """)

    inline_gap = Bool(default=False, help="""
    Clip contour strokes underneath labels on canvas and WebGL plots.
    SVG plots and SVG exports draw labels over continuous strokes.
    """)

    gap_padding = NonNegative(Float, default=2, help="""
    Padding around each inline gap, in screen pixels.
    """)

    background_fill_color = Nullable(Color, help="Color of the label background.")

    background_fill_alpha = Percent(default=1, help="Opacity of the label background.")

    _text_font_size = Override(default="9pt")
    _text_align = Override(default="center")
    _text_baseline = Override(default="middle")

    # <generated: tools/codegen/inits.py>
    if TYPE_CHECKING:
        def __init__(self, **kwargs: Unpack[ContourLabelsInit]) -> None: ...
    # </generated>
