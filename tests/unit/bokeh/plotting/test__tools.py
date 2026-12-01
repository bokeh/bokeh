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

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------
import pytest

from bokeh.models import GMapOptions, HoverTool
from bokeh.plotting import figure, gmap

# Module under test
import bokeh.plotting._tools as _tools # isort:skip

#-----------------------------------------------------------------------------
# Setup
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

def test_explicit_hover_tooltips_are_preserved() -> None:
    explicit = HoverTool(tooltips=[("custom", "@value")])
    plot = figure(tools=[explicit, "hover"])
    assert explicit.tooltips == [("custom", "@value")]
    hovers = list(plot.select(HoverTool))
    assert len(hovers) == 2
    generated, = [tool for tool in hovers if tool is not explicit]
    expected = HoverTool().tooltips
    assert generated.tooltips == expected

@pytest.mark.parametrize("tools", ["hover", ["hover"]])
def test_default_tooltips_for_generated_hover(tools) -> None:
    plot = figure(tools="")
    tooltips = [("radius", "$x"), ("theta", "$y")]
    _tools.configure_tools(plot, _tools.BaseFigureOptions(dict(tools=tools)), default_tooltips=tooltips)
    assert plot.select_one(HoverTool).tooltips == tooltips

def test_default_tooltips_preserve_explicit_hover() -> None:
    hover = HoverTool(tooltips=[("custom", "@value")])
    plot = figure(tools="")
    _tools.configure_tools(plot, _tools.BaseFigureOptions(dict(tools=[hover])), default_tooltips=[("radius", "$x")])
    assert plot.select_one(HoverTool) is hover
    assert hover.tooltips == [("custom", "@value")]

@pytest.mark.parametrize("tools", [None, "", "pan"])
def test_explicit_tools_do_not_add_hover(tools) -> None:
    assert not list(figure(tools=tools).select(HoverTool))

@pytest.mark.parametrize("tools", [None, "hover", "explicit"])
def test_configured_tooltips_override_defaults(tools) -> None:
    if tools == "explicit":
        tools = [HoverTool(tooltips=[("original", "@original")])]
    tooltips = [("custom", "@value")]
    plot = figure(tools=tools, tooltips=tooltips)
    assert plot.select_one(HoverTool).tooltips == tooltips

def test_configured_active_tools() -> None:
    plot = figure(tools="pan,wheel_zoom", active_drag="pan", active_scroll="wheel_zoom", active_inspect=None)
    assert plot.toolbar.active_drag is plot.tools[0]
    assert plot.toolbar.active_scroll is plot.tools[1]
    assert plot.toolbar.active_inspect is None

def test_empty_active_inspect_is_rejected() -> None:
    with pytest.raises(ValueError, match="Got unknown '' for 'active_inspect'"):
        figure(active_inspect="")

def test_active_inspect_sequence() -> None:
    hover = HoverTool()
    plot = figure(tools=[hover], active_inspect=(hover,))
    assert list(plot.toolbar.active_inspect) == [hover]

def test_gmap_configures_tools() -> None:
    plot = gmap("unused", GMapOptions(), tools="wheel_zoom,hover", active_scroll="wheel_zoom", tooltips=[("value", "@value")])
    assert plot.toolbar.active_scroll is plot.tools[0]
    assert plot.select_one(HoverTool).tooltips == [("value", "@value")]

def test__collect_repeated_tools() -> None:
    def count_repeated(tools: str) -> int:
        objs, _ = _tools._resolve_tools(tools)
        return len(list(_tools._collect_repeated_tools(objs)))

    assert count_repeated("pan,xpan,ypan") == 0
    assert count_repeated("xwheel_pan,ywheel_pan") == 0
    assert count_repeated("wheel_zoom,xwheel_zoom,ywheel_zoom") == 0
    assert count_repeated("zoom_in,xzoom_in,yzoom_in") == 0
    assert count_repeated("zoom_out,xzoom_out,yzoom_out") == 0
    assert count_repeated("click,tap") == 0
    assert count_repeated("crosshair") == 0
    assert count_repeated("box_select,xbox_select,ybox_select") == 0
    assert count_repeated("poly_select,lasso_select") == 0
    assert count_repeated("box_zoom,xbox_zoom,ybox_zoom") == 0
    assert count_repeated("hover,save,undo,redo,reset,help") == 0

    assert count_repeated("pan,xpan,xpan") == 1

    assert count_repeated("pan,xpan,ypan,xpan") == 1
    assert count_repeated("pan,xpan,ypan,click,xpan") == 1
    assert count_repeated("pan,xpan,ypan,click,xpan,click") == 2

    assert count_repeated("pan,xpan,ypan,xpan,ypan") == 2
    assert count_repeated("pan,xpan,ypan,click,xpan,ypan") == 2
    assert count_repeated("pan,xpan,ypan,click,xpan,ypan,click") == 3

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
