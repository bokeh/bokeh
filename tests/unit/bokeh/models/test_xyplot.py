#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
from __future__ import annotations

# Standard library imports
from typing import assert_type

# External imports
import pytest

# Bokeh imports
from bokeh.core.collections import Many
from bokeh.document import Document
from bokeh.models import (
    Axis,
    FixedTicker,
    GMapOptions,
    GMapPlot,
    LinearAxis,
    MapPlot,
    Plot,
    ScaledTickFormatter,
    Ticker,
    XYPlot,
)
from bokeh.plotting import figure
from bokeh.themes import Theme
from bokeh.util.warnings import BokehDeprecationWarning


def test_cartesian_hierarchy() -> None:
    assert XYPlot.__bases__ == (Plot,)
    assert XYPlot.properties() == Plot.properties()
    assert issubclass(MapPlot, XYPlot)
    assert issubclass(GMapPlot, MapPlot)
    assert issubclass(figure, XYPlot)
    doc = Document()
    doc.theme = Theme(json={"attrs": {"Plot": {"width": 345}}})
    with pytest.warns(BokehDeprecationWarning, match=r"Direct Plot.*XYPlot") as caught:
        original = Plot()
    assert len(caught) == 1
    assert caught[0].filename == __file__
    for plot in [original, XYPlot(), figure(), GMapPlot(api_key="", map_options=GMapOptions(lat=0, lng=0))]:
        doc.add_root(plot)
        assert plot.width == 345
    data = doc.to_json(deferred=False)
    assert [root["name"] for root in data["roots"]] == ["Plot", "XYPlot", "Figure", "GMapPlot"]
    copy = Document.from_json(data)
    assert [type(plot) for plot in copy.roots] == [Plot, XYPlot, figure, GMapPlot]
    assert len(list(copy.select({"type": XYPlot}))) == 3
    assert len(list(copy.select({"type": Plot}))) == 4


@pytest.mark.parametrize(("singular", "plural"), [
    ("axis", "axes"), ("xaxis", "xaxes"), ("yaxis", "yaxes"),
    ("grid", "grids"), ("xgrid", "xgrids"), ("ygrid", "ygrids"),
    ("legend", "legends"), ("hover", "hovers"),
])
def test_matching_collections(singular: str, plural: str) -> None:
    p = figure(tools="hover")
    p.scatter([1], [2], legend_label="points")
    for plot in [XYPlot(), p]:
        old = getattr(plot, singular)
        new = getattr(plot, plural)
        assert isinstance(new, Many)
        with pytest.warns(BokehDeprecationWarning, match=f"plot.{plural}"):
            assert list(old) == list(new)
        with pytest.warns(BokehDeprecationWarning, match=f"plot.{plural}"):
            assert old[:] == new[:]
        if new:
            with pytest.warns(BokehDeprecationWarning, match=f"plot.{plural}"):
                assert old[0] is new.first
            if len(new) == 1:
                old.name = "one"
            else:
                with pytest.warns(BokehDeprecationWarning, match=f"plot.{plural}"):
                    old.name = "one"
            assert all(item.name == "one" for item in new)
            new.name = "two"
            with pytest.warns(BokehDeprecationWarning, match=f"plot.{plural}"):
                assert all(item.name == "two" for item in old)


def test_axis_assignments() -> None:
    p = figure()
    assert_type(p.xaxes, Many[Axis])
    assert_type(p.xaxes.first, Axis | None)
    assert_type(p.xaxes.one(), Axis)
    axis = LinearAxis(ticker=[0, 2], formatter=ScaledTickFormatter())
    assert_type(axis.ticker, Ticker)
    assert isinstance(axis.ticker, FixedTicker)
    axis.ticker = (1, 2)
    assert isinstance(axis.ticker, FixedTicker)
    assert axis.ticker.ticks == (1, 2)
    p.xaxes.one().ticker = axis.ticker
    assert p.xaxis.ticker is axis.ticker
    with pytest.raises(ValueError):
        axis.update(formatter={1: "one"})


def test_singular_access() -> None:
    class CustomPlot(Plot):
        pass

    assert isinstance(CustomPlot(), Plot)
    p = figure()
    p.xaxis.visible = False
    assert p.xaxis.visible is False
    for operation in [len, iter, bool]:
        with pytest.warns(BokehDeprecationWarning, match="plot.xaxes") as caught:
            operation(p.xaxis)
        assert len(caught) == 1
        assert caught[0].filename == __file__
    with pytest.warns(BokehDeprecationWarning, match="plot.axes"):
        p.axis.visible = False
    with pytest.warns(BokehDeprecationWarning, match="plot.axes"):
        assert p.axis.visible == [False, False]
    with pytest.warns(BokehDeprecationWarning, match="plot.legends"), pytest.raises(AttributeError):
        p.legend.visible
