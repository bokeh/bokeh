import {expect} from "#framework/assertions"
import {display, fig} from "#framework/layouts"
import {Geometry} from "@bokehjs/models/glyphs/geometry"
import type {GeometryView} from "@bokehjs/models/glyphs/geometry"
import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import type {HitTestPoly, HitTestRect} from "@bokehjs/core/geometry"
import {render_geometry} from "./_geometry"

describe("Geometry area selection", () => {
  it("uses exterior and interior vertices for greedy and non-greedy box and lasso hits", async () => {
    const source = ColumnDataSource.create({
      data: {
        geometry: [{
          type: "Polygon",
          coordinates: [
            [[0, 0], [8, 0], [8, 8], [0, 8]],
            [[2, 2], [4, 2], [4, 4], [2, 4]],
          ],
        }],
      },
    })
    const {glyph} = await render_geometry("canvas", source)
    const sx = (x: number) => glyph.renderer.xscale.compute(x)
    const sy = (y: number) => glyph.renderer.yscale.compute(y)
    const box = (x0: number, y0: number, x1: number, y1: number, greedy: boolean) =>
      glyph.hit_test({type: "rect", sx0: sx(x0), sy0: sy(y0), sx1: sx(x1), sy1: sy(y1), greedy} as HitTestRect)!.indices
    const lasso = (xs: number[], ys: number[], greedy: boolean) =>
      glyph.hit_test({type: "poly", sx: xs.map(sx), sy: ys.map(sy), greedy} as HitTestPoly)!.indices

    expect(box(1, 1, 5, 5, true)).to.be.equal([0])
    expect(box(1, 1, 5, 5, false)).to.be.equal([])
    expect(box(-1, -1, 9, 9, false)).to.be.equal([0])
    expect(lasso([1, 5, 1], [1, 1, 5], true)).to.be.equal([0])
    expect(lasso([1, 5, 1], [1, 1, 5], false)).to.be.equal([])

    // The notch excludes all hole vertices while enclosing the exterior vertices.
    const xs = [-1, 1, 1, 5, 5, 9, 9, -1]
    const ys = [-1, -1, 5, 5, -1, -1, 9, 9]
    expect(lasso(xs, ys, true)).to.be.equal([0])
    expect(lasso(xs, ys, false)).to.be.equal([])
    expect(lasso([-1, 9, 9, -1], [-1, -1, 9, 9], false)).to.be.equal([0])
  })
})

describe("Geometry family filtering", () => {
  for (const output_backend of ["canvas", "webgl", "svg"] as const) {
    it(`filters collection members and multipart families dynamically on ${output_backend}`, async () => {
      const source = ColumnDataSource.create({
        data: {
          geometry: [
            {
              type: "GeometryCollection",
              geometries: [
                {type: "Point", coordinates: [1, 1]},
                {type: "LineString", coordinates: [[1, 3], [8, 3]]},
                {type: "Polygon", coordinates: [[[5, 5], [7, 5], [7, 7], [5, 7]]]},
              ],
            },
            {type: "MultiLineString", coordinates: [[[1, 4], [3, 4]]]},
            {type: "MultiPolygon", coordinates: [[[[1, 6], [3, 6], [1, 8]]]]},
            {type: "MultiPoint", coordinates: [[8, 1], [8, 2]]},
          ],
        },
      })
      const plot = fig([400, 400], {x_range: [0, 10], y_range: [0, 10], output_backend})
      const renderer = plot.add_glyph(Geometry.create({geometry: {field: "geometry"}, size: 18, line_width: 4}), source)
      const {view} = await display(plot)
      const renderer_view = view.owner.get_one(renderer)
      const glyph = renderer_view.glyph as GeometryView
      const hit = (x: number, y: number) => glyph.hit_test({type: "point", sx: glyph.renderer.xscale.compute(x), sy: glyph.renderer.yscale.compute(y)})!.indices
      expect(hit(4, 3)).to.be.equal([0])
      source.selected.indices = [0]
      renderer.glyph.geometry_types = ["point", "polygon"]
      await view.ready
      expect(hit(4, 3)).to.be.equal([])
      expect(hit(2, 4)).to.be.equal([])
      expect(hit(1, 1)).to.be.equal([0])
      expect(hit(6, 6)).to.be.equal([0])
      expect(hit(1.5, 6.5)).to.be.equal([2])
      expect(hit(8, 2)).to.be.equal([3])
      expect(source.selected.indices).to.be.equal([0])
      const box = {
        type: "rect" as const, sx0: glyph.renderer.xscale.compute(0.5), sx1: glyph.renderer.xscale.compute(1.5),
        sy0: glyph.renderer.yscale.compute(0.5), sy1: glyph.renderer.yscale.compute(1.5),
      }
      expect(glyph.hit_test({...box, greedy: false} as HitTestRect)!.indices).to.be.equal([])
      expect(glyph.hit_test({...box, greedy: true} as HitTestRect)!.indices).to.be.equal([0])
      expect((renderer_view.selection_glyph as GeometryView).screen_coordinates(0).length).to.be.equal(2)
      renderer.glyph.geometry_types = ["point"]
      await view.ready
      expect(hit(6, 6)).to.be.equal([])
      expect(hit(1.5, 6.5)).to.be.equal([])
      const bounds = glyph.bounds()
      expect(bounds.y1).to.be.equal(2)
      expect(glyph.hit_test({...box, greedy: false} as HitTestRect)!.indices).to.be.equal([0])
      renderer.glyph.geometry_types = []
      await view.ready
      expect(hit(1, 1)).to.be.equal([])
      expect(glyph.mask_data().count).to.be.equal(0)
      renderer.glyph.geometry_types = ["line"]
      await view.ready
      expect(hit(4, 3)).to.be.equal([0])
      expect(hit(2, 4)).to.be.equal([1])
      expect(hit(1, 1)).to.be.equal([])
      const selection_model = renderer_view.selection_glyph.model as Geometry
      selection_model.setv({
        geometry: {
          value: {
            type: "GeometryCollection",
            geometries: [
              {type: "Point", coordinates: [9, 9]},
              {type: "LineString", coordinates: [[6, 8], [8, 8]]},
            ],
          },
        },
        geometry_types: ["point"],
      })
      await view.ready
      const selected = view.owner.get_one(renderer).selection_glyph as GeometryView
      // An independent selection geometry follows the main glyph's line-only policy.
      expect(selected.screen_coordinates(0)).to.be.similar([[
        glyph.renderer.xscale.compute(6), glyph.renderer.yscale.compute(8),
        glyph.renderer.xscale.compute(8), glyph.renderer.yscale.compute(8),
      ]])
    })
  }
})
