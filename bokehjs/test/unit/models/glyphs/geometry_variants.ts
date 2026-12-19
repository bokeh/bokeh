import {expect} from "#framework/assertions"
import type {Geometry} from "@bokehjs/models/glyphs/geometry"
import type {GeometryView} from "@bokehjs/models/glyphs/geometry"
import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import {Range1d} from "@bokehjs/models/ranges/range1d"
import {render_geometry} from "./_geometry"

describe("Geometry variant and hover regressions", () => {
  it("uses the first finite collection member for an uncached anchor", async () => {
    const source = ColumnDataSource.create({
      data: {
        geometry: [
          {
            type: "GeometryCollection",
            geometries: [
              {type: "MultiPoint", coordinates: []},
              {type: "Point", coordinates: [1, 1]},
              {type: "LineString", coordinates: [[3, 3], [5, 5]]},
              {type: "Polygon", coordinates: [[[6, 6], [8, 6], [6, 8]]]},
            ],
          },
        ],
      },
    })
    const {glyph} = await render_geometry("canvas", source)
    expect(glyph.scenterxy(0, NaN, NaN)).to.be.similar([
      glyph.renderer.xscale.compute(1), glyph.renderer.yscale.compute(1),
    ])
  })

  for (const backend of ["canvas", "webgl", "svg"] as const) {
    for (const kind of ["coordinates", "rect", "poly"] as const) {
      it(`does not reuse point anchors after ${kind} changes on ${backend}`, async () => {
        const source = ColumnDataSource.create({
          data: {
            geometry: [
              {type: "MultiPoint", coordinates: [[1, 1], [7, 7]]},
            ],
          },
        })
        const {glyph} = await render_geometry(backend, source)
        const {xscale, yscale} = glyph.renderer
        const sx = xscale.compute(7), sy = yscale.compute(7)
        const first: [number, number] = [xscale.compute(1), yscale.compute(1)]
        expect(glyph.hit_test({type: "point", sx, sy})!.indices).to.be.equal([0])
        expect(glyph.scenterxy(0, sx, sy)).to.be.similar([sx, sy])
        if (kind == "coordinates") {
          expect(glyph.scenterxy(0, first[0], first[1])).to.be.similar(first)
        } else {
          const area = kind == "rect"
            ? {
              type: "rect" as const, sx0: xscale.compute(0), sx1: xscale.compute(2),
              sy0: yscale.compute(0), sy1: yscale.compute(2), greedy: true,
            }
            : {
              type: "poly" as const, sx: [0, 2, 2, 0].map((x) => xscale.compute(x)),
              sy: [0, 0, 2, 2].map((y) => yscale.compute(y)), greedy: true,
            }
          expect(glyph.hit_test(area)!.indices).to.be.equal([0])
          expect(glyph.scenterxy(0, sx, sy)).to.be.similar(first)
        }
      })
    }

    it(`invalidates point anchors when coordinates are remapped on ${backend}`, async () => {
      const source = ColumnDataSource.create({
        data: {
          geometry: [
            {type: "MultiPoint", coordinates: [[1, 1], [7, 7]]},
          ],
        },
      })
      const {plot, view, glyph} = await render_geometry(backend, source)
      const sx = glyph.renderer.xscale.compute(7), sy = glyph.renderer.yscale.compute(7)
      expect(glyph.hit_test({type: "point", sx, sy})!.indices).to.be.equal([0])
      plot.x_range = Range1d.create({start: -10, end: 20})
      await view.ready
      expect(glyph.scenterxy(0, sx, sy)).to.be.similar([
        glyph.renderer.xscale.compute(1), glyph.renderer.yscale.compute(1),
      ])
    })
  }

  it("clears inherited handlers when a variant changes geometry", async () => {
    const source = ColumnDataSource.create({
      data: {
        geometry: [
          {type: "MultiPoint", coordinates: [[1, 1], [2, 2]]},
          {type: "LineString", coordinates: [[3, 3], [4, 4]]},
        ],
      },
    })
    const {view, renderer, glyph} = await render_geometry("canvas", source)
    const variant = renderer.nonselection_glyph as Geometry
    variant.geometry = {value: {type: "Point", coordinates: [8, 8]}}
    await view.ready
    const derived = view.owner.get_one(renderer).nonselection_glyph as GeometryView
    const expected = [glyph.renderer.xscale.compute(8), glyph.renderer.yscale.compute(8)]
    expect(derived.screen_coordinates(0)).to.be.similar([expected])
    expect(derived.screen_coordinates(1)).to.be.similar([expected])
    variant.geometry = {field: "geometry"}
    await view.ready
    expect(derived.screen_coordinates(0)).to.be.equal(glyph.screen_coordinates(0))
    expect(derived.screen_coordinates(1)).to.be.equal(glyph.screen_coordinates(1))
  })

  it("anchors diagonal line hover on the finite hit segment", async () => {
    const source = ColumnDataSource.create({data: {geometry: [{type: "LineString", coordinates: [[1, 1], [8, 8]]}]}})
    const {glyph, view} = await render_geometry("canvas", source)
    const {xscale, yscale} = glyph.renderer
    source.data = {geometry: [{type: "LineString", coordinates: [[xscale.invert(100), yscale.invert(200)], [xscale.invert(200), yscale.invert(100)]]}]}
    await view.ready
    const sx = 150
    const sy = 151
    expect(glyph.hit_test({type: "point", sx, sy})!.indices).to.be.equal([0])
    const [x, y] = glyph.scenterxy(0, sx, sy)
    expect([x, y]).to.be.similar([149.5, 150.5])
  })
})
