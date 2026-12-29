import {TextBox} from "@bokehjs/core/graphics"
import {IndexedSubset} from "@bokehjs/models/sources/indexed_subset"
import {IndexFilter} from "@bokehjs/models/filters/index_filter"
import {expect} from "#framework/assertions"
import {display, fig} from "#framework/layouts"

import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import {GraphRenderer, GraphRendererView} from "@bokehjs/models/renderers/graph_renderer"
import {GraphDataSource} from "@bokehjs/models/sources/graph_data_source"
import {RecordDataSource} from "@bokehjs/models/sources/record_data_source"
import {GlyphRenderer} from "@bokehjs/models/renderers/glyph_renderer"
import type {GlyphRendererWithSource} from "@bokehjs/models/renderers/glyph_renderer"
import {StaticLayoutProvider} from "@bokehjs/models/graphs"
import {SegmentView} from "@bokehjs/models/glyphs/segment"
import {Segment} from "@bokehjs/models/glyphs/segment"
import {BezierView} from "@bokehjs/models/glyphs/bezier"
import {Bezier} from "@bokehjs/models/glyphs/bezier"
import {Scatter, MultiLine, Circle} from "@bokehjs/models/glyphs"
import {ScatterView} from "@bokehjs/models/glyphs/scatter"
import {CircleView} from "@bokehjs/models/glyphs/circle"
import {NormalHeadView} from "@bokehjs/models/annotations/arrow_head"
import {Range1d} from "@bokehjs/models/ranges/range1d"
import {XYPlot} from "@bokehjs/models/plots"
import {Document} from "@bokehjs/document"
import {ModelChangedEvent, ColumnsPatchedEvent} from "@bokehjs/document/events"
import {assert} from "@bokehjs/core/util/assert"
import {SerializationError} from "@bokehjs/core/serialization"
import * as sinon from "sinon"
import {restorable} from "#framework/util"
import {defer} from "@bokehjs/core/util/defer"
import {logger} from "@bokehjs/core/logging"

const {abs, cos, hypot, PI, sin, SQRT2} = Math

type GraphComponents = {
  test_graph: GraphRenderer
  test_layout_provider: StaticLayoutProvider
  test_document: Document
  test_graph_view: GraphRendererView
}

async function create_graph_document(edge_glyph: MultiLine | Segment | Bezier = MultiLine.create({line_width: 2, line_color: "gray"})): Promise<GraphComponents> {
  const layout_provider = StaticLayoutProvider.create({
    graph_layout: new Map([
      [4, [2, 1]],
      [5, [2, 2]],
      [6, [3, 1]],
      [7, [3, 2]],
    ]),
  })

  const node_renderer = GlyphRenderer.create<GlyphRendererWithSource<Scatter, ColumnDataSource>>({
    glyph: Scatter.create({size: 10, fill_color: "red"}),
    data_source: ColumnDataSource.create({data: {index: [4, 5, 6, 7]}}),
  })
  const edge_renderer = GlyphRenderer.create<GlyphRendererWithSource<typeof edge_glyph, ColumnDataSource>>({
    glyph: edge_glyph,
    data_source: ColumnDataSource.create({data: {start: [4, 4, 5, 6], end: [5, 6, 6, 7]}}),
  })

  const graph = GraphRenderer.create({layout_provider, node_renderer, edge_renderer})
  const plot = XYPlot.create({renderers: [graph]})
  const {view} = await display(plot)

  return {
    test_graph: graph,
    test_layout_provider: layout_provider,
    test_document: plot.document!,
    test_graph_view: view.owner.get_one(graph),
  }
}

describe("GraphRenderer", () => {
  it("rejects arrowheads on undirected sources", () => {
    expect("directed" in GraphRenderer.create().properties).to.be.false
    expect(() => GraphRenderer.create({data_source: GraphDataSource.create(), arrowheads: true})).to.throw(Error)
  })
  it("updates boundary lookup after replacing graph records", async () => {
    const nodes = RecordDataSource.create({
      records: [{index: "A", size: 20}, {index: "B", size: 30}],
    })
    const edges = RecordDataSource.create({records: [{start: "A", end: "B"}]})
    const graph = GraphRenderer.create({
      data_source: GraphDataSource.create({nodes, edges, directed: true}),
      layout_provider: StaticLayoutProvider.create({
        graph_layout: new Map([
          ["A", [0, 0]], ["B", [1, 0]], ["C", [1, 0]],
        ]),
      }),
    })
    graph.node_renderer.glyph = Scatter.create({size: {field: "size"}, line_color: null})
    const {view} = await display(XYPlot.create({renderers: [graph]}))
    const graph_view = view.owner.get_one(graph)
    const glyph = graph_view.node_view.glyph
    assert(glyph instanceof ScatterView)
    const path = () => {
      const [sx0, sx1] = glyph.sx
      const sy = glyph.sy[0]
      return [{index: 0, sx0, sy0: sy, sx1, sy1: sy, length: sx1 - sx0, move: true}]
    }
    expect(abs(graph_view.node_boundary_inset(0, "end", path()) - 15) < 1e-6).to.be.equal(true)

    nodes.records = [{index: "A", size: 20}, {index: "C", size: 50}]
    edges.records = [{start: "A", end: "C"}]
    await view.ready
    expect(abs(graph_view.node_boundary_inset(0, "end", path()) - 25) < 1e-6).to.be.equal(true)
  })
  it("tracks data-unit circle boundaries when the range changes", async () => {
    const source = GraphDataSource.create({nodes: [0, 1], edges: [[0, 1]], directed: true})
    const graph = GraphRenderer.create({
      data_source: source,
      layout_provider: StaticLayoutProvider.create({graph_layout: new Map([[0, [0, 0]], [1, [1, 0]]])}),
    })
    graph.node_renderer.glyph = Circle.create({radius: 0.1, line_color: null})
    const x_range = Range1d.create({start: -0.5, end: 1.5})
    const plot = XYPlot.create({renderers: [graph], x_range})
    const {view} = await display(plot)
    const graph_view = view.owner.get_one(graph)
    const glyph = graph_view.node_view.glyph
    assert(glyph instanceof CircleView)
    const segments = () => {
      const [sx0, sx1] = glyph.sx
      const sy = glyph.sy[0]
      return [{index: 0, sx0, sy0: sy, sx1, sy1: sy, length: sx1 - sx0, move: true}]
    }
    const first = graph_view.node_boundary_inset(0, "start", segments())
    expect(abs(first - glyph.sradius[0]) < 1e-6).to.be.equal(true)

    x_range.start = -1
    x_range.end = 2
    await view.ready
    const second = graph_view.node_boundary_inset(0, "start", segments())
    expect(abs(second - glyph.sradius[0]) < 1e-6).to.be.equal(true)
    expect(second < first).to.be.equal(true)
  })
  it("clips directed edges using current node sizes", async () => {
    const layout_provider = StaticLayoutProvider.create({graph_layout: new Map([[0, [0, 0]], [1, [1, 0]]])})
    const nodes = ColumnDataSource.create({data: {index: [0, 1], size: [20, 40]}})
    const edges = ColumnDataSource.create({data: {start: [0], end: [1]}})
    const graph = GraphRenderer.create({
      data_source: GraphDataSource.create({nodes, edges, directed: true}), layout_provider,
    })
    graph.node_renderer.glyph = Scatter.create({size: {field: "size"}, line_color: null})
    const plot = XYPlot.create({renderers: [graph]})
    const {view} = await display(plot)
    const graph_view = view.owner.get_one(graph)
    const glyph = graph_view.node_view.glyph
    assert(glyph instanceof ScatterView)
    const [sx0, sx1] = glyph.sx
    const sy = glyph.sy[0]
    const segments = [{index: 0, sx0, sy0: sy, sx1, sy1: sy, length: sx1 - sx0, move: true}]

    expect(abs(graph_view.node_boundary_inset(0, "start", segments) - 10) < 1e-6).to.be.equal(true)
    expect(abs(graph_view.node_boundary_inset(0, "end", segments) - 20) < 1e-6).to.be.equal(true)
    const edge_view = graph_view.edge_view.glyph
    expect(edge_view.hit_test({type: "point", sx: sx0, sy})?.indices).to.be.equal([])
    expect(edge_view.hit_test({type: "point", sx: (sx0 + sx1)/2, sy})?.indices).to.be.equal([0])
    expect(edge_view.hit_test({type: "point", sx: sx1, sy})?.indices).to.be.equal([])

    nodes.data = {index: [0, 1], size: [30, 50]}
    await view.ready
    expect(abs(graph_view.node_boundary_inset(0, "start", segments) - 15) < 1e-6).to.be.equal(true)
    expect(abs(graph_view.node_boundary_inset(0, "end", segments) - 25) < 1e-6).to.be.equal(true)

    const bend = [
      {index: 0, sx0, sy0: sy, sx1: sx0, sy1: sy + 30, length: 30, move: true},
      {index: 1, sx0, sy0: sy + 30, sx1, sy1: sy, length: hypot(sx1 - sx0, 30), move: false},
    ]
    expect(abs(graph_view.node_boundary_inset(0, "start", bend) - 15) < 1e-6).to.be.equal(true)
    expect(abs(graph_view.node_boundary_inset(0, "end", bend) - 25) < 1e-6).to.be.equal(true)

    nodes.data = {index: [0, 1], size: [sx1 - sx0, sx1 - sx0]}
    await view.ready
    expect(edge_view.hit_test({type: "point", sx: (sx0 + sx1)/2, sy})?.indices).to.be.equal([])
  })
  it("keeps short Segment shafts hittable and excludes hidden ones", async () => {
    const source = GraphDataSource.create({nodes: [0, 1], edges: [[0, 1]], directed: true})
    const graph = GraphRenderer.create({
      data_source: source,
      layout_provider: StaticLayoutProvider.create({graph_layout: new Map([[0, [0, 0]], [1, [1, 0]]])}),
      arrowheads: false,
    })
    graph.edge_renderer.glyph = Segment.create({line_width: 1})
    const nodes = Scatter.create({size: 20, line_color: null})
    graph.node_renderer.glyph = nodes
    const {view} = await display(XYPlot.create({renderers: [graph]}))
    const graph_view = view.owner.get_one(graph)
    const node = graph_view.node_view.glyph
    assert(node instanceof ScatterView)
    const [sx0, sx1] = node.sx
    const sy = node.sy[0]
    const midpoint = (sx0 + sx1)/2

    nodes.size = sx1 - sx0 - 4
    await view.ready
    expect(graph_view.edge_view.glyph.hit_test({type: "point", sx: midpoint, sy})?.indices).to.be.equal([0])

    nodes.size = sx1 - sx0 + 4
    await view.ready
    expect(graph_view.edge_view.glyph.hit_test({type: "point", sx: midpoint, sy})?.indices).to.be.equal([])
  })
  it("keeps generated heads reactive while preserving clipped edge hits", async () => {
    using paint_head = restorable(sinon.spy(NormalHeadView.prototype, "paint"))
    using boundary = restorable(sinon.spy(GraphRendererView.prototype, "node_boundary_inset"))
    const source = GraphDataSource.create({nodes: [0, 1], edges: [[0, 1]], directed: true})
    const graph = GraphRenderer.create({
      data_source: source,
      layout_provider: StaticLayoutProvider.create({graph_layout: new Map([[0, [0, 0]], [1, [1, 0]]])}),
    })
    graph.node_renderer.glyph = Scatter.create({size: 20, line_color: null})
    graph.node_renderer.selection_glyph = Scatter.create({size: 60, line_color: null})
    const {view} = await display(XYPlot.create({renderers: [graph]}))
    expect(paint_head.callCount > 0).to.be.true
    expect(boundary.returnValues.some((value) => value > 0)).to.be.true
    const first_head = paint_head.thisValues[0] as NormalHeadView
    expect(first_head.visuals.fill.doit).to.be.true
    expect(first_head.size.get(0)).to.be.equal(12)
    const graph_view = view.owner.get_one(graph)
    const node = graph_view.node_view.glyph
    assert(node instanceof ScatterView)
    const [sx0, sx1] = node.sx
    const sy = node.sy[0]
    const segments = [{index: 0, sx0, sy0: sy, sx1, sy1: sy, length: sx1 - sx0, move: true}]
    const head = [...graph_view.edge_view.glyph.path_markings.values()][0]

    expect(graph.arrowheads).to.be.true
    expect(head.active).to.be.true
    expect(abs(graph_view.node_boundary_inset(0, "start", segments) - 10) < 1e-6).to.be.true
    expect(graph_view.edge_view.glyph.hit_test({type: "point", sx: sx0 + 5, sy})?.indices).to.be.equal([])
    expect(graph_view.edge_view.glyph.hit_test({type: "point", sx: sx0 + 25, sy})?.indices).to.be.equal([0])

    source.nodes.selected.indices = [0]
    await view.ready
    expect(abs(graph_view.node_boundary_inset(0, "start", segments) - 30) < 1e-6).to.be.true
    expect(graph_view.edge_view.glyph.hit_test({type: "point", sx: sx0 + 25, sy})?.indices).to.be.equal([])

    graph.arrowheads = false
    graph.edge_gap = 5
    await view.ready
    expect(head.active).to.be.false
    expect(graph_view.graph_edge_insets(0, segments).start).to.be.equal(35)
    expect(graph_view.edge_view.glyph.hit_test({type: "point", sx: sx0 + 25, sy})?.indices).to.be.equal([])

    graph.arrowheads = true
    await view.ready
    expect(head.active).to.be.true
    expect(head.inset_for(0, segments)).to.be.equal(graph_view.node_boundary_inset(0, "end", segments) + 5)
  })
  it("clips edges outside noncircular marker bounds", async () => {
    const graph = GraphRenderer.create({
      data_source: GraphDataSource.create({nodes: [0, 1], edges: [[0, 1]], directed: true}),
      layout_provider: StaticLayoutProvider.create({graph_layout: new Map([[0, [0, 0]], [1, [1, 0]]])}),
    })
    graph.node_renderer.glyph = Scatter.create({marker: "square", size: 40, line_color: null})
    const {view} = await display(XYPlot.create({renderers: [graph]}))
    const graph_view = view.owner.get_one(graph)
    const node = graph_view.node_view.glyph
    assert(node instanceof ScatterView)
    const [sx0, sx1] = node.sx
    const sy = node.sy[0]
    const segments = [{index: 0, sx0, sy0: sy, sx1, sy1: sy, length: sx1 - sx0, move: true}]
    expect(abs(graph_view.node_boundary_inset(0, "start", segments) - 40/SQRT2) < 1e-6).to.be.true
    expect(graph_view.edge_view.glyph.hit_test({type: "point", sx: sx0 + 15, sy})?.indices).to.be.equal([])
  })
  it("couples renderer sources in a GraphDataSource", () => {
    const node_source = ColumnDataSource.create({data: {index: [0, 1]}})
    const edge_source = ColumnDataSource.create({data: {start: [0], end: [1]}})
    const node_renderer = GlyphRenderer.create({glyph: Scatter.create(), data_source: node_source})
    const edge_renderer = GlyphRenderer.create({glyph: MultiLine.create(), data_source: edge_source})
    const graph = GraphRenderer.create({node_renderer, edge_renderer})

    expect(graph.data_source.nodes).to.be.equal(node_source)
    expect(graph.data_source.edges).to.be.equal(edge_source)
  })

  it("constructs renderers from a GraphDataSource", () => {
    const node_source = ColumnDataSource.create({data: {index: [0, 1]}})
    const edge_source = ColumnDataSource.create({data: {start: [0], end: [1]}})
    const data_source = GraphDataSource.create({nodes: node_source, edges: edge_source})
    const graph = GraphRenderer.create({data_source})

    expect(graph.node_renderer.data_source).to.be.equal(node_source)
    expect(graph.edge_renderer.data_source).to.be.equal(edge_source)
  })

  for (const format of ["canonical", "compact"]) {
    it(`round trips coupled graph properties in ${format} documents without allocating defaults`, () => {
      const graph = GraphRenderer.create({layout_provider: StaticLayoutProvider.create()})
      const doc = new Document({roots: [graph]})
      const encoded = format == "canonical" ? doc.to_json(false) : doc.to_static_json(false)
      const [root] = encoded.roots
      expect("data_source" in root).to.be.true
      expect("node_renderer" in root).to.be.true
      expect("edge_renderer" in root).to.be.true

      using create_source = restorable(sinon.spy(GraphDataSource, "create"))
      using create_table = restorable(sinon.spy(ColumnDataSource, "create"))
      using create_renderer = restorable(sinon.spy(GlyphRenderer, "create"))
      const [decoded] = Document.from_json(encoded).roots()
      assert(decoded instanceof GraphRenderer)

      expect(create_source.callCount).to.be.equal(0)
      expect(create_table.callCount).to.be.equal(0)
      expect(create_renderer.callCount).to.be.equal(0)
      expect(decoded.node_renderer.data_source).to.be.identical(decoded.data_source.nodes)
      expect(decoded.edge_renderer.data_source).to.be.identical(decoded.data_source.edges)
    })
  }

  it("rejects mismatched renderer and graph sources", () => {
    const data_source = GraphDataSource.create()
    const node_renderer = GlyphRenderer.create({glyph: Scatter.create(), data_source: ColumnDataSource.create()})

    expect(() => GraphRenderer.create({data_source, node_renderer})).to.throw(
      Error,
      "GraphRenderer node_renderer and data_source must use the same node source",
    )
  })

})

describe("GraphRendererView", () => {
  it("maps nodes once when painting edges and nodes", async () => {
    const {test_graph_view: view} = await create_graph_document()
    using mapped = restorable(sinon.spy(view.node_view, "map_data"))
    view.request_paint()
    await view.plot_view.ready
    expect(mapped.callCount).to.be.equal(1)
  })

  it("disconnects layout handlers and skips queued work on graph removal", async () => {
    const {test_graph_view: view, test_layout_provider: layout} = await create_graph_document()
    const node = view.node_view
    const set_data = node._set_data.bind(node)
    let release!: () => void
    let started!: () => void
    const gate = new Promise<void>((resolve) => release = resolve)
    const active = new Promise<void>((resolve) => started = resolve)
    using stub = restorable(sinon.stub(node, "_set_data").callsFake(async (indices) => {
      await set_data(indices)
      started()
      await gate
    }))
    using paint = restorable(sinon.spy(node, "request_paint"))
    layout.graph_layout = new Map([[4, [10, 1]], [5, [20, 2]], [6, [30, 3]], [7, [40, 4]]])
    await active
    layout.graph_layout = new Map([[4, [11, 1]], [5, [22, 2]], [6, [33, 3]], [7, [44, 4]]])
    node.update_data()
    const ready = view.ready
    view.remove()
    await ready
    release()
    await defer()
    layout.graph_layout = new Map([[4, [12, 1]], [5, [23, 2]], [6, [34, 3]], [7, [45, 4]]])
    await defer()
    expect(stub.callCount).to.be.equal(1)
    expect(paint.callCount).to.be.equal(0)
    await view.ready
  })

  it("reports a shared layout update failure once through graph readiness", async () => {
    const {test_graph_view: view, test_layout_provider: layout} = await create_graph_document()
    const error = new Error("node layout failure")
    using stub = restorable(sinon.stub(view.node_view, "_set_data").rejects(error))
    using log = restorable(sinon.spy(logger, "error"))
    layout.graph_layout = new Map([[4, [10, 1]], [5, [20, 2]], [6, [30, 3]], [7, [40, 4]]])
    const failure = await view.ready.catch((failure: unknown) => failure)
    expect(failure).to.be.identical(error)
    expect(stub.callCount).to.be.equal(1)
    expect(log.callCount).to.be.equal(1)
  })

  it("serializes layout updates with expression-driven data preparation", async () => {
    const {test_graph_view: view, test_layout_provider: layout} = await create_graph_document()
    const node = view.node_view
    const set_data = node._set_data.bind(node)
    let release!: () => void
    let started!: () => void
    const gate = new Promise<void>((resolve) => release = resolve)
    const active = new Promise<void>((resolve) => started = resolve)
    using stub = restorable(sinon.stub(node, "_set_data").callsFake(set_data))
    stub.onFirstCall().callsFake(async (indices) => {
      await set_data(indices)
      started()
      await gate
    })
    layout.graph_layout = new Map([[4, [10, 1]], [5, [20, 2]], [6, [30, 3]], [7, [40, 4]]])
    await active
    layout.graph_layout = new Map([[4, [11, 1]], [5, [22, 2]], [6, [33, 3]], [7, [44, 4]]])
    await defer()
    expect(stub.callCount).to.be.equal(1)
    release()
    await view.ready
    expect(stub.callCount).to.be.equal(2)
    expect([...(node.glyph as ScatterView).x]).to.be.equal([11, 22, 33, 44])
  })

  it("should keep the plot usable with an unsupported edge glyph", async () => {
    // @ts-expect-error Exercise the runtime fallback for an unsupported edge glyph.
    const {test_graph_view: view} = await create_graph_document(Scatter.create({x: 0, y: 0}))
    expect(view.node_view.glyph.data_size).to.be.equal(4)
  })

  it("should have node_renderer and edge_renderer glyphs serializable after initialization", async () => {
    const {test_document} = await create_graph_document()
    expect(() => test_document.to_json(true)).to.not.throw(SerializationError)
  })

  it("should have new x and y coordinates after graph_layout is changed", async () => {
    const {test_graph, test_layout_provider} = await create_graph_document()

    test_layout_provider.graph_layout = new Map([
      [4, [3, 0]],
      [5, [4, 1]],
      [6, [5, 2]],
      [7, [6, 3]],
    ])
    test_graph.layout_provider = test_layout_provider

    const {x, y} = test_graph.layout_provider.node_coordinates.v_compute(test_graph.node_renderer.data_source)
    expect(x).to.be.equal(new Float64Array([3, 4, 5, 6]))
    expect(y).to.be.equal(new Float64Array([0, 1, 2, 3]))
  })
})

async function patch_graph_layout({test_layout_provider: layout, test_document: doc, test_graph_view: view}: GraphComponents): Promise<void> {
  const coordinates = new Map([[4, [0, 0]], [5, [10, 10]], [6, [20, 20]], [7, [30, 30]]])
  doc.apply_json_patch(doc.create_json_patch([new ModelChangedEvent(doc, layout, "graph_layout", coordinates)]))
  await view.ready
}

describe("alternate graph edges", () => {
  for (const glyph of [Segment.create(), Bezier.create()]) {
    it(`updates ${glyph.type} endpoints after a layout patch`, async () => {
      const graph = await create_graph_document(glyph.clone())
      const edge = graph.test_graph_view.edge_view.glyph
      assert(edge instanceof SegmentView || edge instanceof BezierView)
      expect([...edge.x0]).to.be.equal([2, 2, 2, 3])
      expect([...edge.x1]).to.be.equal([2, 3, 3, 3])

      await patch_graph_layout(graph)
      expect([...edge.x0]).to.be.equal([0, 0, 10, 20])
      expect([...edge.x1]).to.be.equal([10, 20, 20, 30])
    })

    it(`updates ${glyph.type} and node state glyphs after a layout patch`, async () => {
      const graph = await create_graph_document(glyph.clone())
      const {edge_view, node_view} = graph.test_graph_view
      graph.test_graph.data_source.edges.selected.indices = [0]
      await edge_view.ready
      await patch_graph_layout(graph)

      const {glyph: edge} = edge_view
      assert(edge instanceof SegmentView || edge instanceof BezierView)
      for (const state of [edge_view.selection_glyph, edge_view.nonselection_glyph, edge_view.muted_glyph]) {
        assert(state instanceof SegmentView || state instanceof BezierView)
        expect([...state.x0]).to.be.equal([...edge.x0])
        expect([...state.x1]).to.be.equal([...edge.x1])
        expect([...state.sx0]).to.be.equal([...edge.sx0])
        expect([...state.sy1]).to.be.equal([...edge.sy1])
        if (edge instanceof BezierView) {
          assert(state instanceof BezierView)
          expect([...state.cx0]).to.be.equal([...edge.cx0])
        }
      }
      for (const state of [node_view.selection_glyph, node_view.nonselection_glyph, node_view.muted_glyph]) {
        assert(state instanceof ScatterView)
        expect([...state.x]).to.be.equal([0, 10, 20, 30])
        expect([...state.y]).to.be.equal([0, 10, 20, 30])
      }
    })

    it(`serializes initialized ${glyph.type} edges`, async () => {
      const {test_document: doc} = await create_graph_document(glyph.clone())
      expect(() => doc.to_json(true)).to.not.throw(SerializationError)
    })
  }

  it("updates Bezier controls when replacing the edge table", async () => {
    const {test_graph: graph, test_graph_view: view} = await create_graph_document(Bezier.create())
    const {edges} = graph.data_source
    assert(edges instanceof ColumnDataSource)
    edges.data = {start: [4], end: [7], cx0: [2], cy0: [3], cx1: [4], cy1: [5]}
    await view.edge_view.ready

    const curve = view.edge_view.glyph
    assert(curve instanceof BezierView)
    expect([...curve.cx0]).to.be.equal([2])
    expect([...curve.cy1]).to.be.equal([5])
  })

  it("updates Bezier controls after an edge column patch", async () => {
    const {test_graph: graph, test_graph_view: view, test_document: doc} = await create_graph_document(Bezier.create())
    const {edges} = graph.data_source
    assert(edges instanceof ColumnDataSource)
    edges.data = {start: [4], end: [7], cx0: [2], cy0: [3], cx1: [4], cy1: [5]}
    await view.edge_view.ready

    const event = new ColumnsPatchedEvent(doc, edges, "data", {cx0: [[0, 9]]})
    doc.apply_json_patch(doc.create_json_patch([event]))
    await view.edge_view.ready

    const curve = view.edge_view.glyph
    assert(curve instanceof BezierView)
    expect([...curve.cx0]).to.be.equal([9])
  })

  it("should reject partial Bezier controls", () => {
    const layout = StaticLayoutProvider.create({graph_layout: new Map([[0, [0, 0]], [1, [1, 1]]])})
    const source = ColumnDataSource.create({data: {start: [0], end: [1], cx0: [0.3]}})
    expect(() => layout.get_edge_control_coordinates(source)).to.throw(Error)
  })
})

for (const edge of [MultiLine.create(), Segment.create(), Bezier.create()]) {
  describe(`Graph edge labels on ${edge.type}`, () => {
    it("keeps source-backed offsets normal to the edge as its geometry changes", async () => {
      const {test_graph: graph, test_layout_provider: layout, test_graph_view: graph_view} = await create_graph_document(edge)
      const source = graph.data_source.edges as ColumnDataSource
      source.data = {
        ...source.data, gap: [18, 24, 24, 24],
        cx0: [2.6, 2, 2, 2], cy0: [1.1, 1, 1, 1],
        cx1: [2.7, 2, 2, 2], cy1: [1.8, 1, 1, 1],
      }
      const labels = graph.add_edge_labels({value: "normal"}, {rows: [0], at: 0.4, orientation: "path"})
      await graph_view.ready
      using paint = restorable(sinon.stub(TextBox.prototype, "paint"))
      const render = () => {
        paint.resetHistory()
        graph_view.plot_view.export("png")
        return paint.thisValues[0] as TextBox
      }
      const check_gap = async (gap: number) => {
        labels.normal_offset = {value: 0}
        await graph_view.ready
        const base = render()
        labels.normal_offset = {field: "gap"}
        await graph_view.ready
        const shifted = render()
        const dx = shifted.position.sx - base.position.sx
        const dy = shifted.position.sy - base.position.sy
        expect(abs(hypot(dx, dy) - abs(gap)) < 0.01).to.be.true
        expect(abs(dx*cos(base.angle!) + dy*sin(base.angle!)) < 0.01).to.be.true
        labels.keep_upright = false
        await graph_view.ready
        const directed = render()
        expect(directed.position).to.be.equal(shifted.position)
        expect(abs(dx*sin(directed.angle!) - dy*cos(directed.angle!) - gap) < 0.01).to.be.true
        labels.orientation = "screen"
        await graph_view.ready
        expect(render().position).to.be.equal(shifted.position)
        labels.orientation = "path"
        labels.keep_upright = true
      }
      await check_gap(18)
      source.patch({gap: [[0, -26]], cy0: [[0, 2.5]]})
      layout.graph_layout = new Map([[4, [2.4, 1.8]], [5, [2.1, 1.1]], [6, [3, 1]], [7, [3, 2]]])
      await graph_view.ready
      await check_gap(-26)
    })

    it("follows layout, source and placement changes", async () => {
      const {test_graph: graph, test_layout_provider: layout, test_graph_view: graph_view} = await create_graph_document(edge)
      const source = graph.data_source.edges as ColumnDataSource
      source.data = {...source.data, weight: ["a", "b", "c", "d"]}
      const labels = graph.add_edge_labels("weight", {rows: [0], at: 0.25, y_offset: 6})
      await graph_view.ready
      using paint = restorable(sinon.stub(TextBox.prototype, "paint"))
      const render = () => {
        paint.resetHistory()
        graph_view.plot_view.export("png")
        return paint.thisValues as TextBox[]
      }
      const initial = render()[0]
      expect(initial.text).to.be.equal("a")
      source.patch({weight: [[0, "changed"]]})
      layout.graph_layout = new Map([[4, [2.1, 1.1]], [5, [2.4, 1.8]], [6, [3, 1]], [7, [3, 2]]])
      await graph_view.ready
      const updated = render()[0]
      expect(updated.text).to.be.equal("changed")
      expect(updated.position).to.not.be.equal(initial.position)
      expect(updated.angle).to.be.equal(0)
      labels.orientation = "path"
      await graph_view.ready
      const rotated = render()[0]
      expect(abs(rotated.angle!) > 0.1 && abs(rotated.angle!) <= PI/2).to.be.true
      layout.graph_layout = new Map([[4, [2.4, 1.8]], [5, [2.1, 1.1]], [6, [3, 1]], [7, [3, 2]]])
      await graph_view.ready
      const upright = render()[0].angle!
      expect(abs(upright) <= PI/2).to.be.true
      labels.keep_upright = false
      await graph_view.ready
      expect(abs(abs(render()[0].angle! - upright) - PI) < 0.01).to.be.true
      labels.keep_upright = true
      labels.at = "end"
      await graph_view.ready
      expect(render()[0].position).to.not.be.equal(updated.position)
      if (edge instanceof Bezier) {
        source.data = {
          ...source.data,
          cx0: [2.8, 2, 2, 2], cy0: [1.8, 1, 1, 1],
          cx1: [2.1, 2, 2, 2], cy1: [1.5, 1, 1, 1],
        }
        labels.at = "start"
        await graph_view.ready
        expect(abs(render()[0].angle!) < 0.01).to.be.true
        labels.at = "end"
        await graph_view.ready
        expect(abs(abs(render()[0].angle!) - PI/2) < 0.01).to.be.true
      }
      graph.edge_renderer.view = IndexedSubset.create({filter: IndexFilter.create({indices: [1]})})
      await graph_view.ready
      expect(render()).to.be.equal([])
    })
  })
}

describe("Graph edge labels", () => {
  it("retains labels in the canvas border when the graph paints unclipped", async () => {
    const graph = GraphRenderer.create({
      level: "annotation",
      data_source: GraphDataSource.create({
        nodes: ColumnDataSource.create({data: {index: [0, 1]}}),
        edges: ColumnDataSource.create({data: {start: [0], end: [1]}}),
      }),
      layout_provider: StaticLayoutProvider.create({graph_layout: new Map([[0, [-0.27, 0.5]], [1, [-0.23, 0.5]]])}),
    })
    graph.add_edge_labels({value: "border"}, {text_font_size: "10px"})
    const plot = fig([400, 200], {
      min_border: 80, x_axis_type: null, y_axis_type: null, renderers: [graph],
      x_range: Range1d.create({start: 0, end: 1}), y_range: Range1d.create({start: 0, end: 1}),
    })
    using paint = restorable(sinon.stub(TextBox.prototype, "paint"))
    const {view} = await display(plot)
    paint.resetHistory()
    view.export("png")
    const boxes = paint.thisValues as TextBox[]
    expect(boxes.map((box) => box.text)).to.be.equal(["border"])
    expect(boxes[0].position.sx < view.frame.bbox.left).to.be.true
    expect(boxes[0].position.sx > view.canvas.bbox.left).to.be.true
  })
})

describe("Graph node labels", () => {
  it("follows the node source, layout, and view", async () => {
    const {test_graph: graph, test_layout_provider: layout, test_graph_view: graph_view} = await create_graph_document()
    const source = graph.data_source.nodes as ColumnDataSource
    source.data = {...source.data, name: ["A", "B", "C", "D"]}
    const labels = graph.add_node_labels("name", {rows: [1], y_offset: 12})
    expect(graph.node_renderer.attachments).to.be.equal([labels])
    expect(graph.edge_renderer.attachments).to.be.equal([])
    await graph_view.ready
    using paint = restorable(sinon.stub(TextBox.prototype, "paint"))
    const render = () => {
      paint.resetHistory()
      graph_view.plot_view.export("png")
      return paint.thisValues as TextBox[]
    }
    const initial = render()[0]
    expect(initial.text).to.be.equal("B")
    source.patch({name: [[1, "moved"]]})
    layout.graph_layout = new Map([[4, [2, 1]], [5, [2.4, 1.8]], [6, [3, 1]], [7, [3, 2]]])
    await graph_view.ready
    const updated = render()[0]
    expect(updated.text).to.be.equal("moved")
    expect(updated.position).to.not.be.equal(initial.position)
    graph.node_renderer.view = IndexedSubset.create({filter: IndexFilter.create({indices: [0]})})
    await graph_view.ready
    expect(render()).to.be.equal([])
  })
})
