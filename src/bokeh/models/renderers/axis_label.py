#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
"""Plain-text labels projected onto an axis rule or frame edge."""

from __future__ import annotations

# pyright: reportAbstractUsage=false
from typing import Any
from unicodedata import category

from ...core.enums import Location, TooltipFieldFormatter
from ...core.property.container import Dict, List, Seq
from ...core.property.dataspec import ColorSpec, DataSpec
from ...core.property.either import Either
from ...core.property.enum import Enum
from ...core.property.include import Include
from ...core.property.instance import Instance
from ...core.property.nullable import Nullable
from ...core.property.numeric import NonNegative, Percent
from ...core.property.override import Override
from ...core.property.primitive import Bool, Int, Number, String
from ...core.property_mixins import ScalarFillProps, ScalarTextProps
from ...core.validation.decorators import error
from ...core.validation.errors import INVALID_PROPERTY_VALUE
from ._glyph_attachment import GlyphAttachment
from .attached_labels import AttachmentAnchor
from .renderer import Renderer

__all__ = ("CrosshairAxisLabel", "GlyphAxisLabel")


class AxisLabelProps(ScalarTextProps):
    """Properties shared by source-backed and cursor-backed axis labels."""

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

    angle = Number(default=0, help="Counterclockwise text rotation in radians.")

    padding = NonNegative(Number, default=3, help="Padding around the text in screen pixels.")

    background_fill_props = Include(ScalarFillProps, prefix="background", help="""
    The {prop} values for the text box background.
    """)

    _background_fill_color = Override(default="white")

    _text_font_size = Override(default="10pt")
    _text_align = Override(default="center")
    _text_baseline = Override(default="middle")

    @error(INVALID_PROPERTY_VALUE)
    def _check_axis_and_side(self) -> str | None:
        if self.axis is not None and self.side is not None:
            return "axis and side are mutually exclusive"
        return None


def _check_target(kwargs: dict[str, Any]) -> None:
    if kwargs.get("axis") is not None and kwargs.get("side") is not None:
        raise ValueError("axis and side are mutually exclusive")


def _has_source_field(template: str) -> bool:
    for i, char in enumerate(template):
        if char != "@" or (i > 0 and template[i - 1] == "\\"):
            continue
        following = template[i + 1:]
        if following.startswith("{"):
            closing = following.find("}")
            if closing > 1 and "{" not in following[1:closing]:
                return True
        elif following and (following[0] == "_" or category(following[0])[0] in "LN"):
            return True
    return False


class GlyphAxisLabel(GlyphAttachment, AxisLabelProps):
    """A persistent axis label attached to a glyph anchor.

    Create this model with :meth:`~bokeh.models.GlyphRenderer.add_axis_labels`.
    """

    rows = (Nullable(List(NonNegative(Int)), help="Source rows to label. By default use the renderer view.")
        .accepts(Seq(NonNegative(Int)), lambda rows: [int(row) for row in rows]))

    visible = Bool(default=True, help="Whether to show these axis labels.")

    at = DataSpec(Either(Enum(AttachmentAnchor), Percent, List(Percent)), default="auto", help="""
    Host anchor or screen-path fractions. A source field can supply a list of
    fractions for each row.
    """)

    color = ColorSpec(default=None, help="Optional source-backed text color for renderer labels.")

    def __init__(self, **kwargs: Any) -> None:
        _check_target(kwargs)
        super().__init__(**kwargs)


class CrosshairAxisLabel(Renderer, AxisLabelProps):
    """A transient axis readout controlled by a :class:`~bokeh.models.CrosshairTool`.

    Create this model with :meth:`~bokeh.models.CrosshairTool.add_axis_labels`.
    """

    _level = Override(default="overlay")

    def __init__(self, **kwargs: Any) -> None:
        _check_target(kwargs)
        template = kwargs.get("template", "$value")
        if _has_source_field(template):
            raise ValueError("crosshair axis labels cannot use @field placeholders")
        super().__init__(**kwargs)

    @error(INVALID_PROPERTY_VALUE)
    def _check_template(self) -> str | None:
        if _has_source_field(self.template):
            return "crosshair axis labels cannot use @field placeholders"
        return None
