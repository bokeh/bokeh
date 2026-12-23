import {expect} from "#framework/assertions"
import {display, fig} from "#framework/layouts"
import {Geometry} from "@bokehjs/models/glyphs/geometry"
import type {GeometryView} from "@bokehjs/models/glyphs/geometry"
import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import {ndarray} from "@bokehjs/core/util/ndarray"
import {FactorRange} from "@bokehjs/models/ranges/factor_range"

const {abs} = Math

describe("Geometry coordinates", () => {
  for (const backend of ["canvas", "webgl"] as const) {
    for (const type of ["Polygon", "MultiPolygon"] as const) {
      it(`renders shaped ${type} coordinates on ${backend}`, async () => {
        const shape = type == "Polygon" ? [1, 3, 2] : [1, 1, 3, 2]
        const coordinates = ndarray(new Float64Array([0, 0, 2, 0, 0, 2]), {shape})
        const source = ColumnDataSource.create({data: {geometry: [{type, coordinates}]}})
        const plot = fig([300, 300], {x_range: [-1, 3], y_range: [-1, 3], output_backend: backend})
        const renderer = plot.add_glyph(Geometry.create({geometry: {field: "geometry"}}), source)
        const {view} = await display(plot)
        const glyph = view.owner.get_one(renderer).glyph as GeometryView
        expect(glyph.screen_coordinates(0)[0].length).to.be.equal(6)
        expect(glyph.hit_test({type: "point", sx: glyph.renderer.xscale.compute(0.5), sy: glyph.renderer.yscale.compute(0.5)})!.indices).to.be.equal([0])
      })
    }

    for (const axis of ["x", "y"] as const) {
      it(`materializes categorical offsets and datetime coordinates on ${axis} with ${backend}`, async () => {
        const range = FactorRange.create({factors: ["a", "b"]})
        const options = axis == "x" ? {x_range: range, y_range: [0, 3] as [number, number]} : {y_range: range, x_range: [0, 3] as [number, number]}
        const plot = fig([300, 300], {...options, output_backend: backend})
        const coordinates = [["a", 0.1], ["b", -0.1], ["b", 0.2]]
        const positions = coordinates.map((category, i) => axis == "x" ? [category, i] : [i, category])
        const source = ColumnDataSource.create({data: {geometry: [{type: "Polygon", coordinates: [positions]}]}})
        const renderer = plot.add_glyph(Geometry.create({geometry: {field: "geometry"}}), source)
        const {view} = await display(plot)
        const glyph = view.owner.get_one(renderer).glyph as GeometryView
        expect(glyph.screen_coordinates(0)[0].every(Number.isFinite)).to.be.true
        expect(source.get("geometry")[0]).to.be.equal({type: "Polygon", coordinates: [positions]})
        const dates = [["2024-01-01", "2024-01-02", "2024-01-01"]]
        const date_range: [number, number] = [Date.UTC(2023, 11, 31), Date.UTC(2024, 0, 3)]
        const dated_plot = fig([300, 300], {
          output_backend: backend,
          x_range: axis == "x" ? date_range : [0, 3], y_range: axis == "y" ? date_range : [0, 3],
        })
        const dated_positions = dates[0].map((date, i) => axis == "x" ? [date, i] : [i, date])
        const dated_source = ColumnDataSource.create({data: {geometry: [{type: "Polygon", coordinates: [dated_positions]}]}})
        const dated_renderer = dated_plot.add_glyph(Geometry.create({geometry: {field: "geometry"}}), dated_source)
        const dated = await display(dated_plot)
        const dated_glyph = dated.view.owner.get_one(dated_renderer).glyph as GeometryView
        expect(dated_glyph.screen_coordinates(0)[0].every(Number.isFinite)).to.be.true
        const first = dated_glyph.screen_coordinates(0)[0][axis == "x" ? 0 : 1]
        const scale = axis == "x" ? dated_glyph.renderer.xscale : dated_glyph.renderer.yscale
        expect(abs(first - scale.compute(Date.UTC(2024, 0, 1)))).to.be.below(1e-4)
        expect(dated_source.get("geometry")[0]).to.be.equal({type: "Polygon", coordinates: [dated_positions]})
      })
    }
  }
})

describe("Geometry missing coordinates", () => {
  for (const output_backend of ["canvas", "webgl"] as const) {
    it(`keeps missing-value rendering and hit testing consistent on ${output_backend}`, async () => {
      const source = ColumnDataSource.create({
        data: {
          geometry: [{
            type: "Polygon",
            coordinates: [
              [[0, 0], [4, 0], [4, 4], [0, 4], [NaN, NaN]],
            ],
          }],
        },
      })
      const plot = fig([300, 300], {x_range: [-1, 5], y_range: [-1, 5], output_backend})
      const renderer = plot.add_glyph(Geometry.create({geometry: {field: "geometry"}, fill_color: "red", line_color: null}), source)
      const {view} = await display(plot)
      const glyph = view.owner.get_one(renderer).glyph as GeometryView
      expect(glyph.hit_test({type: "point", sx: glyph.renderer.xscale.compute(2), sy: glyph.renderer.yscale.compute(2)})!.indices).to.be.equal([0])
      expect(glyph.screen_coordinates(0)).to.be.similar([[
        glyph.renderer.xscale.compute(0), glyph.renderer.yscale.compute(0),
        glyph.renderer.xscale.compute(4), glyph.renderer.yscale.compute(0),
        glyph.renderer.xscale.compute(4), glyph.renderer.yscale.compute(4),
        glyph.renderer.xscale.compute(0), glyph.renderer.yscale.compute(4),
      ]], 1e-4)
    })
  }
})
