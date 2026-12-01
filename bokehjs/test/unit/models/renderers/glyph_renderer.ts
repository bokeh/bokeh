import {assert} from "@bokehjs/core/util/assert"
import {PathPlacement} from "@bokehjs/models/graphics/path_placement"
import {ScatterMarking} from "@bokehjs/models/graphics/scatter_marking"
import * as sinon from "sinon"

import {expect} from "#framework/assertions"
import {display} from "#framework/layouts"
import {restorable} from "#framework/util"
import {pixels} from "#framework/pixels"
import {PlotActions, xy} from "#framework/interactive"

import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import type {GlyphRendererWithSource} from "@bokehjs/models/renderers/glyph_renderer"
import {GlyphRenderer, GlyphRendererView} from "@bokehjs/models/renderers/glyph_renderer"
import {Arc, Circle, MultiLine, Rect, Scatter, Segment, Ray} from "@bokehjs/models/glyphs"
import {NormalHead, OpenHead} from "@bokehjs/models/annotations/arrow_head"
import {build_view} from "@bokehjs/core/build_views"
import {XYPlot} from "@bokehjs/models/plots"
import {FactorRange, Range1d} from "@bokehjs/models/ranges"
import {CategoricalScale, LogScale} from "@bokehjs/models/scales"
import {IndexFilter} from "@bokehjs/models/filters/index_filter"
import {ScatterView} from "@bokehjs/models/glyphs/scatter"
import {CustomJSTransform} from "@bokehjs/models/transforms/customjs_transform"
import {Text, TextView} from "@bokehjs/models/glyphs/text"
import {defer, delay} from "@bokehjs/core/util/defer"
import type * as p from "@bokehjs/core/properties"
import type {TextBox} from "@bokehjs/core/graphics"
import {logger} from "@bokehjs/core/logging"
import {figure, show} from "@bokehjs/api/plotting"
import {IndexedSubset} from "@bokehjs/models/sources/indexed_subset"
import {XYPlotView} from "@bokehjs/models/plots/xy_plot_canvas"
import {Indices} from "@bokehjs/core/types"
import type {Arrayable, ScreenArray} from "@bokehjs/core/types"
import {GlyphView} from "@bokehjs/models/glyphs/glyph"
import {GlyphAttachment, GlyphAttachmentView} from "@bokehjs/models/renderers/glyph_attachment"

import {CoordinateMapping, CoordinateTransform} from "@bokehjs/models/coordinates/coordinate_mapping"
import {LinearScale} from "@bokehjs/models/scales/linear_scale"
import {CompositeScale} from "@bokehjs/models/scales/composite_scale"
import {LinearInterpolationScale} from "@bokehjs/models/scales/linear_interpolation_scale"
import {create_glyph_renderer_view} from "../glyphs/_util"
import type {Options} from "../glyphs/_util"
import {require_glglyph} from "#framework/webgl"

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
  describe("mapping invalidation", () => {
    async function make_view(options?: Options) {
      return create_glyph_renderer_view(Scatter.create(), {x: [10, 20], y: [30, 40]}, options)
    }

    function mask_screen_points(glyph: ScatterView): Indices {
      const indices = new Indices(glyph.data_size)
      const {left, right} = glyph.renderer.plot_view.frame.bbox
      for (let i = 0; i < glyph.data_size; i++) {
        if (left <= glyph.sx[i] && glyph.sx[i] <= right) {
          indices.set(i)
        }
      }
      return indices
    }

    async function make_shared_views() {
      const source = ColumnDataSource.create({data: {x: [0, 10], x2: [10, 0], y: [0, 0]}})
      const shared = IndexedSubset.create()
      const renderers = ["x", "x2"].map((field) => GlyphRenderer.create({
        glyph: Scatter.create({x: {field}, size: 20}), data_source: source, view: shared,
      }))
      const {view: plot_view} = await display(XYPlot.create({
        width: 200, height: 200, renderers,
        x_range: Range1d.create({start: -1, end: 1}), y_range: Range1d.create({start: -1, end: 1}),
      }))
      const views = renderers.map((renderer) => plot_view.owner.get_one(renderer))
      return {source, shared, views, plot_view}
    }

    it("should prepare visuals and lazy hooks once per glyph state during initialization", async () => {
      using visuals = restorable(sinon.spy(ScatterView.prototype, "set_visuals"))
      using lazy = restorable(sinon.stub(ScatterView.prototype, "after_lazy_visuals").resolves())
      const view = await make_view()
      const glyph_count = view._children_views().filter((child) => child instanceof GlyphView).length
      expect(visuals.callCount).to.be.equal(glyph_count)
      expect(lazy.callCount).to.be.equal(glyph_count)
    })

    it("should prepare visuals before evaluating a custom mask during initialization", async () => {
      const prepared = new WeakSet<ScatterView>()
      using _visuals = restorable(sinon.stub(ScatterView.prototype, "after_visuals").callsFake(function(this: ScatterView) {
        prepared.add(this)
      }))
      using _mask = restorable(sinon.stub(ScatterView.prototype, "mask_data").callsFake(function(this: ScatterView) {
        expect(prepared.has(this)).to.be.true
        return Indices.all_set(this.data_size)
      }))
      await make_view()
    })

    it("should reuse mapping for selection after a viewport mask change", async () => {
      const view = await make_view()
      view.xscale.source_range.start = 15
      await view.plot_view.ready
      using maps = restorable(sinon.spy(view.glyph, "map_data"))
      view.model.data_source.selected.indices = [1]
      await view.plot_view.ready
      expect(maps.callCount).to.be.equal(0)
    })

    it("should reuse mapping after a custom lazy visual hook has settled", async () => {
      const view = await make_view()
      using hook = restorable(sinon.stub(view.glyph, "after_lazy_visuals").resolves())
      view.model.view.properties.masked.change.emit()
      await view.ready
      expect(hook.callCount).to.be.equal(1)
      view.map_data()
      using maps = restorable(sinon.spy(view.glyph, "map_data"))
      view.model.data_source.selected.indices = [0]
      await view.plot_view.ready
      expect(maps.callCount).to.be.equal(0)
    })

    it("should preserve each shared subset renderer's mapping across selection", async () => {
      const {source, views: [first, second], plot_view} = await make_shared_views()
      using first_maps = restorable(sinon.spy(first.glyph, "map_data"))
      using second_maps = restorable(sinon.spy(second.glyph, "map_data"))
      for (const index of [0, 1]) {
        source.selected.indices = [index]
        await plot_view.ready
        expect(first_maps.callCount).to.be.equal(0)
        expect(second_maps.callCount).to.be.equal(0)
      }
    })

    it("should retain visuals prepared by a data pass for the following paint", async () => {
      const view = await make_view()
      using visuals = restorable(sinon.spy(view.glyph, "set_visuals"))
      const source = view.model.data_source as ColumnDataSource
      source.patch({x: [[0, 11]]})
      await view.plot_view.ready
      expect(visuals.callCount).to.be.equal(1)
      view.paint(view.layer.ctx)
      expect(visuals.callCount).to.be.equal(1)
    })

    it("should preserve explicit reentrant mask notifications during publication", async () => {
      const {shared, views: [first, second]} = await make_shared_views()
      const glyph = first.glyph as ScatterView
      let offset = 0
      using _hook = restorable(sinon.stub(glyph, "after_visuals").callsFake(() => glyph.x[0] = offset))
      shared.masked = first.glyph.mask_data()
      await first.ready
      second._update_masked_indices()
      let notified = false
      const notify = () => {
        if (!notified && shared.masked?.get(0) == true) {
          notified = true
          offset = 0.5
          shared.properties.masked.change.emit()
        }
      }
      shared.properties.masked.change.connect(notify)
      try {
        first.paint(first.layer.ctx)
        expect(glyph.x[0]).to.be.equal(0.5)
        expect(glyph.sx[0]).to.be.equal(first.xscale.compute(0.5))
      } finally {
        shared.properties.masked.change.disconnect(notify)
      }
    })

    it("should invalidate a synchronous mask snapshot across another renderer's mask round trip", async () => {
      const {shared, views: [first, second]} = await make_shared_views()
      const glyph = first.glyph as ScatterView
      shared.masked = second.glyph.mask_data()
      await first.ready
      await second.ready
      let publish = true
      using _visuals = restorable(sinon.stub(glyph, "after_visuals").callsFake(() => {
        if (publish) {
          publish = false
          second._update_masked_indices()
          glyph.x[0] = shared.masked?.get(0) == true ? 0 : 0.5
          using _mask = restorable(sinon.stub(second.glyph, "mask_data").callsFake(() => first.glyph.mask_data()))
          second._update_masked_indices()
        } else {
          glyph.x[0] = shared.masked?.get(0) == true ? 0 : 0.5
        }
      }))
      shared.masked = first.glyph.mask_data()
      await first.ready
      first.paint(first.layer.ctx)
      expect(glyph.x[0]).to.be.equal(0)
      expect(glyph.sx[0]).to.be.equal(first.xscale.compute(0))
    })

    it("should invalidate a lazy mask snapshot across another renderer's mask round trip", async () => {
      const {shared, views: [first, second]} = await make_shared_views()
      const glyph = first.glyph as ScatterView
      let start!: () => void, read!: () => void, release_read!: () => void, release_finish!: () => void
      const started = new Promise<void>((resolve) => start = resolve)
      const did_read = new Promise<void>((resolve) => read = resolve)
      const read_gate = new Promise<void>((resolve) => release_read = resolve)
      const finish_gate = new Promise<void>((resolve) => release_finish = resolve)
      using _visuals = restorable(sinon.stub(glyph, "after_visuals").callsFake(() => glyph.x[0] = shared.masked?.get(0) == true ? 0 : 0.5))
      using _lazy = restorable(sinon.stub(glyph, "after_lazy_visuals").callsFake(async () => {
        start()
        await read_gate
        glyph.x[0] = shared.masked?.get(0) == true ? 0 : 0.5
        read()
        await finish_gate
      }))
      shared.masked = first.glyph.mask_data()
      shared.properties.masked.change.emit()
      await started
      try {
        second._update_masked_indices()
        release_read()
        await did_read
        using _mask = restorable(sinon.stub(second.glyph, "mask_data").callsFake(() => first.glyph.mask_data()))
        second._update_masked_indices()
        release_finish()
        await first.ready
        first.paint(first.layer.ctx)
        expect(glyph.x[0]).to.be.equal(0)
        expect(glyph.sx[0]).to.be.equal(first.xscale.compute(0))
      } finally {
        release_read()
        release_finish()
        await first.ready.catch(() => {})
      }
    })

    it("should retry failed visual preparation only after another update", async () => {
      const view = await make_view()
      const error = new Error("visual preparation failed")
      using _log = restorable(sinon.stub(logger, "error"))
      using hook = restorable(sinon.stub(view.glyph, "after_visuals").throws(error))
      view.update_visuals()
      expect(await view.ready.catch((error: unknown) => error)).to.be.identical(error)
      view.paint(view.layer.ctx)
      await view.ready.catch(() => {})
      expect(hook.callCount).to.be.equal(1)
      view.update_visuals()
      await view.ready.catch(() => {})
      expect(hook.callCount).to.be.equal(2)
    })

    it("should retry failed lazy visual preparation only after another update", async () => {
      const view = await make_view()
      const error = new Error("lazy visual preparation failed")
      using log = restorable(sinon.stub(logger, "error"))
      using hook = restorable(sinon.stub(view.glyph, "after_lazy_visuals").rejects(error))
      using visuals = restorable(sinon.spy(view.glyph, "set_visuals"))
      view.update_visuals()
      expect(await view.ready.catch((error: unknown) => error)).to.be.identical(error)
      for (let i = 0; i < 2; i++) {
        view.paint(view.layer.ctx)
        await view.ready.catch(() => {})
      }
      expect(hook.callCount).to.be.equal(1)
      expect(visuals.callCount).to.be.equal(1)
      expect(log.callCount).to.be.equal(1)
      view.update_visuals()
      await view.ready.catch(() => {})
      expect(hook.callCount).to.be.equal(2)
    })

    it("should retain synchronous visuals while a lazy pass is active with the same mask", async () => {
      const view = await make_view()
      let release!: () => void, start!: () => void
      const gate = new Promise<void>((resolve) => release = resolve)
      const started = new Promise<void>((resolve) => start = resolve)
      using hook = restorable(sinon.stub(view.glyph, "after_lazy_visuals").callsFake(async () => {
        start()
        await gate
      }))
      using visuals = restorable(sinon.spy(view.glyph, "set_visuals"))
      view.update_visuals()
      await started
      try {
        view.paint(view.layer.ctx)
        view.paint(view.layer.ctx)
        expect(visuals.callCount).to.be.equal(1)
      } finally {
        release()
        await view.ready
      }
      expect(hook.callCount).to.be.equal(1)
      view.map_data()
      using maps = restorable(sinon.spy(view.glyph, "map_data"))
      view.paint(view.layer.ctx)
      expect(maps.callCount).to.be.equal(0)
    })

    it("should prepare a queued lazy pass after the viewport mask changes during its predecessor", async () => {
      const view = await make_view()
      let release_first!: () => void, release_second!: () => void, start_first!: () => void, start_second!: () => void
      const first_gate = new Promise<void>((resolve) => release_first = resolve)
      const second_gate = new Promise<void>((resolve) => release_second = resolve)
      const first_started = new Promise<void>((resolve) => start_first = resolve)
      const second_started = new Promise<void>((resolve) => start_second = resolve)
      using hook = restorable(sinon.stub(view.glyph, "after_lazy_visuals").callsFake(async () => {
        if (hook.callCount == 1) {
          start_first()
          await first_gate
        } else if (hook.callCount == 2) {
          start_second()
          await second_gate
        }
      }))
      using visuals = restorable(sinon.spy(view.glyph, "set_visuals"))
      view.update_visuals()
      await first_started
      try {
        view.xscale.source_range.start = 15
        view.paint(view.layer.ctx)
        release_first()
        await second_started
        const prepared = visuals.callCount
        view.paint(view.layer.ctx)
        view.paint(view.layer.ctx)
        expect(visuals.callCount).to.be.equal(prepared)
      } finally {
        release_first()
        release_second()
        await view.ready
      }
      expect(hook.callCount).to.be.equal(2)
    })

    it("should remap custom scales with additional range dependencies", async () => {
      class OffsetScale extends LinearScale {
        declare properties: LinearScale["properties"] & {offset: p.Property<Range1d>}
        declare offset: Range1d

        static {
          this.define<{offset: p.Property<Range1d>}>(({Ref}) => ({offset: [Ref(Range1d)]}))
        }

        override get s_compute(): (x: number) => number {
          const compute = super.s_compute
          const offset = this.offset.start
          return (x) => compute(x) + offset
        }
      }
      const view = await make_view()
      const scale = OffsetScale.create({
        source_range: view.xscale.source_range, target_range: view.xscale.target_range,
        offset: Range1d.create({start: 0, end: 1}),
      })
      const coordinates = new CoordinateTransform(scale, view.yscale)
      using _coordinates = restorable(sinon.stub(view, "coordinates").get(() => coordinates))
      view.map_data()
      scale.offset.start = 10
      view.map_data()
      expect(view.glyph.sx).to.be.equal(scale.v_compute([10, 20]))
    })

    it("should map custom coordinate transforms before masks that read screen arrays", async () => {
      class CameraTransform extends CoordinateTransform {
        offset: number = 0

        override map_to_screen(xs: Arrayable<number>, ys: Arrayable<number>): [ScreenArray, ScreenArray] {
          const [sx, sy] = super.map_to_screen(xs, ys)
          return [sx.map((x) => x + this.offset), sy]
        }
      }
      const view = await make_view({
        x_range: Range1d.create({start: 15, end: 100}),
      })
      const glyph = view.glyph
      const coordinates = new CameraTransform(view.xscale, view.yscale)
      using _coordinates = restorable(sinon.stub(view, "coordinates").get(() => coordinates))
      const target = glyph as unknown as {_map_data(): void, _mask_data(): Indices, needs_mapping_for_mask: boolean}
      using _map = restorable(sinon.stub(target, "_map_data").callsFake(() => {
        const [sx, sy] = coordinates.map_to_screen(glyph.x, glyph.y)
        for (let i = 0; i < glyph.data_size; i++) {
          glyph.sx[i] = sx[i]
          glyph.sy[i] = sy[i]
        }
      }))
      using _mask = restorable(sinon.stub(target, "_mask_data").callsFake(() => mask_screen_points(glyph)))
      // Coupled mappings can make a built-in mask depend on screen arrays.
      using _needs_mapping = restorable(sinon.stub(target, "needs_mapping_for_mask").get(() => false))
      view.paint(view.layer.ctx)
      expect([...view.model.view.masked!.ones()]).to.be.equal([1])
      coordinates.offset = 20
      view.paint(view.layer.ctx)
      expect([...view.model.view.masked!.ones()]).to.be.equal([0, 1])
      expect(glyph.sx).to.be.equal(coordinates.map_to_screen(glyph.x, glyph.y)[0])
    })

    for (const method of ["mask_data", "_mask_data"] as const) {
      it(`should map before a custom ${method} that reads screen arrays`, async () => {
        const view = await make_view({
          x_range: Range1d.create({start: 15, end: 100}),
        })
        const glyph = view.glyph
        const target = glyph as unknown as {mask_data(): Indices, _mask_data(): Indices}
        using _mask = restorable(sinon.stub(target, method).callsFake(() => mask_screen_points(glyph)))
        view.xscale.source_range.start = 0
        await view.plot_view.ready
        expect([...view.model.view.masked!.ones()]).to.be.equal([0, 1])
      })
    }

    it("should honor synchronous preparation during dependency checks", async () => {
      const view = await make_view()
      const glyph = view.glyph
      using _visuals = restorable(sinon.stub(glyph, "after_visuals").callsFake(() => glyph.x[0] = 50))
      const changed_for = view.yscale.changed_for.bind(view.yscale)
      let publish = true
      using _scale = restorable(sinon.stub(view.yscale, "changed_for").callsFake((consumer) => {
        if (publish) {
          publish = false
          view.model.view.masked = null
        }
        return changed_for(consumer)
      }))
      view.map_data()
      expect(glyph.sx).to.be.equal(view.xscale.v_compute([50, 20]))
    })

    it("should track shared scales and ranges independently for each renderer", async () => {
      const first = await make_view()
      const second = await make_view()
      const scale = first.xscale.clone()
      const coordinates = new CoordinateTransform(scale, scale)
      using _first = restorable(sinon.stub(first, "coordinates").get(() => coordinates))
      using _second = restorable(sinon.stub(second, "coordinates").get(() => coordinates))
      first.map_data()
      second.map_data()
      using first_maps = restorable(sinon.spy(first.glyph, "map_data"))
      using second_maps = restorable(sinon.spy(second.glyph, "map_data"))
      const mutations = [
        () => scale.source_range.start = -10,
        () => scale.target_range.end = 400,
        () => scale.source_range = Range1d.create({start: -20, end: 100}),
        () => scale.target_range = Range1d.create({start: 0, end: 300}),
        () => scale.source_range.setv({end: 200}, {silent: true}),
        () => {
          scale.source_range.start = -30
          scale.target_range.end = 500
        },
      ]
      for (const mutate of mutations) {
        first_maps.resetHistory()
        second_maps.resetHistory()
        mutate()
        for (const view of [first, second]) {
          view.map_data()
          const glyph = view.glyph
          expect(glyph.sx).to.be.equal(scale.v_compute([10, 20]))
          expect(glyph.sy).to.be.equal(scale.v_compute([30, 40]))
          view.map_data()
        }
        expect(first_maps.callCount).to.be.equal(1)
        expect(second_maps.callCount).to.be.equal(1)
      }
    })

    it("should remap after an explicit range change notification", async () => {
      const view = await make_view()
      const range = view.xscale.source_range as Range1d
      using maps = restorable(sinon.spy(view.glyph, "map_data"))
      range.properties.start.set_value(-100)
      range.change.emit()
      view.map_data()
      expect(view.glyph.sx).to.be.equal(view.xscale.v_compute([10, 20]))
      view.map_data()
      expect(maps.callCount).to.be.equal(1)
    })

    it("should track recursively nested composite scales and replaced children", async () => {
      const view = await make_view()
      const source = view.xscale.clone()
      const target = view.xscale.clone()
      const inner = CompositeScale.create({
        source_scale: source, target_scale: target,
        source_range: source.source_range, target_range: target.target_range,
      })
      const scale = CompositeScale.create({
        source_scale: inner, target_scale: view.xscale,
        source_range: inner.source_range, target_range: view.xscale.target_range,
      })
      const coordinates = new CoordinateTransform(scale, view.yscale)
      using _coordinates = restorable(sinon.stub(view, "coordinates").get(() => coordinates))
      view.map_data()
      using maps = restorable(sinon.spy(view.glyph, "map_data"))
      const mutations = [
        () => source.target_range.end = 50,
        () => target.source_range.start = -10,
        () => inner.source_scale = LinearScale.create({
          source_range: Range1d.create({start: 0, end: 100}),
          target_range: Range1d.create({start: 0, end: 100}),
        }),
        () => inner.source_scale.source_range.end = 200,
        () => inner.target_scale = source,
      ]
      for (const mutate of mutations) {
        maps.resetHistory()
        mutate()
        view.map_data()
        expect(view.glyph.sx).to.be.equal(scale.v_compute([10, 20]))
        view.map_data()
        expect(maps.callCount).to.be.equal(1)
      }
    })

    it("should track interpolation bins, explicit notifications, and the internal scale", async () => {
      const view = await create_glyph_renderer_view(Scatter.create(), {x: [1, 5], y: [30, 40]})
      const scale = LinearInterpolationScale.create({
        binning: [0, 1, 10],
        source_range: Range1d.create({start: 0, end: 10}),
        target_range: Range1d.create({start: 0, end: 100}),
      })
      const coordinates = new CoordinateTransform(scale, view.yscale)
      using _coordinates = restorable(sinon.stub(view, "coordinates").get(() => coordinates))
      view.map_data()
      using maps = restorable(sinon.spy(view.glyph, "map_data"))
      const mutations = [
        () => scale.binning = [0, 5, 10],
        () => {
          scale.binning[1] = 2
          scale.change.emit()
        },
        () => scale.linear_scale = LinearScale.create({
          source_range: Range1d.create({start: 0, end: 10}),
          target_range: Range1d.create({start: 0, end: 200}),
        }),
        () => scale.linear_scale.source_range.end = 20,
        () => scale.linear_scale.target_range.end = 300,
      ]
      for (const mutate of mutations) {
        maps.resetHistory()
        mutate()
        view.map_data()
        expect(view.glyph.sx).to.be.equal(scale.v_compute([1, 5]))
        view.map_data()
        expect(maps.callCount).to.be.equal(1)
      }
    })

    it("should remap while asynchronous data preparation is in flight", async () => {
      const view = await make_view()
      const glyph = view.glyph
      const source = view.model.data_source as ColumnDataSource
      let release!: () => void
      let started!: () => void
      const gate = new Promise<void>((resolve) => release = resolve)
      const active = new Promise<void>((resolve) => started = resolve)
      const set_data = view.decimated_glyph.set_data.bind(view.decimated_glyph)
      using _stub = restorable(sinon.stub(view.decimated_glyph, "set_data").callsFake(async (...args) => {
        await set_data(...args)
        started()
        await gate
      }))
      source.get_array<number>("x")[0] = 50
      const update = view._set_data()
      await active
      try {
        view.map_data()
        expect(glyph.sx).to.be.equal(view.xscale.v_compute([50, 20]))
        // A lazy hook may change derived coordinates again before it settles.
        glyph.x[0] = 60
        view.map_data()
        expect(glyph.sx).to.be.equal(view.xscale.v_compute([60, 20]))
      } finally {
        release()
        await update
      }
    })

    it("should invalidate a partially prepared batch if preparation fails", async () => {
      const view = await make_view()
      const glyph = view.glyph
      const source = view.model.data_source as ColumnDataSource
      using _stub = restorable(sinon.stub(view.decimated_glyph, "set_data").rejects(new Error("preparation failed")))
      source.get_array<number>("x")[0] = 50
      const failure = await view._set_data().then(() => null, (error: unknown) => error)
      expect(failure).to.be.instanceof(Error)
      view.map_data()
      expect(glyph.sx).to.be.equal(view.xscale.v_compute([50, 20]))
    })

    it("should invalidate mapping after preparing an individual glyph", async () => {
      const view = await make_view()
      const source = view.model.data_source as ColumnDataSource
      source.get_array<number>("x")[0] = 50
      await view.glyph.set_data(source, view.model.view.indices)
      view.map_data()
      expect(view.glyph.sx).to.be.equal(view.xscale.v_compute([50, 20]))
    })

    it("should remap derived coordinates after standalone visual preparation", async () => {
      const view = await make_view()
      const glyph = view.glyph
      using _stub = restorable(sinon.stub(glyph, "after_visuals").callsFake(() => glyph.x[0] = 50))
      view.update_visuals()
      await view.ready
      view.map_data()
      expect(glyph.sx).to.be.equal(view.xscale.v_compute([50, 20]))
    })

    it("should retry if checking mapping dependencies fails", async () => {
      const view = await make_view()
      view.xscale.source_range.setv({start: -100}, {silent: true})
      const changed_for = view.yscale.changed_for.bind(view.yscale)
      using _stub = restorable(sinon.stub(view.yscale, "changed_for").callsFake(changed_for).onFirstCall().throws(new Error("invalid scale")))
      expect(() => view.map_data()).to.throw(Error, "invalid scale")
      view.map_data()
      expect(view.glyph.sx).to.be.equal(view.xscale.v_compute([10, 20]))
    })

    for (const output_backend of ["canvas", "webgl"] as const) {
      it(`should keep independent ${output_backend} glyph states current across selection, range, and data changes`, async () => {
        const state_glyph = () => Scatter.create({x: {field: "x2"}, y: {field: "y"}, size: 20})
        const source = ColumnDataSource.create({data: {x: [10, 20], x2: [30, 40], y: [50, 60]}})
        const renderer = GlyphRenderer.create({
          data_source: source, glyph: Scatter.create({size: 20}),
          selection_glyph: state_glyph(), hover_glyph: state_glyph(), muted_glyph: state_glyph(),
        })
        const x_range = Range1d.create({start: 0, end: 100})
        const plot = XYPlot.create({
          width: 200, height: 200, output_backend, renderers: [renderer], x_range,
          y_range: Range1d.create({start: 0, end: 100}),
        })
        const {view: plot_view} = await display(plot)
        const view = plot_view.owner.get_one(renderer)
        const glyphs = [view.glyph, view.selection_glyph, view.hover_glyph!, view.muted_glyph] as Scatter["__view_type__"][]
        if (output_backend == "webgl") {
          for (const glyph of glyphs) {
            require_glglyph(glyph)
          }
        }
        using spy = restorable(sinon.spy(view.glyph, "map_data"))
        const check = (x: number[], x2: number[]) => {
          view.map_data()
          for (const glyph of glyphs) {
            expect(glyph.sx).to.be.equal(view.xscale.v_compute(glyph == view.glyph ? x : x2))
          }
        }
        source.selected.indices = [0]
        await plot_view.ready
        renderer.muted = true
        await plot_view.ready
        check([10, 20], [30, 40])
        expect(spy.callCount).to.be.equal(0)
        x_range.end = 200
        await plot_view.ready
        check([10, 20], [30, 40])
        expect(spy.callCount).to.be.equal(1)
        spy.resetHistory()
        source.patch({x: [[0, 50]], x2: [[0, 60]]})
        await plot_view.ready
        check([50, 20], [60, 40])
        expect(spy.callCount).to.be.equal(1)
        spy.resetHistory()
        renderer.data_source = ColumnDataSource.create({data: {x: [70], x2: [80], y: [90]}})
        await plot_view.ready
        check([70], [80])
        expect(spy.callCount).to.be.equal(1)
      })
    }

    it("should reuse screen coordinates on repaints and selection changes", async () => {
      const view = await make_view()
      using spy = restorable(sinon.spy(view.glyph, "map_data"))
      const {sx, sy} = view.glyph

      view.paint(view.layer.ctx)
      view.model.data_source.selected.indices = [0]
      await view.plot_view.ready
      view.paint(view.layer.ctx)

      expect(spy.callCount).to.be.equal(0)
      expect(view.glyph.sx).to.be.identical(sx)
      expect(view.glyph.sy).to.be.identical(sy)
    })

    it("should reuse independently mapped hover coordinates when inspection changes", async () => {
      const glyph = Scatter.create()
      const hover_glyph = Scatter.create({x: {field: "y"}})
      const renderer = mkrenderer(glyph)
      renderer.hover_glyph = hover_glyph
      const plot = XYPlot.create({width: 200, height: 200, renderers: [renderer]})
      const {view: plot_view} = await display(plot)
      const view = plot_view.owner.get_one(renderer)
      assert(view.hover_glyph instanceof ScatterView)
      using spy = restorable(sinon.spy(view.hover_glyph, "map_data"))
      renderer.data_source.inspected.indices = [0]
      renderer.data_source.inspect.emit([renderer, {geometry: {type: "point", sx: 10, sy: 10}}])
      await plot_view.ready
      expect(spy.callCount).to.be.equal(0)
      const hover = view.hover_glyph
      expect(hover.sx).to.be.equal(view.xscale.v_compute([1, 2, 3, 4]))
    })

    it("should remap both axes once after simultaneous range changes", async () => {
      const view = await make_view()
      using spy = restorable(sinon.spy(view.glyph, "map_data"))
      view.xscale.source_range.setv({start: 100, end: 0})
      view.yscale.source_range.setv({start: -100, end: 100})
      await view.plot_view.ready
      view.paint(view.layer.ctx)
      expect(spy.callCount).to.be.equal(1)
      const glyph = view.glyph
      expect(glyph.sx).to.be.equal(view.xscale.v_compute([10, 20]))
      expect(glyph.sy).to.be.equal(view.yscale.v_compute([30, 40]))
    })

    it("should remap after data replacement, patching, streaming, and filtering", async () => {
      const view = await make_view()
      const source = view.model.data_source as ColumnDataSource
      const glyph = view.glyph
      using maps = restorable(sinon.spy(glyph, "map_data"))
      const check = (xs: number[]) => {
        view.paint(view.layer.ctx)
        expect(glyph.sx).to.be.equal(view.xscale.v_compute(xs))
        expect(maps.callCount).to.be.equal(1)
        maps.resetHistory()
      }
      source.data = {x: [50, 60], y: [30, 40]}
      await view.plot_view.ready
      check([50, 60])
      source.patch({x: [[0, 70]]})
      await view.plot_view.ready
      check([70, 60])
      source.stream({x: [80], y: [50]})
      await view.plot_view.ready
      check([70, 60, 80])
      view.model.view.filter = IndexFilter.create({indices: [1]})
      await view.plot_view.ready
      check([60])
    })

    it("should remap after a glyph property change", async () => {
      const view = await create_glyph_renderer_view(Circle.create({radius: 5}), {x: [10], y: [20]})
      const glyph = view.glyph
      const radius = glyph.sradius[0]
      using maps = restorable(sinon.spy(glyph, "map_data"))
      glyph.model.radius = 10
      await view.plot_view.ready
      view.paint(view.layer.ctx)
      expect(glyph.sradius[0]).to.be.equal(2*radius)
      expect(maps.callCount).to.be.equal(1)
    })

    it("should remap after scale replacement and named range changes", async () => {
      const view = await make_view()
      const plot = view.plot_model
      assert(plot instanceof XYPlot)
      using maps = restorable(sinon.spy(view.glyph, "map_data"))
      plot.extra_x_ranges = {other: Range1d.create({start: 1, end: 1000})}
      view.model.x_range_name = "other"
      await view.plot_view.ready
      view.paint(view.layer.ctx)
      const glyph = view.glyph
      expect(glyph.sx).to.be.equal(view.xscale.v_compute([10, 20]))
      expect(maps.callCount).to.be.equal(1)
      maps.resetHistory()
      plot.x_scale = LogScale.create()
      await view.plot_view.ready
      view.paint(view.layer.ctx)
      expect(view.xscale).to.be.instanceof(LogScale)
      expect(glyph.sx).to.be.equal(view.xscale.v_compute([10, 20]))
      expect(maps.callCount).to.be.equal(1)
    })

    it("should remap categorical data when factors are reordered", async () => {
      const x_range = FactorRange.create({factors: ["a", "b"], range_padding: 0})
      const view = await create_glyph_renderer_view(Scatter.create(), {x: ["a", "b"], y: ["a", "b"]}, {
        axis_type: "categorical", x_range,
      })
      const glyph = view.glyph
      const sx = Array.from(glyph.sx)
      using maps = restorable(sinon.spy(glyph, "map_data"))
      x_range.factors = ["b", "a"]
      await view.plot_view.ready
      view.paint(view.layer.ctx)
      expect(Array.from(glyph.sx)).to.be.equal(sx.reverse())
      expect(maps.callCount).to.be.equal(1)
    })

    it("should remap frame-dependent geometry even with fixed custom scales", async () => {
      const view = await create_glyph_renderer_view(Ray.create(), {x: [10], y: [20]})
      const {xscale, yscale} = view
      const coordinates = new CoordinateTransform(xscale.clone(), yscale.clone())
      using _stub = restorable(sinon.stub(view, "coordinates").get(() => coordinates))
      view.map_data()
      using maps = restorable(sinon.spy(view.glyph, "map_data"))
      view.plot_model.width = 100
      await view.plot_view.ready
      view.paint(view.layer.ctx)
      const glyph = view.glyph
      const {width, height} = view.plot_view.frame.bbox
      expect(glyph.slength[0]).to.be.equal(2*(width + height))
      expect(maps.callCount).to.be.equal(1)
    })

    it("should remap when intermediate ranges of composite scales change", async () => {
      const renderer = mkrenderer(Scatter.create())
      const x_source = Range1d.create({start: 0, end: 50})
      const x_target = Range1d.create({start: 0, end: 100})
      renderer.coordinates = CoordinateMapping.create({
        x_source, x_target,
        y_source: Range1d.create({start: 0, end: 5}),
        y_target: Range1d.create({start: 0, end: 100}),
      })
      const plot = XYPlot.create({
        width: 200, height: 200, renderers: [renderer],
        x_range: Range1d.create({start: 0, end: 100}),
        y_range: Range1d.create({start: 0, end: 100}),
      })
      const {view: plot_view} = await display(plot)
      const view = plot_view.owner.get_one(renderer)
      const glyph = view.glyph as Scatter["__view_type__"]
      const sx = Array.from(glyph.sx)
      using maps = restorable(sinon.spy(glyph, "map_data"))
      x_target.end = 50
      view.paint(view.layer.ctx)
      expect(glyph.sx).to.be.equal(view.xscale.v_compute([10, 20, 30, 40]))
      expect(Array.from(glyph.sx)).to.not.be.equal(sx)
      await plot_view.ready
      view.paint(view.layer.ctx)
      expect(maps.callCount).to.be.equal(1)
      maps.resetHistory()
      x_source.end = 100
      view.paint(view.layer.ctx)
      expect(glyph.sx).to.be.equal(view.xscale.v_compute([10, 20, 30, 40]))
      await plot_view.ready
      view.paint(view.layer.ctx)
      expect(maps.callCount).to.be.equal(1)
    })

    it("should retry mapping after a failed mapping", async () => {
      const view = await make_view()
      using stub = restorable(sinon.stub(view.glyph, "map_data").onFirstCall().throws(new Error("mapping failed")))
      view.xscale.source_range.setv({start: -10}, {silent: true})
      expect(() => view.map_data()).to.throw(Error, "mapping failed")
      view.map_data()
      view.map_data()
      expect(stub.callCount).to.be.equal(2)
    })
  })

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
    return CustomJSTransform.create({args: {view}, v_func: `
      const color = view.masked != null && view.masked.count == 1 && view.masked.get(${index}) ? "red" : "blue"
      return xs.map(() => color)
    `})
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

  describe("coalesced mapping", () => {
    async function setup(output_backend: "canvas" | "webgl" = "canvas") {
      const renderer = GlyphRenderer.create({
        glyph: Scatter.create({size: 20, line_color: null, fill_color: "red"}),
        data_source: ColumnDataSource.create({data: {x: [20, 80], y: [30, 70]}}),
      })
      const plot = XYPlot.create({
        width: 300, height: 300, output_backend, renderers: [renderer],
        x_range: Range1d.create({start: 0, end: 100}),
        y_range: Range1d.create({start: 0, end: 100}),
        title: null, toolbar_location: null, min_border: 0,
      })
      const scenario = await mount_bounded(plot)
      const grv = scenario.view.owner.get_one(renderer)
      const glyph = grv.glyph as ScatterView
      if (output_backend == "webgl") {
        require_glglyph(glyph)
      }
      return {...scenario, renderer, grv, glyph}
    }

    for (const [backend, reject] of [["canvas", false], ["webgl", false], ["canvas", true], ["webgl", true]] as const) {
      it(`maps geometry derived from immediate mask visuals before the same ${backend} paint${reject ? " even when the hook fails" : ""}`, async () => {
        const {renderer, grv, glyph, view, settle, dispose} = await setup(backend)
        const error = new Error("immediate masked geometry failure")
        using log = restorable(sinon.spy(logger, "error"))
        try {
          using _hook = restorable(sinon.stub(glyph, "after_visuals").callsFake(() => {
            glyph.x[0] = renderer.view.masked == null ? 40 : 50
            if (reject && renderer.view.masked != null) {
              throw error
            }
          }))
          using maps = restorable(sinon.spy(glyph, "map_data"))
          // Both notifications change derived geometry. Map only the final
          // coordinates for this paint, including when a visual hook fails.
          renderer.view.masked = null
          view.invalidate_painters(renderer)
          view.paint()
          const ready = view.ready.then(() => null, (error: unknown) => error)
          expect(pixels(view, [50, 30])).to.be.equal([255, 0, 0, 255])
          expect(glyph.sx).to.be.equal(grv.xscale.v_compute([50, 80]))
          expect(maps.callCount).to.be.equal(1)
          expect(await ready).to.be.identical(reject ? error : null)
          expect(log.callCount).to.be.equal(reject ? 1 : 0)
          await settle()
        } finally {
          await dispose()
        }
      })
    }

    for (const reject of [false, true]) {
      it(`invalidates mapping during and after a lazy-only masked pass that ${reject ? "rejects" : "resolves"}`, async () => {
        const {renderer, grv, glyph, view, dispose} = await setup()
        let release!: () => void
        let started!: () => void
        const gate = new Promise<void>((resolve) => release = resolve)
        const active = new Promise<void>((resolve) => started = resolve)
        const error = new Error("masked geometry failure")
        using _hook = restorable(sinon.stub(glyph, "after_lazy_visuals").callsFake(async () => {
          glyph.x[0] = 40
          started()
          await gate
          glyph.x[0] = 60
          if (reject) {
            throw error
          }
        }))
        using log = restorable(sinon.spy(logger, "error"))
        let failure: unknown
        try {
          renderer.view.properties.masked.change.emit()
          // Consume any synchronous invalidation before the queued hook starts.
          grv.map_data()
          const ready = view.ready.then(() => null, (error: unknown) => error)
          await active
          try {
            grv.map_data()
            expect(glyph.sx).to.be.equal(grv.xscale.v_compute([40, 80]))
          } finally {
            release()
            failure = await ready
          }
          expect(failure).to.be.identical(reject ? error : null)
          expect(log.callCount).to.be.equal(reject ? 1 : 0)
          using maps = restorable(sinon.spy(glyph, "map_data"))
          grv.map_data()
          expect(glyph.sx).to.be.equal(grv.xscale.v_compute([60, 80]))
          grv.map_data()
          expect(maps.callCount).to.be.equal(1)
        } finally {
          release()
          await dispose()
        }
      })
    }
  })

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
    const transform = CustomJSTransform.create({v_func: `
      if (xs[0] == 99) {
        throw new Error("invalid coordinate")
      }
      return xs.map((x) => 2*x)
    `})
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
})
