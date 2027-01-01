import {expect} from "#framework/assertions"
import {display, fig} from "#framework/layouts"
import {Geometry} from "@bokehjs/models/glyphs/geometry"
import type {GeometryView} from "@bokehjs/models/glyphs/geometry"
import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import type {GeometryCollection, MultiPolygon, Polygon} from "geojson"
import {GeometryDataSource} from "@bokehjs/models/sources/geometry_data_source"
import {IndexFilter} from "@bokehjs/models/filters/index_filter"
import {render_geometry} from "./_geometry"

const {round} = Math

describe("Geometry", () => {
  it("skips malformed point, line and collection rows without hiding valid features", async () => {
    const source = ColumnDataSource.create({
      data: {
        geometry: [
          {type: "Point"}, {type: "MultiPoint"}, {type: "LineString"},
          {type: "MultiLineString"}, {type: "GeometryCollection"},
          {type: "MultiLineString", coordinates: [null, [[2, 2], [3, 3]]]},
          {type: "Point", coordinates: [7, 7]},
        ],
      },
    })
    const {glyph} = await render_geometry("canvas", source)
    const {xscale, yscale} = glyph.renderer
    expect(glyph.hit_test({type: "point", sx: xscale.compute(7), sy: yscale.compute(7)})!.indices).to.be.equal([6])
    expect(glyph.hit_test({type: "point", sx: xscale.compute(2.5), sy: yscale.compute(2.5)})!.indices).to.be.equal([5])
    expect(glyph.data_size).to.be.equal(7)
  })

  it("uses the first finite line segment for index-based anchors", async () => {
    const source = ColumnDataSource.create({
      data: {
        geometry: [
          {type: "LineString", coordinates: [[NaN, NaN], [1, 1], [3, 3], [NaN, NaN], [8, 8]]},
          {type: "MultiLineString", coordinates: [[], [[5, 5], [7, 7]]]},
        ],
      },
    })
    const {glyph} = await render_geometry("canvas", source)
    const {xscale, yscale} = glyph.renderer
    expect(glyph.scenterxy(0, NaN, NaN)).to.be.similar([xscale.compute(2), yscale.compute(2)])
    expect(glyph.scenterxy(1, NaN, NaN)).to.be.similar([xscale.compute(6), yscale.compute(6)])
  })

  for (const backend of ["canvas", "webgl"] as const) {
    it(`anchors an island inside another part's hole on ${backend}`, async () => {
      const geometry: MultiPolygon = {
        type: "MultiPolygon",
        coordinates: [
          [[[0, 0], [8, 0], [8, 8], [0, 8]], [[1, 1], [7, 1], [7, 7], [1, 7]]],
          [[[2, 2], [4, 2], [4, 4], [2, 4]]],
        ],
      }
      const source = GeometryDataSource.create({geometries: [geometry]})
      const {view, glyph} = await render_geometry(backend, source)
      const {xscale, yscale} = glyph.renderer
      const sx = xscale.compute(2.5), sy = yscale.compute(2.5)
      expect(glyph.hit_test({type: "point", sx, sy})!.indices).to.be.equal([0])
      expect(glyph.scenterxy(0, sx, sy)).to.be.similar([xscale.compute(3), yscale.compute(3)])
      expect(glyph.hit_test({type: "point", sx: xscale.compute(6), sy: yscale.compute(6)})!.indices).to.be.equal([])
      source.replace({geometries: [{...geometry, coordinates: [...geometry.coordinates].reverse()}], data: {}})
      await view.ready
      expect(glyph.hit_test({type: "point", sx, sy})!.indices).to.be.equal([0])
      expect(glyph.scenterxy(0, sx, sy)).to.be.similar([xscale.compute(3), yscale.compute(3)])
    })

    it(`keeps rendered feature rows aligned through source record updates on ${backend}`, async () => {
      const box = (x: number): Polygon => ({type: "Polygon", coordinates: [[[x, 0], [x + 2, 0], [x + 2, 2], [x, 2]]]})
      const source = GeometryDataSource.create({geometries: [box(0)], data: {label: ["first"]}})
      const {view, glyph} = await render_geometry(backend, source)
      const hit = (x: number) => glyph.hit_test({type: "point", sx: glyph.renderer.xscale.compute(x), sy: glyph.renderer.yscale.compute(1)})!.indices
      const collection: GeometryCollection = {type: "GeometryCollection", geometries: [box(6), {type: "Point", coordinates: [7, 4]}]}
      source.stream({geometries: [collection], data: {label: ["second"]}})
      await view.ready
      expect(hit(1)).to.be.equal([0])
      expect(hit(7)).to.be.equal([1])
      expect(glyph.data_size).to.be.equal(2)

      source.stream({geometries: [box(3)], data: {label: ["third"]}}, 2)
      await view.ready
      expect(hit(1)).to.be.equal([])
      expect(hit(7)).to.be.equal([0])
      expect(hit(4)).to.be.equal([1])
      expect(source.get_field("label")).to.be.equal(["second", "third"])

      source.patch({geometry: [[0, box(0)]], label: [[0, "patched"]]})
      await view.ready
      expect(hit(7)).to.be.equal([])
      expect(hit(1)).to.be.equal([0])
      expect(source.get_field("label")).to.be.equal(["patched", "third"])

      source.replace({geometries: [box(6)], data: {label: ["replacement"]}})
      await view.ready
      expect(glyph.data_size).to.be.equal(1)
      expect(hit(1)).to.be.equal([])
      expect(hit(4)).to.be.equal([])
      expect(hit(7)).to.be.equal([0])
    })

    it(`renders explicit holes and disjoint parts with feature identity on ${backend}`, async () => {
      const source = ColumnDataSource.create({
        data: {
          geometry: [{
            type: "MultiPolygon",
            coordinates: [
              [[[0, 0], [4, 0], [4, 4], [0, 4]], [[1, 1], [3, 1], [3, 3], [1, 3]]],
              [[[6, 0], [8, 0], [8, 2], [6, 2]]],
            ],
          }],
        },
      })
      const {view, glyph, renderer} = await render_geometry(backend, source)
      expect(glyph.has_webgl()).to.be.equal(backend == "webgl")
      const hit = (x: number, y: number) => glyph.hit_test({type: "point", sx: glyph.renderer.xscale.compute(x), sy: glyph.renderer.yscale.compute(y)})!.indices
      expect(hit(0.5, 0.5)).to.be.equal([0])
      expect(hit(2, 2)).to.be.equal([])
      expect(hit(7, 1)).to.be.equal([0])
      expect(glyph.scenterxy(0, glyph.renderer.xscale.compute(7), glyph.renderer.yscale.compute(1)))
        .to.be.similar([glyph.renderer.xscale.compute(7), glyph.renderer.yscale.compute(1)])
      expect(glyph.screen_coordinates(0).length).to.be.equal(3)
      source.patch({geometry: [[0, {type: "Polygon", coordinates: [[[6, 0], [9, 0], [6, 2]]]}]]})
      await view.ready
      expect(glyph.screen_coordinates(0)[0].length).to.be.equal(6)
      expect(hit(7, 1)).to.be.equal([0])
      expect(glyph.scenterxy(0, glyph.renderer.xscale.compute(7), glyph.renderer.yscale.compute(1)))
        .to.be.similar([glyph.renderer.xscale.compute(7), glyph.renderer.yscale.compute(2/3)])
      renderer.view.filter = IndexFilter.create({indices: []})
      await view.ready
      expect(glyph.data_size).to.be.equal(0)
    })

  }
})

describe("Geometry mixed features", () => {
  for (const backend of ["canvas", "webgl", "svg"] as const) {
    it(`keeps point, line, polygon and collection feature rows on ${backend}`, async () => {
      const geometry = [
        {type: "Point", coordinates: [1, 1]},
        {type: "MultiPoint", coordinates: [[2, 1], [3, 1]]},
        {type: "LineString", coordinates: [[1, 3], [3, 3]]},
        {type: "MultiLineString", coordinates: [[[1, 4], [2, 4]], [[3, 4], [4, 4]]]},
        {type: "Polygon", coordinates: [[[5, 1], [7, 1], [7, 3], [5, 3]], [[5.5, 1.5], [6.5, 1.5], [6.5, 2.5], [5.5, 2.5]]]},
        {type: "MultiPolygon", coordinates: [[[[5, 4], [6, 4], [5, 5]]], [[[7, 4], [8, 4], [7, 5]]]]},
        {
          type: "GeometryCollection",
          geometries: [
            {type: "Point", coordinates: [1, 7]},
            {type: "LineString", coordinates: [[2, 7], [3, 7]]},
            {type: "Polygon", coordinates: [[[4, 6], [5, 6], [4, 7]]]},
          ],
        },
      ]
      const source = ColumnDataSource.create({data: {geometry, color: Array(7).fill("navy")}})
      const plot = fig([400, 400], {x_range: [0, 9], y_range: [0, 9], output_backend: backend})
      const renderer = plot.add_glyph(Geometry.create({geometry: {field: "geometry"}, size: 20, line_width: 4, fill_color: {field: "color"}}), source)
      const {view} = await display(plot)
      const glyph = view.owner.get_one(renderer).glyph as GeometryView
      const hit = (x: number, y: number) => glyph.hit_test({type: "point", sx: glyph.renderer.xscale.compute(x), sy: glyph.renderer.yscale.compute(y)})!.indices
      expect(glyph.has_webgl()).to.be.equal(backend == "webgl")
      for (const [x, y, row] of [[1, 1, 0], [2, 1, 1], [3, 1, 1], [2, 3, 2], [1.5, 4, 3], [3.5, 4, 3], [5.2, 1.2, 4], [5.2, 4.2, 5], [7.2, 4.2, 5], [1, 7, 6], [2.5, 7, 6], [4.2, 6.2, 6]]) {
        expect(hit(x, y)).to.be.equal([row])
      }
      expect(hit(6, 2)).to.be.equal([])
      source.data = {geometry: [{type: "MultiPoint", coordinates: [[8, 8], [7, 8]]}], color: ["red"]}
      await view.ready
      expect(hit(1, 1)).to.be.equal([])
      expect(hit(8, 8)).to.be.equal([0])
      expect(hit(7, 8)).to.be.equal([0])
      renderer.view.filter = IndexFilter.create({indices: []})
      await view.ready
      expect(hit(8, 8)).to.be.equal([])
    })
  }

  async function sample_pixel(geometry: object[], opts: {line_color: string, line_alpha?: number, line_dash?: number[], fill_color?: string, size?: number}, x: number, y: number): Promise<[number, number, number, number]> {
    const source = ColumnDataSource.create({data: {geometry}})
    const plot = fig([200, 200], {
      x_range: [0, 6],
      y_range: [0, 6],
      toolbar_location: null,
      output_backend: "webgl",
    })
    const renderer = plot.add_glyph(Geometry.create({
      geometry: {field: "geometry"},
      fill_color: opts.fill_color ?? "#1f77b4",
      fill_alpha: 1.0,
      line_color: opts.line_color,
      line_alpha: opts.line_alpha ?? 1.0,
      line_width: 12,
      line_dash: opts.line_dash ?? [],
      size: opts.size ?? 10,
    }), source)
    const {view} = await display(plot)
    const glyph = view.owner.get_one(renderer).glyph as GeometryView
    const {canvas} = view.canvas_view.primary
    const ctx = canvas.getContext("2d")!
    const {pixel_ratio} = view.canvas_view
    const px = round(glyph.renderer.xscale.compute(x) * pixel_ratio)
    const py = round(glyph.renderer.yscale.compute(y) * pixel_ratio)
    const [r, g, b, a] = ctx.getImageData(px, py, 1, 1).data
    return [r, g, b, a]
  }

  it("composites a single LineString over a Polygon with source-over blending on webgl", async () => {
    const poly = {type: "Polygon", coordinates: [[[1, 1], [5, 1], [5, 5], [1, 5], [1, 1]]]}
    const line = {type: "LineString", coordinates: [[0, 3], [6, 3]]}

    // Black line over blue polygon must be black, not swallowed by max blending
    const [br, bg, bb] = await sample_pixel([poly, line], {line_color: "#000000"}, 3, 3)
    expect([br, bg, bb]).to.be.equal([0, 0, 0])

    // Red line (#d62728) over blue polygon (#1f77b4) must stay red, not max-blend to #d677b4
    const [rr, rg, rb] = await sample_pixel([poly, line], {line_color: "#d62728"}, 3, 3)
    expect(rr).to.be.above(200)
    expect(rg).to.be.below(60)
    expect(rb).to.be.below(60)

    // Semi-transparent black line over blue polygon must darken the polygon
    const [sr, sg, sb] = await sample_pixel([poly, line], {line_color: "#000000", line_alpha: 0.5}, 3, 3)
    expect(sr).to.be.below(25)
    expect(sg).to.be.below(75)
    expect(sb).to.be.below(110)

    // Dashed black line over blue polygon must also paint dark dashes instead of max blending
    const [dr, dg, db] = await sample_pixel([poly, line], {line_color: "#000000", line_dash: [40, 10]}, 3, 3)
    expect([dr, dg, db]).to.be.equal([0, 0, 0])
  })

  it("composites a single LineString over a Point with source-over blending on webgl", async () => {
    const point = {type: "Point", coordinates: [3, 3]}
    const line = {type: "LineString", coordinates: [[0, 3], [6, 3]]}

    const [r, g, b] = await sample_pixel([point, line], {line_color: "#000000", size: 60}, 3, 3)
    expect([r, g, b]).to.be.equal([0, 0, 0])
  })
})
