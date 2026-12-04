#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations # isort:skip

import pytest

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------
import bokeh.models.glyphs as m  # module under test
from bokeh.core.enums import (
    Anchor,
    AngleUnits,
    ButtonType,
    DashPattern,
    Dimension,
    Direction,
    FontStyle,
    LegendLocation,
    LineCap,
    LineDash,
    LineJoin,
    Location,
    MapType,
    NamedColor as Color,
    TextAlign,
    TextBaseline,
)
from bokeh.core.property.vectorization import field, value
from bokeh.models.coordinates import CartesianMapping, PolarMapping
from bokeh.models.glyph import require_polar_mapping

from _util_models import (
    BACKGROUND_FILL,
    BACKGROUND_HATCH,
    BORDER_LINE,
    FILL,
    HATCH,
    LINE,
    TEXT,
    check_fill_properties,
    check_hatch_properties,
    check_line_properties,
    check_properties_existence,
    check_text_properties,
)

#-----------------------------------------------------------------------------
# Setup
#-----------------------------------------------------------------------------


# fool linters
(LineJoin, LineDash, LineCap, FontStyle, TextAlign, TextBaseline, Direction,
 AngleUnits, Dimension, Anchor, Location, LegendLocation,
 DashPattern, ButtonType, MapType, Color)

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

def check_glyph_properties(glyph: m.Glyph, *props: list[str]) -> None:
    check_properties_existence(glyph, ["generated_colors", "series_index"], *props)


def test_stroked_glyph_hit_dilation() -> None:
    for glyph_type in (m.Arc, m.Line, m.MultiLine, m.Segment, m.Bezier, m.Step, m.HSpan, m.VSpan):
        glyph = glyph_type()
        assert glyph.hit_dilation == 3
        glyph.hit_dilation = 6
        assert glyph.hit_dilation == 6

    for glyph_type in (m.Circle, m.Scatter, m.MultiScatter):
        glyph = glyph_type()
        assert glyph.hit_dilation == 0
        glyph.hit_dilation = 2
        assert glyph.hit_dilation == 2


def test_AnnularWedge() -> None:
    glyph = m.AnnularWedge()
    assert glyph.x == field("x")
    assert glyph.y == field("y")
    assert glyph.inner_radius == field("inner_radius")
    assert glyph.outer_radius == field("outer_radius")
    assert glyph.start_angle == field("start_angle")
    assert glyph.end_angle == field("end_angle")
    assert glyph.direction == "anticlock"
    check_line_properties(glyph)
    check_fill_properties(glyph)
    check_hatch_properties(glyph)
    check_glyph_properties(glyph, [
        "x",
        "y",
        "inner_radius",
        "inner_radius_units",
        "outer_radius",
        "outer_radius_units",
        "start_angle",
        "start_angle_units",
        "end_angle",
        "end_angle_units",
        "direction",
    ], LINE, FILL, HATCH)


def test_Annulus() -> None:
    glyph = m.Annulus()
    assert glyph.x == field("x")
    assert glyph.y == field("y")
    assert glyph.inner_radius == field("inner_radius")
    assert glyph.outer_radius == field("outer_radius")
    check_line_properties(glyph)
    check_fill_properties(glyph)
    check_hatch_properties(glyph)
    check_glyph_properties(glyph, [
        "x",
        "y",
        "inner_radius",
        "inner_radius_units",
        "outer_radius",
        "outer_radius_units",
    ], LINE, FILL, HATCH)


def test_Arc() -> None:
    glyph = m.Arc()
    assert glyph.x == field("x")
    assert glyph.y == field("y")
    assert glyph.radius == field("radius")
    assert glyph.start_angle == field("start_angle")
    assert glyph.end_angle == field("end_angle")
    assert glyph.direction == "anticlock"
    check_line_properties(glyph)
    check_glyph_properties(glyph, [
        "x",
        "y",
        "radius",
        "radius_units",
        "start_angle",
        "start_angle_units",
        "end_angle",
        "end_angle_units",
        "direction",
    ], LINE, ["path_markings", "hit_dilation"])


def test_Bezier() -> None:
    glyph = m.Bezier()
    assert glyph.x0 == field("x0")
    assert glyph.y0 == field("y0")
    assert glyph.x1 == field("x1")
    assert glyph.y1 == field("y1")
    assert glyph.cx0 == field("cx0")
    assert glyph.cy0 == field("cy0")
    assert glyph.cx1 == field("cx1")
    assert glyph.cy1 == field("cy1")
    check_line_properties(glyph)
    check_glyph_properties(glyph, [
        "x0",
        "y0",
        "x1",
        "y1",
        "cx0",
        "cy0",
        "cx1",
        "cy1",
    ], LINE, ["path_markings", "hit_dilation"])


def test_Block() -> None:
    glyph = m.Block()
    assert glyph.x == field("x")
    assert glyph.y == field("y")
    assert glyph.width == 1
    assert glyph.height == 1
    assert glyph.border_radius == 0
    check_line_properties(glyph)
    check_fill_properties(glyph)
    check_hatch_properties(glyph)
    check_glyph_properties(glyph, [
        "x",
        "y",
        "width",
        "width_units",
        "height",
        "height_units",
        "border_radius",
    ], FILL, HATCH, LINE)


def test_HArea() -> None:
    glyph = m.HArea()
    assert glyph.y == field("y")
    assert glyph.x1 == field("x1")
    assert glyph.x2 == field("x2")
    check_fill_properties(glyph)
    check_hatch_properties(glyph)
    check_glyph_properties(glyph, [
        "y",
        "x1",
        "x2",
    ], FILL, HATCH)


def test_HAreaStep() -> None:
    glyph = m.HAreaStep()
    assert glyph.x1 == field("x1")
    assert glyph.x2 == field("x2")
    assert glyph.y == field("y")
    assert glyph.step_mode == "before"
    check_fill_properties(glyph)
    check_hatch_properties(glyph)
    check_glyph_properties(glyph, [
        "x1",
        "x2",
        "y",
        "step_mode",
    ], FILL, HATCH)


def test_HBar() -> None:
    glyph = m.HBar()
    assert glyph.y == field("y")
    assert glyph.height == 1
    assert glyph.left == 0
    assert glyph.right == field("right")
    assert glyph.border_radius == 0
    check_line_properties(glyph)
    check_fill_properties(glyph)
    check_hatch_properties(glyph)
    check_glyph_properties(glyph, [
        "y",
        "height",
        "height_units",
        "left",
        "right",
        "border_radius",
    ], FILL, HATCH, LINE)


def test_Image() -> None:
    glyph = m.Image()
    assert glyph.image == field("image")
    assert glyph.x == field("x")
    assert glyph.y == field("y")
    assert glyph.dw == field("dw")
    assert glyph.dh == field("dh")
    assert glyph.dilate is False
    check_glyph_properties(glyph, [
        "image",
        "x",
        "y",
        "dw",
        "dw_units",
        "dh",
        "dh_units",
        "global_alpha",
        "dilate",
        "origin",
        "anchor",
        "color_mapper",
    ])

def test_Image_kwargs() -> None:
    glyph = m.Image(x=0, y=0, dw=10, dh=10)
    assert glyph.image == field("image")
    assert glyph.x == 0
    assert glyph.y == 0
    assert glyph.dw == 10
    assert glyph.dh == 10
    assert glyph.dilate is False


def test_ImageRGBA() -> None:
    glyph = m.ImageRGBA()
    assert glyph.image == field("image")
    assert glyph.x == field("x")
    assert glyph.y == field("y")
    assert glyph.dw == field("dw")
    assert glyph.dh == field("dh")
    assert glyph.dilate is False
    check_glyph_properties(glyph, [
        "image",
        "x",
        "y",
        "dw",
        "dw_units",
        "dh",
        "dh_units",
        "global_alpha",
        "dilate",
        "origin",
        "anchor",
    ])


def test_ImageStack() -> None:
    glyph = m.ImageStack()
    assert glyph.image == field("image")
    assert glyph.x == field("x")
    assert glyph.y == field("y")
    assert glyph.dw == field("dw")
    assert glyph.dh == field("dh")
    assert glyph.dilate is False
    check_glyph_properties(glyph, [
        "image",
        "x",
        "y",
        "dw",
        "dw_units",
        "dh",
        "dh_units",
        "global_alpha",
        "dilate",
        "origin",
        "anchor",
        "color_mapper",
    ])

def test_ImageStack_kwargs() -> None:
    glyph = m.Image(x=0, y=0, dw=10, dh=10)
    assert glyph.image == field("image")
    assert glyph.x == 0
    assert glyph.y == 0
    assert glyph.dw == 10
    assert glyph.dh == 10
    assert glyph.dilate is False


def test_ImageURL() -> None:
    glyph = m.ImageURL()
    assert glyph.url == field("url")
    assert glyph.x == field("x")
    assert glyph.y == field("y")
    assert glyph.w is None
    assert glyph.h is None
    assert glyph.angle == 0
    assert glyph.dilate is False
    assert glyph.anchor == Anchor.top_left
    assert glyph.retry_attempts == 0
    assert glyph.retry_timeout == 0
    assert glyph.global_alpha == 1.0
    check_glyph_properties(glyph, [
        "url",
        "x",
        "y",
        "w",
        "w_units",
        "h",
        "h_units",
        "angle",
        "angle_units",
        "dilate",
        "anchor",
        "retry_attempts",
        "retry_timeout",
        "global_alpha",
    ])


@pytest.mark.parametrize("cls, coordinates", ((m.Line, ("x", "y")), (m.PolarLine, ("radius", "theta"))))
def test_BaseLine_subclasses(cls, coordinates) -> None:
    glyph = cls()
    assert isinstance(glyph, m.BaseLine)
    assert isinstance(glyph, m.ConnectedGlyph)
    if coordinates == ("radius", "theta"):
        assert isinstance(glyph, m.RThetaGlyph)
        assert not {"x", "y", "xs", "ys"} & set(glyph.properties())
    assert isinstance(glyph, m.XYGlyph) == (coordinates == ("x", "y"))
    for coordinate in coordinates:
        assert getattr(glyph, coordinate) == field(coordinate)
    check_line_properties(glyph)
    check_glyph_properties(glyph, list(coordinates), LINE, ["path_markings", "hit_dilation"])


@pytest.mark.parametrize("cls, coordinates", ((m.MultiLine, ("xs", "ys")), (m.PolarMultiLine, ("radius", "theta"))))
def test_BaseMultiLine_subclasses(cls, coordinates) -> None:
    glyph = cls()
    assert isinstance(glyph, m.BaseMultiLine)
    assert not isinstance(glyph, m.ConnectedGlyph)
    assert not isinstance(glyph, (m.XYGlyph, m.RThetaGlyph))
    if coordinates == ("radius", "theta"):
        assert not {"x", "y", "xs", "ys"} & set(glyph.properties())
    for coordinate in coordinates:
        assert getattr(glyph, coordinate) == field(coordinate)
    check_line_properties(glyph)
    check_glyph_properties(glyph, list(coordinates), LINE, ["path_markings", "hit_dilation"])


def test_Geometry() -> None:
    glyph = m.Geometry()
    assert glyph.geometry.value is None
    assert glyph.path_markings == []
    assert {"xs", "ys"}.isdisjoint(glyph.properties())
    check_line_properties(glyph)
    check_fill_properties(glyph)
    check_hatch_properties(glyph)
    check_glyph_properties(glyph, [
        "geometry", "geometry_types", "size", "angle", "angle_units", "marker", "defs",
    ], FILL, HATCH, LINE, ["path_markings"])


def test_MultiPolygons() -> None:
    glyph = m.MultiPolygons()
    assert glyph.xs == field("xs")
    assert glyph.ys == field("ys")
    check_line_properties(glyph)
    check_fill_properties(glyph)
    check_hatch_properties(glyph)
    check_glyph_properties(glyph, [
        "xs",
        "ys",
    ], FILL, HATCH, LINE)


@pytest.mark.parametrize("cls, coordinates", ((m.Patch, ("x", "y")), (m.PolarPatch, ("radius", "theta"))))
def test_BasePatch_subclasses(cls, coordinates) -> None:
    glyph = cls()
    assert isinstance(glyph, m.BasePatch)
    assert isinstance(glyph, m.ConnectedGlyph)
    if coordinates == ("radius", "theta"):
        assert isinstance(glyph, m.RThetaGlyph)
        assert not {"x", "y", "xs", "ys"} & set(glyph.properties())
    assert isinstance(glyph, m.XYGlyph) == (coordinates == ("x", "y"))
    for coordinate in coordinates:
        assert getattr(glyph, coordinate) == field(coordinate)
    check_line_properties(glyph)
    check_fill_properties(glyph)
    check_hatch_properties(glyph)
    check_glyph_properties(glyph, list(coordinates), FILL, HATCH, LINE)


def test_Patches() -> None:
    glyph = m.Patches()
    assert glyph.xs == field("xs")
    assert glyph.ys == field("ys")
    check_line_properties(glyph)
    check_fill_properties(glyph)
    check_hatch_properties(glyph)
    check_glyph_properties(glyph, [
        "xs",
        "ys",
    ], FILL, HATCH, LINE)


def test_PolarSector() -> None:
    glyph = m.PolarSector()
    assert glyph.inner_radius == 0
    assert glyph.outer_radius == field("outer_radius")
    assert glyph.start_angle == field("start_angle")
    assert glyph.end_angle == field("end_angle")
    check_line_properties(glyph)
    check_fill_properties(glyph)
    check_hatch_properties(glyph)
    check_glyph_properties(glyph, [
        "inner_radius",
        "outer_radius",
        "start_angle",
        "end_angle",
    ], LINE, FILL, HATCH)


def test_Quad() -> None:
    glyph = m.Quad()
    assert glyph.left == field("left")
    assert glyph.right == field("right")
    assert glyph.bottom == field("bottom")
    assert glyph.top == field("top")
    assert glyph.border_radius == 0
    check_line_properties(glyph)
    check_fill_properties(glyph)
    check_hatch_properties(glyph)
    check_glyph_properties(glyph, [
        "left",
        "right",
        "bottom",
        "top",
        "border_radius",
    ], FILL, HATCH, LINE)


def test_Quadratic() -> None:
    glyph = m.Quadratic()
    assert glyph.x0 == field("x0")
    assert glyph.y0 == field("y0")
    assert glyph.x1 == field("x1")
    assert glyph.y1 == field("y1")
    assert glyph.cx == field("cx")
    assert glyph.cy == field("cy")
    check_line_properties(glyph)
    check_glyph_properties(glyph, [
        "x0",
        "y0",
        "x1",
        "y1",
        "cx",
        "cy",
    ], LINE)


def test_MathMLGlyph() -> None:
    glyph = m.MathMLGlyph()
    assert glyph.x == field("x")
    assert glyph.y == field("y")
    assert glyph.text == field("text")
    assert glyph.angle == 0
    assert glyph.x_offset == 0
    assert glyph.y_offset == 0
    assert glyph.anchor == value("auto")
    assert glyph.padding == 0
    assert glyph.border_radius == 0
    assert glyph.outline_shape == "box"
    check_text_properties(glyph)
    check_glyph_properties(glyph, [
        "x",
        "y",
        "text",
        "angle",
        "angle_units",
        "x_offset",
        "y_offset",
        "anchor",
        "padding",
        "border_radius",
        "outline_shape",
    ], TEXT, BORDER_LINE, BACKGROUND_FILL, BACKGROUND_HATCH)


def test_Ray() -> None:
    glyph = m.Ray()
    assert glyph.x == field("x")
    assert glyph.y == field("y")
    assert glyph.angle == 0
    assert glyph.length == 0
    check_line_properties(glyph)
    check_glyph_properties(glyph, [
        "x",
        "y",
        "angle",
        "angle_units",
        "length",
        "length_units",
    ], LINE)


def test_Rect() -> None:
    glyph = m.Rect()
    assert glyph.x == field("x")
    assert glyph.y == field("y")
    assert glyph.width == field("width")
    assert glyph.height == field("height")
    assert glyph.angle == 0
    assert glyph.border_radius == 0
    assert glyph.dilate is False
    check_line_properties(glyph)
    check_fill_properties(glyph)
    check_hatch_properties(glyph)
    check_glyph_properties(glyph, [
        "x",
        "y",
        "width",
        "width_units",
        "height",
        "height_units",
        "angle",
        "angle_units",
        "border_radius",
        "dilate",
    ], LINE, FILL, HATCH)


def test_PolarScatter() -> None:
    glyph = m.PolarScatter()
    assert isinstance(glyph, m.BaseScatter)
    assert isinstance(glyph, m.RThetaGlyph)
    assert isinstance(glyph, m.PolarMarker)
    assert not isinstance(glyph, m.XYGlyph)
    assert glyph.radius == field("radius")
    assert glyph.theta == field("theta")
    assert glyph.size == 4
    assert glyph.angle == 0
    assert glyph.marker == "circle"
    assert glyph.defs == {}
    assert not {"x", "y"} & set(glyph.properties())
    check_line_properties(glyph)
    check_fill_properties(glyph)
    check_hatch_properties(glyph)
    check_glyph_properties(glyph, [
        "radius",
        "theta",
        "size",
        "angle",
        "angle_units",
        "hit_dilation",
        "marker",
        "defs",
    ], LINE, FILL, HATCH)


def test_Scatter_keeps_xy_ancestry() -> None:
    glyph = m.Scatter()
    assert isinstance(glyph, m.XYGlyph)
    assert isinstance(glyph, m.BaseScatter)
    assert not isinstance(glyph, m.RThetaGlyph)
    assert glyph.x == field("x")
    assert glyph.y == field("y")
    assert glyph.marker == "circle"


def test_Segment() -> None:
    glyph = m.Segment()
    assert glyph.x0 == field("x0")
    assert glyph.y0 == field("y0")
    assert glyph.x1 == field("x1")
    assert glyph.y1 == field("y1")
    check_line_properties(glyph)
    check_glyph_properties(glyph, [
        "x0",
        "y0",
        "x1",
        "y1",
    ], LINE, ["path_markings", "hit_dilation"])


def test_Step() -> None:
    glyph = m.Step()
    assert glyph.x == field("x")
    assert glyph.y == field("y")
    assert glyph.mode == "before"
    check_line_properties(glyph)
    check_glyph_properties(glyph, [
        "x",
        "y",
        "mode",
        "pad_before",
        "pad_after",
    ], LINE, ["hit_dilation"])


@pytest.mark.parametrize("cls, coordinates", ((m.Text, ("x", "y")), (m.PolarText, ("radius", "theta"))))
def test_BaseTextGlyph_subclasses(cls, coordinates) -> None:
    glyph = cls()
    assert isinstance(glyph, m.BaseTextGlyph)
    if coordinates == ("radius", "theta"):
        assert isinstance(glyph, m.RThetaGlyph)
        assert not {"x", "y", "xs", "ys"} & set(glyph.properties())
    assert isinstance(glyph, m.XYGlyph) == (coordinates == ("x", "y"))
    for coordinate in coordinates:
        assert getattr(glyph, coordinate) == field(coordinate)
    assert glyph.text == field("text")
    assert glyph.angle == 0
    assert glyph.x_offset == 0
    assert glyph.y_offset == 0
    assert glyph.anchor == value("auto")
    assert glyph.padding == 0
    assert glyph.border_radius == 0
    assert glyph.outline_shape == "box"
    check_text_properties(glyph)
    check_glyph_properties(glyph, [
        *coordinates,
        "text",
        "angle",
        "angle_units",
        "x_offset",
        "y_offset",
        "anchor",
        "padding",
        "border_radius",
        "outline_shape",
    ], TEXT, BORDER_LINE, BACKGROUND_FILL, BACKGROUND_HATCH)


def test_TeXGlyph() -> None:
    glyph = m.TeXGlyph()
    assert glyph.x == field("x")
    assert glyph.y == field("y")
    assert glyph.text == field("text")
    assert glyph.angle == 0
    assert glyph.x_offset == 0
    assert glyph.y_offset == 0
    assert glyph.anchor == value("auto")
    assert glyph.padding == 0
    assert glyph.border_radius == 0
    assert glyph.outline_shape == "box"
    assert glyph.display == "auto"
    assert glyph.macros == {}
    check_text_properties(glyph)
    check_glyph_properties(glyph, [
        "x",
        "y",
        "text",
        "angle",
        "angle_units",
        "x_offset",
        "y_offset",
        "anchor",
        "padding",
        "border_radius",
        "outline_shape",
        "display",
        "macros",
    ], TEXT, BORDER_LINE, BACKGROUND_FILL, BACKGROUND_HATCH)


def test_VArea() -> None:
    glyph = m.VArea()
    assert glyph.x == field("x")
    assert glyph.y1 == field("y1")
    assert glyph.y2 == field("y2")
    check_fill_properties(glyph)
    check_hatch_properties(glyph)
    check_glyph_properties(glyph, [
        "x",
        "y1",
        "y2",
    ], FILL, HATCH)


def test_VAreaStep() -> None:
    glyph = m.VAreaStep()
    assert glyph.x == field("x")
    assert glyph.y1 == field("y1")
    assert glyph.y2 == field("y2")
    assert glyph.step_mode == "before"
    check_fill_properties(glyph)
    check_hatch_properties(glyph)
    check_glyph_properties(glyph, [
        "x",
        "y1",
        "y2",
        "step_mode",
    ], FILL, HATCH)


def test_VBar() -> None:
    glyph = m.VBar()
    assert glyph.x == field("x")
    assert glyph.width == 1
    assert glyph.top == field("top")
    assert glyph.bottom == 0
    assert glyph.border_radius == 0
    check_line_properties(glyph)
    check_fill_properties(glyph)
    check_hatch_properties(glyph)
    check_glyph_properties(glyph, [
        "x",
        "width",
        "width_units",
        "top",
        "bottom",
        "border_radius",
    ], FILL, HATCH, LINE)


def test_Wedge() -> None:
    glyph = m.Wedge()
    assert glyph.x == field("x")
    assert glyph.y == field("y")
    assert glyph.radius == field("radius")
    assert glyph.start_angle == field("start_angle")
    assert glyph.end_angle == field("end_angle")
    assert glyph.direction == "anticlock"
    check_line_properties(glyph)
    check_fill_properties(glyph)
    check_hatch_properties(glyph)
    check_glyph_properties(glyph, [
        "x",
        "y",
        "radius",
        "radius_units",
        "start_angle",
        "start_angle_units",
        "end_angle",
        "end_angle_units",
        "direction",
    ], LINE, FILL, HATCH)


def test_Circle() -> None:
    glyph = m.Circle(radius=10)
    assert glyph.x == field("x")
    assert glyph.y == field("y")
    assert glyph.radius == 10
    check_line_properties(glyph)
    check_fill_properties(glyph)
    check_hatch_properties(glyph)
    check_glyph_properties(glyph, [
        "x",
        "y",
        "radius",
        "radius_units",
        "radius_dimension",
        "hit_dilation",
    ], LINE, FILL, HATCH)

# regression: https://github.com/bokeh/bokeh/issues/14082
def test_Circle_XYGlpyh() -> None:
    assert issubclass(m.Circle, m.XYGlyph)

# regression: https://github.com/bokeh/bokeh/issues/14364
@pytest.mark.parametrize("glyph_type", [m.HArea, m.HAreaStep, m.VArea, m.VAreaStep])
def test_area_glyphs_have_scalar_hatch_properties(glyph_type: type[m.Glyph]) -> None:
    # BokehJS declares hatch properties of area glyphs as scalars (mixins.HatchScalar)
    assert set(HATCH).isdisjoint(glyph_type.dataspecs())

def test_MultiScatter() -> None:
    glyph = m.MultiScatter()
    assert glyph.xs == field("xs")
    assert glyph.ys == field("ys")
    assert glyph.size == 4
    assert glyph.angle == 0
    assert glyph.marker == "circle"
    assert glyph.hit_dilation == 0
    check_line_properties(glyph)
    check_fill_properties(glyph)
    check_hatch_properties(glyph)
    check_glyph_properties(glyph, [
        "xs",
        "ys",
        "size",
        "angle",
        "angle_units",
        "marker",
        "hit_dilation",
    ], LINE, FILL, HATCH)

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

@pytest.mark.parametrize("mapping, expected", (
    (CartesianMapping, "PolarSector requires PolarMapping"),
    (PolarMapping, None),
))
def test_require_polar_mapping(mapping, expected) -> None:
    assert require_polar_mapping(m.PolarSector(), mapping()) == expected

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
