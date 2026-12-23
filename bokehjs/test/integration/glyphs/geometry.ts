import {check_secondary_range_masking} from "../_ranges"
import {test_geometry_visuals} from "./_geometry"
import {settle_webgl} from "#framework/webgl"
import {SVGRenderingContext2D} from "@bokehjs/core/util/svg"
import {expect} from "#framework/assertions"
import {display, fig} from "#framework/layouts"
import {Figure} from "@bokehjs/api/figure"
import {FigureView} from "@bokehjs/models/plots/figure"
import {HoverTool} from "@bokehjs/models/tools/inspectors/hover_tool"
import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import {Geometry} from "@bokehjs/models/glyphs/geometry"
import type {GeometryView} from "@bokehjs/models/glyphs/geometry"
import {project_xy} from "@bokehjs/core/util/projections"
import {expect_pixel} from "#framework/pixels"

for (const output_backend of ["canvas", "webgl"] as const) {
  describe(`Core Geometry rendering on ${output_backend}`, () => {
    function plot() {
      const p = fig([400, 400], {x_range: [-1, 9], y_range: [-1, 9], output_backend, background_fill_color: "white"})
      p.axes.visible = false
      p.grids.visible = false
      return p
    }

    it.no_image("composites touching ring strokes once per feature", async () => {
      const p = plot()
      const source = ColumnDataSource.create({
        data: {
          geometry: [{
            type: "MultiPolygon",
            coordinates: [
              [[[0, 0], [4, 0], [4, 4], [0, 4]]],
              [[[4, 4], [8, 4], [8, 8], [4, 8]]],
            ],
          }],
        },
      })
      p.add_glyph(Geometry.create({geometry: {field: "geometry"}, fill_color: null, line_color: "red", line_alpha: 0.5, line_width: 12}), source)
      const {view} = await display(p)
      expect_pixel(view, [4, 4], [255, 127, 127, 255])
    })

    it.no_image("uses even-odd fills and hits for overlapping interior rings", async () => {
      const p = plot()
      const source = ColumnDataSource.create({
        data: {
          geometry: [{
            type: "Polygon",
            coordinates: [
              [[0, 0], [8, 0], [8, 8], [0, 8]],
              [[1, 1], [5, 1], [5, 5], [1, 5]],
              [[3, 3], [7, 3], [7, 7], [3, 7]],
            ],
          }],
        },
      })
      const renderer = p.add_glyph(Geometry.create({geometry: {field: "geometry"}, fill_color: "blue", line_color: null}), source)
      const {view} = await display(p)
      const glyph = view.owner.get_one(renderer).glyph as GeometryView
      expect_pixel(view, [4, 4], [0, 0, 255, 255])
      const hit = (x: number, y: number) => glyph.hit_test({type: "point", sx: glyph.renderer.xscale.compute(x), sy: glyph.renderer.yscale.compute(y)})!.indices
      expect(hit(4, 4)).to.be.equal([0])
      expect(hit(2, 2)).to.be.equal([])
    })

    it.no_image("keeps visible rings when another ring is far outside the viewport", async () => {
      const p = plot()
      p.add_glyph(Geometry.create({
        geometry: {
          value: {
            type: "MultiPolygon",
            coordinates: [
              [[[0, 0], [4, 0], [0, 4]]],
              [[[1e12, 0], [1e12 + 4, 0], [1e12, 4]]],
            ],
          },
        }, fill_color: "blue", line_color: "red", line_width: 4,
      }))
      const {view} = await display(p)
      expect_pixel(view, [1, 1], [0, 0, 255, 255])
    })

    it.no_image("projects MultiPolygon rings through the map path from issue #8831", async () => {
      class MapFigureView extends FigureView {
        declare model: MapFigure
      }
      class MapFigure extends Figure {
        declare __view_type__: MapFigureView
        override use_map = true
        static {
          this.prototype.default_view = MapFigureView
        }
      }
      const ring = [[-78.75412, 35.741272], [-78.75412, 35.739899], [-78.752747, 35.739899], [-78.752747, 35.741272]]
      const p = MapFigure.create({width: 300, height: 300, output_backend, x_axis_type: null, y_axis_type: null})
      const renderer = p.add_glyph(Geometry.create({geometry: {value: {type: "MultiPolygon", coordinates: [[ring]]}}}))
      const {view} = await display(p)
      const glyph = view.owner.get_one(renderer).glyph as GeometryView
      const [x, y] = project_xy(ring.map((p) => p[0]), ring.map((p) => p[1]))
      const expected = Array.from(x, (value, i) => [glyph.renderer.xscale.compute(value), glyph.renderer.yscale.compute(y[i])]).flat()
      expect(glyph.screen_coordinates(0)[0]).to.be.similar(expected)
    })
  })
}

describe("Geometry SVG and hover", () => {
  it.no_image("renders a compound SVG path and inspects only filled regions", async () => {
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
    const hover = HoverTool.create({tooltips: [["feature", "$index"]]})
    const p = fig([300, 300], {x_range: [-1, 9], y_range: [-1, 5], output_backend: "svg", tools: [hover]})
    const renderer = p.add_glyph(Geometry.create({geometry: {field: "geometry"}, fill_color: "blue", line_color: null}), source)
    const {view} = await display(p)
    const rview = view.owner.get_one(renderer)
    const {xscale, yscale} = rview
    const hover_view = view.owner.get_one(hover)
    const inspect = (x: number, y: number) => {
      const sx = xscale.compute(x)
      const sy = yscale.compute(y)
      hover_view._move({type: "move", sx, sy, modifiers: {shift: false, ctrl: false, alt: false}, native: new PointerEvent("pointermove")})
      return hover_view._current_entries.map(({vars}) => vars.index)
    }
    expect(inspect(0.5, 0.5)).to.be.equal([0])
    expect(inspect(2, 2)).to.be.equal([])
    expect(inspect(5, 1)).to.be.equal([])
    expect(inspect(7, 1)).to.be.equal([0])

    const ctx = view.canvas_view.primary.ctx
    if (!(ctx instanceof SVGRenderingContext2D)) {
      throw new Error("expected an SVG renderer")
    }
    const svg = ctx.get_serialized_svg(true)
    const doc = new DOMParser().parseFromString(svg, "image/svg+xml")
    const paths = doc.querySelectorAll("path[fill-rule=evenodd]")
    expect(paths.length).to.be.equal(1)
    expect(paths[0].getAttribute("d")!.match(/M/g)?.length).to.be.equal(3)
  })
})

for (const output_backend of ["canvas", "webgl", "svg"] as const) {
  describe(`Mixed Geometry rendering on ${output_backend}`, () => {
    it("preserves feature order, marker styles and collection selection", async () => {
      const p = fig([400, 400], {x_range: [0, 10], y_range: [0, 10], output_backend})
      p.axes.visible = false
      p.grids.visible = false
      const source = ColumnDataSource.create({
        data: {
          geometry: [
            {type: "Polygon", coordinates: [[[1, 1], [7, 1], [7, 7], [1, 7]], [[2, 2], [3, 2], [3, 3], [2, 3]]]},
            {type: "MultiPoint", coordinates: [[4, 4], [6, 6]]},
            {type: "LineString", coordinates: [[1, 8], [8, 1]]},
            {
              type: "GeometryCollection",
              geometries: [
                {type: "Polygon", coordinates: [[[7, 7], [9, 7], [9, 9], [7, 9]]]},
                {type: "LineString", coordinates: [[6, 8], [9, 8]]},
                {type: "Point", coordinates: [8, 8]},
              ],
            },
          ],
          color: ["#009E73", "#D55E00", "#0072B2", "#CC79A7"],
          marker: ["circle", "star", "circle", "diamond"],
        },
      })
      const model = Geometry.create({
        geometry: {field: "geometry"}, size: 28, marker: {field: "marker"},
        line_color: {field: "color"}, fill_color: {field: "color"}, fill_alpha: 0.6, line_width: 3,
      })
      const renderer = p.add_glyph(model, source, {nonselection_glyph: model.clone({fill_alpha: 0.1, line_alpha: 0.15})})
      const {view} = await display(p)
      await settle_webgl(view)
      if (output_backend != "svg") {
        // Marker interiors cover the polygon below them, preserving source order.
        expect_pixel(view, [4, 4], [169, 135, 69, 255])
      }
      source.selected.indices = [3]
      await view.ready
      await settle_webgl(view)
      const glyph = view.owner.get_one(renderer).glyph as GeometryView
      for (const [x, y] of [[8, 8], [6.5, 8], [8, 7.5]]) {
        expect(glyph.hit_test({type: "point", sx: glyph.renderer.xscale.compute(x), sy: glyph.renderer.yscale.compute(y)})!.indices).to.be.equal([3])
      }
    })
  })
}

describe("Geometry custom markers", () => {
  it("awaits ES-module definitions before its first Canvas paint", async () => {
    const {CustomJS} = await import("@bokehjs/models/callbacks/customjs")
    const marker = CustomJS.create({
      code: `
      await new Promise((resolve) => setTimeout(resolve, 50))
      export default (_args, _obj, {r}) => {
        const path = new Path2D()
        path.rect(-r, -r, 2*r, 2*r)
        return path
      }
    `,
    })
    const p = fig([200, 200], {x_range: [0, 2], y_range: [0, 2], output_backend: "canvas"})
    p.axes.visible = false
    p.grids.visible = false
    p.add_glyph(Geometry.create({
      geometry: {value: {type: "Point", coordinates: [1, 1]}},
      marker: "@square", defs: {"@square": marker}, size: 30, fill_color: "red", line_color: null,
    }))
    const {view} = await display(p)
    expect_pixel(view, [1, 1], [255, 0, 0, 255])
  })
})

for (const output_backend of ["canvas", "webgl", "svg"] as const) {
  describe(`Geometry visual columns on ${output_backend} with CDS fields`, () => {
    it.no_image("renders base, selection, nonselection, hover, and muted colors", async () => {
      await test_geometry_visuals(output_backend, (p, shapes, columns) => {
        const source = ColumnDataSource.create({data: {geometry: shapes, ...columns}})
        const glyph = Geometry.create({geometry: {field: "geometry"}, line_color: null, fill_color: {field: "fill_color"}})
        return p.add_glyph(glyph, source, {
          selection_glyph: glyph.clone({fill_color: {field: "selection_fill_color"}}),
          nonselection_glyph: glyph.clone({fill_color: {field: "nonselection_fill_color"}}),
          hover_glyph: glyph.clone({fill_color: {field: "hover_fill_color"}}),
          muted_glyph: glyph.clone({fill_color: {field: "muted_fill_color"}}),
        })
      })
    })
  })
}

describe("Geometry ranges", () => {
  it("uses secondary ranges when masking after a pan", async () => {
    const coords = [[100, 0], [900, 0], [900, -500], [100, -500]]
    await check_secondary_range_masking((p) => p.add_glyph(Geometry.create({
      geometry: {value: {type: "Polygon", coordinates: [coords]}},
      line_color: "#1f77b4", fill_color: "#1f77b4",
    })))
  })
})
