import {expect} from "#framework/assertions"
import {display} from "#framework/layouts"
import * as sinon from "sinon"

import {Rect} from "@bokehjs/models/glyphs/rect"
import {Scatter} from "@bokehjs/models/glyphs/scatter"
import {MultiLine} from "@bokehjs/models/glyphs/multi_line"
import {XYPlot} from "@bokehjs/models/plots/xy_plot"
import {Range1d} from "@bokehjs/models/ranges/range1d"
import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import type {ColumnarDataSource} from "@bokehjs/models/sources/columnar_data_source"
import {IndexedSubset} from "@bokehjs/models/sources/indexed_subset"
import {Selection} from "@bokehjs/models/selections/selection"
import {IndexFilter} from "@bokehjs/models/filters/index_filter"
import {GlyphRenderer} from "@bokehjs/models/renderers/glyph_renderer"
import type {GlyphRendererWithSource, GlyphRendererView} from "@bokehjs/models/renderers/glyph_renderer"
import {GraphRenderer} from "@bokehjs/models/renderers/graph_renderer"
import {EdgesOnly, NodesOnly, NodesAndLinkedEdges, EdgesAndLinkedNodes, GraphHitTestPolicy} from "@bokehjs/models/graphs/graph_hit_test_policy"
import {SelectionPolicy} from "@bokehjs/models/selections/interaction_policy"
import type {IndexedDataSource} from "@bokehjs/models/sources/indexed_data_source"
import type {HitTestResult} from "@bokehjs/core/hittest"
import type {Geometry} from "@bokehjs/core/geometry"
import type {SelectionMode} from "@bokehjs/core/enums"
import type {GraphRendererView} from "@bokehjs/models/renderers/graph_renderer"
import {LayoutProvider} from "@bokehjs/models/graphs/layout_provider"
import {build_view} from "@bokehjs/core/build_views"
import type {Arrayable} from "@bokehjs/core/types"
import {repeat} from "@bokehjs/core/util/array"

import {create_glyph_renderer_view} from "../models/glyphs/_util"

class TrivialLayoutProvider extends LayoutProvider {
  get_node_coordinates(graph_source: ColumnarDataSource): [Arrayable<number>, Arrayable<number>] {
    const n = graph_source.get_length() ?? 1
    return [new Float64Array(n), new Float64Array(n)]
  }

  get_edge_coordinates(graph_source: ColumnarDataSource): [Arrayable<number>[], Arrayable<number>[]] {
    const n = graph_source.get_length() ?? 1
    return [repeat([], n), repeat([], n)]
  }
}

describe("SelectionManager", () => {
  async function make_glyph() {
    const glyph = Rect.create()
    const renderer_view = await create_glyph_renderer_view(glyph, {x: [1, 2, 3]})
    const glyph_stub = sinon.stub(renderer_view.glyph, "hit_test")
    return {glyph, renderer_view, glyph_stub}
  }

  describe("select", () => {

    it("should return true and set source selected if hit_test_result is not empty", async () => {
      const {renderer_view, glyph_stub} = await make_glyph()

      glyph_stub.returns(Selection.create({indices: [0]}))
      const source = renderer_view.model.data_source

      const did_hit = source.selection_manager.select([renderer_view], {type: "point", sx: 0, sy: 0}, true)
      expect(did_hit).to.be.true
      expect(source.selected.indices).to.be.equal([0])
    })

    it("should set source selected correctly with an IndexedSubset", async () => {
      const {renderer_view, glyph_stub} = await make_glyph()

      // hit-testing is done in subset space, whereas selected should be set in full data space
      glyph_stub.returns(Selection.create({indices: [0]}))
      const source = renderer_view.model.data_source
      const filter = IndexFilter.create({indices: [1]})
      renderer_view.model.view = IndexedSubset.create({filter})

      const did_hit = source.selection_manager.select([renderer_view], {type: "point", sx: 0, sy: 0}, true)
      expect(did_hit).to.be.true
      expect(source.selected.indices).to.be.equal([1])
    })

    it("should return false and clear selections if hit_test_result is empty", async () => {
      const {renderer_view, glyph_stub} = await make_glyph()

      glyph_stub.returns(Selection.create())
      const source = renderer_view.model.data_source
      source.selected.indices = [0, 1]
      expect(source.selected.is_empty()).to.be.false

      const did_hit = source.selection_manager.select([renderer_view], {type: "point", sx: 0, sy: 0}, true)
      expect(did_hit).to.be.false
      expect(source.selected.is_empty()).to.be.true
    })

    it("should clear stale selections on remaining graph renderers after an earlier hit", async () => {
      const plot = XYPlot.create({
        x_range: Range1d.create({start: 0, end: 1}),
        y_range: Range1d.create({start: 0, end: 1}),
      })
      const {view: plot_view} = await display(plot)

      const node_source = ColumnDataSource.create({data: {index: [0, 1]}})
      const edge_source_a = ColumnDataSource.create({data: {start: [0], end: [1], xs: [[0, 1]], ys: [[0, 1]]}})
      const edge_source_b = ColumnDataSource.create({data: {start: [0], end: [1], xs: [[0, 1]], ys: [[0, 1]]}})
      edge_source_b.selected.indices = [0]

      const graph_a = GraphRenderer.create({
        node_renderer: GlyphRenderer.create<GlyphRendererWithSource<Scatter, ColumnDataSource>>({data_source: node_source, glyph: Scatter.create()}),
        edge_renderer: GlyphRenderer.create<GlyphRendererWithSource<MultiLine, ColumnDataSource>>({data_source: edge_source_a, glyph: MultiLine.create()}),
        layout_provider: TrivialLayoutProvider.create(),
        selection_policy: EdgesOnly.create(),
      })
      const graph_b = GraphRenderer.create({
        node_renderer: GlyphRenderer.create<GlyphRendererWithSource<Scatter, ColumnDataSource>>({data_source: node_source, glyph: Scatter.create()}),
        edge_renderer: GlyphRenderer.create<GlyphRendererWithSource<MultiLine, ColumnDataSource>>({data_source: edge_source_b, glyph: MultiLine.create()}),
        layout_provider: TrivialLayoutProvider.create(),
        selection_policy: EdgesOnly.create(),
      })

      const gv_a = await build_view(graph_a, {parent: plot_view})
      const gv_b = await build_view(graph_b, {parent: plot_view})

      sinon.stub(gv_a.edge_view.glyph, "hit_test").returns(Selection.create({indices: [0]}))
      sinon.stub(gv_b.edge_view.glyph, "hit_test").returns(Selection.create())

      const did_hit = node_source.selection_manager.select([gv_a, gv_b], {type: "point", sx: 0, sy: 0}, true, "replace")
      expect(did_hit).to.be.true
      expect(edge_source_a.selected.indices).to.be.equal([0])
      expect(edge_source_b.selected.is_empty()).to.be.true
    })

    it("should preserve earlier hits when multiple renderers share the same selection", async () => {
      const plot = XYPlot.create({
        x_range: Range1d.create({start: 0, end: 1}),
        y_range: Range1d.create({start: 0, end: 1}),
      })
      const {view: plot_view} = await display(plot)

      const shared_source = ColumnDataSource.create({data: {index: [0, 1, 2], x: [1, 2, 3], y: [1, 2, 3]}})
      const edge_source_a = ColumnDataSource.create({data: {start: [0], end: [1], xs: [[0, 1]], ys: [[0, 1]]}})
      const edge_source_b = ColumnDataSource.create({data: {start: [1], end: [2], xs: [[0, 1]], ys: [[0, 1]]}})

      const graph_a = GraphRenderer.create({
        node_renderer: GlyphRenderer.create<GlyphRendererWithSource<Scatter, ColumnDataSource>>({data_source: shared_source, glyph: Scatter.create()}),
        edge_renderer: GlyphRenderer.create<GlyphRendererWithSource<MultiLine, ColumnDataSource>>({data_source: edge_source_a, glyph: MultiLine.create()}),
        layout_provider: TrivialLayoutProvider.create(),
        selection_policy: NodesOnly.create(),
      })
      const graph_b = GraphRenderer.create({
        node_renderer: GlyphRenderer.create<GlyphRendererWithSource<Scatter, ColumnDataSource>>({data_source: shared_source, glyph: Scatter.create()}),
        edge_renderer: GlyphRenderer.create<GlyphRendererWithSource<MultiLine, ColumnDataSource>>({data_source: edge_source_b, glyph: MultiLine.create()}),
        layout_provider: TrivialLayoutProvider.create(),
        selection_policy: NodesOnly.create(),
      })
      const glyph_renderer = GlyphRenderer.create({data_source: shared_source, glyph: Rect.create()})

      const gv_a = await build_view(graph_a, {parent: plot_view})
      const gv_b = await build_view(graph_b, {parent: plot_view})
      const rv = await build_view(glyph_renderer, {parent: plot_view})

      const gv_a_stub = sinon.stub(gv_a.node_view.glyph, "hit_test").returns(Selection.create({indices: [0]}))
      sinon.stub(gv_b.node_view.glyph, "hit_test").returns(Selection.create())
      const rv_stub = sinon.stub(rv.glyph, "hit_test").returns(Selection.create())

      // Graph A hits, Graph B and GlyphRenderer miss: Graph A's hit must not be overwritten
      const did_hit_1 = shared_source.selection_manager.select([gv_a, gv_b, rv], {type: "point", sx: 0, sy: 0}, true, "replace")
      expect(did_hit_1).to.be.true
      expect(shared_source.selected.indices).to.be.equal([0])

      // Graph A and GlyphRenderer both hit: results should be combined
      gv_a_stub.returns(Selection.create({indices: [0]}))
      rv_stub.returns(Selection.create({indices: [2]}))
      const did_hit_2 = shared_source.selection_manager.select([gv_a, gv_b, rv], {type: "point", sx: 0, sy: 0}, true, "replace")
      expect(did_hit_2).to.be.true
      expect(shared_source.selected.indices).to.be.equal([0, 2])
    })

    it("should clear linked nodes and edges in intersect mode when primary intersection is empty", async () => {
      const plot = XYPlot.create({
        x_range: Range1d.create({start: 0, end: 1}),
        y_range: Range1d.create({start: 0, end: 1}),
      })
      const {view: plot_view} = await display(plot)

      // Edges: 0 connects A(0)-B(1), 1 connects B(1)-C(2)
      const node_source = ColumnDataSource.create({data: {index: [0, 1, 2]}})
      const edge_source = ColumnDataSource.create({
        data: {start: [0, 1], end: [1, 2], xs: [[0, 1], [1, 2]], ys: [[0, 1], [1, 2]]},
      })

      const graph = GraphRenderer.create({
        node_renderer: GlyphRenderer.create<GlyphRendererWithSource<Scatter, ColumnDataSource>>({data_source: node_source, glyph: Scatter.create()}),
        edge_renderer: GlyphRenderer.create<GlyphRendererWithSource<MultiLine, ColumnDataSource>>({data_source: edge_source, glyph: MultiLine.create()}),
        layout_provider: TrivialLayoutProvider.create(),
        selection_policy: EdgesAndLinkedNodes.create(),
      })

      const gv = await build_view(graph, {parent: plot_view})
      const edge_stub = sinon.stub(gv.edge_view.glyph, "hit_test")
      const node_stub = sinon.stub(gv.node_view.glyph, "hit_test")

      // Select edge A-B (0), then intersect with edge B-C (1): node B must not remain selected
      edge_stub.returns(Selection.create({indices: [0]}))
      node_source.selection_manager.select([gv], {type: "point", sx: 0, sy: 0}, true, "replace")
      expect(edge_source.selected.indices).to.be.equal([0])
      expect(node_source.selected.indices).to.be.equal([0, 1])

      edge_stub.returns(Selection.create({indices: [1]}))
      const did_hit_edges = node_source.selection_manager.select([gv], {type: "point", sx: 0, sy: 0}, true, "intersect")
      expect(did_hit_edges).to.be.false
      expect(edge_source.selected.is_empty()).to.be.true
      expect(node_source.selected.is_empty()).to.be.true

      // Corresponding check for NodesAndLinkedEdges: select node A(0), then intersect with node C(2)
      graph.selection_policy = NodesAndLinkedEdges.create()
      node_stub.returns(Selection.create({indices: [0]}))
      node_source.selection_manager.select([gv], {type: "point", sx: 0, sy: 0}, true, "replace")
      expect(node_source.selected.indices).to.be.equal([0])
      expect(edge_source.selected.indices).to.be.equal([0])

      node_stub.returns(Selection.create({indices: [2]}))
      const did_hit_nodes = node_source.selection_manager.select([gv], {type: "point", sx: 0, sy: 0}, true, "intersect")
      expect(did_hit_nodes).to.be.false
      expect(node_source.selected.is_empty()).to.be.true
      expect(edge_source.selected.is_empty()).to.be.true
    })

    it("should invoke custom GraphHitTestPolicy and SelectionPolicy do_selection overrides", async () => {
      class CustomGraphPolicy extends GraphHitTestPolicy {
        called = false
        hit_test(_geometry: Geometry, _graph_view: GraphRendererView): HitTestResult {
          return Selection.create({indices: [1]})
        }
        override do_selection(hit_test_result: HitTestResult, graph: GraphRenderer, final: boolean, mode: SelectionMode): boolean {
          this.called = true
          if (hit_test_result == null) {
            return false
          }
          graph.node_renderer.data_source.selected.update(hit_test_result, final, mode)
          return !graph.node_renderer.data_source.selected.is_empty()
        }
        do_inspection(): boolean {
          return false
        }
      }

      class CustomGlyphPolicy extends SelectionPolicy {
        called = false
        hit_test(_geometry: Geometry, _renderer_views: GlyphRendererView[]): HitTestResult {
          return Selection.create({indices: [2]})
        }
        override do_selection(hit_test_result: HitTestResult, source: IndexedDataSource, final: boolean, mode: SelectionMode): boolean {
          this.called = true
          return super.do_selection(hit_test_result, source, final, mode)
        }
      }

      const plot = XYPlot.create({
        x_range: Range1d.create({start: 0, end: 1}),
        y_range: Range1d.create({start: 0, end: 1}),
      })
      const {view: plot_view} = await display(plot)

      const custom_glyph_policy = CustomGlyphPolicy.create()
      const shared_source = ColumnDataSource.create({
        data: {index: [0, 1, 2], x: [1, 2, 3], y: [1, 2, 3]},
        selection_policy: custom_glyph_policy,
      })
      const edge_source = ColumnDataSource.create({data: {start: [0], end: [1], xs: [[0, 1]], ys: [[0, 1]]}})

      const custom_graph_policy = CustomGraphPolicy.create()
      const graph = GraphRenderer.create({
        node_renderer: GlyphRenderer.create<GlyphRendererWithSource<Scatter, ColumnDataSource>>({data_source: shared_source, glyph: Scatter.create()}),
        edge_renderer: GlyphRenderer.create<GlyphRendererWithSource<MultiLine, ColumnDataSource>>({data_source: edge_source, glyph: MultiLine.create()}),
        layout_provider: TrivialLayoutProvider.create(),
        selection_policy: custom_graph_policy,
      })
      const glyph_renderer = GlyphRenderer.create({data_source: shared_source, glyph: Rect.create()})

      const gv = await build_view(graph, {parent: plot_view})
      const rv = await build_view(glyph_renderer, {parent: plot_view})

      let indices_changes = 0
      shared_source.selected.properties.indices.change.connect(() => {
        indices_changes++
      })

      const did_hit = shared_source.selection_manager.select([gv, rv], {type: "point", sx: 0, sy: 0}, true, "replace")
      expect(did_hit).to.be.true
      expect(custom_graph_policy.called).to.be.true
      expect(custom_glyph_policy.called).to.be.true
      expect(shared_source.selected.indices).to.be.equal([1, 2])
      expect(indices_changes).to.be.equal(1)

      // Test subtract mode: initial [0, 1, 2, 3], glyph hit [2], custom graph hit [1] -> [0, 3]
      shared_source.selected.indices = [0, 1, 2, 3]
      indices_changes = 0
      const did_hit_sub = shared_source.selection_manager.select([gv, rv], {type: "point", sx: 0, sy: 0}, true, "subtract")
      expect(did_hit_sub).to.be.true
      expect(shared_source.selected.indices).to.be.equal([0, 3])
      expect(indices_changes).to.be.equal(1)

      // Test xor mode: initial [0, 1], glyph hit [2], custom graph hit [1] -> [0, 2]
      shared_source.selected.indices = [0, 1]
      indices_changes = 0
      const did_hit_xor = shared_source.selection_manager.select([gv, rv], {type: "point", sx: 0, sy: 0}, true, "xor")
      expect(did_hit_xor).to.be.true
      expect(shared_source.selected.indices).to.be.equal([0, 2])
      expect(indices_changes).to.be.equal(1)

      // Test append mode: initial [0], glyph hit [2], custom graph hit [1] -> [0, 1, 2]
      shared_source.selected.indices = [0]
      indices_changes = 0
      const did_hit_app = shared_source.selection_manager.select([gv, rv], {type: "point", sx: 0, sy: 0}, true, "append")
      expect(did_hit_app).to.be.true
      expect(shared_source.selected.indices).to.be.equal([0, 1, 2])
      expect(indices_changes).to.be.equal(1)

      // Test unshared custom graph policy directly in subtract mode
      shared_source.selected.indices = [0, 1, 2]
      indices_changes = 0
      const did_hit_direct = shared_source.selection_manager.select([gv], {type: "point", sx: 0, sy: 0}, true, "subtract")
      expect(did_hit_direct).to.be.true
      expect(shared_source.selected.indices).to.be.equal([0, 2])
      expect(indices_changes).to.be.equal(1)
    })

    it("should ignore invisible GraphRenderer when sharing source with GlyphRenderer", async () => {
      const plot = XYPlot.create({
        x_range: Range1d.create({start: 0, end: 1}),
        y_range: Range1d.create({start: 0, end: 1}),
      })
      const {view: plot_view} = await display(plot)

      const shared_source = ColumnDataSource.create({data: {index: [0, 1, 2], x: [1, 2, 3], y: [1, 2, 3]}})
      const edge_source = ColumnDataSource.create({data: {start: [0], end: [1], xs: [[0, 1]], ys: [[0, 1]]}})

      const graph = GraphRenderer.create({
        visible: false,
        node_renderer: GlyphRenderer.create<GlyphRendererWithSource<Scatter, ColumnDataSource>>({data_source: shared_source, glyph: Scatter.create()}),
        edge_renderer: GlyphRenderer.create<GlyphRendererWithSource<MultiLine, ColumnDataSource>>({data_source: edge_source, glyph: MultiLine.create()}),
        layout_provider: TrivialLayoutProvider.create(),
        selection_policy: NodesOnly.create(),
      })
      const glyph_renderer = GlyphRenderer.create({data_source: shared_source, glyph: Rect.create()})

      const gv = await build_view(graph, {parent: plot_view})
      const rv = await build_view(glyph_renderer, {parent: plot_view})

      sinon.stub(rv.glyph, "hit_test").returns(Selection.create({indices: [2]}))

      const did_hit = shared_source.selection_manager.select([gv, rv], {type: "point", sx: 0, sy: 0}, true, "replace")
      expect(did_hit).to.be.true
      expect(shared_source.selected.indices).to.be.equal([2])
    })

    it("should preserve glyph hit when EdgesAndLinkedNodes shares the node source in replace mode", async () => {
      const plot = XYPlot.create({
        x_range: Range1d.create({start: 0, end: 1}),
        y_range: Range1d.create({start: 0, end: 1}),
      })
      const {view: plot_view} = await display(plot)

      const node_source = ColumnDataSource.create({data: {index: [0, 1, 2], x: [1, 2, 3], y: [1, 2, 3]}})
      const edge_source = ColumnDataSource.create({
        data: {start: [0], end: [1], xs: [[0, 1]], ys: [[0, 1]]},
      })

      const graph = GraphRenderer.create({
        node_renderer: GlyphRenderer.create<GlyphRendererWithSource<Scatter, ColumnDataSource>>({data_source: node_source, glyph: Scatter.create()}),
        edge_renderer: GlyphRenderer.create<GlyphRendererWithSource<MultiLine, ColumnDataSource>>({data_source: edge_source, glyph: MultiLine.create()}),
        layout_provider: TrivialLayoutProvider.create(),
        selection_policy: EdgesAndLinkedNodes.create(),
      })
      const glyph_renderer = GlyphRenderer.create({data_source: node_source, glyph: Rect.create()})

      const gv = await build_view(graph, {parent: plot_view})
      const rv = await build_view(glyph_renderer, {parent: plot_view})

      sinon.stub(gv.edge_view.glyph, "hit_test").returns(Selection.create({indices: [0]}))
      sinon.stub(rv.glyph, "hit_test").returns(Selection.create({indices: [2]}))

      const did_hit = node_source.selection_manager.select([gv, rv], {type: "point", sx: 0, sy: 0}, true, "replace")
      expect(did_hit).to.be.true
      expect(edge_source.selected.indices).to.be.equal([0])
      expect(node_source.selected.indices).to.be.equal([0, 1, 2])
    })

    it("should clear stale edge selection when a shared custom edge policy misses in replace mode", async () => {
      class CustomEdgePolicy extends GraphHitTestPolicy {
        result: HitTestResult = Selection.create()
        hit_test(_geometry: Geometry, _graph_view: GraphRendererView): HitTestResult {
          return this.result
        }
        override do_selection(hit_test_result: HitTestResult, graph: GraphRenderer, final: boolean, mode: SelectionMode): boolean {
          if (hit_test_result == null) {
            return false
          }
          graph.edge_renderer.data_source.selected.update(hit_test_result, final, mode)
          return !graph.edge_renderer.data_source.selected.is_empty()
        }
        do_inspection(): boolean {
          return false
        }
      }

      const plot = XYPlot.create({
        x_range: Range1d.create({start: 0, end: 1}),
        y_range: Range1d.create({start: 0, end: 1}),
      })
      const {view: plot_view} = await display(plot)

      const node_source = ColumnDataSource.create({data: {index: [0, 1, 2], x: [1, 2, 3], y: [1, 2, 3]}})
      const edge_source_a = ColumnDataSource.create({data: {start: [0], end: [1], xs: [[0, 1]], ys: [[0, 1]]}})
      const edge_source_b = ColumnDataSource.create({data: {start: [1], end: [2], xs: [[0, 1]], ys: [[0, 1]]}})

      const policy_a = CustomEdgePolicy.create()
      const policy_b = CustomEdgePolicy.create()

      const graph_a = GraphRenderer.create({
        node_renderer: GlyphRenderer.create<GlyphRendererWithSource<Scatter, ColumnDataSource>>({data_source: node_source, glyph: Scatter.create()}),
        edge_renderer: GlyphRenderer.create<GlyphRendererWithSource<MultiLine, ColumnDataSource>>({data_source: edge_source_a, glyph: MultiLine.create()}),
        layout_provider: TrivialLayoutProvider.create(),
        selection_policy: policy_a,
      })
      const graph_b = GraphRenderer.create({
        node_renderer: GlyphRenderer.create<GlyphRendererWithSource<Scatter, ColumnDataSource>>({data_source: node_source, glyph: Scatter.create()}),
        edge_renderer: GlyphRenderer.create<GlyphRendererWithSource<MultiLine, ColumnDataSource>>({data_source: edge_source_b, glyph: MultiLine.create()}),
        layout_provider: TrivialLayoutProvider.create(),
        selection_policy: policy_b,
      })
      const glyph_renderer = GlyphRenderer.create({data_source: node_source, glyph: Rect.create()})

      const gv_a = await build_view(graph_a, {parent: plot_view})
      const gv_b = await build_view(graph_b, {parent: plot_view})
      const rv = await build_view(glyph_renderer, {parent: plot_view})

      sinon.stub(rv.glyph, "hit_test").returns(Selection.create({indices: [2]}))

      // Case 1: custom edge policy + glyph on node source; edge misses -> clears stale edge [0]
      edge_source_a.selected.indices = [0]
      policy_a.result = Selection.create()
      const did_hit_1 = node_source.selection_manager.select([gv_a, rv], {type: "point", sx: 0, sy: 0}, true, "replace")
      expect(did_hit_1).to.be.true
      expect(edge_source_a.selected.is_empty()).to.be.true
      expect(node_source.selected.indices).to.be.equal([2])

      // Case 2: two custom edge policies sharing node source; A hits [0], B misses -> B's stale [0] is cleared
      edge_source_a.selected.indices = []
      edge_source_b.selected.indices = [0]
      policy_a.result = Selection.create({indices: [0]})
      policy_b.result = Selection.create()
      const did_hit_2 = node_source.selection_manager.select([gv_a, gv_b], {type: "point", sx: 0, sy: 0}, true, "replace")
      expect(did_hit_2).to.be.true
      expect(edge_source_a.selected.indices).to.be.equal([0])
      expect(edge_source_b.selected.is_empty()).to.be.true

      // Case 3: null hit_test_result leaves existing selection intact
      edge_source_b.selected.indices = [0]
      policy_a.result = Selection.create({indices: [0]})
      policy_b.result = null
      const did_hit_3 = node_source.selection_manager.select([gv_a, gv_b], {type: "point", sx: 0, sy: 0}, true, "replace")
      expect(did_hit_3).to.be.true
      expect(edge_source_a.selected.indices).to.be.equal([0])
      expect(edge_source_b.selected.indices).to.be.equal([0])
    })

    it("should capture direct source.selected reassignment in a shared custom graph policy", async () => {
      class ReassigningEdgePolicy extends GraphHitTestPolicy {
        result: HitTestResult = Selection.create({indices: [0]})
        hit_test(_geometry: Geometry, _graph_view: GraphRendererView): HitTestResult {
          return this.result
        }
        override do_selection(hit_test_result: HitTestResult, graph: GraphRenderer, _final: boolean, _mode: SelectionMode): boolean {
          if (hit_test_result == null) {
            return false
          }
          graph.edge_renderer.data_source.selected = hit_test_result
          return !hit_test_result.is_empty()
        }
        do_inspection(): boolean {
          return false
        }
      }

      const plot = XYPlot.create({
        x_range: Range1d.create({start: 0, end: 1}),
        y_range: Range1d.create({start: 0, end: 1}),
      })
      const {view: plot_view} = await display(plot)

      const node_source = ColumnDataSource.create({data: {index: [0, 1, 2], x: [1, 2, 3], y: [1, 2, 3]}})
      const edge_source = ColumnDataSource.create({data: {start: [0], end: [1], xs: [[0, 1]], ys: [[0, 1]]}})

      const policy = ReassigningEdgePolicy.create()
      const graph = GraphRenderer.create({
        node_renderer: GlyphRenderer.create<GlyphRendererWithSource<Scatter, ColumnDataSource>>({data_source: node_source, glyph: Scatter.create()}),
        edge_renderer: GlyphRenderer.create<GlyphRendererWithSource<MultiLine, ColumnDataSource>>({data_source: edge_source, glyph: MultiLine.create()}),
        layout_provider: TrivialLayoutProvider.create(),
        selection_policy: policy,
      })
      const glyph_renderer = GlyphRenderer.create({data_source: node_source, glyph: Rect.create()})

      const gv = await build_view(graph, {parent: plot_view})
      const rv = await build_view(glyph_renderer, {parent: plot_view})

      sinon.stub(rv.glyph, "hit_test").returns(Selection.create({indices: [2]}))

      // Hit via direct assignment
      const did_hit_1 = node_source.selection_manager.select([gv, rv], {type: "point", sx: 0, sy: 0}, true, "replace")
      expect(did_hit_1).to.be.true
      expect(edge_source.selected.indices).to.be.equal([0])
      expect(node_source.selected.indices).to.be.equal([2])

      // Miss via direct assignment clears stale edge selection
      policy.result = Selection.create()
      const did_hit_2 = node_source.selection_manager.select([gv, rv], {type: "point", sx: 0, sy: 0}, true, "replace")
      expect(did_hit_2).to.be.true
      expect(edge_source.selected.is_empty()).to.be.true
      expect(node_source.selected.indices).to.be.equal([2])
    })

    it("should resolve linked nodes accurately for large selections (> 64 nodes)", async () => {
      const n = 100
      const index = Array.from({length: n}, (_, i) => i * 10)
      const start = Array.from({length: n - 1}, (_, i) => index[i])
      const end = Array.from({length: n - 1}, (_, i) => index[i + 1])

      const node_source = ColumnDataSource.create({data: {index}})
      const edge_source = ColumnDataSource.create({data: {start, end}})
      edge_source.selected.indices = Array.from({length: 80}, (_, i) => i)

      const policy = EdgesAndLinkedNodes.create()
      const linked = policy.get_linked_nodes(node_source, edge_source, "selection")
      expect(linked.indices.length).to.be.equal(81)
      expect(linked.indices).to.be.equal(Array.from({length: 81}, (_, i) => i))

      // Empty selection returns empty Selection quickly
      edge_source.selected.indices = []
      const empty = policy.get_linked_nodes(node_source, edge_source, "selection")
      expect(empty.is_empty()).to.be.true
    })
  })

  describe("inspect", () => {

    it("should return true and set source inspected if hit_test result is not empty", async () => {
      const {renderer_view, glyph_stub} = await make_glyph()

      glyph_stub.returns(Selection.create({indices: [1]}))
      const source = renderer_view.model.data_source

      const did_hit = source.selection_manager.inspect(renderer_view, {type: "point", sx: 0, sy: 0})
      expect(did_hit).to.be.true
      expect(source.inspected.indices).to.be.equal([1])
    })

    it("should return false and clear inspections if hit_test_result is empty", async () => {
      const {renderer_view, glyph_stub} = await make_glyph()

      glyph_stub.returns(Selection.create())
      const source = renderer_view.model.data_source
      source.inspected.indices = [0, 1]
      expect(source.inspected.is_empty()).to.be.false

      const did_hit = source.selection_manager.inspect(renderer_view, {type: "point", sx: 0, sy: 0})
      expect(did_hit).to.be.false
      expect(source.inspected.is_empty()).to.be.true
    })
  })
})
