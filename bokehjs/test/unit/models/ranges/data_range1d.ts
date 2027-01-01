import {expect} from "#framework/assertions"
import {display, fig} from "#framework/layouts"

import {XYPlot} from "@bokehjs/models/plots/xy_plot"
import type {RangeManager} from "@bokehjs/models/plots/range_manager"
import {DataRange1d} from "@bokehjs/models/ranges/data_range1d"
import {GlyphRenderer} from "@bokehjs/models/renderers/glyph_renderer"
import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import {Scatter} from "@bokehjs/models/glyphs/scatter"
import {BoxAnnotation} from "@bokehjs/models/annotations/box_annotation"
import type {PaddingUnits} from "@bokehjs/core/enums"
import {build_view} from "@bokehjs/core/build_views"

describe("DataRange1d", () => {

  describe("default creation", () => {
    const r = DataRange1d.create()

    it("should have start = NaN", () => {
      expect(r.start).to.be.NaN
    })

    it("should have end = NaN", () => {
      expect(r.end).to.be.NaN
    })

    it("should have min = NaN", () => {
      expect(r.min).to.be.NaN
    })

    it("should have max = NaN", () => {
      expect(r.max).to.be.NaN
    })

    it("should have flipped = false", () => {
      expect(r.flipped).to.be.false
    })

    it("should not be reversed", () => {
      expect(r.is_reversed).to.be.false
    })

    it("should be valid", () => {
      expect(r.is_valid).to.be.false
    })

    it("should have follow = null", () => {
      expect(r.follow).to.be.null
    })

    it("should have follow_interval = null", () => {
      expect(r.follow_interval).to.be.null
    })

    it("should have default_span = 2", () => {
      expect(r.default_span).to.be.equal(2)
    })

    it("should have no computed_renderers", () => {
      expect(r.computed_renderers()).to.be.equal([])
    })
  })

  describe("explicit bounds=(10,20) creation", () => {
    const r = DataRange1d.create({start: 10, end: 20})

    it("should have start = 10", () => {
      expect(r.start).to.be.equal(10)
    })

    it("should have end = 20", () => {
      expect(r.end).to.be.equal(20)
    })

    it("should have min = 10", () => {
      expect(r.min).to.be.equal(10)
    })

    it("should have max = 20", () => {
      expect(r.max).to.be.equal(20)
    })
  })

  describe("explicit inverted bounds=(20,10) creation", () => {
    const r = DataRange1d.create({start: 20, end: 10})

    it("should be reversed", () => {
      expect(r.is_reversed).to.be.true
    })
  })

  describe("explicit bounds=(NaN, NaN) creation", () => {
    const r = DataRange1d.create({start: NaN, end: NaN})

    it("should be invalid", () => {
      expect(r.is_valid).to.be.false
    })
  })

  describe("reset", () => {

    it("should reset configuration to initial values", () => {
      const r = DataRange1d.create({
        range_padding: 0.3,
        range_padding_units: "absolute",
        follow: "end",
        follow_interval: 10,
        default_span: 8,
      })
      expect(r.range_padding).to.be.equal(0.3)
      expect(r.range_padding_units).to.be.equal("absolute")
      expect(r.follow).to.be.equal("end")
      expect(r.follow_interval).to.be.equal(10)
      expect(r.default_span).to.be.equal(8)

      r.range_padding = 0.2
      r.range_padding_units = "percent" as PaddingUnits

      expect(r.range_padding).to.be.equal(0.2)
      expect(r.range_padding_units).to.be.equal("percent")
      expect(r.follow).to.be.equal("end")
      expect(r.follow_interval).to.be.equal(10)
      expect(r.default_span).to.be.equal(8)

      r.reset()

      expect(r.range_padding).to.be.equal(0.3)
      expect(r.range_padding_units).to.be.equal("absolute")
      expect(r.follow).to.be.equal("end")
      expect(r.follow_interval).to.be.equal(10)
      expect(r.default_span).to.be.equal(8)
    })

    // something must call update(...) to update (start, end)
    it("should not reset (start, end)", () => {
      const r = DataRange1d.create({start: 4, end: 10})
      r.reset()
      expect(r.start).to.be.equal(4)
      expect(r.end).to.be.equal(10)
    })

    it("should recompute (start, end) when range_padding changes", async () => {
      const y_range = DataRange1d.create({range_padding: 0, range_padding_units: "absolute"})
      const source = ColumnDataSource.create({data: {x: [0, 1], y: [1, 3]}})
      const glyph = Scatter.create({x: {field: "x"}, y: {field: "y"}})
      const renderer = GlyphRenderer.create({data_source: source, glyph})
      const p = XYPlot.create({renderers: [renderer], y_range})
      const pv = await build_view(p)
      const range_manager = (pv as any)._range_manager as RangeManager // XXX: protected

      expect(y_range.start).to.be.equal(1)
      expect(y_range.end).to.be.equal(3)
      expect(range_manager.invalidate_dataranges).to.be.false

      y_range.range_padding = 1

      expect(range_manager.invalidate_dataranges).to.be.true
      range_manager.update_dataranges()

      expect(y_range.start).to.be.equal(0)
      expect(y_range.end).to.be.equal(4)
    })

    it("should recompute (start, end) when range-defining properties change", async () => {
      const check = async (
        y_range: DataRange1d,
        y: number[],
        change: (range: DataRange1d) => void,
        expected: [number, number],
      ) => {
        const source = ColumnDataSource.create({data: {x: [0, 1], y}})
        const glyph = Scatter.create({x: {field: "x"}, y: {field: "y"}})
        const renderer = GlyphRenderer.create({data_source: source, glyph})
        const p = XYPlot.create({renderers: [renderer], y_range})
        const pv = await build_view(p)
        const range_manager = (pv as any)._range_manager as RangeManager // XXX: protected

        expect(range_manager.invalidate_dataranges).to.be.false

        change(y_range)

        expect(range_manager.invalidate_dataranges).to.be.true
        range_manager.update_dataranges()

        expect(y_range.start).to.be.equal(expected[0])
        expect(y_range.end).to.be.equal(expected[1])
      }

      await check(DataRange1d.create({range_padding: 0}), [1, 3], (range) => range.flipped = true, [3, 1])
      await check(
        DataRange1d.create({range_padding: 0, follow_interval: 1}),
        [1, 3],
        (range) => range.follow = "end",
        [2, 3],
      )
      await check(
        DataRange1d.create({range_padding: 0, follow: "end", follow_interval: 10}),
        [1, 3],
        (range) => range.follow_interval = 1,
        [2, 3],
      )
      await check(DataRange1d.create({range_padding: 0}), [2, 2], (range) => range.default_span = 4, [0, 4])

      const y_range = DataRange1d.create({range_padding: 0, only_visible: false})
      const visible_source = ColumnDataSource.create({data: {x: [0, 1], y: [1, 3]}})
      const invisible_source = ColumnDataSource.create({data: {x: [0, 1], y: [10, 12]}})
      const visible_glyph = Scatter.create({x: {field: "x"}, y: {field: "y"}})
      const invisible_glyph = Scatter.create({x: {field: "x"}, y: {field: "y"}})
      const visible_renderer = GlyphRenderer.create({data_source: visible_source, glyph: visible_glyph})
      const invisible_renderer = GlyphRenderer.create({
        data_source: invisible_source,
        glyph: invisible_glyph,
        visible: false,
      })
      const p = XYPlot.create({renderers: [visible_renderer, invisible_renderer], y_range})
      const pv = await build_view(p)
      const range_manager = (pv as any)._range_manager as RangeManager // XXX: protected

      expect(y_range.start).to.be.equal(1)
      expect(y_range.end).to.be.equal(12)
      expect(range_manager.invalidate_dataranges).to.be.false

      y_range.only_visible = true

      expect(range_manager.invalidate_dataranges).to.be.true
      range_manager.update_dataranges()

      expect(y_range.start).to.be.equal(1)
      expect(y_range.end).to.be.equal(3)
    })
  })

  describe("after renderers or annotations are removed from a plot", () => {

    it("should recompute (start, end) without the removed renderers", async () => {
      const x_range = DataRange1d.create({range_padding: 0})
      const y_range = DataRange1d.create({range_padding: 0})
      const p = fig([200, 200], {x_range, y_range})
      const r0 = p.scatter([1, 2], [1, 3])
      const r1 = p.scatter([10, 20], [10, 30])
      const {view} = await display(p)

      expect([x_range.start, x_range.end]).to.be.equal([1, 20])
      expect([y_range.start, y_range.end]).to.be.equal([1, 30])

      p.renderers = [r0]
      await view.ready
      expect([x_range.start, x_range.end]).to.be.equal([1, 2])
      expect([y_range.start, y_range.end]).to.be.equal([1, 3])

      p.renderers = [r0, r1]
      await view.ready
      expect([x_range.start, x_range.end]).to.be.equal([1, 20])
      expect([y_range.start, y_range.end]).to.be.equal([1, 30])
    })

    it("should recompute (start, end) without the removed annotations", async () => {
      const x_range = DataRange1d.create({range_padding: 0})
      const p = fig([200, 200], {x_range})
      p.scatter([1, 2], [1, 3])
      const box = BoxAnnotation.create({left: 10, right: 20})
      p.add_layout(box)
      const {view} = await display(p)

      expect([x_range.start, x_range.end]).to.be.equal([1, 20])

      p.center = p.center.filter((r) => r != box)
      await view.ready
      expect([x_range.start, x_range.end]).to.be.equal([1, 2])

      p.add_layout(box)
      await view.ready
      expect([x_range.start, x_range.end]).to.be.equal([1, 20])
    })

    it("should keep a range the user has changed", async () => {
      const x_range = DataRange1d.create({range_padding: 0})
      const p = fig([200, 200], {x_range})
      const r0 = p.scatter([1, 2], [1, 3])
      p.scatter([10, 20], [10, 30])
      const {view} = await display(p)

      x_range.setv({start: 5, end: 15})
      x_range.have_updated_interactively = true
      p.renderers = [r0]
      await view.ready
      expect([x_range.start, x_range.end]).to.be.equal([5, 15])
    })
  })

  describe("computed_renderers", () => {

    it("should add renderers from one plot", async () => {
      const r1 = DataRange1d.create()
      const g1 = GlyphRenderer.create({data_source: ColumnDataSource.create(), glyph: Scatter.create()})
      const p1 = XYPlot.create({renderers: [g1], x_range: r1})
      await build_view(p1)
      expect(r1.computed_renderers()).to.be.equal([g1])

      const r2 = DataRange1d.create()
      const g2 = GlyphRenderer.create({data_source: ColumnDataSource.create(), glyph: Scatter.create()})
      const p2 = XYPlot.create({renderers: [g1, g2], x_range: r2})
      await build_view(p2)
      expect(r2.computed_renderers()).to.be.equal([g1, g2])
    })

    it("should add renderers from multiple plot", async () => {
      const r = DataRange1d.create()

      const g1 = GlyphRenderer.create({data_source: ColumnDataSource.create(), glyph: Scatter.create()})
      const p1 = XYPlot.create({renderers: [g1], x_range: r})
      await build_view(p1)

      const g2 = GlyphRenderer.create({data_source: ColumnDataSource.create(), glyph: Scatter.create()})
      const p2 = XYPlot.create({renderers: [g2], x_range: r})
      await build_view(p2)

      expect(r.computed_renderers()).to.be.equal([g1, g2])
    })

    it("should respect user-set renderers", async () => {
      const g1 = GlyphRenderer.create({data_source: ColumnDataSource.create(), glyph: Scatter.create()})
      const g2 = GlyphRenderer.create({data_source: ColumnDataSource.create(), glyph: Scatter.create()})

      const r = DataRange1d.create({renderers: [g2]})

      const p1 = XYPlot.create({renderers: [g1], x_range: r})
      await build_view(p1)

      const p2 = XYPlot.create({renderers: [g2], x_range: r})
      await build_view(p2)

      expect(r.computed_renderers()).to.be.equal([g2])
    })
  })

  describe("_compute_range", () => {

    it("should use default_span when max=min", () => {
      const r0 = DataRange1d.create()
      expect(r0._compute_range(3, 3)).to.be.equal([2, 4])

      const r1 = DataRange1d.create({default_span: 4})
      expect(r1._compute_range(3, 3)).to.be.equal([1, 5])

      const r2 = DataRange1d.create({default_span: 4, range_padding: 0})
      expect(r2._compute_range(3, 3)).to.be.equal([1, 5])
    })

    it("should use default_span as powers of 10 when scale_hint='log'", () => {
      const r0 = DataRange1d.create({scale_hint: "log"})
      expect(r0._compute_range(100, 100)).to.be.similar([9.988493699365053, 1001.1519555381683])

      const r1 = DataRange1d.create({scale_hint: "log", default_span: 4})
      expect(r1._compute_range(100, 100)).to.be.similar([0.9988493699365047, 10011.519555381703])
    })

    it("should swap max, min when flipped", () => {
      const r = DataRange1d.create({flipped: true})
      expect(r._compute_range(3, 3)).to.be.equal([4, 2])
    })

    it("should follow min when follow=start and not flipped", () => {
      const r = DataRange1d.create({range_padding: 0, follow: "start", follow_interval: 4})
      expect(r._compute_range(1, 3)).to.be.equal([1, 3])
      expect(r._compute_range(1, 7)).to.be.equal([1, 5])
    })

    it("should follow max when follow=start and flipped", () => {
      const r = DataRange1d.create({range_padding: 0, follow: "start", follow_interval: 4, flipped: true})
      expect(r._compute_range(1, 3)).to.be.equal([3, 1])
      expect(r._compute_range(1, 7)).to.be.equal([7, 3])
    })

    it("should follow max when follow=end and not flipped", () => {
      const r = DataRange1d.create({range_padding: 0, follow: "end", follow_interval: 4})
      expect(r._compute_range(1, 3)).to.be.equal([1, 3])
      expect(r._compute_range(1, 7)).to.be.equal([3, 7])
    })

    it("should follow min when follow=end and flipped", () => {
      const r = DataRange1d.create({range_padding: 0, follow: "end", follow_interval: 4, flipped: true})
      expect(r._compute_range(1, 3)).to.be.equal([3, 1])
      expect(r._compute_range(1, 7)).to.be.equal([5, 1])
    })

    it("should apply percentage range_padding", () => {
      const r0 = DataRange1d.create({range_padding: 0.5})
      expect(r0._compute_range(1, 3)).to.be.equal([0.5, 3.5])

      const r1 = DataRange1d.create({range_padding: 0})
      expect(r1._compute_range(1, 3)).to.be.equal([1, 3])
    })

    it("should apply absolute range_padding", () => {
      const r0 = DataRange1d.create({range_padding: 0.2, range_padding_units: "absolute"})
      expect(r0._compute_range(1, 3)).to.be.equal([0.8, 3.2])

      const r1 = DataRange1d.create({range_padding: 0, range_padding_units: "absolute"})
      expect(r1._compute_range(1, 3)).to.be.equal([1, 3])
    })

    it("should apply range_padding logly when scale_hint='log'", () => {
      const r0 = DataRange1d.create({range_padding: 0.5, scale_hint: "log"})
      expect(r0._compute_range(0.01, 10)).to.be.similar([0.0017782794100389264, 56.23413251903488])

      const r1 = DataRange1d.create({range_padding: 0, scale_hint: "log"})
      expect(r1._compute_range(0.01, 10)).to.be.similar([0.01, 10])

      const r2 = DataRange1d.create({range_padding: 0.5, range_padding_units: "absolute", scale_hint: "log"})
      expect(r2._compute_range(1, 10)).to.be.similar([0.5, 10.5])

      const r3 = DataRange1d.create({range_padding: 0, range_padding_units: "absolute", scale_hint: "log"})
      expect(r3._compute_range(1, 10)).to.be.similar([1, 10])
    })

    it("should apply min_interval and max_interval", () => {
      const r0 = DataRange1d.create({min_interval: 6, range_padding: 0})
      expect(r0._compute_range(1, 5)).to.be.equal([0, 6])

      const r1 = DataRange1d.create({max_interval: 2, range_padding: 0})
      expect(r1._compute_range(1, 5)).to.be.equal([2, 4])
    })

    it("should apply min_interval and max_interval with scale_hint='log'", () => {
      const r0 = DataRange1d.create({min_interval: 4, range_padding: 0, scale_hint: "log"})
      expect(r0._compute_range(10, 1000)).to.be.equal([1, 10000])

      const r1 = DataRange1d.create({max_interval: 1, range_padding: 0, scale_hint: "log"})
      expect(r1._compute_range(1, 1000)).to.be.equal([10, 100])
    })
  })

  describe("_compute_min_max", () => {

    it("should compute max/min for dimension of a single plot_bounds", async () => {
      const r = DataRange1d.create()
      const p = XYPlot.create({visible: true, x_range: r})
      const pv = await build_view(p)

      const bounds = new Map([
        [pv, {x0: 0, x1: 10, y0: 5, y1: 6}],
      ])
      expect(r._compute_min_max(bounds, 0)).to.be.equal([0, 10])
      expect(r._compute_min_max(bounds, 1)).to.be.equal([5, 6])
    })

    it("should compute max/min for dimension of multiple plot_bounds", async () => {
      const r = DataRange1d.create()

      const p0 = XYPlot.create({visible: true, x_range: r})
      const p1 = XYPlot.create({visible: true, x_range: r})
      const p2 = XYPlot.create({visible: true, x_range: r})

      const pv0 = await build_view(p0)
      const pv1 = await build_view(p1)
      const pv2 = await build_view(p2)

      const bounds0 = new Map([
        [pv0, {x0: 0, x1: 10, y0: 5, y1: 6}],
        [pv1, {x0: 0, x1: 15, y0: 5.5, y1: 5.6}],
      ])
      expect(r._compute_min_max(bounds0, 0)).to.be.equal([0, 15])
      expect(r._compute_min_max(bounds0, 1)).to.be.equal([5, 6])

      const bounds1 = new Map([
        [pv0, {x0: 0, x1: 10, y0: 5, y1: 6}],
        [pv1, {x0: 0, x1: 15, y0: 5.5, y1: 5.6}],
        [pv2, {x0: -10, x1: 15, y0: 0, y1: 2}],
      ])
      expect(r._compute_min_max(bounds1, 0)).to.be.equal([-10, 15])
      expect(r._compute_min_max(bounds1, 1)).to.be.equal([0, 6])
    })
  })

  describe("_computed_plot_bounds", () => {

    it("should compute bounds from configured renderers", () => {
      const r = DataRange1d.create()

      const g1 = GlyphRenderer.create()
      const g2 = GlyphRenderer.create()
      const g3 = GlyphRenderer.create()

      const bounds = new Map([
        [g1, {x0: 0, x1: 10, y0: 5, y1: 6}],
        [g2, {x0: 0, x1: 15, y0: 5.5, y1: 5.6}],
        [g3, {x0: -10, x1: 15, y0: 0, y1: 2}],
      ])

      expect(r._compute_plot_bounds([g1], bounds)).to.be.equal({x0: 0, x1: 10, y0: 5, y1: 6})
      expect(r._compute_plot_bounds([g1, g2], bounds)).to.be.equal({x0: 0, x1: 15, y0: 5, y1: 6})
    })

    it("should use invisible renderers by default", () => {
      const r = DataRange1d.create()

      const g1 = GlyphRenderer.create({visible: false})
      const g2 = GlyphRenderer.create()
      const g3 = GlyphRenderer.create()

      const bounds = new Map([
        [g1, {x0: 0, x1: 10, y0: 5, y1: 6}],
        [g2, {x0: 0, x1: 15, y0: 5.5, y1: 5.6}],
        [g3, {x0: -10, x1: 15, y0: 0, y1: 2}],
      ])

      expect(r._compute_plot_bounds([g1], bounds)).to.be.equal({x0: 0, x1: 10, y0: 5, y1: 6})
      expect(r._compute_plot_bounds([g1, g2], bounds)).to.be.equal({x0: 0, x1: 15, y0: 5, y1: 6})
    })

    it("should skip invisible renderers if only_visible=false", () => {
      const r = DataRange1d.create({only_visible: true})

      const g1 = GlyphRenderer.create()
      const g2 = GlyphRenderer.create({visible: false})
      const g3 = GlyphRenderer.create()

      const bounds = new Map([
        [g1, {x0: 0, x1: 10, y0: 5, y1: 6}],
        [g2, {x0: 0, x1: 15, y0: 5.5, y1: 5.6}],
        [g3, {x0: -10, x1: 15, y0: 0, y1: 2}],
      ])

      expect(r._compute_plot_bounds([g1], bounds)).to.be.equal({x0: 0, x1: 10, y0: 5, y1: 6})
      expect(r._compute_plot_bounds([g1, g2], bounds)).to.be.equal({x0: 0, x1: 10, y0: 5, y1: 6})
    })
  })

  describe("update", () => {

    it("should update its start and end values", async () => {
      const r = DataRange1d.create()
      const g = GlyphRenderer.create({data_source: ColumnDataSource.create(), glyph: Scatter.create()})
      const p = XYPlot.create({renderers: [g], x_range: r})
      const pv = await build_view(p)

      const bounds = new Map([
        [g, {x0: -10, x1: -6, y0: 5, y1: 6}],
      ])

      r.update(bounds, 0, pv)
      expect(r.start).to.be.equal(-10.2)
    })

    it("should not update its start or end values to NaN when log", async () => {
      const r = DataRange1d.create({scale_hint: "log"})
      const g = GlyphRenderer.create({data_source: ColumnDataSource.create(), glyph: Scatter.create()})
      const p = XYPlot.create({renderers: [g], x_range: r})
      const pv = await build_view(p)

      const bounds = new Map([
        [g, {x0: Infinity, x1: -Infinity, y0: 5, y1: 6}],
      ])

      r.update(bounds, 0, pv)
      expect(r.start).to.not.be.NaN
      expect(r.end).to.not.be.NaN
    })
  })

  describe("changing model attribute", () => {

  })

  describe("adjust_bounds_for_aspect", () => {
    it("should preserve y axis when it is larger", () => {
      const r = DataRange1d.create()
      const bounds = r.adjust_bounds_for_aspect({x0: 0, x1: 1, y0: 0, y1: 2}, 4)

      expect(bounds.x0).to.be.equal(-3.5)
      expect(bounds.x1).to.be.equal(4.5)
      expect(bounds.y0).to.be.equal(0)
      expect(bounds.y1).to.be.equal(2)
    })

    it("should preserve x axis when it is larger", () => {
      const r = DataRange1d.create()
      const bounds = r.adjust_bounds_for_aspect({x0: 0, x1: 8, y0: 0, y1: 1}, 4)

      expect(bounds.x0).to.be.equal(0)
      expect(bounds.x1).to.be.equal(8)
      expect(bounds.y0).to.be.equal(-0.5)
      expect(bounds.y1).to.be.equal(1.5)
    })

    it("should maintain match_aspect after interactive zoom when frame aspect changes (issue #14400)", async () => {
      const p = fig([400, 400], {match_aspect: true})
      p.circle([0], [0], 1)
      const {view} = await display(p)

      const xr = p.x_range as DataRange1d
      const yr = p.y_range as DataRange1d
      const ratio0 = (xr.span / view.frame.bbox.width) / (yr.span / view.frame.bbox.height)
      expect(ratio0).to.be.similar(1.0, 1e-2)

      // Simulate interactive zoom around (0, -1) preserving aspect ratio
      const x_center = 0
      const y_center = -1
      const half_y = 0.05
      const half_x = half_y * (view.frame.bbox.width / view.frame.bbox.height)
      view.update_range({
        xrs: new Map([[xr, {start: x_center - half_x, end: x_center + half_x}]]),
        yrs: new Map([[yr, {start: y_center - half_y, end: y_center + half_y}]]),
      })
      await view.ready
      expect(xr.have_updated_interactively).to.be.true

      // Simulate wider y-axis tick labels shrinking frame width while height stays constant
      p.min_border_left = 100
      await view.ready

      const ratio1 = (xr.span / view.frame.bbox.width) / (yr.span / view.frame.bbox.height)
      expect(ratio1).to.be.similar(1.0, 1e-2)
      // Must stay zoomed near (0, -1), not reset to full data bounds
      expect(yr.span).to.be.below(0.5)
    })
  })
})
