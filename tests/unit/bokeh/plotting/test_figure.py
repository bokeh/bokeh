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
import re

import numpy as np
import pytest

from bokeh.core.enums import MarkerType
from bokeh.core.properties import value
from bokeh.models import (
    BoxZoomTool,
    Circle,
    ColumnDataSource,
    GraphDataSource,
    HoverTool,
    LassoSelectTool,
    Legend,
    LinearAxis,
    LogScale,
    Menu,
    MultiLine,
    PanTool,
    ResetTool,
    Scatter,
    Stack,
    StaticLayoutProvider,
    Title,
)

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

    def test_quiver_arrays(self) -> None:
        plot = bpf.figure()
        renderer = plot.quiver([1, 2], [3, 4], [-2, 0], [0, 3], scale=0.5, line_width=2)

        assert renderer in plot.renderers
        assert renderer.glyph.line_width == 2
        np.testing.assert_allclose(renderer.data_source.data["x1"], [0, 2])
        np.testing.assert_allclose(renderer.data_source.data["y1"], [3, 5.5])

    def test_quiver_column_source(self) -> None:
        plot = bpf.figure()
        source = ColumnDataSource(dict(x=[1], y=[2], u=[3], v=[4]))
        renderer = plot.quiver("x", "y", "u", "v", source=source, scale=2)

        assert renderer.data_source is source
        x_end, y_end = renderer.glyph.x1.expr, renderer.glyph.y1.expr
        assert isinstance(x_end, Stack)
        assert isinstance(y_end, Stack)
        assert (x_end.fields, x_end.weights, x_end.propagate_missing) == (["x", "u"], [1, 2], True)
        assert (y_end.fields, y_end.weights, y_end.propagate_missing) == (["y", "v"], [1, 2], True)
        assert list(source.column_names) == ["x", "y", "u", "v"]

    def test_quiver_rejects_literal_coordinates_with_source(self) -> None:
        plot = bpf.figure()
        source = ColumnDataSource(dict(x=[1], y=[2], u=[3], v=[4]))

        with pytest.raises(ValueError, match="must be column names when a source is supplied"):
            plot.quiver([1], "y", "u", "v", source=source)

        assert not plot.renderers

    def test_quiver_rejects_mismatched_vectors(self) -> None:
        with pytest.raises(ValueError, match="equally sized one-dimensional arrays"):
            bpf.figure().quiver([1], [2], [3, 4], [5])
    def test_networkx_graph_entry_point(self, nx) -> None:
        p = bpf.figure()
        positions = {"a": (0, 0), "b": (1, 0)}
        network = nx.DiGraph([("a", "b")])
        network.nodes["a"]["size"] = 20
        network.nodes["b"]["size"] = 40

        source = GraphDataSource.from_networkx(network)
        graph = p.graph(source, layout=positions, node_size="size", edge_gap=2,
                        edge_line_color="navy")
        assert p.renderers == [graph]
        assert graph.data_source is source
        assert source.directed is True
        assert graph.directed is True
        assert graph.node_renderer.glyph.size == "size"
        assert graph.edge_renderer.glyph.line_color == "navy"
        assert [marking.inset for marking in graph.edge_renderer.glyph.path_markings] == [2, 2]

        undirected = p.graph(GraphDataSource.from_networkx(nx.Graph([("a", "b")])), layout=positions)
        assert undirected.directed is False
        assert undirected in p.renderers
        assert p.graph(GraphDataSource.from_networkx(network, directed=False), layout=positions).directed is False

    def test_networkx_graph_layout_is_computed_separately(self, nx) -> None:
        p = bpf.figure()
        network = nx.DiGraph([("a", "b")])
        graph = p.graph(GraphDataSource.from_networkx(network), layout=nx.circular_layout(network, scale=2))
        assert graph.layout_provider.graph_layout["a"][0] == pytest.approx(2)

    def test_graph_requires_source_and_layout(self) -> None:
        with pytest.raises(TypeError, match="source must be a GraphDataSource"):
            bpf.figure().graph(["a", "b"], layout={"a": (0, 0)})
        with pytest.raises(TypeError, match="layout"):
            bpf.figure().graph(GraphDataSource(nodes=["a"]))
        with pytest.raises(TypeError, match="set directed on GraphDataSource"):
            bpf.figure().graph(GraphDataSource(nodes=["a"]), layout={"a": (0, 0)}, directed=True)

    def test_directed_record_graph(self) -> None:
        p = bpf.figure()
        graph = p.graph(GraphDataSource.from_records(["a", "b"], [("a", "b")], directed=True),
                        layout=StaticLayoutProvider(graph_layout={"a": (0, 0), "b": (1, 0)}),
                        node_size=32, edge_gap=2)
        assert graph in p.renderers
        assert [marking.node_boundary for marking in graph.edge_renderer.glyph.path_markings] == ["start", "end"]
        assert [marking.inset for marking in graph.edge_renderer.glyph.path_markings] == [2, 2]

    def test_directed_graph_with_non_circular_nodes_is_untrimmed(self) -> None:
        p = bpf.figure()
        graph = p.graph(GraphDataSource.from_records(["a", "b"], [("a", "b")], directed=True),
                        layout=StaticLayoutProvider(graph_layout={"a": (0, 0), "b": (1, 0)}),
                        node_marker="square", node_size=32)
        markings = graph.edge_renderer.glyph.path_markings
        assert [marking.node_boundary for marking in markings] == ["start", "end"]

    def test_directed_graph_with_node_size_field(self) -> None:
        p = bpf.figure()
        graph = p.graph(GraphDataSource.from_records(dict(index=["a", "b"], size=[20, 40]),
                                                     dict(start=["a"], end=["b"]), directed=True),
                        layout=StaticLayoutProvider(graph_layout={"a": (0, 0), "b": (1, 0)}),
                        node_size="size")
        assert graph.node_renderer.glyph.size == "size"
        assert graph.directed is True

    def test_graph_preserves_model_visual_defaults(self) -> None:
        p = bpf.figure()
        layout = StaticLayoutProvider(graph_layout={"a": (0, 0), "b": (1, 0)})
        source = GraphDataSource.from_records(["a", "b"], [("a", "b")], directed=True)
        graph = p.graph(source, layout=layout)
        assert "fill_color" not in graph.node_renderer.glyph._property_values
        assert "line_color" not in graph.edge_renderer.glyph._property_values
        assert isinstance(graph.node_renderer.muted_glyph, Scatter)
        assert isinstance(graph.edge_renderer.muted_glyph, MultiLine)

        styled = p.graph(source, layout=layout,
                         node_fill_color="red", edge_line_color="blue")
        assert styled.node_renderer.glyph.fill_color == "red"
        assert styled.edge_renderer.glyph.line_color == "blue"

    def test_graph_rejects_node_size_for_circle(self) -> None:
        source = GraphDataSource.from_records(["a", "b"], [("a", "b")])
        with pytest.raises(ValueError, match="node_size requires a Scatter"):
            bpf.figure().graph(source, layout={"a": (0, 0), "b": (1, 0)},
                               node_radius=0.2, node_size=20)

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
        assert len(p.xaxes) == 1

        expected = set(p.xaxes)

        ax = LinearAxis()
        expected.add(ax)
        p.above.append(ax)
        assert set(p.xaxes) == expected

        ax2 = LinearAxis()
        expected.add(ax2)
        p.above.append(ax2)
        assert set(p.xaxes) == expected

        p.left.append(LinearAxis())
        assert set(p.xaxes) == expected

        p.right.append(LinearAxis())
        assert set(p.xaxes) == expected

    def test_yaxis(self) -> None:
        p = bpf.figure()
        p.scatter([1, 2, 3], [1, 2, 3])
        assert len(p.yaxes) == 1

        expected = set(p.yaxes)

        ax = LinearAxis()
        expected.add(ax)
        p.right.append(ax)
        assert set(p.yaxes) == expected

        ax2 = LinearAxis()
        expected.add(ax2)
        p.right.append(ax2)
        assert set(p.yaxes) == expected

        p.above.append(LinearAxis())
        assert set(p.yaxes) == expected

        p.below.append(LinearAxis())
        assert set(p.yaxes) == expected

    def test_axis(self) -> None:
        p = bpf.figure()
        p.scatter([1, 2, 3], [1, 2, 3])
        assert len(p.axes) == 2

        expected = set(p.axes)

        ax = LinearAxis()
        expected.add(ax)
        p.above.append(ax)
        assert set(p.axes) == expected

        ax2 = LinearAxis()
        expected.add(ax2)
        p.below.append(ax2)
        assert set(p.axes) == expected

        ax3 = LinearAxis()
        expected.add(ax3)
        p.left.append(ax3)
        assert set(p.axes) == expected

        ax4 = LinearAxis()
        expected.add(ax4)
        p.right.append(ax4)
        assert set(p.axes) == expected

    def test_log_axis(self) -> None:
        p = bpf.figure(x_axis_type='log')
        p.scatter([1, 2, 3], [1, 2, 3])
        assert isinstance(p.x_scale, LogScale)

        p = bpf.figure(y_axis_type='log')
        p.scatter([1, 2, 3], [1, 2, 3])
        assert isinstance(p.y_scale, LogScale)

    def test_grid_tickers(self) -> None:
        p = bpf.figure()
        assert p.xgrid.axis == p.xaxis
        assert p.xgrid.ticker is None

        assert p.ygrid.axis == p.yaxis
        assert p.ygrid.ticker is None

    def test_xgrid(self) -> None:
        p = bpf.figure()
        p.scatter([1, 2, 3], [1, 2, 3])
        assert len(p.xgrids) == 1
        assert p.xgrid.dimension == 0

    def test_ygrid(self) -> None:
        p = bpf.figure()
        p.scatter([1, 2, 3], [1, 2, 3])
        assert len(p.ygrids) == 1
        assert p.ygrid.dimension == 1

    def test_grid(self) -> None:
        p = bpf.figure()
        p.scatter([1, 2, 3], [1, 2, 3])
        assert len(p.grids) == 2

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

    def test_prefixed_visual_literals_use_implicit_source(self) -> None:
        p = bpf.figure()
        renderer = p.scatter(x=[1, 2], y=[3, 4], hover_fill_color=["red", "blue"],
                             selection_color=["green", "yellow"])

        source = renderer.data_source
        assert isinstance(source, ColumnDataSource)
        assert source.data["hover_fill_color"] == ["red", "blue"]
        assert source.data["selection_fill_color"] == ["green", "yellow"]
        assert renderer.hover_glyph.fill_color == "hover_fill_color"
        assert renderer.selection_glyph.fill_color == "selection_fill_color"

    def test_prefixed_visual_literals_reject_supplied_source(self) -> None:
        source = ColumnDataSource(dict(x=[1, 2], y=[3, 4]))
        data = source.data
        with pytest.raises(RuntimeError, match=r"hover_fill_color.*source"):
            bpf.figure().scatter(x="x", y="y", source=source, hover_fill_color=["red", "blue"])
        assert source.data is data
        assert set(source.data) == {"x", "y"}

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
    def test_markers_lists_shortcuts(self, capsys: pytest.CaptureFixture[str]) -> None:
        bpf.markers()
        assert "'o': circle" in capsys.readouterr().out

    @pytest.mark.parametrize('marker', NONCIRCLE_MARKERS)
    def test_mixed_inputs(self, marker) -> None:
        p = bpf.figure()
        rgb = (100, 0, 0)
        rgb_other = (0, 100, 0)
        alpha1 = 0.5
        alpha2 = 0.75

        # color/line_color
        r = p.scatter([1, 2, 3], [1, 2, 3], marker=marker, color=rgb, line_color=rgb_other)
        assert r.glyph.fill_color == rgb
        assert r.glyph.line_color == rgb_other

        # color/fill_color
        r = p.scatter([1, 2, 3], [1, 2, 3], marker=marker, color=rgb, fill_color=rgb_other)
        assert r.glyph.line_color == rgb
        assert r.glyph.fill_color == rgb_other

        # alpha/line_alpha
        r = p.scatter([1, 2, 3], [1, 2, 3], marker=marker, color=rgb, alpha=alpha1, line_alpha=alpha2)
        assert r.glyph.line_alpha == alpha2
        assert r.glyph.fill_alpha == alpha1

    @pytest.mark.parametrize('marker', NONCIRCLE_MARKERS)
    @pytest.mark.parametrize('color',  [(100., 100., 100.), (50., 100., 50., 0.5), (100, 100, 100), (50, 100, 50, 0.5)])
    def test_color_input(self, color, marker) -> None:
        p = bpf.figure()
        r = p.scatter([1, 2, 3], [1, 2, 3], marker=marker, color=color)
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
        r = p.scatter([1, 2, 3], [1, 2, 3], marker=marker, line_color=color)
        assert r.glyph.line_color == color
        # rgb should always be an integer by the time it is added to property
        for v in r.glyph.line_color[0:3]:
            assert isinstance(v, int)

    @pytest.mark.parametrize('marker', NONCIRCLE_MARKERS)
    @pytest.mark.parametrize('color',  [(100., 100., 100.), (50., 100., 50., 0.5), (50, 100, 50, 0.5)])
    def test_fill_color_input(self, color, marker) -> None:
        p = bpf.figure()
        r = p.scatter([1, 2, 3], [1, 2, 3], marker=marker, fill_color=color)
        assert r.glyph.fill_color == color
        # rgb should always be an integer by the time it is added to property
        for v in r.glyph.fill_color[0:3]:
            assert isinstance(v, int)

    @pytest.mark.parametrize('marker', NONCIRCLE_MARKERS)
    def test_render_level(self, marker) -> None:
        p = bpf.figure()
        r = p.scatter([1, 2, 3], [1, 2, 3], marker=marker, level="underlay")
        assert r.level == "underlay"
        with pytest.raises(ValueError):
            p.scatter([1, 2, 3], [1, 2, 3], level="bad_input")


class Test_scatter:
    def test_marker_shortcut(self) -> None:
        plot = bpf.figure()
        renderer = plot.scatter([1], [2], marker="o+")
        assert renderer.glyph.marker == "circle_cross"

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


class Test_circle:
    def test_radius(self) -> None:
        p = bpf.figure()
        r = p.circle([1, 2, 3], [1, 2, 3], radius=0.2)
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
