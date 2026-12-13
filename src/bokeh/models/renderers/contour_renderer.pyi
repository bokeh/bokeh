#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

from typing import Any, Sequence, Unpack

from ..._specs import NullStringSpec
from ...plotting.contour import ContourData
from ..annotations import ContourColorBar
from ..formatters import TickFormatter
from ..glyph import Glyph
from ..glyphs import Geometry
from ._glyph_attachment import ContourLabels, _ContourLabelStyle
from .glyph_renderer import ColumnSourceRenderer
from .renderer import DataRenderer, _DataRendererInit

__all__ = ("ContourRenderer",)

type ContourLineRenderer[G: Glyph = Geometry] = ColumnSourceRenderer[G]
type ContourFillRenderer = ColumnSourceRenderer[Geometry]

class _ContourRendererInit[LineGlyph: Glyph](_DataRendererInit, total=False):
    line_renderer: ContourLineRenderer[LineGlyph]
    fill_renderer: ContourFillRenderer
    levels: Sequence[float]

class ContourRenderer[LineGlyph: Glyph](DataRenderer):
    def __init__(self, **kwargs: Unpack[_ContourRendererInit[LineGlyph]]) -> None: ...

    line_renderer: ContourLineRenderer[LineGlyph] = ...
    fill_renderer: ContourFillRenderer = ...
    levels: Sequence[float] = ...

    def set_data(self, data: ContourData) -> None: ...

    def add_labels(
        self,
        text: NullStringSpec = ...,
        *,
        formatter: TickFormatter | None = ...,
        positions: str | Sequence[float] | None = ...,
        label_all_paths: bool = ...,
        inline_gap: bool = ...,
        gap_padding: float = ...,
        **style: Unpack[_ContourLabelStyle],
    ) -> ContourLabels: ...

    def construct_color_bar(self, **kwargs: Any) -> ContourColorBar: ...
