#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations

import logging # isort:skip
log = logging.getLogger(__name__)

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------

from collections.abc import Iterable
from math import pi
from typing import TYPE_CHECKING, Any

from ..core.enums import Dimension
from ..core.property.vectorization import Expr, Field, Value
from ..models import glyphs
from ..models.sources import (
    ColumnarDataSource,
    ColumnDataSource,
    GeometryDataSource,
    IndexedDataSource,
)
from ._decorators import glyph_method

if TYPE_CHECKING:
    from typing import Literal, Unpack

    from .._specs import (
        AngleArg,
        DistanceArg,
        FloatArg,
        GeometryArg,
        Image2dArg,
        Image3dArg,
        MarkerArg,
        NullDistanceArg,
        Number3dArg,
        NumberArg,
        NumberSpec,
        Position1dArg,
        PositionArg,
        SizeArg,
        StringArg,
    )
    from ..core.enums import DimensionType, DirectionType as Direction
    from ..models.coordinates import CoordinateMapping
    from ..models.graphics import Marking
    from ..models.plots import Plot
    from ..models.renderers import GlyphRenderer
    from ..models.sources import DataDictLike
    from .glyph_api_types import (
        AnnularWedgeArgs,
        AnnulusArgs,
        ArcArgs,
        BezierArgs,
        BlockArgs,
        CircleArgs,
        EllipseArgs,
        GeometryArgs,
        HAreaArgs,
        HAreaStepArgs,
        HBarArgs,
        HexTileArgs,
        HSpanArgs,
        HStripArgs,
        ImageArgs,
        ImageRGBAArgs,
        ImageStackArgs,
        ImageURLArgs,
        LineArgs,
        MathMLArgs,
        MultiLineArgs,
        MultiPolygonsArgs,
        MultiScatterArgs,
        NgonArgs,
        PatchArgs,
        PatchesArgs,
        QuadArgs,
        QuadraticArgs,
        RayArgs,
        RectArgs,
        ScatterArgs,
        SegmentArgs,
        StepArgs,
        TeXArgs,
        TextArgs,
        VAreaArgs,
        VAreaStepArgs,
        VBarArgs,
        VSpanArgs,
        VStripArgs,
        WedgeArgs,
    )

#-----------------------------------------------------------------------------
# Globals and constants
#-----------------------------------------------------------------------------

__all__ = (
    "GlyphAPI",
)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

MARKER_SHORTCUTS = {
    "*"  : "asterisk",
    "+"  : "cross",
    "o"  : "circle",
    "o+" : "circle_cross",
    "o." : "circle_dot",
    "ox" : "circle_x",
    "oy" : "circle_y",
    "-"  : "dash",
    "."  : "dot",
    "v"  : "inverted_triangle",
    "^"  : "triangle",
    "^." : "triangle_dot",
}

def resolve_marker_shortcut(kwargs: dict[str, Any]) -> None:
    marker = kwargs.get("marker")
    if isinstance(marker, str) and marker in MARKER_SHORTCUTS:
        kwargs["marker"] = MARKER_SHORTCUTS[marker]


def _prepare_geometry(kwargs: dict[str, Any]) -> IndexedDataSource | None:
    resolve_marker_shortcut(kwargs)
    source = kwargs.get("source")
    if source is not None and hasattr(type(source), "__geo_interface__"):
        source = kwargs["source"] = GeometryDataSource(source)
    geometry = kwargs.get("geometry")
    if isinstance(geometry, dict) and len(geometry.keys() - {"transform"}) == 1:
        spec_type = next((spec for spec in ("value", "field", "expr") if spec in geometry), None)
        if spec_type is not None:
            geometry = kwargs["geometry"] = glyphs.Geometry.lookup("geometry").property.transform(geometry)
    if geometry is None:
        kwargs["geometry"] = "geometry"
        return ColumnDataSource(data={"geometry": []}) if source is None else None
    if isinstance(geometry, str):
        if geometry.lstrip().startswith(("{", "[")):
            raise ValueError("pass JSON geometry text to GeometryDataSource and use source= with geometry()")
        return None
    if isinstance(geometry, (Field, Expr, Value)):
        return None
    if isinstance(geometry, IndexedDataSource):
        raise ValueError(f"geometry() received {type(geometry).__name__} as geometry, pass it using source=")
    if source is not None:
        raise ValueError("provide either literal geometry or a source")
    kwargs["geometry"] = "geometry"
    return GeometryDataSource(geometry)

class GlyphAPI:
    """ Convenience API for bundling glyph renderers. """

    @property
    def plot(self) -> Plot | None:
        return self._parent

    @property
    def coordinates(self) -> CoordinateMapping | None:
        return self._coordinates

    def __init__(self, parent: Plot | None = None, coordinates: CoordinateMapping | None = None) -> None:
        self._parent = parent
        self._coordinates = coordinates

    @glyph_method(glyphs.AnnularWedge)
    def annular_wedge[SourceType: IndexedDataSource = ColumnDataSource](self,
        x: PositionArg = "x",
        y: PositionArg = "y",
        inner_radius: DistanceArg = "inner_radius",
        outer_radius: DistanceArg = "outer_radius",
        start_angle: AngleArg = "start_angle",
        end_angle: AngleArg = "end_angle",
        direction: Direction = "anticlock",
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[AnnularWedgeArgs],
    ) -> GlyphRenderer[glyphs.AnnularWedge, SourceType]:
        raise NotImplementedError

    @glyph_method(glyphs.Annulus)
    def annulus[SourceType: IndexedDataSource = ColumnDataSource](self,
        x: PositionArg = "x",
        y: PositionArg = "y",
        inner_radius: DistanceArg = "inner_radius",
        outer_radius: DistanceArg = "outer_radius",
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[AnnulusArgs],
    ) -> GlyphRenderer[glyphs.Annulus, SourceType]:
        """
Examples:

    .. code-block:: python

        from bokeh.plotting import figure, show

        plot = figure(width=300, height=300)
        plot.annulus(x=[1, 2, 3], y=[1, 2, 3], color="#7FC97F",
                     inner_radius=0.2, outer_radius=0.5)

        show(plot)

"""
        raise NotImplementedError

    def arrow[SourceType: IndexedDataSource = ColumnDataSource](self,
        x_start: PositionArg = "x_start",
        y_start: PositionArg = "y_start",
        x_end: PositionArg = "x_end",
        y_end: PositionArg = "y_end",
        *,
        start: Marking | None = None,
        end: Marking | Literal["auto"] | None = "auto",
        start_inset: NumberSpec = 0,
        end_inset: NumberSpec = 0,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[SegmentArgs],
    ) -> GlyphRenderer[glyphs.Segment, SourceType]:
        """Configure and add arrows to this figure.

        Arrows are rendered as :class:`~bokeh.models.glyphs.Segment` glyphs
        with endpoints in data coordinates and optional start and end markings.
        Consequently they support data sources, selections, hover inspection,
        and server updates in the same
        way as other glyph renderers.

        Args:
            x_start: values or field name of starting x-coordinates
            y_start: values or field name of starting y-coordinates
            x_end: values or field name of ending x-coordinates
            y_end: values or field name of ending y-coordinates
            start: optional marking at the start of each arrow
            end: optional marking at the end of each arrow. ``"auto"`` uses
                an :class:`~bokeh.models.annotations.OpenHead`
            start_inset: screen-pixel inset for the start marking
            end_inset: screen-pixel inset for the end marking

        Returns:
            :class:`~bokeh.models.renderers.GlyphRenderer`
        """
        from ..models.annotations.arrows import auto_arrowhead

        kwargs.setdefault("level", "annotation")
        renderer = self.segment(
            x_start, y_start, x_end, y_end,
            source=source, **kwargs,
        )
        if start is not None:
            renderer.add_path_marking(start, at="start", inset=start_inset)
        if end == "auto":
            end = auto_arrowhead()
        if end is not None:
            renderer.add_path_marking(end, at="end", inset=end_inset)
        return renderer

    def quiver[SourceType: IndexedDataSource = ColumnDataSource](self,
        x: NumberArg,
        y: NumberArg,
        u: NumberArg,
        v: NumberArg,
        *,
        scale: float = 1,
        start: Marking | None = None,
        end: Marking | Literal["auto"] | None = "auto",
        start_inset: NumberSpec = 0,
        end_inset: NumberSpec = 0,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[SegmentArgs],
    ) -> GlyphRenderer[glyphs.Segment, SourceType]:
        """Draw a vector field with arrows anchored at their tails.

        For each point ``(x, y)``, the components ``(u, v)`` define
        the endpoint ``(x + scale*u, y + scale*v)`` in data coordinates.
        Set ``match_aspect=True`` on the figure for equal scale on linear axes.

        Supply four equally sized one-dimensional arrays, or four column
        names with a ``source``. Column-based endpoints are recomputed when
        the source data changes. Arrow styling and markings are forwarded
        to :meth:`arrow`.
        """
        if source is not None:
            from ..core.property.vectorization import Expr
            from ..models.expressions import Stack

            if not (isinstance(x, str) and isinstance(y, str) and isinstance(u, str) and isinstance(v, str)):
                raise ValueError("x, y, u, and v must be column names when a source is supplied")

            def endpoint(origin: str, component: str) -> Expr:
                return Expr(Stack(fields=[origin, component], weights=[1, scale], propagate_missing=True))

            return self.arrow(
                x, y, endpoint(x, u), endpoint(y, v),
                start=start, end=end, start_inset=start_inset, end_inset=end_inset,
                source=source, **kwargs,
            )

        import numpy as np

        xs, ys, us, vs = (np.asarray(values, dtype=float) for values in (x, y, u, v))
        if xs.ndim != 1 or any(values.shape != xs.shape for values in (ys, us, vs)):
            raise ValueError("x, y, u, and v must be equally sized one-dimensional arrays")

        return self.arrow(
            xs, ys, xs + scale*us, ys + scale*vs,
            start=start, end=end, start_inset=start_inset, end_inset=end_inset,
            **kwargs,
        )

    def whisker[SourceType: IndexedDataSource = ColumnDataSource](self,
        base: PositionArg = "base",
        lower: PositionArg = "lower",
        upper: PositionArg = "upper",
        *,
        dimension: DimensionType = "height",
        cap_size: NumberSpec = 10,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[SegmentArgs],
    ) -> GlyphRenderer[glyphs.Segment, SourceType]:
        """Draw data-coordinate intervals with perpendicular caps.

        For vertical whiskers, ``base`` gives the x-coordinates and ``lower``
        and ``upper`` give the y-coordinates. Use ``dimension="width"`` for
        horizontal whiskers. Coordinates accept the same inputs as
        :meth:`segment`. Set ``cap_size`` to a width in screen pixels or a
        source field. The caps inherit the shaft's line color, alpha, and width.

        Returns the :class:`~bokeh.models.GlyphRenderer` for the whiskers.
        """
        from ..models.annotations import TeeHead

        if dimension not in Dimension:
            raise ValueError("dimension must be 'height' or 'width'")
        cap = TeeHead(size=cap_size, inherit_visuals=["line_color", "line_alpha", "line_width"])
        kwargs.setdefault("level", "underlay")
        # Segment turns a literal base into the x0 or y0 source column.
        literal_base = source is None and isinstance(base, Iterable) and not isinstance(base, (str, dict))
        if dimension == "height":
            renderer = self.segment(base, lower, "x0" if literal_base else base, upper, source=source, **kwargs)
            angle = 0.0
        else:
            renderer = self.segment(lower, base, upper, "y0" if literal_base else base, source=source, **kwargs)
            angle = -pi/2
        for node in ("start", "end"):
            renderer.add_path_marking(cap, at=node, angle=angle, angle_reference="screen")
        return renderer

    @glyph_method(glyphs.Arc)
    def arc[SourceType: IndexedDataSource = ColumnDataSource](self,
        x: PositionArg = "x",
        y: PositionArg = "y",
        radius: DistanceArg = "radius",
        start_angle: AngleArg = "start_angle",
        end_angle: AngleArg = "end_angle",
        direction: Direction = "anticlock",
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[ArcArgs],
    ) -> GlyphRenderer[glyphs.Arc, SourceType]:
        raise NotImplementedError


    @glyph_method(glyphs.Bezier)
    def bezier[SourceType: IndexedDataSource = ColumnDataSource](self,
        x0: PositionArg = "x0",
        y0: PositionArg = "y0",
        x1: PositionArg = "x1",
        y1: PositionArg = "y1",
        cx0: PositionArg = "cx0",
        cy0: PositionArg = "cy0",
        cx1: PositionArg = "cx1",
        cy1: PositionArg = "cy1",
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[BezierArgs],
    ) -> GlyphRenderer[glyphs.Bezier, SourceType]:
        raise NotImplementedError

    @glyph_method(glyphs.Circle)
    def circle[SourceType: IndexedDataSource = ColumnDataSource](self,
        x: PositionArg = "x",
        y: PositionArg = "y",
        radius: DistanceArg = "radius",
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[CircleArgs],
    ) -> GlyphRenderer[glyphs.Circle, SourceType]:
        """ Configure and add :class:`~bokeh.models.glyphs.Circle` glyphs to this figure.

        Args:
            x (str or seq[float]) : values or field names of center x coordinates

            y (str or seq[float]) : values or field names of center y coordinates

            radius (str or list[float]) : values or field names of radii in |data units|

            color (color value, optional): shorthand to set both fill and line color

            source (:class:`~bokeh.models.sources.IndexedDataSource`) : a user-supplied data source.
                An attempt will be made to convert the object to :class:`~bokeh.models.sources.ColumnDataSource`
                if needed. If none is supplied, one is created for the user automatically.

            **kwargs: |line properties| and |fill properties|

        Examples:

            .. code-block:: python

                from bokeh.plotting import figure, show

                plot = figure(width=300, height=300)
                plot.circle(x=[1, 2, 3], y=[1, 2, 3], radius=0.2)

                show(plot)

        """
        raise NotImplementedError

    @glyph_method(glyphs.Block)
    def block[SourceType: IndexedDataSource = ColumnDataSource](self,
        x: PositionArg = "x",
        y: PositionArg = "y",
        width: DistanceArg = 1,
        height: DistanceArg = 1,
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[BlockArgs],
    ) -> GlyphRenderer[glyphs.Block, SourceType]:
        """
Examples:

    .. code-block:: python

        from bokeh.plotting import figure, show

        plot = figure(width=300, height=300)
        plot.block(x=[1, 2, 3], y=[1,2,3], width=0.5, height=1, color="#CAB2D6")

        show(plot)

"""
        raise NotImplementedError

    @glyph_method(glyphs.Geometry, preprocess=_prepare_geometry, parameter_defaults={"geometry": "geometry"})
    def geometry[SourceType: IndexedDataSource = ColumnDataSource | GeometryDataSource](self,
        geometry: GeometryArg = "geometry",
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[GeometryArgs],
    ) -> GlyphRenderer[glyphs.Geometry, SourceType]:
        """ Render point, line, polygon and mixed collection features.

        Supply GeoJSON geometry values through ``geometry``, or bind
        ``geometry`` to an existing source field.
        Pass JSON text to ``GeometryDataSource`` and supply it with ``source``.
        Literal collections expand to one selectable row per member.
        With no arguments, the source starts with an empty ``geometry`` column.
        Point markers accept the same shortcuts as ``scatter()``.
        """
        raise NotImplementedError

    @glyph_method(glyphs.HArea)
    def harea[SourceType: IndexedDataSource = ColumnDataSource](self,
        x1: PositionArg = "x1",
        x2: PositionArg = "x2",
        y: PositionArg = "y",
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[HAreaArgs],
    ) -> GlyphRenderer[glyphs.HArea, SourceType]:
        """
Examples:

    .. code-block:: python

        from bokeh.plotting import figure, show

        plot = figure(width=300, height=300)
        plot.harea(x1=[0, 0, 0], x2=[1, 4, 2], y=[1, 2, 3],
                   fill_color="#99D594")

        show(plot)

"""
        raise NotImplementedError

    @glyph_method(glyphs.HAreaStep)
    def harea_step[SourceType: IndexedDataSource = ColumnDataSource](self,
        x1: PositionArg = "x1",
        x2: PositionArg = "x2",
        y: PositionArg = "y",
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[HAreaStepArgs],
    ) -> GlyphRenderer[glyphs.HAreaStep, SourceType]:
        """
Examples:

    .. code-block:: python

        from bokeh.plotting import figure, show

        plot = figure(width=300, height=300)
        plot.harea_step(x1=[1, 2, 3], x2=[0, 0, 0], y=[1, 4, 2],
                        step_mode="after", fill_color="#99D594")

        show(plot)

"""
        raise NotImplementedError

    @glyph_method(glyphs.HBar)
    def hbar[SourceType: IndexedDataSource = ColumnDataSource](self,
        y: PositionArg = "y",
        height: DistanceArg = 1,
        right: PositionArg = "right",
        left: PositionArg = 0,
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[HBarArgs],
    ) -> GlyphRenderer[glyphs.HBar, SourceType]:
        """
Examples:

    .. code-block:: python

        from bokeh.plotting import figure, show

        plot = figure(width=300, height=300)
        plot.hbar(y=[1, 2, 3], height=0.5, left=0, right=[1,2,3], color="#CAB2D6")

        show(plot)

"""
        raise NotImplementedError

    @glyph_method(glyphs.HSpan)
    def hspan[SourceType: IndexedDataSource = ColumnDataSource](self,
        y: PositionArg = "y",
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[HSpanArgs],
    ) -> GlyphRenderer[glyphs.HSpan, SourceType]:
        """
Examples:

    .. code-block:: python

        from bokeh.plotting import figure, show

        plot = figure(width=300, height=300, x_range=(0, 1))
        plot.hspan(y=[1, 2, 3], color="#CAB2D6")

        show(plot)

"""
        raise NotImplementedError

    @glyph_method(glyphs.HStrip)
    def hstrip[SourceType: IndexedDataSource = ColumnDataSource](self,
        y0: PositionArg = "y0",
        y1: PositionArg = "y1",
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[HStripArgs],
    ) -> GlyphRenderer[glyphs.HStrip, SourceType]:
        """
Examples:

    .. code-block:: python

        from bokeh.plotting import figure, show

        plot = figure(width=300, height=300, x_range=(0, 1))
        plot.hstrip(y0=[1, 2, 5], y1=[3, 4, 8], color="#CAB2D6")

        show(plot)

"""
        raise NotImplementedError

    @glyph_method(glyphs.Ellipse)
    def ellipse[SourceType: IndexedDataSource = ColumnDataSource](self,
        x: PositionArg = "x",
        y: PositionArg = "y",
        width: DistanceArg = "width",
        height: DistanceArg = "height",
        angle: AngleArg = 0.0,
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[EllipseArgs],
    ) -> GlyphRenderer[glyphs.Ellipse, SourceType]:
        """
Examples:

    .. code-block:: python

        from bokeh.plotting import figure, show

        plot = figure(width=300, height=300)
        plot.ellipse(x=[1, 2, 3], y=[1, 2, 3], width=30, height=20,
                     color="#386CB0", fill_color=None, line_width=2)

        show(plot)

"""
        raise NotImplementedError

    @glyph_method(glyphs.HexTile)
    def hex_tile[SourceType: IndexedDataSource = ColumnDataSource](self,
        q: NumberArg = "q",
        r: NumberArg = "r",
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[HexTileArgs],
    ) -> GlyphRenderer[glyphs.HexTile, SourceType]:
        """
Examples:

    .. code-block:: python

        from bokeh.plotting import figure, show

        plot = figure(width=300, height=300, match_aspect=True)
        plot.hex_tile(r=[0, 0, 1], q=[1, 2, 2], fill_color="#74ADD1")

        show(plot)

"""
        raise NotImplementedError

    @glyph_method(glyphs.Image)
    def image[SourceType: IndexedDataSource = ColumnDataSource](self,
        image: Image2dArg = "image",
        x: PositionArg = "x",
        y: PositionArg = "y",
        dw: DistanceArg = "dw",
        dh: DistanceArg = "dh",
        dilate: bool = False,
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[ImageArgs],
    ) -> GlyphRenderer[glyphs.Image, SourceType]:
        """
.. note::
    If both ``palette`` and ``color_mapper`` are passed, a ``ValueError``
    exception will be raised. If neither is passed, then the ``Greys9``
    palette will be used as a default.

"""
        raise NotImplementedError

    @glyph_method(glyphs.ImageRGBA)
    def image_rgba[SourceType: IndexedDataSource = ColumnDataSource](self,
        image: Image2dArg = "image",
        x: PositionArg = "x",
        y: PositionArg = "y",
        dw: DistanceArg = "dw",
        dh: DistanceArg = "dh",
        dilate: bool = False,
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[ImageRGBAArgs],
    ) -> GlyphRenderer[glyphs.ImageRGBA, SourceType]:
        """
.. note::
    The ``image_rgba`` method accepts images as a two-dimensional array of RGBA
    values (encoded as 32-bit integers).

"""
        raise NotImplementedError

    @glyph_method(glyphs.ImageStack)
    def image_stack[SourceType: IndexedDataSource = ColumnDataSource](self,
        image: Image3dArg = "image",
        x: PositionArg = "x",
        y: PositionArg = "y",
        dw: DistanceArg = "dw",
        dh: DistanceArg = "dh",
        dilate: bool = False,
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[ImageStackArgs],
    ) -> GlyphRenderer[glyphs.ImageStack, SourceType]:
        raise NotImplementedError

    @glyph_method(glyphs.ImageURL)
    def image_url[SourceType: IndexedDataSource = ColumnDataSource](self,
        url: StringArg = "url",
        x: PositionArg = "x",
        y: PositionArg = "y",
        w: NullDistanceArg = "w",
        h: NullDistanceArg = "h",
        angle: AngleArg = 0,
        dilate: bool = False,
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[ImageURLArgs],
    ) -> GlyphRenderer[glyphs.ImageURL, SourceType]:
        raise NotImplementedError


    @glyph_method(glyphs.Line)
    def line[SourceType: IndexedDataSource = ColumnDataSource](self,
        x: PositionArg = "x",
        y: PositionArg = "y",
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[LineArgs],
    ) -> GlyphRenderer[glyphs.Line, SourceType]:
        """
Examples:

    .. code-block:: python

        from bokeh.plotting import figure, show

        p = figure(title="line", width=300, height=300)
        p.line(x=[1, 2, 3, 4, 5], y=[6, 7, 2, 4, 5])

        show(p)

"""
        raise NotImplementedError

    @glyph_method(glyphs.MathMLGlyph)
    def mathml[SourceType: IndexedDataSource = ColumnDataSource](self,
        x: PositionArg = "x",
        y: PositionArg = "y",
        text: StringArg = "text",
        angle: AngleArg = 0,
        x_offset: FloatArg = 0,
        y_offset: FloatArg = 0,
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[MathMLArgs],
    ) -> GlyphRenderer[glyphs.MathMLGlyph, SourceType]:
        """
Examples:

    .. code-block:: python

        from bokeh.plotting import figure, show

        p = figure(width=300, height=300)
        p.mathml(x=[0], y=[0], text=['''
          <math display="block">
            <mrow>
              <msup>
                <mi>x</mi>
                <mn>2</mn>
              </msup>
              <msup>
                <mi>y</mi>
                <mn>2</mn>
              </msup>
            </mrow>
          </math>
        '''])

        show(p)

"""
        raise NotImplementedError

    @glyph_method(glyphs.MultiLine)
    def multi_line[SourceType: IndexedDataSource = ColumnDataSource](self,
        xs: Position1dArg = "xs",
        ys: Position1dArg = "ys",
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[MultiLineArgs],
    ) -> GlyphRenderer[glyphs.MultiLine, SourceType]:
        """
.. note::
    For this glyph, the data is not simply an array of scalars, it is an
    "array of arrays".

Examples:

    .. code-block:: python

        from bokeh.plotting import figure, show

        p = figure(width=300, height=300)
        p.multi_line(xs=[[1, 2, 3], [2, 3, 4]], ys=[[6, 7, 2], [4, 5, 7]],
                    color=['red','green'])

        show(p)

"""
        raise NotImplementedError

    @glyph_method(glyphs.MultiPolygons)
    def multi_polygons[SourceType: IndexedDataSource = ColumnDataSource](self,
        xs: Number3dArg = "xs",
        ys: Number3dArg = "ys",
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[MultiPolygonsArgs],
    ) -> GlyphRenderer[glyphs.MultiPolygons, SourceType]:
        """
.. note::
    For this glyph, the data is not simply an array of scalars, it is a
    nested array.

Examples:

    .. code-block:: python

        from bokeh.plotting import figure, show

        p = figure(width=300, height=300)
        p.multi_polygons(xs=[[[[1, 1, 2, 2]]], [[[1, 1, 3], [1.5, 1.5, 2]]]],
                        ys=[[[[4, 3, 3, 4]]], [[[1, 3, 1], [1.5, 2, 1.5]]]],
                        color=['red', 'green'])
        show(p)

"""
        raise NotImplementedError

    @glyph_method(glyphs.MultiScatter, preprocess=resolve_marker_shortcut)
    def multi_scatter[SourceType: ColumnarDataSource = ColumnDataSource](self,
        xs: Position1dArg = "xs",
        ys: Position1dArg = "ys",
        size: SizeArg = 4,
        angle: AngleArg = 0,
        marker: MarkerArg = "circle",
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[MultiScatterArgs],
    ) -> GlyphRenderer[glyphs.MultiScatter, SourceType]:
        """
Examples:

    .. code-block:: python

        from bokeh.plotting import figure, show

        p = figure(width=300, height=300)
        p.multi_scatter(xs=[[1, 2], [3, 4, 5]], ys=[[2, 1], [3, 5, 4]],
                      size=[12, 18], color=["navy", "firebrick"])

        show(p)

.. note::
    Markers with multiple marker types may be drawn in a different order on
    the WebGL backend, as a trade-off for performance.

"""
        raise NotImplementedError

    @glyph_method(glyphs.Ngon)
    def ngon[SourceType: IndexedDataSource = ColumnDataSource](self,
        x: PositionArg = "x",
        y: PositionArg = "y",
        radius: DistanceArg = "radius",
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[NgonArgs],
    ) -> GlyphRenderer[glyphs.Ngon, SourceType]:
        """
Examples:

    .. code-block:: python

        from bokeh.plotting import figure, show

        p = figure(width=300, height=300)
        p.ngon(x=[1, 2, 3, 2], y=[6, 7, 2, 2], radius=1, n=[3, 4, 9, 20], color="#99d8c9")

        show(p)

"""
        raise NotImplementedError

    @glyph_method(glyphs.Patch)
    def patch[SourceType: IndexedDataSource = ColumnDataSource](self,
        x: PositionArg = "x",
        y: PositionArg = "y",
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[PatchArgs],
    ) -> GlyphRenderer[glyphs.Patch, SourceType]:
        """
Examples:

    .. code-block:: python

        from bokeh.plotting import figure, show

        p = figure(width=300, height=300)
        p.patch(x=[1, 2, 3, 2], y=[6, 7, 2, 2], color="#99d8c9")

        show(p)

"""
        raise NotImplementedError

    @glyph_method(glyphs.Patches)
    def patches[SourceType: IndexedDataSource = ColumnDataSource](self,
        xs: Position1dArg = "xs",
        ys: Position1dArg = "ys",
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[PatchesArgs],
    ) -> GlyphRenderer[glyphs.Patches, SourceType]:
        """
.. note::
    For this glyph, the data is not simply an array of scalars, it is an
    "array of arrays".

Examples:

    .. code-block:: python

        from bokeh.plotting import figure, show

        p = figure(width=300, height=300)
        p.patches(xs=[[1,2,3],[4,5,6,5]], ys=[[1,2,1],[4,5,5,4]],
                  color=["#43a2ca", "#a8ddb5"])

        show(p)

"""
        raise NotImplementedError


    @glyph_method(glyphs.Quad)
    def quad[SourceType: IndexedDataSource = ColumnDataSource](self,
        left: PositionArg = "left",
        right: PositionArg = "right",
        top: PositionArg = "top",
        bottom: PositionArg = "bottom",
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[QuadArgs],
    ) -> GlyphRenderer[glyphs.Quad, SourceType]:
        """
Examples:

    .. code-block:: python

        from bokeh.plotting import figure, show

        plot = figure(width=300, height=300)
        plot.quad(top=[2, 3, 4], bottom=[1, 2, 3], left=[1, 2, 3],
                  right=[1.2, 2.5, 3.7], color="#B3DE69")

        show(plot)

"""
        raise NotImplementedError

    @glyph_method(glyphs.Quadratic)
    def quadratic[SourceType: IndexedDataSource = ColumnDataSource](self,
        x0: PositionArg = "x0",
        y0: PositionArg = "y0",
        x1: PositionArg = "x1",
        y1: PositionArg = "y1",
        cx: PositionArg = "cx",
        cy: PositionArg = "cy",
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[QuadraticArgs],
    ) -> GlyphRenderer[glyphs.Quadratic, SourceType]:
        raise NotImplementedError

    @glyph_method(glyphs.Ray)
    def ray[SourceType: IndexedDataSource = ColumnDataSource](self,
        x: PositionArg = "x",
        y: PositionArg = "y",
        length: DistanceArg = 0,
        angle: AngleArg = 0,
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[RayArgs],
    ) -> GlyphRenderer[glyphs.Ray, SourceType]:
        """
Examples:

    .. code-block:: python

        from bokeh.plotting import figure, show

        plot = figure(width=300, height=300)
        plot.ray(x=[1, 2, 3], y=[1, 2, 3], length=45, angle=-0.7, color="#FB8072",
                line_width=2)

        show(plot)

"""
        raise NotImplementedError

    @glyph_method(glyphs.Rect)
    def rect[SourceType: IndexedDataSource = ColumnDataSource](self,
        x: PositionArg = "x",
        y: PositionArg = "y",
        width: DistanceArg = "width",
        height: DistanceArg = "height",
        angle: AngleArg = 0.0,
        dilate: bool = False,
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[RectArgs],
    ) -> GlyphRenderer[glyphs.Rect, SourceType]:
        """
Examples:

    .. code-block:: python

        from bokeh.plotting import figure, show

        plot = figure(width=300, height=300)
        plot.rect(x=[1, 2, 3], y=[1, 2, 3], width=10, height=20, color="#CAB2D6",
                  width_units="screen", height_units="screen")

        show(plot)

    .. warning::
        ``Rect`` glyphs are not well defined on logarithmic scales. Use
        :class:`~bokeh.models.Block` or :class:`~bokeh.models.Quad` glyphs
        instead.

"""
        raise NotImplementedError

    @glyph_method(glyphs.Step)
    def step[SourceType: IndexedDataSource = ColumnDataSource](self,
        x: PositionArg = "x",
        y: PositionArg = "y",
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[StepArgs],
    ) -> GlyphRenderer[glyphs.Step, SourceType]:
        """
Examples:

    .. code-block:: python

        from bokeh.plotting import figure, show

        plot = figure(width=300, height=300)
        plot.step(x=[1, 2, 3, 4, 5], y=[1, 2, 3, 2, 5], color="#FB8072")

        show(plot)

"""
        raise NotImplementedError

    @glyph_method(glyphs.Segment)
    def segment[SourceType: IndexedDataSource = ColumnDataSource](self,
        x0: PositionArg = "x0",
        y0: PositionArg = "y0",
        x1: PositionArg = "x1",
        y1: PositionArg = "y1",
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[SegmentArgs],
    ) -> GlyphRenderer[glyphs.Segment, SourceType]:
        """
Examples:

    .. code-block:: python

        from bokeh.plotting import figure, show

        plot = figure(width=300, height=300)
        plot.segment(x0=[1, 2, 3], y0=[1, 2, 3],
                     x1=[1, 2, 3], y1=[1.2, 2.5, 3.7],
                     color="#F4A582", line_width=3)

        show(plot)

"""
        raise NotImplementedError

    @glyph_method(glyphs.TeXGlyph)
    def tex[SourceType: IndexedDataSource = ColumnDataSource](self,
        x: PositionArg = "x",
        y: PositionArg = "y",
        text: StringArg = "text",
        angle: AngleArg = 0,
        x_offset: FloatArg = 0,
        y_offset: FloatArg = 0,
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[TeXArgs],
    ) -> GlyphRenderer[glyphs.TeXGlyph, SourceType]:
        """
Examples:

    .. code-block:: python

        from bokeh.plotting import figure, show

        p = figure(width=300, height=300)
        p.tex(x=[0], y=[0], text=["$$x^2 y^2$$"])

        show(p)

"""
        raise NotImplementedError

    @glyph_method(glyphs.Text)
    def text[SourceType: IndexedDataSource = ColumnDataSource](self,
        x: PositionArg = "x",
        y: PositionArg = "y",
        text: StringArg = "text",
        angle: AngleArg = 0,
        x_offset: FloatArg = 0,
        y_offset: FloatArg = 0,
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[TextArgs],
    ) -> GlyphRenderer[glyphs.Text, SourceType]:
        """
.. note::
    The location and angle of the text relative to the ``x``, ``y`` coordinates
    is indicated by the alignment and baseline text properties.

"""
        raise NotImplementedError

    @glyph_method(glyphs.VArea)
    def varea[SourceType: IndexedDataSource = ColumnDataSource](self,
        x: PositionArg = "x",
        y1: PositionArg = "y1",
        y2: PositionArg = "y2",
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[VAreaArgs],
    ) -> GlyphRenderer[glyphs.VArea, SourceType]:
        """
Examples:

    .. code-block:: python

        from bokeh.plotting import figure, show

        plot = figure(width=300, height=300)
        plot.varea(x=[1, 2, 3], y1=[0, 0, 0], y2=[1, 4, 2],
                   fill_color="#99D594")

        show(plot)

"""
        raise NotImplementedError

    @glyph_method(glyphs.VAreaStep)
    def varea_step[SourceType: IndexedDataSource = ColumnDataSource](self,
        x: PositionArg = "x",
        y1: PositionArg = "y1",
        y2: PositionArg = "y2",
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[VAreaStepArgs],
    ) -> GlyphRenderer[glyphs.VAreaStep, SourceType]:
        """
Examples:

    .. code-block:: python

        from bokeh.plotting import figure, show

        plot = figure(width=300, height=300)
        plot.varea_step(x=[1, 2, 3], y1=[0, 0, 0], y2=[1, 4, 2],
                        step_mode="after", fill_color="#99D594")

        show(plot)

"""
        raise NotImplementedError

    @glyph_method(glyphs.VBar)
    def vbar[SourceType: IndexedDataSource = ColumnDataSource](self,
        x: PositionArg = "x",
        width: DistanceArg = 1,
        top: PositionArg = "top",
        bottom: PositionArg = 0,
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[VBarArgs],
    ) -> GlyphRenderer[glyphs.VBar, SourceType]:
        """
Examples:

    .. code-block:: python

        from bokeh.plotting import figure, show

        plot = figure(width=300, height=300)
        plot.vbar(x=[1, 2, 3], width=0.5, bottom=0, top=[1,2,3], color="#CAB2D6")

        show(plot)

"""
        raise NotImplementedError

    @glyph_method(glyphs.VSpan)
    def vspan[SourceType: IndexedDataSource = ColumnDataSource](self,
        x: PositionArg = "x",
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[VSpanArgs],
    ) -> GlyphRenderer[glyphs.VSpan, SourceType]:
        """
Examples:

    .. code-block:: python

        from bokeh.plotting import figure, show

        plot = figure(width=300, height=300, y_range=(0, 1))
        plot.vspan(x=[1, 2, 3], color="#CAB2D6")

        show(plot)

"""
        raise NotImplementedError

    @glyph_method(glyphs.VStrip)
    def vstrip[SourceType: IndexedDataSource = ColumnDataSource](self,
        x0: PositionArg = "x0",
        x1: PositionArg = "x1",
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[VStripArgs],
    ) -> GlyphRenderer[glyphs.VStrip, SourceType]:
        """
Examples:

    .. code-block:: python

        from bokeh.plotting import figure, show

        plot = figure(width=300, height=300, y_range=(0, 1))
        plot.vstrip(x0=[1, 2, 5], x1=[3, 4, 8], color="#CAB2D6")

        show(plot)

"""
        raise NotImplementedError

    @glyph_method(glyphs.Wedge)
    def wedge[SourceType: IndexedDataSource = ColumnDataSource](self,
        x: PositionArg = "x",
        y: PositionArg = "y",
        radius: DistanceArg = "radius",
        start_angle: AngleArg = "start_angle",
        end_angle: AngleArg = "end_angle",
        direction: Direction = "anticlock",
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[WedgeArgs],
    ) -> GlyphRenderer[glyphs.Wedge, SourceType]:
        """
Examples:

    .. code-block:: python

        from bokeh.plotting import figure, show

        plot = figure(width=300, height=300)
        plot.wedge(x=[1, 2, 3], y=[1, 2, 3], radius=15, start_angle=0.6,
                   end_angle=4.1, radius_units="screen", color="#2b8cbe")

        show(plot)

"""
        raise NotImplementedError

    @glyph_method(glyphs.Scatter, preprocess=resolve_marker_shortcut)
    def scatter[SourceType: IndexedDataSource = ColumnDataSource](self,
        x: PositionArg = "x",
        y: PositionArg = "y",
        size: SizeArg = 4,
        angle: AngleArg = 0.0,
        marker: MarkerArg = "circle",
        *,
        source: SourceType | DataDictLike | None = None,
        **kwargs: Unpack[ScatterArgs],
    ) -> GlyphRenderer[glyphs.Scatter, SourceType]:
        ''' Creates a scatter plot of the given x and y items.

        Args:
            x (str or seq[float]) : values or field names of center x coordinates

            y (str or seq[float]) : values or field names of center y coordinates

            size (str or list[float]) : values or field names of sizes in |screen units|

            marker (str, or list[str]): values or field names of marker types, visit
                :class:`~bokeh.core.enums.MarkerType` for a complete list of valid values.

            color (color value, optional): shorthand to set both fill and line color

            source (:class:`~bokeh.models.sources.IndexedDataSource`) : a user-supplied data source.
                An attempt will be made to convert the object to :class:`~bokeh.models.sources.ColumnDataSource`
                if needed. If none is supplied, one is created for the user automatically.

            **kwargs: |line properties| and |fill properties|

        Examples:

            >>> p.scatter([1,2,3],[4,5,6], marker="square", fill_color="red")
            >>> p.scatter("data1", "data2", marker="mtype", source=data_source, ...)

        .. note::
            ``Scatter`` markers with multiple marker types may be drawn in a
            different order when using the WebGL output backend. This is an explicit
            trade-off made in the interests of performance.

        '''
        raise NotImplementedError

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
