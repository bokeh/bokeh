#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
""" Typed glyph methods for polar plotting. """
from __future__ import annotations

from typing import TYPE_CHECKING

from ..models import (
    PolarLine,
    PolarMultiLine,
    PolarPatch,
    PolarScatter,
    PolarSector,
    PolarText,
)
from ..models.sources import ColumnDataSource, IndexedDataSource
from ._decorators import glyph_method
from .glyph_api import resolve_marker_shortcut

if TYPE_CHECKING:
    from typing import Unpack

    from .._specs import (
        AngleArg,
        FloatArg,
        MarkerArg,
        Number1dArg,
        NumberArg,
        Position1dArg,
        PositionArg,
        SizeArg,
        StringArg,
    )
    from ..models.plots import PolarPlot
    from ..models.renderers import GlyphRenderer
    from ..models.sources import DataDictLike
    from .glyph_api_types import (
        LineArgs,
        MultiLineArgs,
        PatchArgs,
        PolarSectorArgs,
        ScatterArgs,
        TextArgs,
    )

__all__ = ("PolarGlyphAPI",)


class PolarGlyphAPI:
    """ The supported polar glyph API. """

    @property
    def plot(self) -> PolarPlot:
        raise NotImplementedError

    @glyph_method(PolarScatter, preprocess=resolve_marker_shortcut)
    def scatter[SourceType: IndexedDataSource = ColumnDataSource](self,
        radius: NumberArg = "radius",
        theta: PositionArg = "theta",
        size: SizeArg = 4,
        angle: AngleArg = 0.0,
        marker: MarkerArg = "circle",
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[ScatterArgs],
    ) -> GlyphRenderer[PolarScatter, SourceType]:
        """ Add screen-sized markers at radius and theta positions. Use angle for marker rotation. """
        raise NotImplementedError

    @glyph_method(PolarText)
    def text[SourceType: IndexedDataSource = ColumnDataSource](self,
        radius: NumberArg = "radius",
        theta: PositionArg = "theta",
        text: StringArg = "text",
        angle: AngleArg = 0,
        x_offset: FloatArg = 0,
        y_offset: FloatArg = 0,
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[TextArgs],
    ) -> GlyphRenderer[PolarText, SourceType]:
        """ Draw screen-sized text at radius and theta positions. Use angle for text rotation. """
        raise NotImplementedError

    @glyph_method(PolarLine)
    def line[SourceType: IndexedDataSource = ColumnDataSource](self,
        radius: NumberArg = "radius",
        theta: PositionArg = "theta",
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[LineArgs],
    ) -> GlyphRenderer[PolarLine, SourceType]:
        """ Join polar vertices with straight screen-space chords. """
        raise NotImplementedError

    @glyph_method(PolarPatch)
    def patch[SourceType: IndexedDataSource = ColumnDataSource](self,
        radius: NumberArg = "radius",
        theta: PositionArg = "theta",
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[PatchArgs],
    ) -> GlyphRenderer[PolarPatch, SourceType]:
        """ Fill polar subpaths joined by straight screen-space chords. """
        raise NotImplementedError

    @glyph_method(PolarMultiLine)
    def multi_line[SourceType: IndexedDataSource = ColumnDataSource](self,
        radius: Number1dArg = "radius",
        theta: Position1dArg = "theta",
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[MultiLineArgs],
    ) -> GlyphRenderer[PolarMultiLine, SourceType]:
        """ Draw independent trajectories from matching radius and theta rows. """
        raise NotImplementedError

    @glyph_method(PolarSector)
    def polar_sector[SourceType: IndexedDataSource = ColumnDataSource](self,
        inner_radius: NumberArg = 0,
        outer_radius: NumberArg = "outer_radius",
        start_angle: NumberArg = "start_angle",
        end_angle: NumberArg = "end_angle",
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[PolarSectorArgs],
    ) -> GlyphRenderer[PolarSector, SourceType]:
        """ Draw annular cells using the plot's polar ranges and mapping. """
        raise NotImplementedError
