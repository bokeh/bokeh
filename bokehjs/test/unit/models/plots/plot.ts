import * as sinon from "sinon"

import {expect, expect_not_null} from "#framework/assertions"
import {display, fig, row} from "#framework/layouts"
import {spy_instance} from "#framework/util"

import {Document} from "@bokehjs/document"
import {assert} from "@bokehjs/core/util/assert"
import {RootAddedEvent, ModelChangedEvent} from "@bokehjs/document/events"
import {PlotView} from "@bokehjs/models/plots/plot_canvas"
import {Plot} from "@bokehjs/models/plots/plot"
import {XYPlot} from "@bokehjs/models/plots/xy_plot"
import {LinearAxis} from "@bokehjs/models/axes/linear_axis"
import {Grid} from "@bokehjs/models/grids/grid"
import {XYPlotView} from "@bokehjs/models/plots/xy_plot_canvas"
import {CartesianMapping} from "@bokehjs/models/coordinates/cartesian_mapping"
import {CustomJS} from "@bokehjs/models/callbacks/customjs"
import {poll} from "@bokehjs/core/util/defer"
import {LogScale} from "@bokehjs/models/scales/log_scale"
import {Serializer} from "@bokehjs/core/serialization"
import {Deserializer} from "@bokehjs/core/serialization/deserializer"
import {default_resolver} from "@bokehjs/base"
import {Range1d} from "@bokehjs/models/ranges/range1d"
import {DataRange1d} from "@bokehjs/models/ranges/data_range1d"
import {FactorRange} from "@bokehjs/models/ranges/factor_range"
import {CategoricalScale} from "@bokehjs/models/scales/categorical_scale"
import {Row} from "@bokehjs/models/layouts/row"
import {Label, LabelView} from "@bokehjs/models/annotations/label"
import {Div} from "@bokehjs/models/widgets/div"
import {Place} from "@bokehjs/core/enums"
import {GraphRenderer, GraphRendererView} from "@bokehjs/models/renderers/graph_renderer"
import {GlyphRenderer, GlyphRendererView} from "@bokehjs/models/renderers/glyph_renderer"
import type {GlyphRendererWithSource} from "@bokehjs/models/renderers/glyph_renderer"
import {ResetTool, PanTool, Toolbar} from "@bokehjs/models"
import {Rect, Scatter, MultiLine} from "@bokehjs/models/glyphs"
import {ColumnDataSource} from "@bokehjs/models/sources"
import {StaticLayoutProvider} from "@bokehjs/models/graphs"
import {BoxAnnotation} from "@bokehjs/models/annotations"
import {HTML} from "@bokehjs/models/dom/html"

async function new_plot_view(attrs: Partial<XYPlot.Attrs> = {}): Promise<XYPlotView> {
  const plot = XYPlot.create({
    x_range: Range1d.create({start: 0, end: 10}),
    y_range: Range1d.create({start: 0, end: 10}),
    ...attrs,
  })
  const {view} = await display(plot)
  return view
}

interface PlotWithTools {
  plot: Plot
  reset: ResetTool
  pan: PanTool
}

function new_plot_with_tools(): PlotWithTools {
  const reset = ResetTool.create()
  const pan = PanTool.create()
  const plot = XYPlot.create({toolbar: Toolbar.create({tools: [reset, pan]})})
  return {plot, reset, pan}
}

describe("Plot module", () => {
  it("collects only owned Cartesian guides in layout order", () => {
    const x0 = LinearAxis.create()
    const x1 = LinearAxis.create()
    const y = LinearAxis.create()
    const xgrid = Grid.create({dimension: 0})
    const ygrid = Grid.create({dimension: 1})
    const foreign = XYPlot.create({above: [LinearAxis.create()]})
    const plot = XYPlot.create({
      above: [x0], below: [x1], left: [y], center: [ygrid, xgrid],
      _js_property_callbacks: {"change:title": [CustomJS.create({args: {foreign}, code: ""})]},
    })

    expect([...plot.xaxes]).to.be.equal([x0, x1])
    expect([...plot.yaxes]).to.be.equal([y])
    expect([...plot.axes]).to.be.equal([x0, x1, y])
    expect(plot.xaxis).to.be.identical(x0)
    expect(plot.yaxis).to.be.identical(y)
    expect([...plot.xgrids]).to.be.equal([xgrid])
    expect([...plot.ygrids]).to.be.equal([ygrid])
    expect([...plot.grids]).to.be.equal([xgrid, ygrid])
  })

  it("updates a shared DataRange1d when a plot is removed and re-added", async () => {
    const x_range = DataRange1d.create({range_padding: 0})
    const left = fig([200, 200], {x_range})
    const right = fig([200, 200], {x_range})
    left.scatter([1, 2], [1, 2])
    right.scatter([10, 20], [1, 2])

    const layout = row([left, right])
    const {view} = await display(layout)
    expect(x_range.start).to.be.equal(1)
    expect(x_range.end).to.be.equal(20)

    layout.children = [left]
    await view.ready
    expect(x_range.start).to.be.equal(1)
    expect(x_range.end).to.be.equal(2)

    x_range.start = -5
    await view.ready
    expect(x_range.start).to.be.equal(-5)
    layout.children = [left, right]
    await view.ready
    await view.owner.get_one(right).ready
    expect(x_range.start).to.be.equal(-5)

    view.owner.get_one(left).reset()
    await view.ready
    expect(x_range.start).to.be.equal(1)
    expect(x_range.end).to.be.equal(20)

    layout.children = [left]
    await view.ready
    expect(x_range.start).to.be.equal(1)
    expect(x_range.end).to.be.equal(2)
  })

  describe("Plot", () => {
    it("should add single tool using add_tools method", () => {
      const plot = XYPlot.create()
      const reset = ResetTool.create()

      plot.add_tools(reset)

      const {tools} = plot.toolbar
      expect(tools.length).to.be.equal(1)
      expect(tools[0]).to.be.identical(reset)
    })

    it("should add tools by their registered aliases", () => {
      const plot = XYPlot.create()

      plot.add_tools("xpan", "reset")

      const {tools} = plot.toolbar
      expect(tools.length).to.be.equal(2)
      expect(tools[0]).to.be.instanceof(PanTool)
      expect((tools[0] as PanTool).dimensions).to.be.equal("width")
      expect(tools[1]).to.be.instanceof(ResetTool)
    })

    it("should remove a single tool using remove_tools method", () => {
      const {plot, reset, pan} = new_plot_with_tools()

      plot.remove_tools(pan)

      const {tools} = plot.toolbar
      expect(tools.length).to.be.equal(1)
      expect(tools[0]).to.be.identical(reset)
    })

    it("should remove all tools using remove_tools method", () => {
      const {plot, reset, pan} = new_plot_with_tools()

      plot.remove_tools(pan, reset)

      const {tools} = plot.toolbar
      expect(tools.length).to.be.equal(0)
    })
  })

  describe("XYPlotView", () => {
    it("should allow to resolve child renderers of its composite renderers", async () => {
      const graph = GraphRenderer.create({
        layout_provider: StaticLayoutProvider.create(),
        node_renderer: GlyphRenderer.create<GlyphRendererWithSource<Scatter, ColumnDataSource>>({
          data_source: ColumnDataSource.create({data: {start: [], end: []}}),
          glyph: Scatter.create(),
        }),
        edge_renderer: GlyphRenderer.create<GlyphRendererWithSource<MultiLine, ColumnDataSource>>({
          data_source: ColumnDataSource.create({data: {index: []}}),
          glyph: MultiLine.create(),
        }),
      })
      const glyph = GlyphRenderer.create({data_source: ColumnDataSource.create(), glyph: Rect.create()})
      const plot = XYPlot.create({renderers: [graph, glyph]})
      const {view: plot_view} = await display(plot)
      expect(plot_view.views.find_one(graph.node_renderer)).to.be.instanceof(GlyphRendererView)
      expect(plot_view.views.find_one(graph.edge_renderer)).to.be.instanceof(GlyphRendererView)
      expect(plot_view.views.find_one(graph)).to.be.instanceof(GraphRendererView)
      expect(plot_view.views.find_one(glyph)).to.be.instanceof(GlyphRendererView)
    })

    it("should refresh cached renderer views when renderers change", async () => {
      const renderer0 = Label.create({x: 0, y: 0, text: "first"})
      const view = await new_plot_view({renderers: [renderer0]})

      const cached0 = view.computed_renderer_views
      const renderer_view0 = view.renderer_views.get(renderer0)!
      expect(view.computed_renderer_views).to.be.identical(cached0)
      expect(cached0.some((renderer_view) => renderer_view.model == renderer0)).to.be.true

      const renderer1 = Label.create({x: 1, y: 1, text: "second"})
      view.model.renderers = [renderer1]
      await view.ready

      const cached1 = view.computed_renderer_views
      expect(cached1).to.not.be.identical(cached0)
      expect(cached1.some((renderer_view) => renderer_view.model == renderer0)).to.be.false
      expect(cached1.some((renderer_view) => renderer_view.model == renderer1)).to.be.true
      expect(renderer_view0.is_destroyed).to.be.true
    })

    it("should refresh cached composite renderer and element views", async () => {
      const renderer0 = GlyphRenderer.create({data_source: ColumnDataSource.create(), glyph: Rect.create()})
      const element0 = Div.create({text: "first"})
      const annotation = Label.create({
        x: 0,
        y: 0,
        text: "annotation",
        renderers: [renderer0],
        elements: [element0],
      })
      const plot_view = await new_plot_view({renderers: [annotation]})
      const annotation_view = plot_view.renderer_views.get(annotation)! as LabelView

      const renderer_cache0 = annotation_view.computed_renderer_views
      const element_cache0 = annotation_view.computed_element_views
      const [renderer_view0] = renderer_cache0
      const [element_view0] = element_cache0
      expect(annotation_view.computed_renderer_views).to.be.identical(renderer_cache0)
      expect(annotation_view.computed_element_views).to.be.identical(element_cache0)
      expect(renderer_cache0.map((view) => view.model)).to.be.equal([renderer0])
      expect(element_cache0.map((view) => view.model)).to.be.equal([element0])

      const renderer1 = GlyphRenderer.create({data_source: ColumnDataSource.create(), glyph: Rect.create()})
      const element1 = Div.create({text: "second"})
      annotation.renderers = [renderer1]
      annotation.elements = [element1]
      await plot_view.ready

      const renderer_cache1 = annotation_view.computed_renderer_views
      const element_cache1 = annotation_view.computed_element_views
      expect(renderer_cache1).to.not.be.identical(renderer_cache0)
      expect(element_cache1).to.not.be.identical(element_cache0)
      expect(renderer_cache1.map((view) => view.model)).to.be.equal([renderer1])
      expect(element_cache1.map((view) => view.model)).to.be.equal([element1])
      expect(renderer_view0.is_destroyed).to.be.true
      expect(element_view0.is_destroyed).to.be.true
    })

    it("should stop responding to visual viewport resizes after being removed", async () => {
      expect_not_null(visualViewport)
      const view = await new_plot_view()
      const spy_resize = sinon.spy(view.canvas, "resize")

      try {
        visualViewport.dispatchEvent(new Event("resize"))
        expect(spy_resize.callCount).to.be.equal(1)
      } finally {
        view.remove()
      }

      visualViewport.dispatchEvent(new Event("resize"))
      expect(spy_resize.callCount).to.be.equal(1)
    })

    it("should perform standard reset actions by default", async () => {
      const view = await new_plot_view()
      const spy_state = sinon.spy(view.state, "clear")
      const spy_range = sinon.spy(view, "reset_range")
      const spy_selection = sinon.spy(view, "reset_selection")
      using spy_event = spy_instance(view.model, "trigger_event")
      view.reset()
      expect(spy_state.called).to.be.true
      expect(spy_range.called).to.be.true
      expect(spy_selection.called).to.be.true
      expect(spy_event.called).to.be.true
    })

    it("should skip standard reset actions for event_only policy", async () => {
      const view = await new_plot_view({reset_policy: "event_only"})
      const spy_state = sinon.spy(view.state, "clear")
      const spy_range = sinon.spy(view, "reset_range")
      const spy_selection = sinon.spy(view, "reset_selection")
      using spy_event = spy_instance(view.model, "trigger_event")
      view.reset()
      expect(spy_state.called).to.be.false
      expect(spy_range.called).to.be.false
      expect(spy_selection.called).to.be.false
      expect(spy_event.called).to.be.true
    })

    it("layout should set element style correctly", async () => {
      const view = await new_plot_view({width: 425, height: 658})
      const {width, height} = getComputedStyle(view.el)
      expect(width).to.be.equal("425px")
      expect(height).to.be.equal("658px")
    })

    it("should set min_border_x to value of min_border if min_border_x is not specified", async () => {
      const view = await new_plot_view({min_border: 33.33})
      expect(view.layout.min_border.top).to.be.equal(33.33)
      expect(view.layout.min_border.bottom).to.be.equal(33.33)
      expect(view.layout.min_border.left).to.be.equal(33.33)
      expect(view.layout.min_border.right).to.be.equal(33.33)
    })

    it("should set min_border_x to value of specified, and others to value of min_border", async () => {
      const view = await new_plot_view({min_border: 33.33, min_border_left: 66.66})
      expect(view.layout.min_border.top).to.be.equal(33.33)
      expect(view.layout.min_border.bottom).to.be.equal(33.33)
      expect(view.layout.min_border.left).to.be.equal(66.66)
      expect(view.layout.min_border.right).to.be.equal(33.33)
    })

    it("should set min_border_x to value of specified, and others to default min_border", async () => {
      const view = await new_plot_view({min_border_left: 4})
      expect(view.layout.min_border.top).to.be.equal(5)
      expect(view.layout.min_border.bottom).to.be.equal(5)
      expect(view.layout.min_border.left).to.be.equal(4)
      expect(view.layout.min_border.right).to.be.equal(5)
    })

    it("should rebuild renderer views after add_layout", async () => {
      const view = await new_plot_view()
      for (const side of Place) {
        const label = Label.create({x: 0, y: 0, text: side})
        view.model.add_layout(label, side)
        // We need to do this for each side separately because otherwise
        // even if only e.g. `center.change` is connected, all other changes
        // will be taken into account by `build_renderer_views`.
        await view.ready
        expect(view.renderer_views.get(label)).to.be.instanceof(LabelView)
      }
    })

    it("should constrain current range when max_interval changes", async () => {
      const x_range = Range1d.create({start: 0, end: 10})
      const view = await new_plot_view({x_range})

      x_range.max_interval = 4
      await view.ready

      expect(x_range.start).to.be.equal(3)
      expect(x_range.end).to.be.equal(7)
    })

    it("should constrain DataRange1d when max_interval changes after initial render", async () => {
      const y_range = DataRange1d.create()
      const source = ColumnDataSource.create({data: {x: [0, 1, 2, 3], y: [0, 1, 4, 9]}})
      const glyph = Scatter.create({x: {field: "x"}, y: {field: "y"}})
      const renderer = GlyphRenderer.create({data_source: source, glyph})
      const view = await new_plot_view({y_range, renderers: [renderer]})

      expect(y_range.end - y_range.start).to.be.above(1)

      y_range.max_interval = 1e-12
      await view.ready

      expect(y_range.end - y_range.start).to.be.similar(1e-12, 1e-15)
    })

    it("should constrain current range when min_interval changes", async () => {
      const y_range = Range1d.create({start: 0, end: 2})
      const view = await new_plot_view({y_range})

      y_range.min_interval = 6
      await view.ready

      expect(y_range.start).to.be.equal(-2)
      expect(y_range.end).to.be.equal(4)
    })

    it("should keep current range within bounds when min_interval changes", async () => {
      const x_range = Range1d.create({start: 8, end: 10, bounds: [0, 10]})
      const view = await new_plot_view({x_range})

      x_range.min_interval = 6
      await view.ready

      expect(x_range.start).to.be.equal(4)
      expect(x_range.end).to.be.equal(10)
    })

    it("should prioritize bounds over an incompatible min_interval", async () => {
      const x_range = Range1d.create({start: 8, end: 10, bounds: [0, 10]})
      const view = await new_plot_view({x_range})

      x_range.min_interval = 12
      await view.ready

      expect(x_range.start).to.be.equal(0)
      expect(x_range.end).to.be.equal(10)
    })

    describe("XYPlotView.pause()", () => {

      it("should start unpaused", async () => {
        const view = await new_plot_view()
        expect(view.is_paused).to.be.false
      })

      it("should toggle on/off in pairs", async () => {
        const view = await new_plot_view()
        expect(view.is_paused).to.be.false
        view.pause()
        expect(view.is_paused).to.be.true
        view.unpause()
        expect(view.is_paused).to.be.false
      })

      it("should toggle off only on last unpause with nested pairs", async () => {
        const view = await new_plot_view()
        expect(view.is_paused).to.be.false
        view.pause()
        expect(view.is_paused).to.be.true
        view.pause()
        expect(view.is_paused).to.be.true
        view.unpause()
        expect(view.is_paused).to.be.true
        view.unpause()
        expect(view.is_paused).to.be.false
      })
    })

    it("should configure data ranges", async () => {
      const x_range = DataRange1d.create()
      const y_range = DataRange1d.create()

      const p0 = XYPlot.create({x_range, y_range})
      const p1 = XYPlot.create({x_range, y_range})
      const row = Row.create({children: [p0, p1]})

      const {view} = await display(row, null)

      const pv0 = view.owner.get_one(p0)
      const pv1 = view.owner.get_one(p1)

      expect(x_range.linked_plots.has(pv0)).to.be.true
      expect(y_range.linked_plots.has(pv0)).to.be.true
      expect(x_range.linked_plots.has(pv1)).to.be.true
      expect(y_range.linked_plots.has(pv1)).to.be.true

      row.children = [p1]
      await view.ready

      expect(x_range.linked_plots.has(pv0)).to.be.false
      expect(y_range.linked_plots.has(pv0)).to.be.false
      expect(x_range.linked_plots.has(pv1)).to.be.true
      expect(y_range.linked_plots.has(pv1)).to.be.true

      row.children = []
      await view.ready

      expect(x_range.linked_plots.has(pv0)).to.be.false
      expect(y_range.linked_plots.has(pv0)).to.be.false
      expect(x_range.linked_plots.has(pv1)).to.be.false
      expect(y_range.linked_plots.has(pv1)).to.be.false
    })
  })
})

describe("XYPlot coordinate mapping", () => {
  it("requires a fresh, range-free mapping and freezes it at construction", () => {
    const mapping = CartesianMapping.create()
    const p = XYPlot.create({coordinate_system: mapping})
    const q = XYPlot.create()
    expect(p.coordinate_system).to.be.identical(mapping)
    expect(q.coordinate_system).to.not.be.identical(XYPlot.create().coordinate_system)
    expect("x_range" in Plot.prototype._props).to.be.false
    expect("x_source" in mapping.properties).to.be.false
    expect(() => p.coordinate_system = CartesianMapping.create()).to.throw(Error, /initialization/)
    p.setv({coordinate_system: mapping})
    expect(p.coordinate_system).to.be.identical(mapping)
    expect(() => p.setv({coordinate_system: null} as any)).to.throw(Error, /initialization/)
    expect(() => XYPlot.create({coordinate_system: null} as any)).to.throw(Error)
  })

  it("preserves default mapping identity when a JS-created plot is patched into a document", () => {
    const source = new Document()
    const target = new Document()
    const p = XYPlot.create()
    source.add_root(p)
    const patch = source.create_json_patch([new RootAddedEvent(source, p)])
    target.apply_json_patch(patch)
    const restored = target.get_model_by_id(p.id) as XYPlot
    expect(restored.coordinate_system.id).to.be.equal(p.coordinate_system.id)
    expect(target.get_model_by_id(p.coordinate_system.id)).to.be.identical(restored.coordinate_system)
    const replacement = CartesianMapping.create()
    expect(() => target.apply_json_patch(source.create_json_patch([
      new ModelChangedEvent(source, p, "coordinate_system", replacement),
    ]))).to.throw(Error, /initialization/)
    expect(restored.coordinate_system.id).to.be.equal(p.coordinate_system.id)
  })

  it("pairs shared and Cartesian model/view contracts", async () => {
    const p = XYPlot.create()
    const {view} = await display(p)
    expect(view).to.be.instanceof(PlotView)
    expect(view).to.be.instanceof(XYPlotView)
    expect(view.model).to.be.identical(p)
  })

  it("rebinds renderer transforms to replacement ranges and scales", async () => {
    const p = XYPlot.create({
      x_range: Range1d.create({start: 0, end: 10}),
      y_range: Range1d.create({start: 0, end: 10}),
    })
    const renderer = p.add_glyph(Scatter.create({x: {field: "x"}, y: {field: "y"}}),
      ColumnDataSource.create({data: {x: [2], y: [3]}}))
    const {view} = await display(p)
    const rv = view.renderer_views.get(renderer)!
    const before = rv.coordinates
    const changes: Range1d[] = []
    p.on_change(p.properties.x_range, () => changes.push(p.x_range as Range1d))
    const replacement = Range1d.create({start: 1, end: 100})
    p.x_range = replacement
    p.x_scale = LogScale.create()
    const after = rv.coordinates
    expect(after).to.not.be.identical(before)
    expect(after.x_source).to.be.identical(replacement)
    expect(after.y_source).to.be.identical(p.y_range)
    expect(after.x_scale).to.be.instanceof(LogScale)
    expect(p.x_scale.properties.source_range.is_unset).to.be.true
    expect(changes).to.be.equal([replacement])
    const [sx] = after.map_to_screen([10], [3])
    expect(sx[0]).to.be.similar(view.frame.bbox.hcenter, 0.01)
    replacement.end = 1000
    const [updated] = after.map_to_screen([10], [3])
    expect(updated[0]).to.be.similar(view.frame.bbox.left + view.frame.bbox.width/3, 0.01)
  })

  it("runs property callbacks and links for range replacement", async () => {
    const target = XYPlot.create()
    const link = CustomJS.create({args: {target}, code: "target.x_range = cb_obj.x_range"})
    const source = XYPlot.create({_js_property_callbacks: {"change:x_range": [link]}})
    const range = Range1d.create({start: 2, end: 8})
    source.x_range = range
    await poll(() => target.x_range == range, 10, 1000)
    expect(target.x_range).to.be.identical(range)
  })

  it("repaints when a replacement range changes and disconnects the previous range", async () => {
    const original = Range1d.create({start: 0, end: 10})
    const p = XYPlot.create({x_range: original})
    const {view} = await display(p)
    const repaint = sinon.spy(view, "request_repaint")
    try {
      const replacement = Range1d.create({start: 0, end: 20})
      p.x_range = replacement
      repaint.resetHistory()
      replacement.end = 30
      expect(repaint.called).to.be.true
      repaint.resetHistory()
      original.end = 40
      expect(repaint.called).to.be.false
    } finally {
      repaint.restore()
    }
  })

  it("retains listeners for a range still shared by another dimension", async () => {
    const shared = Range1d.create({start: 0, end: 10})
    const p = XYPlot.create({x_range: shared, y_range: shared})
    const {view} = await display(p)
    const repaint = sinon.spy(view, "request_repaint")
    try {
      p.x_range = Range1d.create({start: 0, end: 20})
      repaint.resetHistory()
      shared.end = 30
      expect(repaint.called).to.be.true
      p.y_range = Range1d.create({start: 0, end: 40})
      repaint.resetHistory()
      shared.end = 50
      expect(repaint.called).to.be.false
    } finally {
      repaint.restore()
    }
  })

  it("routes interval constraints through each owned dimension", async () => {
    const y_range = Range1d.create({start: 0, end: 10})
    const plot = XYPlot.create({y_range})
    const {view} = await display(plot)
    const update = sinon.spy(view, "update_range")
    try {
      y_range.max_interval = 4
      expect(update.called).to.be.true
      const {xrs, yrs} = update.lastCall.args[0]
      expect(xrs.has(y_range)).to.be.false
      expect(yrs.has(y_range)).to.be.true
    } finally {
      update.restore()
    }
  })

  it("routes shared-range interval constraints through both dimensions", async () => {
    const shared = Range1d.create({start: 0, end: 10})
    const plot = XYPlot.create({x_range: shared, y_range: shared})
    const {view} = await display(plot)
    const update = sinon.spy(view, "update_range")
    try {
      shared.max_interval = 4
      expect(update.called).to.be.true
      const {xrs, yrs} = update.lastCall.args[0]
      expect(xrs.has(shared)).to.be.true
      expect(yrs.has(shared)).to.be.true
    } finally {
      update.restore()
    }
  })

  it("observes interval constraints on replacement named ranges", async () => {
    const original = Range1d.create({start: 0, end: 10})
    const p = XYPlot.create({extra_x_ranges: {other: original}})
    const {view} = await display(p)
    const repaint = sinon.spy(view, "request_repaint")
    try {
      const replacement = Range1d.create({start: 0, end: 20})
      p.extra_x_ranges = {other: replacement}
      repaint.resetHistory()
      replacement.end = 30
      expect(repaint.called).to.be.true
      replacement.min_interval = 40
      expect(replacement.span).to.be.equal(40)
      replacement.min_interval = null
      replacement.max_interval = 25
      expect(replacement.span).to.be.equal(25)
      repaint.resetHistory()
      original.end = 50
      expect(repaint.called).to.be.false
    } finally {
      repaint.restore()
    }
  })

  it("starts a new range history when a range is replaced", async () => {
    const original = Range1d.create({start: 0, end: 10})
    const p = XYPlot.create({x_range: original, y_range: Range1d.create({start: 0, end: 10})})
    const {view} = await display(p)
    const pan = {xrs: new Map([[original, {start: 2, end: 8}]]), yrs: new Map()}
    view.state.push("pan", {range: pan})
    view.update_range(pan)
    const replacement = Range1d.create({start: 100, end: 110})
    view.pause()
    p.x_range = replacement
    expect(view.state.can_undo).to.be.false
    expect(view.state.undo()).to.be.null
    expect(original.start).to.be.equal(2)
    expect(original.end).to.be.equal(8)
    const next = {xrs: new Map([[replacement, {start: 102, end: 108}]]), yrs: new Map()}
    view.state.push("pan", {range: next})
    view.update_range(next)
    view.state.undo()
    expect(replacement.start).to.be.equal(100)
    expect(replacement.end).to.be.equal(110)
    view.unpause()
    await view.ready
  })

  it("captures shared finite autorange bounds after the replacement settles", async () => {
    const shared = DataRange1d.create()
    const p = XYPlot.create({x_range: shared, y_range: Range1d.create({start: 0, end: 10})})
    p.add_glyph(Scatter.create({x: {field: "x"}, y: {field: "y"}}),
      ColumnDataSource.create({data: {x: [2, 8], y: [3, 7]}}))
    const q = XYPlot.create({x_range: Range1d.create({start: 0, end: 10}), y_range: Range1d.create({start: 0, end: 10})})
    q.add_glyph(Scatter.create({x: {field: "x"}, y: {field: "y"}}),
      ColumnDataSource.create({data: {x: [100, 200], y: [3, 7]}}))
    const {view: row_view} = await display(Row.create({children: [p, q]}))
    const view = row_view.owner.get_one(q)
    const before = {start: shared.start, end: shared.end}
    q.x_range = shared
    await view.ready
    const initial = {start: shared.start, end: shared.end}
    expect(initial.end).to.be.above(before.end)
    const pan = {xrs: new Map([[shared, {start: 110, end: 190}]]), yrs: new Map()}
    view.state.push("pan", {range: pan})
    view.update_range(pan)
    view.state.undo()
    expect({start: shared.start, end: shared.end}).to.be.equal(initial)
  })

  it("selects named ranges from the plot and rebinds after dictionary replacement", async () => {
    const first = Range1d.create({start: 0, end: 10})
    const p = XYPlot.create({extra_x_ranges: {other: first}})
    const renderer = p.add_glyph(Scatter.create(), ColumnDataSource.create(), {x_range_name: "other"})
    const {view} = await display(p)
    const rv = view.renderer_views.get(renderer)!
    expect(rv.coordinates.x_source).to.be.identical(first)
    const next = Range1d.create({start: 20, end: 30})
    p.extra_x_ranges = {other: next}
    expect(rv.coordinates.x_source).to.be.identical(next)
    expect(view.frame.ranges.has(first)).to.be.false
    expect(view.frame.ranges.has(next)).to.be.true
  })

  it("autoranges a replacement data range", async () => {
    const p = XYPlot.create({
      x_range: Range1d.create({start: 0, end: 10}),
      y_range: Range1d.create({start: 0, end: 10}),
    })
    p.add_glyph(Scatter.create({x: {field: "x"}, y: {field: "y"}}),
      ColumnDataSource.create({data: {x: [2, 8], y: [3, 7]}}))
    const {view} = await display(p)
    const replacement = DataRange1d.create()
    p.x_range = replacement
    await view.ready
    expect(isFinite(replacement.start)).to.be.true
    expect(isFinite(replacement.end)).to.be.true
    expect(replacement.start).to.be.below(2)
    expect(replacement.end).to.be.above(8)
  })

  it("recomputes categorical coordinates after range replacement and factor changes", async () => {
    const p = XYPlot.create({
      x_range: FactorRange.create({factors: ["a", "b"]}),
      x_scale: CategoricalScale.create(),
      y_range: Range1d.create({start: 0, end: 10}),
    })
    const renderer = p.add_glyph(Scatter.create({x: {field: "x"}, y: {field: "y"}}),
      ColumnDataSource.create({data: {x: ["a"], y: [3]}}))
    const {view} = await display(p)
    const rv = view.renderer_views.get(renderer)! as GlyphRendererView
    expect(rv.glyph.index.bbox.x0).to.be.equal(0.5)
    const replacement = FactorRange.create({factors: ["b", "a"]})
    p.x_range = replacement
    await view.ready
    expect(rv.glyph.index.bbox.x0).to.be.equal(1.5)
    replacement.factors = ["a", "b"]
    await view.ready
    expect(rv.glyph.index.bbox.x0).to.be.equal(0.5)
  })

  it("round trips construction-fixed mappings and shared ranges", () => {
    const x_range = Range1d.create({start: 1, end: 10})
    const p = XYPlot.create({x_range, coordinate_system: CartesianMapping.create()})
    const q = XYPlot.create({x_range})
    const serializer = new Serializer()
    const rep = serializer.encode([p, q])
    const deserializer = new Deserializer(default_resolver)
    const [cp, cq] = deserializer.decode(rep) as XYPlot[]
    expect(cp).to.be.instanceof(XYPlot)
    expect(cp.coordinate_system).to.be.instanceof(CartesianMapping)
    expect(cp.coordinate_system).to.not.be.identical(cq.coordinate_system)
    expect(cp.x_range).to.be.identical(cq.x_range)
    expect(() => cp.coordinate_system = CartesianMapping.create()).to.throw(Error, /initialization/)
  })
})

describe("Plot.no_data_message (issue #9473)", () => {
  // Text that is rendered in the plot's DOM, including shadow trees, but not stylesheets.
  function rendered_text(node: Node): string {
    if (node instanceof Text) {
      return node.data
    }
    if (node instanceof HTMLStyleElement) {
      return ""
    }
    const shadow = node instanceof Element ? node.shadowRoot : null
    const children = [...shadow?.childNodes ?? [], ...node.childNodes]
    return children.map((child) => rendered_text(child)).join("")
  }

  it("shows the message when all data renderers are empty", async () => {
    const p = fig([200, 200], {no_data_message: "Nothing to show"})
    p.scatter([], [])
    const {view} = await display(p)
    expect(rendered_text(view.el)).to.be.equal("Nothing to show")
  })

  it("shows the message when the plot has no renderers", async () => {
    const p = fig([200, 200], {no_data_message: "Nothing to show"})
    const {view} = await display(p)
    expect(rendered_text(view.el)).to.be.equal("Nothing to show")
  })

  it("shows the message when the ranges are explicit", async () => {
    const p = fig([200, 200], {no_data_message: "Nothing to show", x_range: [0, 10], y_range: [0, 10]})
    p.line([], [])
    const {view} = await display(p)
    expect(rendered_text(view.el)).to.be.equal("Nothing to show")
  })

  it("shows the message when all data is NaN", async () => {
    const p = fig([200, 200], {no_data_message: "Nothing to show"})
    p.scatter([NaN, NaN], [NaN, NaN])
    const {view} = await display(p)
    expect(rendered_text(view.el)).to.be.equal("Nothing to show")
  })

  it("doesn't treat annotations as data", async () => {
    const p = fig([200, 200], {no_data_message: "Nothing to show"})
    p.add_layout(BoxAnnotation.create({left: 1, right: 2, top: 2, bottom: 1}))
    p.scatter([], [])
    const {view} = await display(p)
    expect(rendered_text(view.el)).to.be.equal("Nothing to show")
  })

  it("doesn't show the message when there is data", async () => {
    const p = fig([200, 200], {no_data_message: "Nothing to show"})
    p.scatter([], [])
    p.scatter([1, 2], [3, 4])
    const {view} = await display(p)
    expect(rendered_text(view.el)).to.be.equal("")
  })

  it("doesn't show anything by default", async () => {
    const p = fig([200, 200])
    p.scatter([], [])
    const {view} = await display(p)
    expect(p.no_data_message).to.be.null
    expect(rendered_text(view.el)).to.be.equal("")
  })

  it("hides the message when data arrives and shows it when data is removed", async () => {
    const p = fig([200, 200], {no_data_message: "Nothing to show"})
    const {data_source: source} = p.scatter([], [])
    const {view} = await display(p)
    expect(rendered_text(view.el)).to.be.equal("Nothing to show")

    source.data = {x: [1, 2], y: [3, 4]}
    await view.ready
    expect(rendered_text(view.el)).to.be.equal("")

    source.data = {x: [], y: []}
    await view.ready
    expect(rendered_text(view.el)).to.be.equal("Nothing to show")
  })

  it("updates the message when no_data_message changes", async () => {
    const p = fig([200, 200])
    p.scatter([], [])
    const {view} = await display(p)
    expect(rendered_text(view.el)).to.be.equal("")

    p.no_data_message = "Nothing to show"
    await view.ready
    expect(rendered_text(view.el)).to.be.equal("Nothing to show")

    p.no_data_message = "Still nothing"
    await view.ready
    expect(rendered_text(view.el)).to.be.equal("Still nothing")

    p.no_data_message = null
    await view.ready
    expect(rendered_text(view.el)).to.be.equal("")
  })

  it("supports HTML messages", async () => {
    const message = HTML.create({html: "<b>Nothing</b> to show"})
    const p = fig([200, 200], {no_data_message: message})
    p.scatter([], [])
    const {view} = await display(p)
    expect(rendered_text(view.el)).to.be.equal("Nothing to show")
    expect(view.owner.get_one(message).el.isConnected).to.be.true
  })

  it("doesn't take pointer events from the plot", async () => {
    // a pan or a wheel zoom that starts on the message has to reach the canvas
    const message = HTML.create({html: "<b>Nothing</b> to show"})
    const p = fig([200, 200], {no_data_message: message})
    p.scatter([], [])
    const {view} = await display(p)
    const message_el = view.owner.get_one(message).el
    const root = message_el.getRootNode()
    assert(root instanceof ShadowRoot)
    expect(getComputedStyle(root.host).pointerEvents).to.be.equal("none")
    expect(getComputedStyle(message_el).pointerEvents).to.be.equal("none")
  })
})
