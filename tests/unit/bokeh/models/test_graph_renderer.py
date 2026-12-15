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

from bokeh.document import Document
from bokeh.models import (
    Bezier,
    Circle,
    ColumnDataSource,
    EdgesOnly,
    GeoJSONDataSource,
    GraphDataSource,
    MultiLine,
    NodesAndLinkedEdges,
    Patches,
    RecordDataSource,
    Scatter,
    Segment,
    StaticLayoutProvider,
)

# Module under test
import bokeh.models.renderers as bmr # isort:skip

#-----------------------------------------------------------------------------
# Setup
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# General API
#-----------------------------------------------------------------------------


class TestGraphRenderer:
    def test_init_props(self) -> None:
        layout_provider = StaticLayoutProvider()
        renderer = bmr.GraphRenderer(layout_provider=layout_provider)
        assert renderer.x_range_name == "default"
        assert renderer.y_range_name == "default"
        assert renderer.node_renderer.data_source.data == dict(index=[])
        assert renderer.edge_renderer.data_source.data == dict(start=[], end=[])
        assert renderer.data_source.nodes is renderer.node_renderer.data_source
        assert renderer.data_source.edges is renderer.edge_renderer.data_source
        assert renderer.layout_provider == layout_provider

    def test_class_renderer_defaults(self) -> None:
        model = bmr.GraphRenderer
        assert "directed" not in model.properties()
        assert "arrowheads" in model.properties()
        nodes = model.lookup("node_renderer").class_default(model)
        edges = model.lookup("edge_renderer").class_default(model)

        assert isinstance(nodes.glyph, Scatter)
        assert nodes.data_source.data == {"index": []}
        assert isinstance(edges.glyph, MultiLine)
        assert edges.data_source.data == {"start": [], "end": []}

    def test_directed_edges_use_node_boundary_and_state_visuals(self) -> None:
        source = GraphDataSource.from_records(["a", "b"], [("a", "b")], directed=True)
        edge_glyph = MultiLine(line_color="blue")
        edge = bmr.GlyphRenderer(data_source=source.edges, glyph=edge_glyph,
                                 selection_glyph=edge_glyph.clone(line_color="orange"))
        renderer = bmr.GraphRenderer(data_source=source, edge_renderer=edge, edge_gap=2)
        edge = renderer.edge_renderer
        for glyph in (edge.glyph, edge.selection_glyph):
            end, = glyph.path_markings
            assert end.positions == "end"
            assert end.inset == 0
            assert renderer.edge_gap == 2
            assert end.node_boundary == "end"
            assert end.graph_arrowhead is True
            assert end.marking.inherit_visuals == ["fill_color", "fill_alpha"]

    def test_directed_edges_reject_invalid_geometry(self) -> None:
        with pytest.raises(ValueError, match="edge_gap must be nonnegative"):
            bmr.GraphRenderer(edge_gap=-1)

    def test_directed_edges_reject_unsupported_edge_glyph(self) -> None:
        source = GraphDataSource.from_records(["a", "b"], [("a", "b")], directed=True)
        with pytest.raises(ValueError, match="require MultiLine, Segment or Bezier edges"):
            bmr.GraphRenderer(data_source=source,
                edge_renderer=bmr.GlyphRenderer(glyph=Patches(), data_source=source.edges))

    def test_record_backed_directed_constructor(self) -> None:
        source = GraphDataSource.from_records(["a", "b"], [("a", "b")], directed=True)
        renderer = bmr.GraphRenderer(data_source=source,
                                     layout_provider=StaticLayoutProvider(graph_layout={"a": (0, 0), "b": (1, 0)}),
                                     edge_gap=2)
        assert [marking.node_boundary for marking in renderer.edge_renderer.glyph.path_markings] == ["end"]

        document = Document()
        document.add_root(renderer)
        restored, = Document.from_json(document.to_json()).roots
        assert restored.arrowheads is True
        assert [marking.node_boundary for marking in restored.edge_renderer.glyph.path_markings] == ["end"]

    def test_circle_node_glyph_gets_head(self) -> None:
        nodes = ColumnDataSource(data=dict(index=["a", "b"]))
        source = GraphDataSource(nodes=nodes, edges=ColumnDataSource(data=dict(start=["a"], end=["b"])), directed=True)
        renderer = bmr.GraphRenderer(data_source=source,
            node_renderer=bmr.GlyphRenderer(data_source=nodes, glyph=Circle(radius=0.2)))
        markings = renderer.edge_renderer.glyph.path_markings
        assert [marking.node_boundary for marking in markings] == ["end"]

    def test_init_from_graph_data_source(self) -> None:
        nodes = RecordDataSource(records=[{"index": "a"}, {"index": "b"}])
        edges = RecordDataSource(records=[{"start": "a", "end": "b"}])
        source = GraphDataSource(nodes=nodes, edges=edges)
        renderer = bmr.GraphRenderer(data_source=source)

        assert renderer.node_renderer.data_source is nodes
        assert renderer.edge_renderer.data_source is edges

    def test_infers_direction_from_graph_data_source(self) -> None:
        source = GraphDataSource.from_records(["a", "b"], [("a", "b")], directed=True)
        renderer = bmr.GraphRenderer(data_source=source)

        assert renderer.arrowheads is True
        assert [marking.node_boundary for marking in renderer.edge_renderer.glyph.path_markings] == ["end"]
        assert bmr.GraphRenderer(data_source=source, arrowheads=False).arrowheads is False

        undirected = GraphDataSource.from_records(["a", "b"], [("a", "b")])
        with pytest.raises(ValueError, match="arrowheads require a directed graph source"):
            bmr.GraphRenderer(data_source=undirected, arrowheads=True)

    @pytest.mark.parametrize("compact", [False, True])
    def test_serializes_coupled_graph_properties(self, compact: bool, monkeypatch: pytest.MonkeyPatch) -> None:
        monkeypatch.setenv("BOKEH_SERIALIZE_INCLUDE_DEFAULTS", "false")
        document = Document()
        document.add_root(bmr.GraphRenderer(layout_provider=StaticLayoutProvider()))

        encoded = document.to_static_json(deferred=False) if compact else document.to_json(deferred=False)
        graph, = encoded["roots"]
        assert {"data_source", "node_renderer", "edge_renderer"} <= graph.keys()

    def test_preserves_shared_sources_and_legacy_policies_in_document_roundtrip(self) -> None:
        source = GraphDataSource(nodes=["a", "b"], edges=[("a", "b")])
        renderer = bmr.GraphRenderer(
            data_source=source,
            layout_provider=StaticLayoutProvider(graph_layout={"a": (0, 0), "b": (1, 1)}),
            selection_policy=NodesAndLinkedEdges(),
            inspection_policy=EdgesOnly(),
        )
        document = Document()
        document.add_root(renderer)
        restored, = Document.from_json(document.to_json()).roots

        assert isinstance(restored, bmr.GraphRenderer)
        assert restored.node_renderer.data_source is restored.data_source.nodes
        assert restored.edge_renderer.data_source is restored.data_source.edges
        assert isinstance(restored.selection_policy, NodesAndLinkedEdges)
        assert isinstance(restored.inspection_policy, EdgesOnly)

    def test_rejects_mismatched_node_source(self) -> None:
        source = GraphDataSource()
        node_renderer = bmr.GlyphRenderer(data_source=ColumnDataSource(data=dict(index=[])), glyph=Circle())

        with pytest.raises(ValueError, match="must use the same node source"):
            bmr.GraphRenderer(data_source=source, node_renderer=node_renderer)

    def test_rejects_mismatched_edge_source(self) -> None:
        source = GraphDataSource()
        edge_renderer = bmr.GlyphRenderer(data_source=ColumnDataSource(data=dict(start=[], end=[])), glyph=MultiLine())

        with pytest.raises(ValueError, match="must use the same edge source"):
            bmr.GraphRenderer(data_source=source, edge_renderer=edge_renderer)

    def test_validation_detects_replaced_child_source(self) -> None:
        renderer = bmr.GraphRenderer()
        renderer.edge_renderer.data_source = ColumnDataSource(data=dict(start=[], end=[]))

        errors = renderer._check_malformed_graph_source()

        assert len(errors) == 1
        assert errors[0].name == "MALFORMED_GRAPH_SOURCE"
        assert "sources must match GraphDataSource.nodes and GraphDataSource.edges" in errors[0].extra

    def test_check_malformed_graph_source_no_errors(self) -> None:
        renderer = bmr.GraphRenderer()

        check = renderer._check_malformed_graph_source()
        assert check == []

    def test_validation_with_non_cds_columnar_source(self) -> None:
        nodes = GeoJSONDataSource(geojson='{"type": "FeatureCollection", "features": []}')
        renderer = bmr.GraphRenderer(node_renderer=bmr.GlyphRenderer(data_source=nodes, glyph=Circle()))
        assert renderer._check_malformed_graph_source() == []

    def test_preserves_existing_indexed_source_with_duplicate_ids(self) -> None:
        nodes = ColumnDataSource(data={"index": [0, 0, 1]})
        renderer = bmr.GraphRenderer(node_renderer=bmr.GlyphRenderer(data_source=nodes, glyph=Circle()))
        assert renderer.data_source.nodes is nodes

    def test_check_malformed_graph_source_no_node_index(self) -> None:
        node_source = ColumnDataSource()
        node_renderer = bmr.GlyphRenderer(data_source=node_source, glyph=Circle())
        renderer = bmr.GraphRenderer(node_renderer=node_renderer)

        check = renderer._check_malformed_graph_source()
        assert check != []

    def test_check_malformed_graph_source_no_edge_start_or_end(self) -> None:
        edge_source = ColumnDataSource()
        edge_renderer = bmr.GlyphRenderer(data_source=edge_source, glyph=MultiLine())
        renderer = bmr.GraphRenderer(edge_renderer=edge_renderer)

        check = renderer._check_malformed_graph_source()
        assert check != []

#-----------------------------------------------------------------------------
# Dev API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Private API
#-----------------------------------------------------------------------------

#-----------------------------------------------------------------------------
# Code
#-----------------------------------------------------------------------------


@pytest.mark.parametrize("glyph", [Segment(), Bezier(), MultiLine(), Patches()])
def test_supported_edge_glyphs(glyph) -> None:
    graph = bmr.GraphRenderer()
    graph.edge_renderer.glyph = glyph
    assert graph._check_edge_glyph() == []


def test_invalid_bezier_controls() -> None:
    graph = bmr.GraphRenderer()
    graph.edge_renderer.glyph = Bezier()
    graph.edge_renderer.data_source.data = dict(start=[0], end=[1], cx0=[0.2])
    assert graph._check_bezier_controls()
    graph.edge_renderer.data_source.data = dict(start=[0], end=[1], cx0=[0.2], cy0=[0.3], cx1=[0.4], cy1=[0.5])
    assert graph._check_bezier_controls() == []
