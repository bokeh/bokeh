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
import numpy as np
import pytest
from numpy.testing import assert_allclose

# Module under test
import bokeh.plotting.graph as bpg # isort:skip

#-----------------------------------------------------------------------------
# Setup
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------

def test_from_networkx_method(nx) -> None:
    G=nx.Graph()
    G.add_nodes_from([0,1,2,3])
    G.add_edges_from([[0,1], [0,2], [2,3]])

    renderer = bpg.from_networkx(G, nx.circular_layout)
    assert renderer.node_renderer.data_source.data["index"] == [0,1,2,3]
    assert renderer.edge_renderer.data_source.data["start"] == [0,0,2]
    assert renderer.edge_renderer.data_source.data["end"] == [1,2,3]

    gl = renderer.layout_provider.graph_layout
    assert set(gl.keys()) == {0, 1, 2, 3}
    assert_allclose(gl[0], np.array([1.0, 0.0]), atol=1e-7)


def test_from_networkx_method_with_kwargs(nx) -> None:
    G=nx.Graph()
    G.add_nodes_from([0,1,2,3])
    G.add_edges_from([[0,1], [0,2], [2,3]])

    renderer = bpg.from_networkx(G, nx.circular_layout, scale=2)

    gl = renderer.layout_provider.graph_layout
    assert set(gl.keys()) == {0, 1, 2, 3}
    assert_allclose(gl[0], np.array([2.0, 0.0]), atol=1e-7)

def test_from_networkx_infers_directed_edges(nx) -> None:
    positions = {"a": (0, 0), "b": (1, 0)}
    directed = bpg.from_networkx(nx.DiGraph([("a", "b")]), positions, node_size=32, edge_gap=2)
    undirected = bpg.from_networkx(nx.Graph([("a", "b")]), positions)

    assert directed.node_renderer.glyph.size == 32
    assert [marking.node_boundary for marking in directed.edge_renderer.glyph.path_markings] == ["end"]
    assert directed.edge_gap == 2
    assert undirected.edge_renderer.glyph.path_markings == []

def test_from_networkx_direction_override(nx) -> None:
    positions = {"a": (0, 0), "b": (1, 0)}
    graph = bpg.from_networkx(nx.DiGraph([("a", "b")]), positions, directed=False)
    assert graph.edge_renderer.glyph.path_markings == []
    without_heads = bpg.from_networkx(nx.DiGraph([("a", "b")]), positions, arrowheads=False)
    assert without_heads.data_source.directed is True
    assert without_heads.arrowheads is False
    with pytest.raises(ValueError, match="directed=True cannot be specified"):
        bpg.from_networkx(nx.Graph([("a", "b")]), positions, directed=True)
    with pytest.raises(ValueError, match="arrowheads require a directed graph source"):
        bpg.from_networkx(nx.Graph([("a", "b")]), positions, arrowheads=True)

def test_from_networkx_node_size_field(nx) -> None:
    network = nx.DiGraph()
    network.add_nodes_from([("a", {"size": 20}), ("b", {"size": 40})])
    network.add_edge("a", "b")
    graph = bpg.from_networkx(network, {"a": (0, 0), "b": (1, 0)}, node_size="size")
    assert graph.node_renderer.glyph.size == "size"
    assert graph.node_renderer.data_source.data["size"] == [20, 40]

def test_from_networkx_rejects_node_size_for_circle(nx) -> None:
    with pytest.raises(ValueError, match="node_size requires a Scatter"):
        bpg.from_networkx(nx.DiGraph([("a", "b")]), {"a": (0, 0), "b": (1, 0)},
                          node_radius=0.2, node_size=20)

def test_from_networkx_accepts_graph_styles_and_layout_options(nx) -> None:
    network = nx.DiGraph([("a", "b")])
    graph = bpg.from_networkx(network, nx.circular_layout, scale=2,
                              node_fill_color="red", edge_line_color="blue",
                              node_selection_fill_color="orange")
    assert graph.node_renderer.glyph.fill_color == "red"
    assert graph.edge_renderer.glyph.line_color == "blue"
    assert graph.node_renderer.selection_glyph.fill_color == "orange"
    assert "line_color" not in graph.node_renderer.glyph._property_values
    assert_allclose(graph.layout_provider.graph_layout["a"], np.array([2.0, 0.0]), atol=1e-7)


def test_from_networkx_forwards_named_layout_parameters(nx) -> None:
    received = {}

    def layout(graph, *, node_mass=None, node_size=None):
        received.update(node_mass=node_mass, node_size=node_size)
        return {node: (index, 0) for index, node in enumerate(graph)}

    bpg.from_networkx(nx.Graph([("a", "b")]), layout,
                     node_mass={"a": 2, "b": 3}, node_size=16,
                     layout_kwargs={"node_size": {"a": 1, "b": 1}})
    assert received == {"node_mass": {"a": 2, "b": 3}, "node_size": {"a": 1, "b": 1}}


def test_from_networkx_forceatlas2_node_size_collision(nx) -> None:
    network = nx.Graph([("a", "b")])
    renderer = bpg.from_networkx(network, nx.forceatlas2_layout, node_size=20,
                                 layout_kwargs={"max_iter": 1})
    assert renderer.node_renderer.glyph.size == 20
    assert set(renderer.layout_provider.graph_layout) == {"a", "b"}


def test_from_networkx_with_scalar_attributes(nx) -> None:
    G = nx.Graph()
    G.add_nodes_from([(0, {"attr_1": "a", "attr_2": 10}),
                      (1, {"attr_1": "b"}),
                      (2, {"attr_1": "c", "attr_2": 30})])
    G.add_edges_from([(0, 1, {"attr_1": "A"}),
                      (0, 2, {"attr_1": "B", "attr_2": 10})])

    renderer = bpg.from_networkx(G, nx.circular_layout)

    assert renderer.node_renderer.data_source.data["index"] == [0, 1, 2]
    assert renderer.node_renderer.data_source.data["attr_1"] == ["a", "b", "c"]
    assert renderer.node_renderer.data_source.data["attr_2"] == [10, None, 30]

    assert renderer.edge_renderer.data_source.data["start"] == [0, 0]
    assert renderer.edge_renderer.data_source.data["end"] == [1, 2]
    assert renderer.edge_renderer.data_source.data["attr_1"] == ["A", "B"]
    assert renderer.edge_renderer.data_source.data["attr_2"] == [None, 10]

@pytest.mark.parametrize('typ', [list, tuple])
def test_from_networkx_with_sequence_attributes(nx, typ) -> None:
    G = nx.Graph()
    G.add_nodes_from([(0, {"attr_1": typ([1, 2]), "attr_2": 10}),
                      (1, {}),
                      (2, {"attr_1": typ([3]), "attr_2": 30})])
    G.add_edges_from([(0, 1, {"attr_1": typ([1, 11])}),
                      (0, 2, {"attr_1": typ([2, 22]), "attr_2": 10})])

    renderer = bpg.from_networkx(G, nx.circular_layout)

    assert renderer.node_renderer.data_source.data["index"] == [0, 1, 2]
    assert renderer.node_renderer.data_source.data["attr_1"] == [[1, 2], [], [3]]
    assert renderer.node_renderer.data_source.data["attr_2"] == [10, None, 30]

    assert renderer.edge_renderer.data_source.data["start"] == [0, 0]
    assert renderer.edge_renderer.data_source.data["end"] == [1, 2]
    assert renderer.edge_renderer.data_source.data["attr_1"] == [[1, 11], [2, 22]]
    assert renderer.edge_renderer.data_source.data["attr_2"] == [None, 10]

def test_from_networkx_errors_with_mixed_attributes(nx) -> None:
    G = nx.Graph()
    G.add_nodes_from([(0, {"attr_1": [1, 2], "attr_2": 10}),
                      (1, {}),
                      (2, {"attr_1": 3, "attr_2": 30})])

    with pytest.raises(ValueError):
        bpg.from_networkx(G, nx.circular_layout)

    G = nx.Graph()
    G.add_edges_from([(0, 1, {"attr_1": [1, 11]}),
                      (0, 2, {"attr_1": 2, "attr_2": 10})])

    with pytest.raises(ValueError):
        bpg.from_networkx(G, nx.circular_layout)

def test_from_networkx_with_bad_attributes(nx) -> None:
    G = nx.Graph()
    G.add_nodes_from([(0, {"index": "a", "attr_1": 10}),
                      (1, {"index": "b", "attr_1": 20})])
    G.add_edges_from([[0, 1]])

    with pytest.warns(UserWarning):
        renderer = bpg.from_networkx(G, nx.circular_layout)
        assert renderer.node_renderer.data_source.data["index"] == [0, 1]
        assert renderer.node_renderer.data_source.data["attr_1"] == [10, 20]

    G = nx.Graph()
    G.add_nodes_from([0, 1])
    G.add_edges_from([(0, 1, {"start": "A", "attr_1": 10})])

    with pytest.warns(UserWarning):
        renderer = bpg.from_networkx(G, nx.circular_layout)
        assert renderer.edge_renderer.data_source.data["start"] == [0]
        assert renderer.edge_renderer.data_source.data["end"] == [1]
        assert renderer.edge_renderer.data_source.data["attr_1"] == [10]

    G = nx.Graph()
    G.add_nodes_from([0, 1])
    G.add_edges_from([(0, 1, {"end": "A", "attr_1": 10})])

    with pytest.warns(UserWarning):
        renderer = bpg.from_networkx(G, nx.circular_layout)
        assert renderer.edge_renderer.data_source.data["start"] == [0]
        assert renderer.edge_renderer.data_source.data["end"] == [1]
        assert renderer.edge_renderer.data_source.data["attr_1"] == [10]

def test_from_networkx_fixed_layout(nx) -> None:
    G = nx.Graph()
    G.add_nodes_from([0, 1, 2])
    G.add_edges_from([[0, 1], [0, 2]])

    fixed_layout = {0: [0, 1],
                    1: [-1, 0],
                    2: [1, 0]}

    renderer = bpg.from_networkx(G, fixed_layout)
    assert renderer.node_renderer.data_source.data["index"] == [0, 1, 2]
    assert renderer.edge_renderer.data_source.data["start"] == [0, 0]
    assert renderer.edge_renderer.data_source.data["end"] == [1, 2]

    gl = renderer.layout_provider.graph_layout
    assert set(gl.keys()) == {0, 1, 2}
    assert renderer.layout_provider.graph_layout[0] == fixed_layout[0]
    assert renderer.layout_provider.graph_layout[1] == fixed_layout[1]
    assert renderer.layout_provider.graph_layout[2] == fixed_layout[2]

def test_from_networkx_with_missing_layout(nx) -> None:
    G = nx.Graph()
    G.add_nodes_from([0, 1, 2])
    G.add_edges_from([[0, 1], [0, 2]])

    missing_fixed_layout = {0: [0, 1],
                            1: [-1, 0]}

    with pytest.warns(UserWarning):
        renderer = bpg.from_networkx(G, missing_fixed_layout)
        gl = renderer.layout_provider.graph_layout
        assert set(gl.keys()) == {0, 1}
        assert renderer.layout_provider.graph_layout[0] == missing_fixed_layout[0]
        assert renderer.layout_provider.graph_layout[1] == missing_fixed_layout[1]

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------
