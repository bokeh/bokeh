import {expect} from "#framework/assertions"
import {display, fig} from "#framework/layouts"
import {Geometry} from "@bokehjs/models/glyphs/geometry"
import {IndexFilter} from "@bokehjs/models/filters/index_filter"
import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import {Scatter, ScatterView} from "@bokehjs/models/glyphs/scatter"
import {PatchesView} from "@bokehjs/models/glyphs/patches"
import {CanvasLayer} from "@bokehjs/core/util/canvas"
import {SVGRenderingContext2D} from "@bokehjs/core/util/svg"
import {expect_pixel} from "#framework/pixels"
import {restorable} from "#framework/util"
import {stub} from "sinon"
import {settings} from "@bokehjs/core/settings"
import {CustomJS} from "@bokehjs/models/callbacks/customjs"
import {glyph_pixels, render_geometry} from "./_geometry"

const {PI} = Math

describe("Geometry markers", () => {
  it("passes the owning Geometry and original feature index to custom markers", async () => {
    const seen: number[][] = []
    const model = Geometry.create({
      geometry: {field: "geometry"}, marker: "@point", fill_color: {field: "color"}, size: 20,
      defs: {
        "@point": (obj, {ctx, i, r, visuals, feature_index}) => {
          expect(obj).to.be.identical(model)
          seen.push([i, feature_index])
          ctx.rect(-r, -r, 2*r, 2*r)
          visuals.fill.apply(ctx, i)
        },
      },
    })
    const source = ColumnDataSource.create({
      data: {
        geometry: [
          {type: "LineString", coordinates: [[0, 0], [1, 0]]},
          {type: "MultiPoint", coordinates: [[1, 1], [2, 1]]},
          {type: "Point", coordinates: [3, 1]},
        ],
        color: ["black", "red", "blue"],
      },
    })
    const plot = fig([300, 200], {x_range: [0, 4], y_range: [-1, 2]})
    const renderer = plot.add_glyph(model, source)
    const {view} = await display(plot)
    const glyph = view.owner.get_one(renderer).glyph
    const ctx = new CanvasLayer("canvas").ctx
    seen.length = 0
    glyph.paint(ctx, Int32Array.of(0, 1, 2))
    expect(seen).to.be.equal([[0, 1], [1, 1], [2, 2]])
    expect_pixel(view, [2, 1], [255, 0, 0, 255])
    expect_pixel(view, [3, 1], [0, 0, 255, 255])

    renderer.view.filter = IndexFilter.create({indices: [2]})
    await view.ready
    seen.length = 0
    glyph.paint(ctx, Int32Array.of(0))
    expect(seen).to.be.equal([[0, 2]])

    seen.length = 0
    glyph.draw_legend_for_index(ctx, {x0: 0, y0: 0, x1: 20, y1: 20}, 0)
    expect(seen).to.be.equal([[0, 2]])
  })

  it("preserves the Scatter callback object and drawing index for ordinary markers", async () => {
    const seen: number[] = []
    const scatter = Scatter.create({
      x: {field: "x"}, y: {field: "y"}, marker: "@point",
      defs: {
        "@point": (obj, data) => {
          expect(obj).to.be.identical(scatter)
          expect("feature_index" in data).to.be.false
          seen.push(data.i)
        },
      },
    })
    const plot = fig([200, 200], {x_range: [0, 3], y_range: [0, 3]})
    const renderer = plot.add_glyph(scatter, ColumnDataSource.create({data: {x: [1, 2], y: [1, 2]}}))
    const {view} = await display(plot)
    seen.length = 0
    view.owner.get_one(renderer).glyph.paint(new CanvasLayer("canvas").ctx, Int32Array.of(1))
    expect(seen).to.be.equal([1])
  })

  for (const output_backend of ["canvas", "webgl", "svg"] as const) {
    for (const units of ["rad", "deg"] as const) {
      for (const mode of ["scalar", "field"] as const) {
        it(`keeps ${mode} marker rotation aligned with Scatter in ${units} on ${output_backend}`, async () => {
          const angles = units == "rad" ? [PI/6, PI/3] : [30, 60]
          const source = ColumnDataSource.create({
            data: {
              geometry: [{type: "Point", coordinates: [1, 1]}, {type: "Point", coordinates: [2, 2]}],
              x: [1, 2], y: [1, 2], angles,
            },
          })
          const spec = mode == "scalar" ? {value: angles[0], units} : {field: "angles", units}
          const plot = fig([300, 300], {x_range: [0, 3], y_range: [0, 3], output_backend})
          const attrs = {marker: {value: "triangle" as const}, size: {value: 30}, angle: spec}
          const geometry = plot.add_glyph(Geometry.create({geometry: {field: "geometry"}, ...attrs}), source)
          const scatter = plot.add_glyph(Scatter.create({x: {field: "x"}, y: {field: "y"}, ...attrs}), source)
          const {view} = await display(plot)
          const actual = glyph_pixels(view, view.owner.get_one(geometry).glyph)
          const expected = glyph_pixels(view, view.owner.get_one(scatter).glyph)
          expect(expected.some((value) => value != 0)).to.be.true
          expect(actual.every((value, i) => value == expected[i])).to.be.true
        })
      }
    }
  }

  for (const output_backend of ["canvas", "webgl", "svg"] as const) {
    for (const mode of ["default", "field"] as const) {
      it(`retains an explicit variant size of 4 over a ${mode} main size on ${output_backend}`, async () => {
        const source = ColumnDataSource.create({
          data: {
            geometry: [{type: "Point", coordinates: [1, 1]}, {type: "Point", coordinates: [2, 2]}],
            x: [1, 2], y: [1, 2], size: [20, 12],
          },
        })
        const plot = fig([300, 300], {x_range: [0, 3], y_range: [0, 3], output_backend})
        const main = Geometry.create({
          geometry: {field: "geometry"}, marker: {value: "square"},
          ...(mode == "field" ? {size: {field: "size"}} : {}),
        })
        const geometry = plot.add_glyph(main, source, {nonselection_glyph: main.clone({size: {value: 4}})})
        const scatter = plot.add_glyph(Scatter.create({x: {field: "x"}, y: {field: "y"}, marker: {value: "square"}, size: {value: 4}}), source)
        const {view} = await display(plot)
        const actual = glyph_pixels(view, view.owner.get_one(geometry).nonselection_glyph)
        const expected = glyph_pixels(view, view.owner.get_one(scatter).glyph)
        expect(expected.some((value) => value != 0)).to.be.true
        expect(actual.every((value, i) => value == expected[i])).to.be.true
      })
    }
  }

  it("uses the first nonempty member for a legend without borrowing another row", async () => {
    const source = ColumnDataSource.create({
      data: {
        geometry: [
          {type: "MultiPoint", coordinates: []},
          {type: "Point", coordinates: [1, 1]},
          {
            type: "GeometryCollection",
            geometries: [
              {type: "MultiPoint", coordinates: []},
              {type: "Polygon", coordinates: [[[2, 2], [3, 2], [2, 3]]]},
            ],
          },
        ],
      },
    })
    const {glyph} = await render_geometry("canvas", source)
    using scatter = restorable(stub(ScatterView.prototype, "draw_legend_for_index"))
    using polygons = restorable(stub(PatchesView.prototype, "draw_legend_for_index"))
    const ctx = new CanvasLayer("canvas").ctx
    const bounds = {x0: 0, y0: 0, x1: 20, y1: 20}
    glyph.draw_legend_for_index(ctx, bounds, 0)
    expect(scatter.called).to.be.false
    expect(polygons.called).to.be.false
    glyph.draw_legend_for_index(ctx, bounds, 2)
    expect(scatter.called).to.be.false
    expect(polygons.callCount).to.be.equal(1)
    expect(polygons.firstCall.args[2]).to.be.equal(0)
  })

  for (const output_backend of ["canvas", "svg"] as const) {
    it(`paints a plain-function custom marker on ${output_backend}`, async () => {
      const defs: Geometry.Attrs["defs"] = {
        "@square": (_obj, {ctx, i, r, visuals}) => {
          ctx.rect(-r, -r, 2*r, 2*r)
          visuals.fill.apply(ctx, i)
        },
      }
      const p = fig([200, 200], {x_range: [0, 2], y_range: [0, 2], output_backend})
      p.add_glyph(Geometry.create({
        geometry: {value: {type: "Point", coordinates: [1, 1]}},
        marker: {value: "@square"}, defs, size: {value: 30}, fill_color: "red",
      }))
      const {view} = await display(p)
      const ctx = view.canvas_view.primary.ctx
      if (ctx instanceof SVGRenderingContext2D) {
        const doc = new DOMParser().parseFromString(ctx.get_serialized_svg(true), "image/svg+xml")
        expect(doc.querySelector("path[fill='rgb(255,0,0)']") != null).to.be.true
      } else {
        expect_pixel(view, [1, 1], [255, 0, 0, 255])
      }
    })
  }

  it("falls back to Canvas only while custom point markers are displayed", async () => {
    using _force_webgl = restorable(stub(settings, "force_webgl").get(() => false))
    const defs: Geometry.Attrs["defs"] = {
      "@square": (_obj, {ctx, i, r, visuals}) => {
        ctx.rect(-r, -r, 2*r, 2*r)
        visuals.fill.apply(ctx, i)
      },
    }
    const p = fig([300, 300], {x_range: [0, 4], y_range: [0, 4], output_backend: "webgl"})
    const model = Geometry.create({
      geometry: {
        value: {
          type: "GeometryCollection",
          geometries: [
            {type: "Point", coordinates: [1, 1]},
            {type: "Polygon", coordinates: [[[2, 2], [3, 2], [2, 3]]]},
          ],
        },
      }, marker: {value: "@square"}, defs, size: {value: 30}, fill_color: "red",
    })
    const renderer = p.add_glyph(model)
    const {view} = await display(p)
    const glyph = view.owner.get_one(renderer).glyph
    expect(glyph.has_webgl()).to.be.false
    expect_pixel(view, [1, 1], [255, 0, 0, 255])
    model.marker = {value: "square"}
    await view.ready
    expect(glyph.has_webgl()).to.be.true
    model.setv({marker: {value: "@square"}, geometry_types: ["polygon"]})
    await view.ready
    expect(glyph.has_webgl()).to.be.true
  })

  it("accepts plain-function and CustomJS definitions together", async () => {
    const defs: Geometry.Attrs["defs"] = {
      "@function": (_obj, {r}) => {
        const path = new Path2D()
        path.rect(-r, -r, 2*r, 2*r)
        return path
      },
      "@module": CustomJS.create({
        code: `
        await new Promise((resolve) => setTimeout(resolve, 50))
        export default (_args, obj, {r, feature_index}) => {
          if (obj.type != "Geometry" || feature_index != 1) {
            throw new Error("expected the second Geometry feature")
          }
          const path = new Path2D()
          path.rect(-r, -r, 2*r, 2*r)
          return path
        }
      `,
      }),
    }
    const source = ColumnDataSource.create({
      data: {
        geometry: [{type: "Point", coordinates: [1, 1]}, {type: "Point", coordinates: [2, 1]}],
        marker: ["@function", "@module"],
      },
    })
    const p = fig([300, 200], {x_range: [0, 3], y_range: [0, 2]})
    p.add_glyph(Geometry.create({
      geometry: {field: "geometry"}, marker: {field: "marker"}, defs,
      size: {value: 30}, fill_color: "red",
    }), source)
    const {view} = await display(p)
    expect_pixel(view, [1, 1], [255, 0, 0, 255])
    expect_pixel(view, [2, 1], [255, 0, 0, 255])
  })
})
