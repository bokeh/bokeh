#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
# TODO (bev) validate entire list of props

#-----------------------------------------------------------------------------
# Boilerplate
#-----------------------------------------------------------------------------
from __future__ import annotations

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------
import pytest

# Module under test
from bokeh.models.tools import Tool, Toolbar # isort:skip
import bokeh.models.tools as t # isort:skip

from bokeh.core.serialization import Serializer
from bokeh.core.validation.check import ValidationIssues, check_integrity
from bokeh.document import Document
from bokeh.models import (
    Block,
    Circle,
    ColumnDataSource,
    GlyphRenderer,
    HBar,
    LoupeTool,
    Quad,
    Rect,
    Scatter,
    Text,
    VBar,
)
from bokeh.plotting import figure, polar_figure

#-----------------------------------------------------------------------------
# Setup
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

def test_Tool_from_string() -> None:
    assert isinstance(Tool.from_string("pan"), t.PanTool)
    assert isinstance(Tool.from_string("xpan"), t.PanTool)
    assert isinstance(Tool.from_string("ypan"), t.PanTool)
    assert isinstance(Tool.from_string("xwheel_pan"), t.WheelPanTool)
    assert isinstance(Tool.from_string("ywheel_pan"), t.WheelPanTool)
    assert isinstance(Tool.from_string("wheel_zoom"), t.WheelZoomTool)
    assert isinstance(Tool.from_string("xwheel_zoom"), t.WheelZoomTool)
    assert isinstance(Tool.from_string("ywheel_zoom"), t.WheelZoomTool)
    assert isinstance(Tool.from_string("zoom_in"), t.ZoomInTool)
    assert isinstance(Tool.from_string("xzoom_in"), t.ZoomInTool)
    assert isinstance(Tool.from_string("yzoom_in"), t.ZoomInTool)
    assert isinstance(Tool.from_string("zoom_out"), t.ZoomOutTool)
    assert isinstance(Tool.from_string("xzoom_out"), t.ZoomOutTool)
    assert isinstance(Tool.from_string("yzoom_out"), t.ZoomOutTool)
    assert isinstance(Tool.from_string("click"), t.TapTool)
    assert isinstance(Tool.from_string("tap"), t.TapTool)
    assert isinstance(Tool.from_string("crosshair"), t.CrosshairTool)
    assert isinstance(Tool.from_string("xcrosshair"), t.CrosshairTool)
    assert isinstance(Tool.from_string("ycrosshair"), t.CrosshairTool)
    assert isinstance(Tool.from_string("box_select"), t.BoxSelectTool)
    assert isinstance(Tool.from_string("xbox_select"), t.BoxSelectTool)
    assert isinstance(Tool.from_string("ybox_select"), t.BoxSelectTool)
    assert isinstance(Tool.from_string("poly_select"), t.PolySelectTool)
    assert isinstance(Tool.from_string("lasso_select"), t.LassoSelectTool)
    assert isinstance(Tool.from_string("line_edit"), t.LineEditTool)
    assert isinstance(Tool.from_string("box_zoom"), t.BoxZoomTool)
    assert isinstance(Tool.from_string("xbox_zoom"), t.BoxZoomTool)
    assert isinstance(Tool.from_string("ybox_zoom"), t.BoxZoomTool)
    assert isinstance(Tool.from_string("save"), t.SaveTool)
    assert isinstance(Tool.from_string("copy"), t.CopyTool)
    assert isinstance(Tool.from_string("undo"), t.UndoTool)
    assert isinstance(Tool.from_string("redo"), t.RedoTool)
    assert isinstance(Tool.from_string("reset"), t.ResetTool)
    assert isinstance(Tool.from_string("help"), t.HelpTool)
    assert isinstance(Tool.from_string("examine"), t.ExamineTool)
    assert isinstance(Tool.from_string("box_edit"), t.BoxEditTool)
    assert isinstance(Tool.from_string("point_draw"), t.PointDrawTool)
    assert isinstance(Tool.from_string("poly_draw"), t.PolyDrawTool)
    assert isinstance(Tool.from_string("poly_edit"), t.PolyEditTool)
    assert isinstance(Tool.from_string("hover"), t.HoverTool)


def test_loupe_properties() -> None:
    assert issubclass(LoupeTool, t.InspectTool)
    assert LoupeTool.properties().keys() - t.InspectTool.properties().keys() == {"location", "size", "magnification"}


@pytest.mark.parametrize("plot_type", [figure, polar_figure])
def test_loupe_alias(plot_type: type[figure | polar_figure]) -> None:
    tool, = plot_type(tools="loupe").tools
    assert isinstance(tool, LoupeTool)
    assert (tool.location, tool.size, tool.magnification) == ("auto", 160, 3)


@pytest.mark.parametrize(("attr", "value"), [
    ("location", "upper_right"), ("location", (0, 1)),
    ("size", 0), ("size", -1), ("size", 1.5),
    ("magnification", 0), ("magnification", -1), ("magnification", float("inf")),
])
def test_loupe_invalid_settings(attr: str, value: object) -> None:
    with pytest.raises(ValueError):
        setattr(LoupeTool(), attr, value)


def test_loupe_serialization() -> None:
    tool = LoupeTool(location="top_right", size=120, magnification=2.5)
    assert Serializer().encode(tool) == {
        "$type": "LoupeTool", "$id": tool.id, "location": "top_right", "size": 120, "magnification": 2.5,
    }


@pytest.mark.parametrize("plot_type", [figure, polar_figure])
def test_loupe_round_trip(plot_type: type[figure | polar_figure]) -> None:
    document = Document()
    document.add_root(plot_type(tools=[LoupeTool(location="left", size=120, magnification=2.5)]))
    restored, = Document.from_json(document.to_json()).roots
    assert isinstance(restored, plot_type)
    loupe, = restored.tools
    assert isinstance(loupe, LoupeTool)
    assert (loupe.location, loupe.size, loupe.magnification) == ("left", 120, 2.5)


def test_Toolbar() -> None:
    tb = Toolbar()
    assert tb.active_drag == 'auto'
    assert tb.active_inspect == 'auto'
    assert tb.active_scroll == 'auto'
    assert tb.active_tap == 'auto'
    assert tb.autohide is False


def test_Toolbar_with_autohide() -> None:
    tb = Toolbar(autohide=True)
    assert tb.active_drag == 'auto'
    assert tb.active_inspect == 'auto'
    assert tb.active_scroll == 'auto'
    assert tb.active_tap == 'auto'
    assert tb.autohide is True


def test_BoxEditTool_renderers() -> None:
    t0 = t.BoxEditTool(renderers=[GlyphRenderer(glyph=Block(), data_source=ColumnDataSource())])
    assert check_integrity([t0]) == ValidationIssues(error=[], warning=[])

    t1 = t.BoxEditTool(renderers=[GlyphRenderer(glyph=HBar(), data_source=ColumnDataSource())])
    assert check_integrity([t1]) == ValidationIssues(error=[], warning=[])

    t2 = t.BoxEditTool(renderers=[GlyphRenderer(glyph=Quad(), data_source=ColumnDataSource())])
    assert check_integrity([t2]) == ValidationIssues(error=[], warning=[])

    t3 = t.BoxEditTool(renderers=[GlyphRenderer(glyph=Rect(), data_source=ColumnDataSource())])
    assert check_integrity([t3]) == ValidationIssues(error=[], warning=[])

    t4 = t.BoxEditTool(renderers=[GlyphRenderer(glyph=VBar(), data_source=ColumnDataSource())])
    assert check_integrity([t4]) == ValidationIssues(error=[], warning=[])

# regression: https://github.com/bokeh/bokeh/issues/14082
def test_PointDrawTool_with_Circle() -> None:
    c = GlyphRenderer(glyph=Circle(), data_source=ColumnDataSource())
    t.PointDrawTool(renderers=[c])


def test_LineEditTool_intersection_renderer() -> None:
    source = ColumnDataSource()
    points = GlyphRenderer(glyph=Scatter(), data_source=source)
    tool = t.LineEditTool(intersection_renderer=points)
    assert tool.intersection_renderer is points

    # Text has x and y but no line visuals. Quad has line visuals but no x and y.
    tool.intersection_renderer = GlyphRenderer(glyph=Text(), data_source=source)
    with pytest.raises(ValueError, match="XYGlyph"):
        tool.intersection_renderer = GlyphRenderer(glyph=Quad(), data_source=source)

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

def test__parse_modifiers() -> None:
    assert t._parse_modifiers("alt") == dict(alt=True)
    assert t._parse_modifiers("ctrl") == dict(ctrl=True)
    assert t._parse_modifiers("shift") == dict(shift=True)

    assert t._parse_modifiers("  alt ") == dict(alt=True)
    assert t._parse_modifiers("  ctrl ") == dict(ctrl=True)
    assert t._parse_modifiers("  shift ") == dict(shift=True)

    assert t._parse_modifiers("alt + ctrl") == dict(alt=True, ctrl=True)
    assert t._parse_modifiers("alt + ctrl + shift") == dict(alt=True, ctrl=True, shift=True)

    assert t._parse_modifiers("alt+ctrl") == dict(alt=True, ctrl=True)
    assert t._parse_modifiers("alt+ctrl+shift") == dict(alt=True, ctrl=True, shift=True)

    assert t._parse_modifiers("ctrl + alt") == dict(alt=True, ctrl=True)
    assert t._parse_modifiers("shift + ctrl + alt") == dict(alt=True, ctrl=True, shift=True)

    assert t._parse_modifiers("ctrl+alt") == dict(alt=True, ctrl=True)
    assert t._parse_modifiers("shift+ctrl+alt") == dict(alt=True, ctrl=True, shift=True)

    with pytest.raises(ValueError):
        t._parse_modifiers("shift+ctr+alt")

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
