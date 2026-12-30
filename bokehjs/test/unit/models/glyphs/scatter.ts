import {expect, expect_instanceof} from "#framework/assertions"
import {display, fig} from "#framework/layouts"
import {restorable} from "#framework/util"
import * as sinon from "sinon"

import {create_glyph_renderer_view, create_glyph_view} from "./_util"
import {Scatter, ScatterView} from "@bokehjs/models/glyphs/scatter"
import {Marker, MarkerView} from "@bokehjs/models/glyphs/marker"
import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import type {Context2d} from "@bokehjs/core/util/canvas"
import type {VectorVisuals} from "@bokehjs/models/glyphs/defs"
import {settings} from "@bokehjs/core/settings"
import type {Geometry} from "@bokehjs/core/geometry"
import {Range1d} from "@bokehjs/models/ranges/range1d"
import {FactorRange} from "@bokehjs/models/ranges/factor_range"
import {Dodge} from "@bokehjs/models/transforms/dodge"
import {Jitter} from "@bokehjs/models/transforms/jitter"
import {CustomJSTransform} from "@bokehjs/models/transforms/customjs_transform"
import {defer} from "@bokehjs/core/util/defer"

describe("Glyph (using Scatter as a concrete Glyph)", () => {

  describe("GlyphView", () => {
    let stub: sinon.SinonStub
    let glyph: Scatter

    before_each(() => {
      stub = sinon.stub((ScatterView.prototype as any), "_bounds").callsFake((bounds) => bounds) // XXX: protected

      glyph = Scatter.create({
        x: {field: "x"},
        y: {field: "y"},
      })
    })

    after_each(() => {
      stub.restore()
    })

    it("should calculate bounds based on data", async () => {
      const data = {x: [1, 2, 3, 4], y: [-20, 10, 0, 30]}
      const glyph_view = await create_glyph_view(glyph, data)
      const bounds = glyph_view.bounds()

      expect(bounds).to.be.equal({x0: 1, y0: -20, x1: 4, y1: 30})
    })

    it("should calculate bounds based on data in an x-axis window", async () => {
      const data = {x: [1, 2, 3, 4], y: [-20, 10, 0, 30]}
      const glyph_view = await create_glyph_view(glyph, data, {x_range: Range1d.create({start: 1.5, end: 3.5})})
      const bounds = glyph_view.bounds("x")

      expect(bounds).to.be.equal({x0: 2, y0: 0, x1: 3, y1: 10})
    })

    it("should calculate bounds based on data in a y-axis window", async () => {
      const data = {x: [1, 2, 3, 4], y: [-20, 10, 0, 30]}
      const glyph_view = await create_glyph_view(glyph, data, {y_range: Range1d.create({start: -1, end: 12})})
      const bounds = glyph_view.bounds("y")

      expect(bounds).to.be.equal({x0: 2, y0: 0, x1: 3, y1: 10})
    })

    it("should calculate log bounds based on data values > 0", async () => {
      const data = {x: [1, 2, 3, 4], y: [-20, 0, 10, 30]}
      const glyph_view = await create_glyph_view(glyph, data)
      const log_bounds = glyph_view.log_bounds()

      expect(log_bounds).to.be.equal({x0: 1, y0: 10, x1: 4, y1: 30})
    })

    it("should calculate log bounds when NaNs are present", async () => {
      const data = {x: [1, 2, 3, 4], y: [-20, 0, 10, NaN]}
      const glyph_view = await create_glyph_view(glyph, data)
      const log_bounds = glyph_view.log_bounds()

      expect(log_bounds).to.be.equal({x0: 1, y0: 10, x1: 3, y1: 10})
    })

    it("should hit rects against an index", async () => {
      const data = {x: [20, 40, 60], y: [10, 10, 50]}
      const glyph = Scatter.create({
        x: {field: "x"},
        y: {field: "y"},
      })

      const glyph_view = await create_glyph_view(glyph, data, {axis_type: "linear"})

      const geometry1: Geometry = {type: "rect", sx0: 0,  sy0: 200, sx1: 40,  sy1: 180}
      const geometry2: Geometry = {type: "rect", sx0: 60, sy0: 210, sx1: 80,  sy1: 150}
      const geometry3: Geometry = {type: "rect", sx0: 0,  sy0:  50, sx1: 200, sy1:  59}

      const result1 = glyph_view.hit_test(geometry1)
      const result2 = glyph_view.hit_test(geometry2)
      const result3 = glyph_view.hit_test(geometry3)

      expect(result1?.indices).to.be.equal([0])
      expect(result2?.indices).to.be.equal([1])
      expect(result3?.indices).to.be.equal([])
    })
  })
})

describe("MarkerView subclasses", () => {
  for (const output_backend of ["canvas", "webgl"] as const) {
    it(`uses the inherited single-marker rendering hook on ${output_backend}`, async () => {
      using _force_webgl = restorable(sinon.stub(settings, "force_webgl").get(() => false))
      const render_one = sinon.spy((_ctx: Context2d, _i: number, _r: number, _visuals: VectorVisuals) => {})

      class CustomMarkerView extends MarkerView {
        protected override _render_one = render_one
      }

      class CustomMarker extends Marker {
        declare __view_type__: CustomMarkerView

        static {
          this.prototype.default_view = CustomMarkerView
        }
      }

      const plot = fig([200, 200], {x_range: [0, 100], y_range: [0, 100], output_backend})
      const glyph = CustomMarker.create({x: {field: "x"}, y: {field: "y"}})
      const source = ColumnDataSource.create({data: {x: [50], y: [50]}})
      const renderer = plot.add_glyph(glyph, source)
      const {view} = await display(plot)
      expect(view.owner.get_one(renderer).glyph.has_webgl()).to.be.false
      expect(render_one.called).to.be.true
    })
  }
})

describe("Scatter", () => {

  it("calls custom-marker definitions with their Cartesian owner", async () => {
    const contextual: Scatter[] = []
    const annotated: Scatter[] = []
    const glyph = Scatter.create({
      marker: {field: "marker"},
      defs: {
        "@contextual": (obj) => { contextual.push(obj) },
        "@annotated": (obj: Scatter) => { annotated.push(obj) },
      },
    })
    await create_glyph_view(glyph, {x: [1, 2], y: [3, 4], marker: ["@contextual", "@annotated"]})
    expect(contextual.includes(glyph)).to.be.true
    expect(annotated.includes(glyph)).to.be.true
  })

  describe("ScatterView", () => {
    let glyph: Scatter

    before_each(() => {
      glyph = Scatter.create({
        x: {field: "x"},
        y: {field: "y"},
        size: 10,
      })
    })

    it("should calculate bounds based on data", async () => {
      const data = {x: [0, 1, 2, 3], y: [0, 1, 2, 3]}
      const glyph_view = await create_glyph_view(glyph, data)
      const bounds = glyph_view.bounds()

      expect(bounds).to.be.equal({x0: 0, y0: 0, x1: 3, y1: 3})
    })

    it("should calculate bounds based on data in an x-axis window", async () => {
      const data = {x: [1, 2, 3, 4], y: [-20, 10, 0, 30]}
      const glyph_view = await create_glyph_view(glyph, data, {x_range: Range1d.create({start: 1.5, end: 3.5})})
      const bounds = glyph_view.bounds("x")

      expect(bounds).to.be.equal({x0: 2, y0: 0, x1: 3, y1: 10})
    })

    it("should calculate bounds based on data in a y-axis window", async () => {
      const data = {x: [1, 2, 3, 4], y: [-20, 10, 0, 30]}
      const glyph_view = await create_glyph_view(glyph, data, {y_range: Range1d.create({start: -1, end: 12})})
      const bounds = glyph_view.bounds("y")

      expect(bounds).to.be.equal({x0: 2, y0: 0, x1: 3, y1: 10})
    })

    it("should calculate log bounds based on data values > 0", async () => {
      const data = {x: [1, 2, 3, 4], y: [-20, 0, 10, 30]}
      const glyph_view = await create_glyph_view(glyph, data)
      const log_bounds = glyph_view.log_bounds()

      expect(log_bounds).to.be.equal({x0: 1, y0: 10, x1: 4, y1: 30})
    })

    it("should calculate log bounds based on data", async () => {
      const data = {x: [0, 1, 2, 3], y: [0, 1, 2, 3]}
      const glyph_view = await create_glyph_view(glyph, data)
      const log_bounds = glyph_view.log_bounds()

      expect(log_bounds).to.be.equal({x0: 1, y0: 1, x1: 3, y1: 3})
    })

    it("should calculate bounds from ISO date strings without changing source data", async () => {
      const dates = ["2024-01-01", "2024-01-02"]
      const expected_dates = [...dates]
      const glyph_view = await create_glyph_view(glyph, {x: dates, y: [1, 2]})

      expect(glyph_view.bounds()).to.be.equal({x0: Date.UTC(2024, 0, 1), y0: 1, x1: Date.UTC(2024, 0, 2), y1: 2})
      expect(glyph_view.renderer.model.data_source.get_field("x")).to.be.equal(expected_dates)
    })

    it("should materialize ISO date strings before coordinate transforms", async () => {
      const dates = ["2024-01-01", "2024-01-02"]
      const expected_dates = [...dates]
      const glyph = Scatter.create({x: {field: "x", transform: Dodge.create({value: 1000})}, y: {field: "y"}})
      const glyph_view = await create_glyph_view(glyph, {x: dates, y: [1, 2]})

      expect([...glyph_view.x]).to.be.equal([Date.UTC(2024, 0, 1) + 1000, Date.UTC(2024, 0, 2) + 1000])
      expect(glyph_view.renderer.model.data_source.get_field("x")).to.be.equal(expected_dates)
    })

    it("should pass raw ISO strings to custom transforms before materializing their result", async () => {
      const dates = ["2024-01-01", "2024-01-02"]
      const expected_dates = [...dates]
      const glyph = Scatter.create({
        x: {field: "x", transform: CustomJSTransform.create({v_func: "return xs.map(x => Date.parse(x))"})},
        y: {field: "y"},
      })
      const glyph_view = await create_glyph_view(glyph, {x: dates, y: [1, 2]})

      expect([...glyph_view.x]).to.be.equal([Date.UTC(2024, 0, 1), Date.UTC(2024, 0, 2)])
      expect(glyph_view.renderer.model.data_source.get_field("x")).to.be.equal(expected_dates)
    })

    it("should pass raw strings to custom transforms using string operations", async () => {
      const dates = ["2024-01-01", "2024-02-01"]
      const glyph = Scatter.create({
        x: {field: "x", transform: CustomJSTransform.create({v_func: "return xs.map(x => x.slice(5, 7))"})},
        y: {field: "y"},
      })
      const glyph_view = await create_glyph_view(glyph, {x: dates, y: [1, 2]})

      expect([...glyph_view.x]).to.be.equal(["01", "02"] as any)
    })

    it("should materialize ISO strings returned by custom transforms", async () => {
      const dates = ["2024-01-01", "2024-01-02"]
      const expected_dates = [...dates]
      const glyph = Scatter.create({
        x: {field: "x", transform: CustomJSTransform.create({v_func: "return xs.map(x => x)"})},
        y: {field: "y"},
      })
      const glyph_view = await create_glyph_view(glyph, {x: dates, y: [1, 2]})

      expect([...glyph_view.x]).to.be.equal([Date.UTC(2024, 0, 1), Date.UTC(2024, 0, 2)])
      expect(glyph_view.renderer.model.data_source.get_field("x")).to.be.equal(expected_dates)
    })

    it("should pass raw date-looking factors to factor-range dodge transforms", async () => {
      const factors = ["2024-01-01", "2024-01-02"]
      const transform_range = FactorRange.create({factors})
      const glyph = Scatter.create({
        x: {field: "x", transform: Dodge.create({value: 0.5, range: transform_range})},
        y: {field: "y"},
      })
      const glyph_view = await create_glyph_view(glyph, {x: factors, y: [1, 2]}, {x_range: Range1d.create({start: 0, end: 3})})

      expect([...glyph_view.x]).to.be.equal([1, 2])
    })

    it("should pass raw date-looking factors to factor-range jitter transforms", async () => {
      const factors = ["2024-01-01", "2024-01-02"]
      const transform_range = FactorRange.create({factors})
      const glyph = Scatter.create({
        x: {field: "x", transform: Jitter.create({width: 0, range: transform_range})},
        y: {field: "y"},
      })
      const glyph_view = await create_glyph_view(glyph, {x: factors, y: [1, 2]}, {x_range: Range1d.create({start: 0, end: 3})})

      expect([...glyph_view.x]).to.be.equal([0.5, 1.5])
    })

    it("should materialize dates in mixed numeric coordinate columns regardless of order", async () => {
      const values = [null, NaN, 1704110400000, "2024-01-02"]
      const reversed = [...values].reverse()
      const expected_values = [...values]
      const expected_reversed = [...reversed]
      const first = await create_glyph_view(Scatter.create({x: {field: "x"}, y: {field: "y"}}), {x: values as any, y: [0, 1, 2, 3]})
      const second = await create_glyph_view(Scatter.create({x: {field: "x"}, y: {field: "y"}}), {x: reversed as any, y: [0, 1, 2, 3]})

      expect([...first.x]).to.be.equal([null, NaN, 1704110400000, Date.UTC(2024, 0, 2)] as any)
      expect([...second.x]).to.be.equal([Date.UTC(2024, 0, 2), 1704110400000, NaN, null] as any)
      expect(first.renderer.model.data_source.get_field("x")).to.be.equal(expected_values)
      expect(second.renderer.model.data_source.get_field("x")).to.be.equal(expected_reversed)
    })

    it("should not normalize invalid ISO-looking calendar dates", async () => {
      const dates = ["2024-02-29", "2024-02-30", "2023-02-29", "2024-04-31"]
      const expected_dates = [...dates]
      const glyph_view = await create_glyph_view(glyph, {x: dates, y: [0, 1, 2, 3]})

      expect([...glyph_view.x]).to.be.equal([Date.UTC(2024, 1, 29), "2024-02-30", "2023-02-29", "2024-04-31"] as any)
      expect(glyph_view.renderer.model.data_source.get_field("x")).to.be.equal(expected_dates)
    })

    it("should preserve date-looking categorical factors", async () => {
      const factors = ["2024-01-01", "a"]
      const expected_factors = [...factors]
      const x_range = FactorRange.create({factors})
      const glyph_view = await create_glyph_view(glyph, {x: factors, y: [1, 2]}, {axis_type: "categorical", x_range})

      expect([...glyph_view.x]).to.be.equal([...x_range.v_synthetic(factors)])
      expect(glyph_view.renderer.model.data_source.get_field("x")).to.be.equal(expected_factors)
    })

    it("should materialize date coordinates after source updates", async () => {
      const renderer_view = await create_glyph_renderer_view(glyph, {x: [0, 1], y: [0, 1]})
      const glyph_view = renderer_view.glyph as ScatterView
      const source = renderer_view.model.data_source
      expect_instanceof(source, ColumnDataSource)
      const expect_dates = (values: number[]) => expect([...glyph_view.x]).to.be.equal(values)

      source.data = {x: ["2024-01-01", "2024-01-02"], y: [0, 1]} as any
      await defer()
      expect_dates([Date.UTC(2024, 0, 1), Date.UTC(2024, 0, 2)])

      source.data = {x: [0], y: [0]} as any
      await defer()
      source.stream({x: ["2024-01-02"], y: [1]})
      await defer()
      expect_dates([0, Date.UTC(2024, 0, 2)])

      source.data = {x: [0, 1], y: [0, 1]} as any
      await defer()
      source.patch({x: [[1, "2024-01-02"]]} as any)
      await defer()
      expect_dates([0, Date.UTC(2024, 0, 2)])

      source.data = {x: [0, 1], y: [0, 1]} as any
      await defer()
      source.get_array<any>("x")[0] = "2024-01-01"
      source.change.emit()
      await defer()
      expect_dates([Date.UTC(2024, 0, 1), 1])
    })

    describe("hit-testing", () => {

      describe("_hit_point", () => {

        it("should return indices of the scatter that was hit", async () => {
          const data = {x: [60, 100, 140], y: [60, 100, 140]}
          const glyph_view = await create_glyph_view(glyph, data, {axis_type: "linear"})

          const {x_scale, y_scale} = glyph_view.parent.coordinates
          function compute(x: number, y: number) {
            return {sx: x_scale.compute(x), sy: y_scale.compute(y)}
          }

          const geometry1: Geometry = {type: "point", ...compute(60, 60)}
          const geometry2: Geometry = {type: "point", ...compute(102, 98)}
          const geometry3: Geometry = {type: "point", ...compute(12, 9)}

          const result1 = glyph_view.hit_test(geometry1)
          const result2 = glyph_view.hit_test(geometry2)
          const result3 = glyph_view.hit_test(geometry3)

          expect(result1?.indices).to.be.equal([0])
          expect(result2?.indices).to.be.equal([1])
          expect(result3?.indices).to.be.equal([])
        })
      })
    })
  })
})
