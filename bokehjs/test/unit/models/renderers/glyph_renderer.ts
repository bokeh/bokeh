import {assert} from "@bokehjs/core/util/assert"
import {PathPlacement} from "@bokehjs/models/graphics/path_placement"
import {ScatterMarking} from "@bokehjs/models/graphics/scatter_marking"
import * as sinon from "sinon"

import {expect} from "#framework/assertions"
import {display} from "#framework/layouts"
import {restorable} from "#framework/util"
import {PlotActions, xy} from "#framework/interactive"

import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import type {GlyphRendererWithSource} from "@bokehjs/models/renderers/glyph_renderer"
import {GlyphRenderer, GlyphRendererView} from "@bokehjs/models/renderers/glyph_renderer"
import {Arc, Circle, MultiLine, Rect, Scatter, Segment} from "@bokehjs/models/glyphs"
import {NormalHead, OpenHead} from "@bokehjs/models/annotations/arrow_head"
import {build_view} from "@bokehjs/core/build_views"
import {PolarPlot, XYPlot} from "@bokehjs/models/plots"
import {FactorRange, Range1d} from "@bokehjs/models/ranges"
import {CategoricalScale} from "@bokehjs/models/scales"
import {IndexFilter} from "@bokehjs/models/filters/index_filter"
import type {ScatterView} from "@bokehjs/models/glyphs/scatter"
import {CustomJSTransform} from "@bokehjs/models/transforms/customjs_transform"
import {Text, TextView} from "@bokehjs/models/glyphs/text"
import {defer, delay} from "@bokehjs/core/util/defer"
import * as p from "@bokehjs/core/properties"
import type {TextBox} from "@bokehjs/core/graphics"
import {logger} from "@bokehjs/core/logging"
import {figure, show} from "@bokehjs/api/plotting"
import {IndexedSubset} from "@bokehjs/models/sources/indexed_subset"
import {XYPlotView} from "@bokehjs/models/plots/xy_plot_canvas"
import {Indices} from "@bokehjs/core/types"
import type {GlyphView} from "@bokehjs/models/glyphs/glyph"
import {GlyphAttachment, GlyphAttachmentView} from "@bokehjs/models/renderers/glyph_attachment"
import {Serializer} from "@bokehjs/core/serialization/serializer"
import {Deserializer} from "@bokehjs/core/serialization/deserializer"
import {ModelResolver} from "@bokehjs/core/resolvers"
import {default_resolver} from "@bokehjs/base"

const {round} = Math

function mkrenderer(glyph: Scatter): GlyphRendererWithSource<Scatter, ColumnDataSource> {
  const data_source = ColumnDataSource.create({
    data: {
      x: [10, 20, 30, 40],
      y: [1, 2, 3, 4],
      color: ["red", "green", "red", "green"],
      label: ["foo", "bar", "foo", "bar"],
    },
  })
  return GlyphRenderer.create<GlyphRendererWithSource<Scatter, ColumnDataSource>>({glyph, data_source})
}

describe("GlyphRenderer", () => {
  it("shares the InitOnly class with plots and keeps each reference kind", () => {
    const renderer = mkrenderer(Scatter.create())
    const {data_source} = renderer.properties
    expect(data_source.constructor).to.be.identical(p.InitOnly)
    for (const plot of [XYPlot.create(), PolarPlot.create()]) {
      const {coordinate_system} = plot.properties
      expect(coordinate_system.constructor).to.be.identical(p.InitOnly)
      expect(data_source.valid(plot.coordinate_system)).to.be.false
      expect(coordinate_system.valid(renderer.data_source)).to.be.false
    }
  })

  it("keeps the same data source after construction", () => {
    const source = ColumnDataSource.create()
    const renderer = GlyphRenderer.create({glyph: Scatter.create(), data_source: source})
    expect(() => {
      // @ts-expect-error A renderer's data source is set during construction.
      renderer.data_source = ColumnDataSource.create()
    }).to.throw(Error, /initialization/)
    expect(renderer.data_source).to.be.identical(source)
  })

  it("restores a read-only data source from serialization", () => {
    const renderer = GlyphRenderer.create({glyph: Scatter.create(), data_source: ColumnDataSource.create()})
    const encoded = new Serializer().encode(renderer)
    const resolver = new ModelResolver(default_resolver, [GlyphRenderer, Scatter, ColumnDataSource])
    const decoded = new Deserializer(resolver).decode(encoded)
    assert(decoded instanceof GlyphRenderer)
    expect(decoded.data_source).to.be.instanceof(ColumnDataSource)
  })

  it("omits an unset data source during serialization", () => {
    const renderer = GlyphRenderer.create({glyph: Segment.create()})
    for (const include_defaults of [false, true]) {
      const encoded = new Serializer({include_defaults}).encode(renderer)
      expect(Object.hasOwn(encoded, "data_source")).to.be.false
      expect(Object.hasOwn(encoded, "glyph")).to.be.true
    }
  })

  it("requires a data source during deserialization", () => {
    const resolver = new ModelResolver(default_resolver, [GlyphRenderer, Scatter])
    const encoded = {$type: "GlyphRenderer", $id: "renderer", glyph: {$type: "Scatter", $id: "glyph"}}
    expect(() => new Deserializer(resolver).decode(encoded)).to.throw(Error, /data_source.*unset/)
  })

  it("should add named and fractional arrowheads with distinct positions", () => {
    const renderer = GlyphRenderer.create({glyph: Segment.create()})
    const head = NormalHead.create({size: 12})
    const start = renderer.add_arrowheads({at: "start", head})
    const middle = renderer.add_arrowheads({at: "middle"})
    const end: PathPlacement = renderer.add_arrowheads()
    const fractional = renderer.add_arrowheads({at: 1, head})
    const repeated = renderer.add_arrowheads({at: [0.25, 0.75]})
    assert(end instanceof PathPlacement)
    assert(fractional instanceof PathPlacement)
    assert(end.marking instanceof OpenHead)
    expect(end.marking.inherit_visuals).to.be.equal(["line_color", "line_alpha", "line_width"])
    expect(start.positions).to.be.equal({value: "start"})
    expect(start.marking).to.be.equal(head)
    expect(middle.positions).to.be.equal({value: "middle"})
    expect(end.positions).to.be.equal({value: "end"})
    expect(fractional.positions).to.be.equal({value: [1]})
    expect(repeated.positions).to.be.equal({value: [0.25, 0.75]})
    expect(renderer.glyph.path_markings).to.be.equal([start, middle, end, fractional, repeated])
  })

  it("should reject arrowheads and path markings on unsupported glyphs", () => {
    const scatter = GlyphRenderer.create({glyph: Scatter.create()})
    const step = figure().step()
    expect(() => {
      // @ts-expect-error Scatter does not support arrowheads.
      scatter.add_arrowheads({at: "start"})
    }).to.throw(Error, "add_path_marking() does not support Scatter")
    expect(() => {
      // @ts-expect-error Step does not support path markings.
      step.add_path_marking(NormalHead.create(), {at: 0.5})
    }).to.throw(Error, "does not support Step")
    expect("path_markings" in scatter.glyph.properties).to.be.false
    expect("path_markings" in step.glyph.properties).to.be.false
  })

  it("should reject inset away from named endpoints", () => {
    const renderer = figure().segment()
    for (const at of ["middle", 0.5, [0.5], {field: "positions"}] as const) {
      expect(() => {
        // @ts-expect-error Inset requires a named endpoint.
        renderer.add_path_marking(NormalHead.create(), {at, inset: 0})
      }).to.throw(Error, "inset requires at='start' or at='end'")
    }
    expect(renderer.glyph.path_markings).to.be.equal([])
  })

  it("should reject invalid arrowhead fractions without attaching path_markings", () => {
    const renderer = GlyphRenderer.create({glyph: Segment.create()})
    for (const at of [-0.1, 1.1, NaN, Infinity, [0.5, -0.1]]) {
      expect(() => renderer.add_arrowheads({at})).to.throw(Error)
      expect(renderer.glyph.path_markings).to.be.equal([])
    }
  })

  it("should attach named, fractional, and field-backed markers", () => {
    const renderer = figure().line()
    const marker = ScatterMarking.create()
    const named = renderer.add_path_marking(marker, {at: "end"})
    const fractional = renderer.add_path_marking(marker, {at: 1})
    const field = renderer.add_path_marking(marker, {at: {field: "positions"}})
    expect(renderer.glyph.path_markings).to.be.equal([named, fractional, field])
  })

  it("should attach both named and fractional Arc path markings", () => {
    const renderer = GlyphRenderer.create({glyph: Arc.create()})
    const path_marking = renderer.add_path_marking(NormalHead.create(), {at: "middle"})
    const fractional = renderer.add_path_marking(NormalHead.create(), {at: [0.5]})
    expect(renderer.glyph.path_markings).to.be.equal([path_marking, fractional])
  })

  it("should reject unsupported path markings without partially changing glyphs", () => {
    const glyph = Segment.create()
    const selection_glyph = Rect.create()
    const renderer = GlyphRenderer.create({glyph, selection_glyph})
    const selected: Rect | "auto" | null = renderer.selection_glyph
    expect(selected).to.be.identical(selection_glyph)
    expect(() => renderer.add_path_marking(NormalHead.create(), {at: [0.25]})).to.throw(Error)
    expect(glyph.path_markings).to.be.equal([])
    // @ts-expect-error Rect has no path markings property.
    expect(selection_glyph.path_markings).to.be.undefined
  })

  it("should preserve renderer subclasses created with a glyph", () => {
    class SegmentRenderer extends GlyphRenderer<Segment> {
      readonly custom = true
    }
    const glyph = Segment.create()
    const renderer = SegmentRenderer.create({glyph})
    expect(renderer.custom).to.be.true
    expect(renderer.glyph).to.be.identical(glyph)
  })

  it("should reject invalid fractions before attaching path_markings", () => {
    const renderer = GlyphRenderer.create({glyph: Segment.create()})
    for (const placement of [-0.1, 1.1, NaN, Infinity]) {
      expect(() => renderer.add_path_marking(NormalHead.create(), {at: [placement]})).to.throw(Error)
      expect(renderer.glyph.path_markings).to.be.equal([])
    }
  })

  it("should add vectorized path markings with state-specific markings", () => {
    const glyph = MultiLine.create()
    const selection_glyph = MultiLine.create()
    const nonselection_glyph = MultiLine.create()
    const renderer = GlyphRenderer.create({
      data_source: ColumnDataSource.create({data: {inset: [12]}}),
      glyph,
      selection_glyph,
      nonselection_glyph,
    })
    const marking = NormalHead.create({fill_color: "gray"})
    const selection_marking = NormalHead.create({fill_color: "orange"})

    const path_marking = renderer.add_path_marking(marking, {
      at: "end",
      inset: {field: "inset"},
      selection_marking,
      nonselection_marking: null,
    })

    expect(glyph.path_markings).to.be.equal([path_marking])
    expect(path_marking.inset).to.be.equal({field: "inset"})
    expect(selection_glyph.path_markings.length).to.be.equal(1)
    assert(selection_glyph.path_markings[0] instanceof PathPlacement)
    expect(selection_glyph.path_markings[0].marking).to.be.equal(selection_marking)
    expect(selection_glyph.path_markings[0].inset).to.be.equal({field: "inset"})
    expect(nonselection_glyph.path_markings).to.be.equal([])
  })
})

describe("GlyphRendererView", () => {
  it("paints attachments around the glyph and gives them their own subset rows", async () => {
    const calls: [string, ...number[]][] = []
    class TestAttachmentView extends GlyphAttachmentView {
      override paint_candidates(_glyph: GlyphView, masked: Indices): Indices {
        return Indices.all_set(masked.size)
      }

      override prepare_attachment(_glyph: GlyphView, indices: Int32Array) {
        calls.push(["prepare", ...indices])
        return {
          clip: () => calls.push(["clip"]),
          paint_before: () => calls.push(["underlay"]),
          paint: () => calls.push(["overlay"]),
        }
      }
    }
    class TestAttachment extends GlyphAttachment {
      override default_view = TestAttachmentView
    }
    const renderer = GlyphRenderer.create({
      glyph: Scatter.create(),
      data_source: ColumnDataSource.create({data: {x: [0, 0, 10], y: [0, 0, 0]}}),
      view: IndexedSubset.create({filter: IndexFilter.create({indices: [1, 2]})}),
      attachments: [TestAttachment.create()],
    })
    const {view} = await display(XYPlot.create({
      renderers: [renderer],
      x_range: Range1d.create({start: -1, end: 1}),
      y_range: Range1d.create({start: -1, end: 1}),
    }))
    const renderer_view = view.owner.get_one(renderer)
    using paint = restorable(sinon.stub(renderer_view.glyph, "paint").callsFake((_ctx, indices) => {
      calls.push(["glyph", ...indices])
    }))
    calls.length = 0
    renderer_view.paint(renderer_view.canvas.create_layer().ctx)
    sinon.assert.calledOnce(paint)
    expect(calls).to.be.equal([["prepare", 0, 1], ["clip"], ["underlay"], ["glyph", 0], ["overlay"]])
    const {masked} = renderer.view
    assert(masked != null)
    expect([...masked.ones()]).to.be.equal([0])
  })

  it("settles ready and bounds painting when renderers share an IndexedSubset with different masks", async () => {
    const source = ColumnDataSource.create({data: {x: [0, 10], x2: [10, 0], y: [-0.4, 0.4]}})
    const shared = IndexedSubset.create()
    const renderers = ["x", "x2"].map((field) => GlyphRenderer.create({
      glyph: Scatter.create({
        x: {field}, y: {field: "y"}, size: 20, line_color: null,
        fill_color: field == "x" ? "red" : "blue",
      }),
      data_source: source, view: shared,
    }))
    const x_range = Range1d.create({start: -1, end: 1})
    const plot = XYPlot.create({
      width: 300, height: 300, renderers, x_range,
      y_range: Range1d.create({start: -1, end: 1}),
    })
    using paints = restorable(sinon.spy(XYPlotView.prototype, "paint"))
    const el = document.createElement("div")
    document.body.append(el)
    const mounted = show(plot, el)
    try {
      // Bound the wait so a paint feedback regression fails and can be disposed.
      const settled = await Promise.race([mounted.ready.then(() => true), delay(5000).then(() => false)])
      expect(settled).to.be.true
      const view = mounted.views[0]
      const glyphs = renderers.map((renderer) => view.owner.get_one(renderer).glyph as ScatterView)
      const {ctx, pixel_ratio} = view.canvas_view.primary
      const pixel = (glyph: ScatterView, index: number) => [...ctx.getImageData(
        round(glyph.sx[index]*pixel_ratio), round(glyph.sy[index]*pixel_ratio), 1, 1,
      ).data]
      expect([...glyphs[0].mask_data().ones()]).to.be.equal([0])
      expect([...glyphs[1].mask_data().ones()]).to.be.equal([1])

      const expect_settled = async () => {
        const settled = await Promise.race([view.ready.then(() => true), delay(5000).then(() => false)])
        expect(settled).to.be.true
        const count = paints.callCount
        await delay(100)
        expect(paints.callCount).to.be.equal(count)
      }
      await expect_settled()
      expect(pixel(glyphs[0], 0)).to.be.equal([255, 0, 0, 255])
      expect(pixel(glyphs[1], 1)).to.be.equal([0, 0, 255, 255])
      expect(paints.callCount > 0 && paints.callCount < 10).to.be.true
      x_range.setv({start: 9, end: 11})
      await expect_settled()
      expect([...glyphs[0].mask_data().ones()]).to.be.equal([1])
      expect([...glyphs[1].mask_data().ones()]).to.be.equal([0])
      expect(pixel(glyphs[0], 1)).to.be.equal([255, 0, 0, 255])
      expect(pixel(glyphs[1], 0)).to.be.equal([0, 0, 255, 255])
      const count = paints.callCount
      source.patch({x: [[1, 10.5]]})
      await expect_settled()
      expect(pixel(glyphs[0], 1)).to.be.equal([255, 0, 0, 255])
      expect(paints.callCount > count).to.be.true
      expect(paints.callCount < 20).to.be.true
    } finally {
      await mounted.dispose()
      el.remove()
    }
  })

  // Fill red when the IndexedSubset's published mask is exactly the given index, otherwise blue.
  function masked_color(view: IndexedSubset, index: number): CustomJSTransform {
    return CustomJSTransform.create({
      args: {view},
      v_func: `
      const color = view.masked != null && view.masked.count == 1 && view.masked.get(${index}) ? "red" : "blue"
      return xs.map(() => color)
    `,
    })
  }

  // Mount a plot and return helpers that read canvas pixels and wait, with bounds, for painting to stop.
  async function mount_bounded(plot: XYPlot) {
    const paints = sinon.spy(XYPlotView.prototype, "paint")
    const el = document.createElement("div")
    document.body.append(el)
    const mounted = show(plot, el)
    const dispose = async () => {
      paints.restore()
      await mounted.dispose()
      el.remove()
    }
    // Bound waits so a paint feedback regression fails and can be disposed.
    const bounded = async (ready: Promise<void>) => {
      const settled = await Promise.race([ready.then(() => true), delay(5000).then(() => false)])
      expect(settled).to.be.true
      const count = paints.callCount
      await delay(100)
      expect(paints.callCount).to.be.equal(count)
    }
    try {
      await bounded(mounted.ready)
    } catch (error) {
      await dispose()
      throw error
    }
    const view = mounted.views[0]
    const settle = async () => bounded(view.ready)
    const pixel = (glyph: ScatterView, index: number) => {
      const {ctx, pixel_ratio} = view.canvas_view.primary
      const x = round(glyph.sx[index]*pixel_ratio)
      const y = round(glyph.sy[index]*pixel_ratio)
      return [...ctx.getImageData(x, y, 1, 1).data]
    }
    return {view, paints, settle, pixel, dispose}
  }

  it("paints mask-dependent visuals, including selection states, before ready resolves", async () => {
    const source = ColumnDataSource.create({data: {x: [0, 10], y: [0, 0]}})
    const indexed_subset = IndexedSubset.create()
    const renderer = GlyphRenderer.create({
      glyph: Scatter.create({size: 20, line_color: null, fill_color: {field: "x", transform: masked_color(indexed_subset, 0)}}),
      data_source: source, view: indexed_subset,
    })
    const x_range = Range1d.create({start: -1, end: 11})
    const plot = XYPlot.create({width: 300, height: 300, renderers: [renderer], x_range, y_range: Range1d.create({start: -1, end: 1})})
    const {view, paints, settle, pixel, dispose} = await mount_bounded(plot)
    try {
      const glyph = view.owner.get_one(renderer).glyph as ScatterView
      const red = [255, 0, 0, 255]
      const blue = [0, 0, 255, 255]
      expect(pixel(glyph, 0)).to.be.equal(blue)
      expect(pixel(glyph, 1)).to.be.equal(blue)

      x_range.setv({start: -1, end: 1})
      await settle()
      expect(pixel(glyph, 0)).to.be.equal(red)

      x_range.setv({start: -1, end: 11})
      await settle()
      expect(pixel(glyph, 0)).to.be.equal(blue)
      expect(pixel(glyph, 1)).to.be.equal(blue)

      source.selected.indices = [0]
      await settle()
      x_range.setv({start: -1, end: 1})
      await settle()
      expect(pixel(glyph, 0)).to.be.equal(red)

      x_range.setv({start: -1, end: 11})
      await settle()
      expect(pixel(glyph, 0)).to.be.equal(blue)
      // The nonselected point is translucent, so it is blended with the background.
      const [r, g, b] = pixel(glyph, 1)
      expect(r == g && r < 255 && b == 255).to.be.true
      expect(paints.callCount < 20).to.be.true
    } finally {
      await dispose()
    }
  })

  it("paints each renderer with its own mask when renderers share an IndexedSubset", async () => {
    const source = ColumnDataSource.create({data: {x: [0, 10], x2: [10, 0], y: [-0.4, 0.4]}})
    const shared = IndexedSubset.create()
    const renderers = ["x", "x2"].map((field) => GlyphRenderer.create({
      glyph: Scatter.create({
        x: {field}, y: {field: "y"}, size: 20, line_color: null,
        fill_color: {field, transform: masked_color(shared, 0)},
      }),
      data_source: source, view: shared,
    }))
    const x_range = Range1d.create({start: -1, end: 1})
    const plot = XYPlot.create({width: 300, height: 300, renderers, x_range, y_range: Range1d.create({start: -1, end: 1})})
    const {view, paints, settle, pixel, dispose} = await mount_bounded(plot)
    try {
      const glyphs = renderers.map((renderer) => view.owner.get_one(renderer).glyph as ScatterView)
      const red = [255, 0, 0, 255]
      const blue = [0, 0, 255, 255]
      // The first renderer shows index 0 and the second index 1.
      expect(pixel(glyphs[0], 0)).to.be.equal(red)
      expect(pixel(glyphs[1], 1)).to.be.equal(blue)

      x_range.setv({start: 9, end: 11})
      await settle()
      expect(pixel(glyphs[0], 1)).to.be.equal(blue)
      expect(pixel(glyphs[1], 0)).to.be.equal(red)

      x_range.setv({start: -1, end: 1})
      await settle()
      expect(pixel(glyphs[0], 0)).to.be.equal(red)
      expect(pixel(glyphs[1], 1)).to.be.equal(blue)
      expect(paints.callCount < 20).to.be.true
    } finally {
      await dispose()
    }
  })

  describe("serializes lazy visual hooks of immediate masked updates", () => {
    async function setup() {
      const renderer = mkrenderer(Scatter.create({x: {field: "x"}, y: {field: "y"}}))
      const {view} = await display(XYPlot.create({renderers: [renderer]}))
      const grv = view.owner.get_one(renderer)
      let release!: () => void
      let fail!: (error: Error) => void
      const gate = new Promise<void>((resolve, reject) => {
        release = resolve
        fail = reject
      })
      const hook = sinon.stub(grv.glyph, "after_lazy_visuals").resolves()
      hook.onFirstCall().returns(gate)
      const set_visuals = sinon.spy(grv.glyph, "set_visuals")
      const set_data = sinon.spy(grv, "_set_data")
      const restore = () => {
        release()
        hook.restore()
        set_visuals.restore()
        set_data.restore()
      }
      // Publish a mask while idle, which applies visuals immediately and queues the lazy hooks.
      renderer.view.properties.masked.change.emit()
      let settled = false
      const ready = view.ready.then(() => settled = true, (error: unknown) => {
        settled = true
        throw error
      })
      return {renderer, view, grv, hook, set_visuals, set_data, release, fail, restore, ready, is_settled: () => settled}
    }

    it("and makes queued data preparation and ready wait for them", async () => {
      const {renderer, view, grv, hook, set_visuals, set_data, release, restore, ready, is_settled} = await setup()
      try {
        expect(set_visuals.callCount).to.be.equal(1)
        await defer()
        expect(hook.callCount).to.be.equal(1)
        renderer.data_source.patch({x: [[0, 11]]})
        // A further mask publication must not start overlapping hooks.
        renderer.view.properties.masked.change.emit()
        await defer()
        expect(set_data.callCount).to.be.equal(0)
        expect(hook.callCount).to.be.equal(1)
        expect(is_settled()).to.be.false
        release()
        await ready
        await view.ready
        expect(set_data.callCount).to.be.equal(1)
        expect([...(grv.glyph as ScatterView).x]).to.be.equal([11, 20, 30, 40])
      } finally {
        restore()
      }
    })

    it("and reports their failure once without blocking queued data preparation", async () => {
      const {renderer, view, grv, set_data, fail, restore, ready} = await setup()
      using log = restorable(sinon.spy(logger, "error"))
      try {
        await defer()
        renderer.data_source.patch({x: [[0, 11]]})
        await defer()
        expect(set_data.callCount).to.be.equal(0)
        const error = new Error("lazy visuals failure")
        fail(error)
        expect(await ready.catch((failure: unknown) => failure) === error).to.be.true
        expect(log.callCount).to.be.equal(1)
        await view.ready
        expect(set_data.callCount).to.be.equal(1)
        expect([...(grv.glyph as ScatterView).x]).to.be.equal([11, 20, 30, 40])
      } finally {
        restore()
      }
    })

    it("and skips queued data preparation and painting after removal", async () => {
      const {renderer, view, grv, set_data, release, restore} = await setup()
      using paint = restorable(sinon.spy(grv, "request_paint"))
      try {
        await defer()
        renderer.data_source.patch({x: [[0, 11]]})
        await defer()
        const ready = view.ready
        grv.remove()
        await ready
        release()
        await defer()
        expect(set_data.callCount).to.be.equal(0)
        expect(paint.callCount).to.be.equal(0)
      } finally {
        restore()
      }
    })
  })

  it("defers a reentrant masked notification during immediate visual application", async () => {
    const renderer = mkrenderer(Scatter.create())
    const {view} = await display(XYPlot.create({renderers: [renderer]}))
    const grv = view.owner.get_one(renderer)
    const {masked} = renderer.view.properties
    const set_visuals = grv.glyph.set_visuals.bind(grv.glyph)
    using stub = restorable(sinon.stub(grv.glyph, "set_visuals").callsFake((source, indices) => {
      set_visuals(source, indices)
      if (stub.callCount == 1) {
        masked.change.emit()
      }
    }))
    using visuals = restorable(sinon.spy(grv, "_set_visuals"))
    masked.change.emit()
    expect(stub.callCount).to.be.equal(1)
    await view.ready
    expect(visuals.callCount).to.be.equal(1)
    expect(stub.callCount).to.be.equal(2)
  })

  it("reports a coalesced failure once and recovers on the next source update", async () => {
    const renderer = mkrenderer(Scatter.create({x: {field: "x"}, y: {field: "y"}}))
    const {view} = await display(XYPlot.create({renderers: [renderer]}))
    const grv = view.owner.get_one(renderer)
    const error = new Error("coalesced failure")
    const set_data = grv._set_data.bind(grv)
    using stub = restorable(sinon.stub(grv, "_set_data").callsFake(set_data))
    stub.onFirstCall().rejects(error)
    using log = restorable(sinon.spy(logger, "error"))
    renderer.data_source.patch({x: [[0, 11]]})
    renderer.data_source.patch({x: [[1, 22]]})
    grv.update_data([1])
    const errors = await Promise.all([grv.ready, view.ready].map((ready) => ready.catch((error: unknown) => error)))
    expect(errors[0] === error).to.be.true
    expect(errors[1] === error).to.be.true
    expect(log.callCount).to.be.equal(1)
    renderer.data_source.patch({x: [[2, 33]]})
    await view.ready
    expect([...(grv.glyph as ScatterView).x]).to.be.equal([11, 22, 33, 40])
  })

  it("serializes masked visual updates behind active data preparation without feedback", async () => {
    const renderer = mkrenderer(Scatter.create())
    const {view} = await display(XYPlot.create({renderers: [renderer]}))
    const grv = view.owner.get_one(renderer)
    const set_data = grv._set_data.bind(grv)
    let release!: () => void
    let started!: () => void
    const gate = new Promise<void>((resolve) => release = resolve)
    const active = new Promise<void>((resolve) => started = resolve)
    using stub = restorable(sinon.stub(grv, "_set_data").callsFake(async (indices) => {
      await set_data(indices)
      started()
      await gate
    }))
    using visuals = restorable(sinon.spy(grv, "_set_visuals"))
    renderer.data_source.patch({x: [[0, 11]]})
    await active
    renderer.view.properties.masked.change.emit()
    await defer()
    expect(visuals.callCount).to.be.equal(1)
    release()
    await view.ready
    expect(stub.callCount).to.be.equal(1)
    expect(visuals.callCount).to.be.equal(2)
  })

  it("promotes queued visuals to a data pass and deduplicates patch indices", async () => {
    const renderer = mkrenderer(Scatter.create())
    const {view} = await display(XYPlot.create({renderers: [renderer]}))
    const grv = view.owner.get_one(renderer)
    using stub = restorable(sinon.stub(grv, "_set_data").resolves())
    using visuals = restorable(sinon.spy(grv, "_set_visuals"))
    grv.update_visuals()
    grv.update_data([2, 2])
    grv.update_data([1, 2])
    grv.update_visuals()
    await grv.ready
    expect(stub.callCount).to.be.equal(1)
    expect(stub.firstCall.args[0]).to.be.equal([2, 1])
    expect(visuals.callCount).to.be.equal(0)
  })

  it("serializes asynchronous text preparation so older labels cannot overwrite newer data", async () => {
    let release!: () => void
    let started!: () => void
    const gate = new Promise<void>((resolve) => release = resolve)
    const active = new Promise<void>((resolve) => started = resolve)
    class DelayedTextView extends TextView {
      protected override async _build_labels(text: p.Uniform<string | null>) {
        const labels = await super._build_labels(text)
        if (text.get(0) == "old") {
          started()
          await gate
        }
        return labels
      }
    }
    class DelayedText extends Text {
      override default_view = DelayedTextView
    }
    const source = ColumnDataSource.create({data: {x: [0], y: [0], text: ["initial"]}})
    const renderer = GlyphRenderer.create({
      glyph: DelayedText.create({x: {field: "x"}, y: {field: "y"}, text: {field: "text"}}),
      data_source: source,
    })
    const {view} = await display(XYPlot.create({renderers: [renderer]}))
    const grv = view.owner.get_one(renderer)
    using spy = restorable(sinon.spy(grv, "_set_data"))
    source.patch({text: [[0, "old"]]})
    await active
    let ready = false
    const completion = view.ready.then(() => ready = true)
    source.data = {x: [10, 20], y: [1, 2], text: ["new", "newer"]}
    source.patch({text: [[1, "latest"]]})
    await defer()
    expect(spy.callCount).to.be.equal(1)
    expect(ready).to.be.false
    release()
    await completion
    expect(spy.callCount).to.be.equal(2)
    const glyph = grv.glyph as TextView
    expect([...glyph.x]).to.be.equal([10, 20])
    expect(glyph.labels.map((label) => (label as TextBox).text)).to.be.equal(["new", "latest"])
    expect(glyph.data_size).to.be.equal(2)
  })

  it("updates transformed coordinates after consecutive patches and data replacement", async () => {
    const transform = CustomJSTransform.create({v_func: "return xs.map((x) => 2*x)"})
    const renderer = mkrenderer(Scatter.create({x: {field: "x", transform}, y: {field: "y"}}))
    const {view} = await display(XYPlot.create({renderers: [renderer]}))
    const grv = view.owner.get_one(renderer)
    using spy = restorable(sinon.spy(grv, "_set_data"))
    renderer.data_source.patch({x: [[0, 11]]})
    renderer.data_source.patch({x: [[2, 33]]})
    expect([...(grv.glyph as ScatterView).x]).to.be.equal([20, 40, 60, 80])
    await view.ready
    expect(spy.callCount).to.be.equal(1)
    expect([...(grv.glyph as ScatterView).x]).to.be.equal([22, 40, 66, 80])
    renderer.data_source.patch({x: [[0, 12]]})
    renderer.data_source.data = {x: [5], y: [6]}
    await view.ready
    expect(spy.callCount).to.be.equal(2)
    expect(spy.lastCall.args[0]).to.be.undefined
    expect([...(grv.glyph as ScatterView).x]).to.be.equal([10])
  })

  it("coalesces consecutive source notifications and renders their final filtered state", async () => {
    const renderer = mkrenderer(Scatter.create({x: {field: "x"}, y: {field: "y"}}))
    const filter = IndexFilter.create({indices: [0, 2]})
    renderer.view.filter = filter
    const {view} = await display(XYPlot.create({renderers: [renderer]}))
    const grv = view.owner.get_one(renderer)
    using spy = restorable(sinon.spy(grv, "_set_data"))
    const source = renderer.data_source
    source.patch({x: [[0, 11]]})
    source.patch({y: [[2, 33]]})
    source.stream({x: [50], y: [5], color: ["red"], label: ["foo"]})
    source.patch({x: [[4, 55]]})
    filter.indices = [0, 2, 4]
    await view.ready
    expect(spy.callCount).to.be.equal(1)
    expect(spy.firstCall.args[0]).to.be.undefined
    const glyph = grv.glyph as ScatterView
    expect([...glyph.x]).to.be.equal([11, 30, 55])
    expect([...glyph.y]).to.be.equal([1, 33, 5])
  })

  it("merges partial indices and gives full updates precedence", async () => {
    const {view} = await display(XYPlot.create({renderers: [mkrenderer(Scatter.create())]}))
    const grv = view.owner.get_one(view.model.renderers[0] as GlyphRenderer)
    using stub = restorable(sinon.stub(grv, "_set_data").resolves())
    grv.update_data([0])
    grv.update_data([2, 0, 2])
    expect(stub.callCount).to.be.equal(0)
    await grv.ready
    expect(stub.callCount).to.be.equal(1)
    expect(stub.firstCall.args[0]).to.be.equal([0, 2])
    grv.update_data([1])
    grv.update_data()
    grv.update_data([3])
    await grv.ready
    expect(stub.callCount).to.be.equal(2)
    expect(stub.lastCall.args[0]).to.be.undefined
  })

  it("completes a queued source update after its active predecessor fails", async () => {
    const renderer = mkrenderer(Scatter.create({x: {field: "x"}, y: {field: "y"}}))
    const {view} = await display(XYPlot.create({renderers: [renderer]}))
    const grv = view.owner.get_one(renderer)
    const set_data = grv._set_data.bind(grv)
    const error = new Error("first failure")
    let fail!: () => void
    using stub = restorable(sinon.stub(grv, "_set_data"))
    stub.callsFake(set_data)
    stub.onFirstCall().returns(new Promise<void>((_resolve, reject) => fail = () => reject(error)))
    renderer.data_source.patch({x: [[0, 11]]})
    await Promise.resolve()
    renderer.data_source.patch({x: [[1, 22]]})
    const completion = view.ready.catch((error: unknown) => error)
    fail()
    expect(await completion === error).to.be.true
    expect(stub.callCount).to.be.equal(2)
    expect([...(grv.glyph as ScatterView).x]).to.be.equal([11, 22, 30, 40])
    await view.ready
  })

  it("drops ready tracking and skips queued work when removed behind a failing active pass", async () => {
    const renderer = mkrenderer(Scatter.create())
    const {view} = await display(XYPlot.create({renderers: [renderer]}))
    const grv = view.owner.get_one(renderer)
    let fail!: () => void
    using stub = restorable(sinon.stub(grv, "_set_data"))
    stub.onFirstCall().returns(new Promise<void>((_resolve, reject) => fail = () => reject(new Error("removed failure"))))
    renderer.data_source.patch({x: [[0, 11]]})
    await Promise.resolve()
    renderer.data_source.patch({x: [[1, 22]]})
    grv.update_data([2])
    const ready = view.ready
    grv.remove()
    await ready
    await grv.ready
    expect(stub.callCount).to.be.equal(1)
    fail()
    await defer()
    expect(stub.callCount).to.be.equal(1)
    await view.ready
  })

  it("skips queued data work after removal", async () => {
    const renderer = mkrenderer(Scatter.create())
    const {view} = await display(XYPlot.create({renderers: [renderer]}))
    const grv = view.owner.get_one(renderer)
    using spy = restorable(sinon.spy(grv, "_set_data"))
    grv.update_data()
    grv.remove()
    await defer()
    expect(spy.callCount).to.be.equal(0)
  })

  it("does not request paint when removed during an active data pass", async () => {
    const renderer = mkrenderer(Scatter.create({x: {field: "x"}, y: {field: "y"}}))
    const {view} = await display(XYPlot.create({renderers: [renderer]}))
    const grv = view.owner.get_one(renderer)
    const set_data = grv._set_data.bind(grv)
    let release!: () => void
    let started!: () => void
    const gate = new Promise<void>((resolve) => release = resolve)
    const active = new Promise<void>((resolve) => started = resolve)
    using stub = restorable(sinon.stub(grv, "_set_data").callsFake(async (indices) => {
      await set_data(indices)
      started()
      await gate
    }))
    using paint = restorable(sinon.spy(grv, "request_paint"))
    renderer.data_source.patch({x: [[0, 99]]})
    await active
    grv.update_data([1])
    const ready = view.ready
    grv.remove()
    await ready
    release()
    await defer()
    expect(stub.callCount).to.be.equal(1)
    expect(paint.callCount).to.be.equal(0)
    await view.ready
  })

  it("tracks an active pass and a later failed source update through ready, then recovers", async () => {
    const transform = CustomJSTransform.create({
      v_func: `
      if (xs[0] == 99) {
        throw new Error("invalid coordinate")
      }
      return xs.map((x) => 2*x)
    `,
    })
    const renderer = mkrenderer(Scatter.create({x: {field: "x", transform}, y: {field: "y"}}))
    const {view} = await display(XYPlot.create({renderers: [renderer]}))
    const grv = view.owner.get_one(renderer)
    const set_data = grv._set_data.bind(grv)
    let release!: () => void
    let started!: () => void
    const gate = new Promise<void>((resolve) => release = resolve)
    const active = new Promise<void>((resolve) => started = resolve)
    using stub = restorable(sinon.stub(grv, "_set_data"))
    stub.callsFake(set_data)
    stub.onFirstCall().callsFake(async (indices) => {
      await set_data(indices)
      started()
      await gate
    })

    renderer.data_source.patch({x: [[0, 11]]})
    await active
    let settled = false
    const completion = view.ready.then(() => {
      settled = true
      return null
    }, (error: unknown) => {
      settled = true
      return error
    })
    renderer.data_source.patch({x: [[0, 99]]})
    await defer()
    expect(stub.callCount).to.be.equal(1)
    expect(settled).to.be.false
    release()
    expect(await completion).to.be.instanceof(Error)
    expect(stub.callCount).to.be.equal(2)

    renderer.data_source.patch({x: [[0, 12]]})
    await view.ready
    expect(stub.callCount).to.be.equal(3)
    expect([...(grv.glyph as ScatterView).x]).to.be.equal([24, 40, 60, 80])
    await view.ready
  })

  // Basic case with no all glyphs going to their defaults
  async function make_grv() {
    const basic_circle = Scatter.create({fill_color: "red"})
    const glyph_renderer = mkrenderer(basic_circle)
    const grv = await build_view(
      glyph_renderer,
      {parent: await build_view(XYPlot.create())},
    )
    return grv
  }

  describe("get_reference_point", () => {
    it("should return 0 if no field, value is passed", async () => {
      const grv = await make_grv()
      const index = grv.get_reference_point(null)
      expect(index).to.be.equal(0)
    })

    it("should return 0 if field not in column data source", async () => {
      const grv = await make_grv()
      const index = grv.get_reference_point("milk", "bar")
      expect(index).to.be.equal(0)
    })

    it("should return correct index if field and value in column data source", async () => {
      const grv = await make_grv()
      const index = grv.get_reference_point("label", "bar")
      expect(index).to.be.equal(1)
    })

    it("should return 0 index if field in column data source but value not available", async () => {
      const grv = await make_grv()
      const index = grv.get_reference_point("label", "baz")
      expect(index).to.be.equal(0)
    })
  })

  it("should have default selection_glyph equal to main glyph", async () => {
    const {glyph, selection_glyph} = await make_grv()
    expect(selection_glyph.model.attributes).to.be.equal(glyph.model.attributes)
  })

  it("should have default nonselection_glyph with 0.2 alpha", async () => {
    const {nonselection_glyph} = await make_grv()
    expect((nonselection_glyph.model as Scatter).fill_alpha).to.be.equal({value: 0.2})
  })

  it("should have undefined hover_glyph if renderer hover_glyph is null", async () => {
    const grv = await make_grv()
    expect(grv.model.hover_glyph).to.be.null
    expect(grv.hover_glyph).to.be.undefined
  })

  it("should have default muted_glyph with 0.2 alpha", async () => {
    const {muted_glyph} = await make_grv()
    expect((muted_glyph.model as Scatter).fill_alpha).to.be.equal({value: 0.2})
  })

  it("should have default decimated_glyph with 0.3 line alpha and color grey", async () => {
    const {decimated_glyph} = await make_grv()
    expect((decimated_glyph.model as Scatter).line_alpha).to.be.equal({value: 0.3})
    expect((decimated_glyph.model as Scatter).line_color).to.be.equal({value: "grey"})
  })

  it("should paint overlapping selected glyphs in data order after nonselected glyphs", async () => {
    const data_source = ColumnDataSource.create({data: {x: [0, 0, 0], y: [0, 0, 0], color: ["red", "green", "blue"]}})
    const gr = GlyphRenderer.create({glyph: Scatter.create({size: 20, fill_color: {field: "color"}}), data_source})
    const plot = XYPlot.create({
      width: 200, height: 200, renderers: [gr],
      x_range: Range1d.create({start: -1, end: 1}),
      y_range: Range1d.create({start: -1, end: 1}),
    })
    const {view} = await display(plot)
    const grv = view.renderer_views.get(gr)
    assert(grv instanceof GlyphRendererView)
    using selected = restorable(sinon.spy(grv.selection_glyph, "paint"))
    using nonselected = restorable(sinon.spy(grv.nonselection_glyph, "paint"))
    data_source.selected.indices = [0, 2]
    // Exercise both orders directly, including the insertion order used before normalization.
    for (let i = 0; i < 2; i++) {
      data_source.selected.indices.reverse()
      grv.paint(view.canvas_view.primary.ctx)
      expect(Array.from(nonselected.lastCall.args[1])).to.be.equal([1])
      expect(Array.from(selected.lastCall.args[1])).to.be.equal([0, 2])
      expect(nonselected.lastCall.calledBefore(selected.lastCall)).to.be.true
    }
    expect(data_source.get_array("color")).to.be.equal(["red", "green", "blue"])
  })

  it("should call set_data() once when working with FactorRange", async () => {
    const x_range = FactorRange.create({factors: ["a", "b", "c"]})
    const y_range = FactorRange.create({factors: ["u", "v", "w"]})

    const x_scale = CategoricalScale.create()
    const y_scale = CategoricalScale.create()

    const data_source = ColumnDataSource.create({
      data: {
        x: ["a", "b", "c"],
        y: ["u", "v", "w"],
      },
    })
    const gr = GlyphRenderer.create({glyph: Circle.create({radius: 0.5}), data_source})

    const bare = {toolbar_location: null, title: null, min_border: 0}
    const p = XYPlot.create({width: 300, height: 300, x_range, y_range, x_scale, y_scale, renderers: [gr], ...bare})

    using spy = restorable(sinon.spy(GlyphRendererView.prototype, "_set_data"))
    const {view} = await display(p)

    const actions = new PlotActions(view, {units: "screen"})
    await actions.pan(xy(100, 100), xy(200, 200))

    expect(spy.callCount).to.be.equal(1) // only initial set_data()
  })

  it("should not request repaints when a hidden renderer with hover_glyph receives shared source inspections", async () => {
    const data_source = ColumnDataSource.create({data: {x: [0, 1], y: [0, 1]}})
    const visible_renderer = GlyphRenderer.create({
      glyph: Scatter.create({size: 20, fill_color: "blue"}),
      data_source,
      visible: true,
    })
    const hidden_hover_renderer = GlyphRenderer.create({
      glyph: Scatter.create({size: 20, fill_color: "red"}),
      hover_glyph: Scatter.create({size: 20, fill_color: "yellow", fill_alpha: 0.6}),
      data_source,
      visible: false,
    })

    const plot = XYPlot.create({
      width: 200,
      height: 200,
      renderers: [visible_renderer, hidden_hover_renderer],
      x_range: Range1d.create({start: -1, end: 2}),
      y_range: Range1d.create({start: -1, end: 2}),
    })
    const {view} = await display(plot)

    let primary_repaints = 0
    view.primary_repainted.connect(() => {
      primary_repaints += 1
    })

    const sm = visible_renderer.get_selection_manager()
    const visible_view = view.views.get_one(visible_renderer)
    const sx = visible_view.coordinates.x_scale.compute(0)
    const sy = visible_view.coordinates.y_scale.compute(0)

    const did_hit = sm.inspect(visible_view, {type: "point", sx, sy})
    expect(did_hit).to.be.true
    await view.ready
    expect(primary_repaints).to.be.equal(0)

    hidden_hover_renderer.visible = true
    await view.ready
    expect(primary_repaints).to.be.equal(1)

    sm.inspect(visible_view, {type: "point", sx: -100, sy: -100})
    await view.ready
    expect(primary_repaints).to.be.equal(2)
  })
})
