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

import pytest ; pytest

#-----------------------------------------------------------------------------
# Imports
#-----------------------------------------------------------------------------

# Standard library imports
import re

# External imports
import numpy as np

# Bokeh imports
from bokeh.core.enums import MarkerType
from bokeh.core.properties import value
from bokeh.models import (
    BoxZoomTool,
    Circle,
    ColumnDataSource,
    HoverTool,
    LassoSelectTool,
    Legend,
    LinearAxis,
    LogScale,
    Menu,
    PanTool,
    ResetTool,
    Scatter,
    Title,
)
from bokeh.util.warnings import BokehDeprecationWarning

# Module under test
# different import pattern due to figure function shadowing figure.py module
from bokeh.plotting import _figure as bpf # isort:skip

#-----------------------------------------------------------------------------
# Setup
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------


class Test_figure:

    @pytest.mark.parametrize("fill_color", [None, "red"])
    def test_hexbin_empty_input(self, fill_color) -> None:
        plot = bpf.figure()
        renderer, bins = plot.hexbin(np.array([]), np.array([]), size=0.5, fill_color=fill_color)

        assert renderer in plot.renderers
        assert renderer.glyph.fill_color == fill_color
        assert set(renderer.data_source.data) == {"q", "r", "c"}
        assert all(column.size == 0 for column in renderer.data_source.data.values())
        assert bins.q.size == bins.r.size == bins.counts.size == 0

    def test_hexbin_single_bin_color_mapping(self) -> None:
        renderer, _ = bpf.figure().hexbin(np.zeros(2), np.zeros(2), size=0.5)
        fill_color = renderer.glyph.fill_color

        assert fill_color.field == "c"
        assert fill_color.transform.low == 0
        assert fill_color.transform.high == 2

    def test_init(self) -> None:
        f0 = bpf.figure(x_axis_type="linear")
        assert isinstance(f0, bpf.figure)

        with pytest.raises(ValueError, match="linear"): # TODO: ValidationError
            bpf.figure(x_axis_type="lnear")

        with pytest.raises(AttributeError, match="x_axis_type"):
            bpf.figure(x_axis_typ="linear")

    def test_basic(self) -> None:
        p = bpf.figure()
        q = bpf.figure()
        q.scatter([1, 2, 3], [1, 2, 3])
        assert p != q

        r = bpf.figure()
        assert p != r
        assert q != r

    def test_width_height(self) -> None:
        p = bpf.figure(width=100, height=120)
        assert p.width == 100
        assert p.height == 120

    def test_xaxis(self) -> None:
        p = bpf.figure()
        p.scatter([1, 2, 3], [1, 2, 3])
        with pytest.warns(BokehDeprecationWarning, match=r"plot\.xaxes"):
            assert len(p.xaxis) == 1

        with pytest.warns(BokehDeprecationWarning, match=r"plot\.xaxes"):
            expected = set(p.xaxis)

        ax = LinearAxis()
        expected.add(ax)
        p.above.append(ax)
        with pytest.warns(BokehDeprecationWarning, match=r"plot\.xaxes"):
            assert set(p.xaxis) == expected

        ax2 = LinearAxis()
        expected.add(ax2)
        p.above.append(ax2)
        with pytest.warns(BokehDeprecationWarning, match=r"plot\.xaxes"):
            assert set(p.xaxis) == expected

        p.left.append(LinearAxis())
        with pytest.warns(BokehDeprecationWarning, match=r"plot\.xaxes"):
            assert set(p.xaxis) == expected

        p.right.append(LinearAxis())
        with pytest.warns(BokehDeprecationWarning, match=r"plot\.xaxes"):
            assert set(p.xaxis) == expected

    def test_yaxis(self) -> None:
        p = bpf.figure()
        p.scatter([1, 2, 3], [1, 2, 3])
        with pytest.warns(BokehDeprecationWarning, match=r"plot\.yaxes"):
            assert len(p.yaxis) == 1

        with pytest.warns(BokehDeprecationWarning, match=r"plot\.yaxes"):
            expected = set(p.yaxis)

        ax = LinearAxis()
        expected.add(ax)
        p.right.append(ax)
        with pytest.warns(BokehDeprecationWarning, match=r"plot\.yaxes"):
            assert set(p.yaxis) == expected

        ax2 = LinearAxis()
        expected.add(ax2)
        p.right.append(ax2)
        with pytest.warns(BokehDeprecationWarning, match=r"plot\.yaxes"):
            assert set(p.yaxis) == expected

        p.above.append(LinearAxis())
        with pytest.warns(BokehDeprecationWarning, match=r"plot\.yaxes"):
            assert set(p.yaxis) == expected

        p.below.append(LinearAxis())
        with pytest.warns(BokehDeprecationWarning, match=r"plot\.yaxes"):
            assert set(p.yaxis) == expected

    def test_axis(self) -> None:
        p = bpf.figure()
        p.scatter([1, 2, 3], [1, 2, 3])
        with pytest.warns(BokehDeprecationWarning, match=r"plot\.axes"):
            assert len(p.axis) == 2

        with pytest.warns(BokehDeprecationWarning, match=r"plot\.axes"):
            expected = set(p.axis)

        ax = LinearAxis()
        expected.add(ax)
        p.above.append(ax)
        with pytest.warns(BokehDeprecationWarning, match=r"plot\.axes"):
            assert set(p.axis) == expected

        ax2 = LinearAxis()
        expected.add(ax2)
        p.below.append(ax2)
        with pytest.warns(BokehDeprecationWarning, match=r"plot\.axes"):
            assert set(p.axis) == expected

        ax3 = LinearAxis()
        expected.add(ax3)
        p.left.append(ax3)
        with pytest.warns(BokehDeprecationWarning, match=r"plot\.axes"):
            assert set(p.axis) == expected

        ax4 = LinearAxis()
        expected.add(ax4)
        p.right.append(ax4)
        with pytest.warns(BokehDeprecationWarning, match=r"plot\.axes"):
            assert set(p.axis) == expected

    def test_log_axis(self) -> None:
        p = bpf.figure(x_axis_type='log')
        p.scatter([1, 2, 3], [1, 2, 3])
        assert isinstance(p.x_scale, LogScale)

        p = bpf.figure(y_axis_type='log')
        p.scatter([1, 2, 3], [1, 2, 3])
        assert isinstance(p.y_scale, LogScale)

    def test_grid_tickers(self) -> None:
        p = bpf.figure()
        with pytest.warns(BokehDeprecationWarning) as caught:
            assert p.xgrid[0].axis == p.xaxis[0]
        assert len(caught) == 2
        assert "plot.xgrids" in str(caught[0].message)
        assert "plot.xaxes" in str(caught[1].message)
        with pytest.warns(BokehDeprecationWarning, match=r"plot\.xgrids"):
            assert p.xgrid[0].ticker is None

        with pytest.warns(BokehDeprecationWarning) as caught:
            assert p.ygrid[0].axis == p.yaxis[0]
        assert len(caught) == 2
        assert "plot.ygrids" in str(caught[0].message)
        assert "plot.yaxes" in str(caught[1].message)
        with pytest.warns(BokehDeprecationWarning, match=r"plot\.ygrids"):
            assert p.ygrid[0].ticker is None

    def test_xgrid(self) -> None:
        p = bpf.figure()
        p.scatter([1, 2, 3], [1, 2, 3])
        with pytest.warns(BokehDeprecationWarning, match=r"plot\.xgrids"):
            assert len(p.xgrid) == 1
        with pytest.warns(BokehDeprecationWarning, match=r"plot\.xgrids"):
            assert p.xgrid[0].dimension == 0

    def test_ygrid(self) -> None:
        p = bpf.figure()
        p.scatter([1, 2, 3], [1, 2, 3])
        with pytest.warns(BokehDeprecationWarning, match=r"plot\.ygrids"):
            assert len(p.ygrid) == 1
        with pytest.warns(BokehDeprecationWarning, match=r"plot\.ygrids"):
            assert p.ygrid[0].dimension == 1

    def test_grid(self) -> None:
        p = bpf.figure()
        p.scatter([1, 2, 3], [1, 2, 3])
        with pytest.warns(BokehDeprecationWarning, match=r"plot\.grids"):
            assert len(p.grid) == 2

    def test_tools(self) -> None:
        TOOLS = "pan,box_zoom,reset,lasso_select"
        fig = bpf.figure(tools=TOOLS)
        expected = [PanTool, BoxZoomTool, ResetTool, LassoSelectTool]

        assert len(fig.tools) == len(expected)
        for i, _type in enumerate(expected):
            assert isinstance(fig.tools[i], _type)

    def test_tools_None(self) -> None:
        fig = bpf.figure(tools=None)
        assert fig.tools == []
        assert fig.toolbar_location is None

    def test_tools_None_with_toolbar_location(self) -> None:
        fig = bpf.figure(tools=None, toolbar_location="above")
        assert fig.tools == []
        assert fig.toolbar_location == "above"

    def test_tools_None_with_tooltips(self) -> None:
        fig = bpf.figure(tools=None, tooltips=[("x", "$x")])
        assert len(fig.tools) == 1
        assert isinstance(fig.tools[0], HoverTool)
        assert fig.toolbar_location is None

    def test_tools_empty(self) -> None:
        fig = bpf.figure(tools=[])
        assert fig.tools == []
        assert fig.toolbar_location == "right"

    def test_plot_fill_props(self) -> None:
        p = bpf.figure(background_fill_color='red',
                       background_fill_alpha=0.5,
                       border_fill_color='blue',
                       border_fill_alpha=0.8)
        assert p.background_fill_color == 'red'
        assert p.background_fill_alpha == 0.5
        assert p.border_fill_color == 'blue'
        assert p.border_fill_alpha == 0.8

        p.background_fill_color = 'green'
        p.border_fill_color = 'yellow'
        assert p.background_fill_color == 'green'
        assert p.border_fill_color == 'yellow'

    def test_title_kwarg_no_warning(self, recwarn) -> None:
        bpf.figure(title="title")
        assert len(recwarn) == 0


    def test_title_should_accept_Title(self) -> None:
        title = Title(text='Great Title')
        plot = bpf.figure(title=title)
        plot.line([1, 2, 3], [1, 2, 3])
        assert plot.title.text == 'Great Title'

    def test_title_should_accept_string(self) -> None:
        plot = bpf.figure(title='Great Title 2')
        plot.line([1, 2, 3], [1, 2, 3])
        assert plot.title.text == 'Great Title 2'

    def test_columnsource_auto_conversion_from_dict(self) -> None:
        p = bpf.figure()
        dct = {'x': [1, 2, 3], 'y': [2, 3, 4]}
        p.scatter(x='x', y='y', source=dct)

    def test_columnsource_auto_conversion_from_pandas(self) -> None:
        pd = pytest.importorskip("pandas")
        p = bpf.figure()
        df = pd.DataFrame({'x': [1, 2, 3], 'y': [2, 3, 4]})
        p.scatter(x='x', y='y', source=df)

    @pytest.mark.parametrize(("method_name", "coordinate_name", "stacked_name"), [
        ("harea_stack", "y", "x2"),
        ("varea_stack", "x", "y2"),
        ("hbar_stack", "y", "right"),
        ("vbar_stack", "x", "top"),
        ("hline_stack", "y", "x"),
        ("vline_stack", "x", "y"),
    ])
    def test_stack_methods_accept_numpy_stackers(
        self,
        method_name: str,
        coordinate_name: str,
        stacked_name: str,
    ) -> None:
        p = bpf.figure()
        source = ColumnDataSource({coordinate_name: [1, 2], "a": [1, 2], "b": [3, 4]})

        method = getattr(p, method_name)
        renderers = method(np.array(["a", "b"]), source=source, **{coordinate_name: coordinate_name})

        assert len(renderers) == 2
        assert [renderer.name for renderer in renderers] == ["a", "b"]
        assert [list(getattr(renderer.glyph, stacked_name).expr.fields) for renderer in renderers] == [["a"], ["a", "b"]]

    @pytest.mark.parametrize(("method_name", "coordinate_name", "stacked_name"), [
        ("harea_stack", "y", "x2"),
        ("varea_stack", "x", "y2"),
        ("hbar_stack", "y", "right"),
        ("vbar_stack", "x", "top"),
        ("hline_stack", "y", "x"),
        ("vline_stack", "x", "y"),
    ])
    def test_stack_methods_accept_pandas_index_stackers(
        self,
        method_name: str,
        coordinate_name: str,
        stacked_name: str,
    ) -> None:
        pd = pytest.importorskip("pandas")
        p = bpf.figure()
        source = ColumnDataSource({coordinate_name: [1, 2], "a": [1, 2], "b": [3, 4]})

        method = getattr(p, method_name)
        renderers = method(pd.Index(["a", "b"]), source=source, **{coordinate_name: coordinate_name})

        assert len(renderers) == 2
        assert [renderer.name for renderer in renderers] == ["a", "b"]
        assert [list(getattr(renderer.glyph, stacked_name).expr.fields) for renderer in renderers] == [["a"], ["a", "b"]]

    @pytest.mark.parametrize(("method_name", "coordinate_name"), [
        ("harea_stack", "y"),
        ("varea_stack", "x"),
        ("hbar_stack", "y"),
        ("vbar_stack", "x"),
        ("hline_stack", "y"),
        ("vline_stack", "x"),
    ])
    def test_stack_methods_accept_numpy_coordinates(self, method_name: str, coordinate_name: str) -> None:
        p = bpf.figure()
        coordinate = np.array([1, 2])

        method = getattr(p, method_name)
        renderers = method(["a", "b"], **{coordinate_name: coordinate})

        assert len(renderers) == 2
        assert [renderer.name for renderer in renderers] == ["a", "b"]
        for renderer in renderers:
            assert isinstance(renderer.data_source, ColumnDataSource)
            assert np.array_equal(renderer.data_source.data[coordinate_name], coordinate)

    def test_glyph_method_errors_on_sequence_literals_with_source(self) -> None:
        p = bpf.figure()
        source = ColumnDataSource({'x': [1, 2, 3], 'y': [2, 3, 4]})

        with pytest.raises(RuntimeError, match=r"Expected y to reference fields in the supplied data source."):
            p.scatter(x='x', y=[1,2,3], source=source)
        with pytest.raises(RuntimeError, match=r"Expected y and line_color to reference fields in the supplied data source."):
            p.scatter(x='x', y=[1,2,3], line_color=["red", "green", "blue"], source=source)
        with pytest.raises(RuntimeError) as e:
            p.scatter(x='x', y=[1,2,3], color=["red", "green", "blue"], source=source)
        m = re.search (r"Expected y, (.+), (.+) and (.+) to reference fields in the supplied data source.", str(e.value))
        assert m is not None
        assert set(m.groups()) == {"fill_color", "hatch_color", "line_color"}

    def test_context_menu(self) -> None:
        plot = bpf.figure()
        assert plot.context_menu == "auto"

        plot = bpf.figure(context_menu=None)
        assert plot.context_menu is None

        menu = Menu()
        plot = bpf.figure()
        plot.context_menu = menu
        assert plot.context_menu == menu

        menu = Menu()
        plot = bpf.figure(context_menu=menu)
        assert plot.context_menu == menu

NONCIRCLE_MARKERS = sorted(set(MarkerType) - {"circle"})

class TestMarkers:
    @pytest.mark.parametrize('marker', NONCIRCLE_MARKERS)
    def test_mixed_inputs(self, marker) -> None:
        p = bpf.figure()
        rgb = (100, 0, 0)
        rgb_other = (0, 100, 0)
        alpha1 = 0.5
        alpha2 = 0.75

        func = getattr(p, marker)

        # color/line_color
        with pytest.warns(BokehDeprecationWarning):
            r = func([1, 2, 3], [1, 2, 3], color=rgb, line_color=rgb_other)
        assert r.glyph.fill_color == rgb
        assert r.glyph.line_color == rgb_other

        # color/fill_color
        with pytest.warns(BokehDeprecationWarning):
            r = func([1, 2, 3], [1, 2, 3], color=rgb, fill_color=rgb_other)
        assert r.glyph.line_color == rgb
        assert r.glyph.fill_color == rgb_other

        # alpha/line_alpha
        with pytest.warns(BokehDeprecationWarning):
            r = func([1, 2, 3], [1, 2, 3], color=rgb, alpha=alpha1, line_alpha=alpha2)
        assert r.glyph.line_alpha == alpha2
        assert r.glyph.fill_alpha == alpha1

    @pytest.mark.parametrize('marker', NONCIRCLE_MARKERS)
    @pytest.mark.parametrize('color',  [(100., 100., 100.), (50., 100., 50., 0.5), (100, 100, 100), (50, 100, 50, 0.5)])
    def test_color_input(self, color, marker) -> None:
        p = bpf.figure()
        func = getattr(p, marker)
        with pytest.warns(BokehDeprecationWarning):
            r = func([1, 2, 3], [1, 2, 3], color=color)
        assert r.glyph.line_color == color
        assert r.glyph.fill_color == color
        # rgb should always be an integer by the time it is added to property
        for v in r.glyph.line_color[0:3]:
            assert isinstance(v, int)
        for v in r.glyph.fill_color[0:3]:
            assert isinstance(v, int)

    @pytest.mark.parametrize('marker', NONCIRCLE_MARKERS)
    @pytest.mark.parametrize('color',  [(100., 100., 100.), (50., 100., 50., 0.5), (100, 100, 100), (50, 100, 50, 0.5)])
    def test_line_color_input(self, color, marker) -> None:
        p = bpf.figure()
        func = getattr(p, marker)
        with pytest.warns(BokehDeprecationWarning):
            r = func([1, 2, 3], [1, 2, 3], line_color=color)
        assert r.glyph.line_color == color
        # rgb should always be an integer by the time it is added to property
        for v in r.glyph.line_color[0:3]:
            assert isinstance(v, int)

    @pytest.mark.parametrize('marker', NONCIRCLE_MARKERS)
    @pytest.mark.parametrize('color',  [(100., 100., 100.), (50., 100., 50., 0.5), (50, 100, 50, 0.5)])
    def test_fill_color_input(self, color, marker) -> None:
        p = bpf.figure()
        func = getattr(p, marker)
        with pytest.warns(BokehDeprecationWarning):
            r = func([1, 2, 3], [1, 2, 3], fill_color=color)
        assert r.glyph.fill_color == color
        # rgb should always be an integer by the time it is added to property
        for v in r.glyph.fill_color[0:3]:
            assert isinstance(v, int)

    @pytest.mark.parametrize('marker', NONCIRCLE_MARKERS)
    def test_render_level(self, marker) -> None:
        p = bpf.figure()
        func = getattr(p, marker)
        with pytest.warns(BokehDeprecationWarning):
            r = func([1, 2, 3], [1, 2, 3], level="underlay")
        assert r.level == "underlay"
        with pytest.raises(ValueError):
            p.scatter([1, 2, 3], [1, 2, 3], level="bad_input")


class Test_scatter:
    @pytest.mark.parametrize('marker', NONCIRCLE_MARKERS)
    def test_marker_value(self, marker) -> None:
        p = bpf.figure()
        r = p.scatter([1, 2, 3], [1, 2, 3], marker=marker)
        assert isinstance(r.glyph, Scatter)
        assert r.glyph.marker == marker

    def test_marker_column(self) -> None:
        p = bpf.figure()
        data = dict(x=[1, 2, 3], y=[1, 2, 3], foo=["hex", "square", "circle"])
        r = p.scatter('x', 'y', marker='foo', source=data)
        assert isinstance(r.glyph, Scatter)
        assert r.glyph.marker == "foo"

    def test_circle_with_radius(self) -> None:
        p = bpf.figure()
        with pytest.warns(BokehDeprecationWarning):
            r = p.scatter([1, 2, 3], [1, 2, 3], marker="circle", radius=0.2)
        assert isinstance(r.glyph, Circle)
        assert r.glyph.radius == 0.2


class Test_hbar_stack:
    def test_returns_renderers(self) -> None:
        fruits = ['Apples', 'Pears', 'Nectarines', 'Plums', 'Grapes', 'Strawberries']
        years = ["2015", "2016", "2017"]
        colors = ["#c9d9d3", "#718dbf", "#e84d60"]
        data = {'fruits' : fruits,
            '2015'   : [2, 1, 4, 3, 2, 4],
            '2016'   : [5, 3, 4, 2, 4, 6],
            '2017'   : [3, 2, 4, 4, 5, 3]}
        source = ColumnDataSource(data=data)

        p = bpf.figure()
        renderers = p.hbar_stack(years, y='fruits', height=0.9, color=colors, source=source,
                            legend_label=years, name=years)
        assert len(renderers) == 3
        assert renderers[0].name == "2015"
        assert renderers[1].name == "2016"
        assert renderers[2].name == "2017"


class Test_vbar_stack:
    def test_returns_renderers(self) -> None:
        fruits = ['Apples', 'Pears', 'Nectarines', 'Plums', 'Grapes', 'Strawberries']
        years = ["2015", "2016", "2017"]
        colors = ["#c9d9d3", "#718dbf", "#e84d60"]
        data = {'fruits' : fruits,
            '2015'   : [2, 1, 4, 3, 2, 4],
            '2016'   : [5, 3, 4, 2, 4, 6],
            '2017'   : [3, 2, 4, 4, 5, 3]}
        source = ColumnDataSource(data=data)

        p = bpf.figure()
        renderers = p.vbar_stack(years, x='fruits', width=0.9, color=colors, source=source,
                            legend_label=years, name=years)
        assert len(renderers) == 3
        assert renderers[0].name == "2015"
        assert renderers[1].name == "2016"
        assert renderers[2].name == "2017"

def Test_figure_legends_DEPRECATED(object):

    def test_glyph_label_is_legend_if_column_in_datasource_is_added_as_legend(self, p, source) -> None:
        p.scatter(x='x', y='y', legend='label', source=source)
        legends = p.select(Legend)
        assert len(legends) == 1
        assert legends[0].items[0].label == {'field': 'label'}

    def test_glyph_label_is_value_if_column_not_in_datasource_is_added_as_legend(self, p, source) -> None:
        p.scatter(x='x', y='y', legend='milk', source=source)
        legends = p.select(Legend)
        assert len(legends) == 1
        assert legends[0].items[0].label == {'value': 'milk'}

    def test_glyph_label_is_legend_if_column_in_df_datasource_is_added_as_legend(self, p) -> None:
        pd = pytest.importorskip("pandas")
        source = pd.DataFrame(data=dict(x=[1, 2, 3], y=[1, 2, 3], label=['a', 'b', 'c']))
        p.scatter(x='x', y='y', legend='label', source=source)
        legends = p.select(Legend)
        assert len(legends) == 1
        assert legends[0].items[0].label == {'field': 'label'}


    def test_glyph_label_is_value_if_column_not_in_df_datasource_is_added_as_legend(self, p) -> None:
        pd = pytest.importorskip("pandas")
        source = pd.DataFrame(data=dict(x=[1, 2, 3], y=[1, 2, 3], label=['a', 'b', 'c']))
        p.scatter(x='x', y='y', legend='milk', source=source)
        legends = p.select(Legend)
        assert len(legends) == 1
        assert legends[0].items[0].label == {'value': 'milk'}

    def test_glyph_label_is_just_added_directly_if_not_string(self, p, source) -> None:
        p.scatter(x='x', y='y', legend={'field': 'milk'}, source=source)
        legends = p.select(Legend)
        assert len(legends) == 1
        assert legends[0].items[0].label == {'field': 'milk'}

    def test_no_legend_if_legend_is_none(self, p, source) -> None:
        p.scatter(x='x', y='y', legend=None, source=source)
        legends = p.select(Legend)
        assert len(legends) == 0

    def test_legend_added_when_legend_set(self, p, source) -> None:
        renderer = p.scatter(x='x', y='y', legend='label', source=source)
        legends = p.select(Legend)
        assert len(legends) == 1
        assert legends[0].items[0].renderers == [renderer]

    def test_legend_not_added_when_no_legend(self, p, source) -> None:
        p.scatter(x='x', y='y', source=source)
        legends = p.select(Legend)
        assert len(legends) == 0

    def test_adding_legend_doesnt_work_when_legends_already_added(self, p, source) -> None:
        p.add_layout(Legend())
        p.add_layout(Legend())
        with pytest.raises(RuntimeError):
            p.scatter(x='x', y='y', legend='label', source=source)

    def test_multiple_renderers_correctly_added_to_legend(self, p, source) -> None:
        square = p.scatter(x='x', y='y', marker="square", legend='square', source=source)
        circle = p.scatter(x='x', y='y', marker="circle", legend='circle', source=source)
        legends = p.select(Legend)
        assert len(legends) == 1
        assert legends[0].items[0].renderers == [square]
        assert legends[0].items[0].label == value('square')
        assert legends[0].items[1].renderers == [circle]
        assert legends[0].items[1].label == value('circle')

    def test_compound_legend_behavior_initiated_if_labels_are_same_on_multiple_renderers(self, p, source) -> None:
        # 'compound legend string' is just a value
        square = p.scatter(x='x', y='y', marker="square", legend='compound legend string')
        circle = p.scatter(x='x', y='y', marker="circle", legend='compound legend string')
        legends = p.select(Legend)
        assert len(legends) == 1
        assert legends[0].items[0].renderers == [square, circle]
        assert legends[0].items[0].label == value('compound legend string')

    def test_compound_legend_behavior_initiated_if_labels_are_same_on_multiple_renderers_and_are_field(self, p, source) -> None:
        # label is a field
        square = p.scatter(x='x', y='y', marker="square", legend='label', source=source)
        circle = p.scatter(x='x', y='y', marker="circle", legend='label', source=source)
        legends = p.select(Legend)
        assert len(legends) == 1
        assert legends[0].items[0].renderers == [square, circle]
        assert legends[0].items[0].label == {'field': 'label'}


def Test_figure_legends(object):

    def test_glyph_legend_field(self, p, source) -> None:
        p.scatter(x='x', y='y', legend_field='label', source=source)
        legends = p.select(Legend)
        assert len(legends) == 1
        assert legends[0].items[0].label == {'field': 'label'}

    def test_no_legend_if_legend_is_none(self, p, source) -> None:
        p.scatter(x='x', y='y', legend_label=None, source=source)
        legends = p.select(Legend)
        assert len(legends) == 0

    def test_legend_added_when_legend_set(self, p, source) -> None:
        renderer = p.scatter(x='x', y='y', legend_label='label', source=source)
        legends = p.select(Legend)
        assert len(legends) == 1
        assert legends[0].items[0].renderers == [renderer]

    def test_legend_not_added_when_no_legend(self, p, source) -> None:
        p.scatter(x='x', y='y', source=source)
        legends = p.select(Legend)
        assert len(legends) == 0

    def test_adding_legend_doesnt_work_when_legends_already_added(self, p, source) -> None:
        p.add_layout(Legend())
        p.add_layout(Legend())
        with pytest.raises(RuntimeError):
            p.scatter(x='x', y='y', legend_label='label', source=source)
        with pytest.raises(RuntimeError):
            p.scatter(x='x', y='y', legend_field='label', source=source)
        with pytest.raises(RuntimeError):
            p.scatter(x='x', y='y', legend_group='label', source=source)

    def test_multiple_renderers_correctly_added_to_legend(self, p, source) -> None:
        square = p.scatter(x='x', y='y', marker="square", legend_label='square', source=source)
        circle = p.scatter(x='x', y='y', marker="circle", legend_label='circle', source=source)
        legends = p.select(Legend)
        assert len(legends) == 1
        assert legends[0].items[0].renderers == [square]
        assert legends[0].items[0].label == value('square')
        assert legends[0].items[1].renderers == [circle]
        assert legends[0].items[1].label == value('circle')

    def test_compound_legend_behavior_initiated_if_labels_are_same_on_multiple_renderers(self, p, source) -> None:
        # 'compound legend string' is just a value
        square = p.scatter(x='x', y='y', marker="square", legend_label='compound legend string')
        circle = p.scatter(x='x', y='y', marker="circle", legend_label='compound legend string')
        legends = p.select(Legend)
        assert len(legends) == 1
        assert legends[0].items[0].renderers == [square, circle]
        assert legends[0].items[0].label == value('compound legend string')

    def test_compound_legend_behavior_initiated_if_labels_are_same_on_multiple_renderers_and_are_field(self, p, source) -> None:
        # label is a field
        square = p.scatter(x='x', y='y', marker="square", legend_field='label', source=source)
        circle = p.scatter(x='x', y='y', marker="circle", legend_field='label', source=source)
        legends = p.select(Legend)
        assert len(legends) == 1
        assert legends[0].items[0].renderers == [square, circle]
        assert legends[0].items[0].label == {'field': 'label'}

    # XXX (bev) this doesn't work yet because compound behaviour depends on renderer sources
    # matching, but passing a df means every renderer gets its own new source
    # def test_compound_legend_behavior_initiated_if_labels_are_same_on_multiple_renderers_and_are_field_with_df_source(self, p) -> None:
    #     source = pd.DataFrame(data=dict(x=[1, 2, 3], y=[1, 2, 3], label=['a', 'b', 'c']))
    #     # label is a field
    #     square = p.scatter(x='x', y='y', marker="square", legend_label='label', source=source)
    #     circle = p.scatter(x='x', y='y', marker="circle", legend_label='label', source=source)
    #     legends = p.select(Legend)
    #     assert len(legends) == 1
    #     print(legends[0].items[0].renderers)
    #     assert legends[0].items[0].renderers == [square, circle]
    #     assert legends[0].items[0].label == {'field': 'label'}


#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

@pytest.fixture
def source():
    return ColumnDataSource(dict(x=[1, 2, 3], y=[1, 2, 3], label=['a', 'b', 'c']))


@pytest.fixture
def p():
    return bpf.figure()

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
