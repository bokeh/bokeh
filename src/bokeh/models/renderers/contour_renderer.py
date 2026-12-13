#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
''' Renderer for contour lines and filled polygons.

'''
#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations

# pyright: reportAbstractUsage=false, reportArgumentType=false, reportAttributeAccessIssue=false

import logging # isort:skip
log = logging.getLogger(__name__)

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------

from typing import TYPE_CHECKING, Any, Sequence, Unpack, cast

from ...core.property.container import Seq
from ...core.property.instance import Instance
from ...core.property.primitive import Float
from ...core.property.vectorization import Field
from ...util.polygons import multi_line_geometry, multi_polygon_geometry
from ..glyphs import Geometry
from ..sources import ColumnDataSource
from ._glyph_attachment import ContourLabels
from .glyph_renderer import GlyphRenderer
from .renderer import DataRenderer

if TYPE_CHECKING:
    from ..._specs import NullableSpec
    from ...plotting.contour import ContourData, FillData, LineData
    from ..annotations import ContourColorBar
    from ..formatters import TickFormatter
    from ..sources import DataDict
    from ._glyph_attachment import _ContourLabelStyle

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    'ContourRenderer',
)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

class ContourRenderer(DataRenderer):
    ''' Renderer for contour plots composed of filled polygons and/or lines.

    Rather than create these manually it is usually better to use
    :func:`~bokeh.plotting.figure.contour` instead.
    '''

    line_renderer = Instance(GlyphRenderer, help="""
    Glyph renderer used for contour lines.
    """)

    fill_renderer = Instance(GlyphRenderer, help="""
    Glyph renderer used for filled contour polygons.
    """)

    levels = Seq(Float, default=[], help="""
    Levels at which the contours are calculated. Infinite endpoints define
    open-ended filled bands.
    """)

    def set_data(self, data: ContourData) -> None:
        ''' Set the contour line and filled polygon data to render.

        Accepts a :class:`~bokeh.plotting.contour.ContourData` object, such as
        is returned from :func:`~bokeh.plotting.contour.contour_data`.

        The fill and line renderers must use separate
        :class:`~bokeh.models.ColumnDataSource` instances with a writable
        ``geometry`` column, as provided by :func:`~bokeh.plotting.figure.contour`.

        '''
        for role, renderer in (("fill_renderer", self.fill_renderer), ("line_renderer", self.line_renderer)):
            if not isinstance(renderer.data_source, ColumnDataSource):
                raise ValueError(f"ContourRenderer.{role} requires a ColumnDataSource for set_data()")
        if self.fill_renderer.data_source is self.line_renderer.data_source:
            raise ValueError("ContourRenderer.set_data() requires separate fill and line sources")

        fill_columns = self._fill_columns(data.fill_data)
        line_columns = self._line_columns(data.line_data)
        self.fill_renderer.data_source.data = fill_columns
        self.line_renderer.data_source.data = line_columns

    def _line_columns(self, data: LineData | None) -> DataDict:
        _require_geometry_field(self.line_renderer, "line_renderer")
        columns: DataDict = {"levels": [], "geometry": []}
        if data is None:
            return columns
        columns["levels"] = cast(Sequence[Any], data.levels)
        columns["geometry"] = [multi_line_geometry(xs, ys) for xs, ys in zip(data.xs, data.ys, strict=True)]
        return _with_style_columns(columns, self.line_renderer.data_source.data, ("xs", "ys", "geometry"))

    def _fill_columns(self, data: FillData | None) -> DataDict:
        _require_geometry_field(self.fill_renderer, "fill_renderer")
        columns: DataDict = {"lower_levels": [], "upper_levels": [], "geometry": []}
        if data is None:
            return columns
        columns["lower_levels"] = cast(Sequence[Any], data.lower_levels)
        columns["upper_levels"] = cast(Sequence[Any], data.upper_levels)
        columns["geometry"] = [
            multi_polygon_geometry(xs, ys) for xs, ys in zip(data.xs, data.ys, strict=True)
        ]
        # Coordinate columns from an earlier source must not survive an update.
        return _with_style_columns(columns, self.fill_renderer.data_source.data, ("xs", "ys", "geometry"))

    def add_labels(
        self,
        text: NullableSpec[str] = None,
        *,
        formatter: TickFormatter | None = None,
        positions: str | Sequence[float] | None = None,
        label_all_paths: bool = False,
        inline_gap: bool = False,
        gap_padding: float = 2,
        **style: Unpack[_ContourLabelStyle],
    ) -> ContourLabels:
        """Add labels to contour lines and return their label model.

        By default each level is formatted to three significant digits. Pass a
        :class:`~bokeh.models.TickFormatter` to customize numeric labels.
        Pass a source field name or a literal made with :func:`~bokeh.core.properties.value`
        to supply custom text.

        Labels follow the mapped lines and stay upright. Automatic placement
        favors horizontal sections in the frame and skips a label when no
        candidate fits without overlap. Disconnected pieces of a level share
        at most one automatic label by default. Set ``label_all_paths=True``
        to try to label each visible path. Pass a sequence of screen-space path
        length fractions to use the same positions for every level, or a
        source column name with a sequence per level.

        Fractions run from the first stored vertex (0) to the last (1) in
        contour traversal order. They measure the full mapped path, including
        portions outside the plot frame. Lengths of disconnected pieces are
        added together, excluding the gaps between them. For a closed contour,
        the starting point depends on the stored vertex order.

        Text properties such as ``text_font_size`` and ``text_color`` style the
        labels. The default background is white. With ``inline_gap=True``,
        labels have a transparent background and the contour strokes are
        clipped beneath them, with ``gap_padding`` pixels around the text.
        Inline gaps work on canvas and WebGL plots. SVG draws text over
        continuous strokes. Pass ``background_fill_color`` and
        ``background_fill_alpha`` to customize the background. A color of
        ``None`` makes the background transparent.
        """
        _require_geometry_field(self.line_renderer, "line_renderer")
        if "background_fill_color" not in style:
            style["background_fill_color"] = None if inline_gap else "white"
        labels = ContourLabels(
            text=text, positions=positions, label_all_paths=label_all_paths, inline_gap=inline_gap,
            gap_padding=gap_padding, **style,
        )
        if formatter is not None:
            labels.formatter = formatter
        self.line_renderer.attachments = [*self.line_renderer.attachments, labels]
        return labels

    def construct_color_bar(self, **kwargs) -> ContourColorBar:
        ''' Construct and return a new ``ContourColorBar`` for this ``ContourRenderer``.

        The color bar will use the same fill, hatch and line visual properties
        as the ContourRenderer. Extra keyword arguments may be passed in to
        control ``BaseColorBar`` properties such as `title`.
        '''
        from ..annotations import ContourColorBar
        from ..tickers import FixedTicker
        return ContourColorBar(
            fill_renderer=self.fill_renderer,
            line_renderer=self.line_renderer,
            levels=self.levels,
            ticker=FixedTicker(ticks=self.levels),
            **kwargs,
        )

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

def _with_style_columns(columns: DataDict, old_columns: DataDict, excluded: tuple[str, ...]) -> DataDict:
    """Keep styling columns while replacing coordinates and level values."""
    return {name: values for name, values in old_columns.items() if name not in excluded} | columns


def _require_geometry_field(renderer: GlyphRenderer, role: str) -> None:
    glyph = renderer.glyph
    spec = glyph.lookup("geometry").get_value(glyph) if isinstance(glyph, Geometry) else None
    if not isinstance(spec, Field) or spec.field != "geometry":
        raise ValueError(f"ContourRenderer.{role} requires a Geometry glyph bound to the geometry field, got {type(glyph).__name__}")

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
