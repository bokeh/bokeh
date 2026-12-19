import {expect} from "#framework/assertions"
import * as sinon from "sinon"

import {create_glyph_view} from "./_util"
import {Patches} from "@bokehjs/models/glyphs/patches"
import type {HitTestGeometry} from "@bokehjs/core/geometry"
import {DataRange1d} from "@bokehjs/models"
import type {Arrayable} from "@bokehjs/core/types"
import {Indices} from "@bokehjs/core/types"
import {unzip} from "@bokehjs/core/util/array"

type Point = [number, number]

describe("Patches", () => {

  describe("PatchesView", () => {

    it("anchors a nested filled subpath instead of the surrounding hole", async () => {
      const glyph = Patches.create({xs: {field: "xs"}, ys: {field: "ys"}})
      const view = await create_glyph_view(glyph, {
        xs: [[0, 8, 8, 0, NaN, 1, 7, 7, 1, NaN, 2, 4, 4, 2]],
        ys: [[0, 0, 8, 8, NaN, 1, 1, 7, 7, NaN, 2, 2, 4, 4]],
      })
      const {xscale, yscale} = view.parent
      const sx = xscale.compute(2.5), sy = yscale.compute(2.5)
      expect(view.hit_test({type: "point", sx, sy})!.indices).to.be.equal([0])
      expect(view.scenterxy(0, sx, sy)).to.be.similar([xscale.compute(3), yscale.compute(3)])
      expect(view.scenterxy(0, NaN, NaN)).to.be.similar([xscale.compute(4), yscale.compute(4)])
    })

    for (const type of ["rect", "poly"] as const) {
      it(`should ${type} hit test NaN-separated parts with containment and greedy selection`, async () => {
        const data = {
          xs: [
            [0, 4, 4, 0, NaN, 1, 1, 2, 2, NaN, 6, 8, 8, 6],
            [0, 4, 4, 0], [], [NaN], [Infinity, -Infinity], [NaN, 1, 2, 1, NaN],
            [0, 4, 4, 0, NaN, 1, 1, 2, 2],
            [0, 4, 4, 0, 99, 1, 1, 2, 2],
          ],
          ys: [
            [0, 0, 4, 4, NaN, 1, 2, 2, 1, NaN, 0, 0, 2, 2],
            [0, 0, 4, 4], [], [NaN], [0, 0], [NaN, 1, 1, 2, NaN],
            [0, 0, 4, 4, 99, 1, 2, 2, 1],
            [0, 0, 4, 4, NaN, 1, 2, 2, 1],
          ],
        }
        const glyph = Patches.create({xs: {field: "xs"}, ys: {field: "ys"}})
        const view = await create_glyph_view(glyph, data)
        const {xscale, yscale} = view.parent

        function geometry(x0: number, y0: number, x1: number, y1: number, greedy: boolean): HitTestGeometry {
          const [sx0, sx1] = xscale.r_compute(x0, x1)
          const [sy0, sy1] = yscale.r_compute(y0, y1)
          return type == "rect" ? {type, sx0, sy0, sx1, sy1, greedy} : {
            type, sx: [sx0, sx1, sx1, sx0], sy: [sy0, sy0, sy1, sy1], greedy,
          }
        }

        for (const greedy of [false, true]) {
          expect(view.hit_test(geometry(-1, -1, 9, 5, greedy))?.indices).to.be.equal([0, 1, 5, 6, 7])
          expect(view.hit_test(geometry(-1, -1, 5, 5, greedy))?.indices).to.be.equal(greedy ? [0, 1, 5, 6, 7] : [1, 5, 6, 7])
          expect(view.hit_test(geometry(10, 10, 11, 11, greedy))?.indices).to.be.equal([])
        }

        // Exercise empty candidates even when the spatial index would omit them.
        const candidates = sinon.stub(view.index, "indices").returns(Indices.from_indices(8, [2, 3, 4]))
        try {
          for (const greedy of [false, true]) {
            expect(view.hit_test(geometry(-1, -1, 9, 5, greedy))?.indices).to.be.equal([])
          }
        } finally {
          candidates.restore()
        }
      })

      it(`should ${type} hit test finite vertices on log scales`, async () => {
        const data = {
          xs: [[-1, 0, 1, 10, 10, 1], [1, 1, 1, 10, 10, 1], [-1, 0, 1, 10]],
          ys: [[1, 1, 1, 1, 10, 10], [-1, 0, 1, 1, 10, 10], [1, 10, -1, 0]],
        }
        const glyph = Patches.create({xs: {field: "xs"}, ys: {field: "ys"}})
        const view = await create_glyph_view(glyph, data, {axis_type: "log"})
        const {xscale, yscale} = view.parent

        expect([...view.index.indices({x0: 0.5, x1: 20, y0: 0.5, y1: 20})]).to.be.equal([0, 1, 2])
        expect(Number.isNaN(view.sxs.get(0)[0])).to.be.true
        expect(Number.isNaN(view.sys.get(1)[0])).to.be.true

        for (const greedy of [false, true]) {
          for (const upper of [5, 20]) {
            const [sx0, sx1] = xscale.r_compute(0.5, upper)
            const [sy0, sy1] = yscale.r_compute(0.5, upper)
            const geometry: HitTestGeometry = type == "rect" ? {type, sx0, sy0, sx1, sy1, greedy} : {
              type, sx: [sx0, sx1, sx1, sx0], sy: [sy0, sy0, sy1, sy1], greedy,
            }
            expect(view.hit_test(geometry)?.indices).to.be.equal(upper == 20 || greedy ? [0, 1] : [])
          }
        }
      })
    }

    it("should rect hit testing", async () => {
      const data = {
        xs: [[1, 5, 3], [3, 5, 5, 3], [2, 3, 2, 1]],
        ys: [[1, 1, 3], [3, 3, 5, 5], [3, 4, 5, 4]],
      }
      const glyph = Patches.create({
        xs: {field: "xs"},
        ys: {field: "ys"},
      })

      const glyph_view = await create_glyph_view(glyph, data, {
        axis_type: "linear",
        x_range: DataRange1d.create(),
        y_range: DataRange1d.create(),
      })
      const {xscale, yscale} = glyph_view.parent

      function rect([x0, y0]: Point, [x1, y1]: Point, greedy: boolean): HitTestGeometry {
        const [sx0, sx1] = xscale.r_compute(x0, x1)
        const [sy0, sy1] = yscale.r_compute(y0, y1)
        return {type: "rect", sx0, sy0, sx1, sy1, greedy}
      }

      const geometry0 = rect([0, 0], [-1, 1], false)
      const geometry1 = rect([0, 0], [-1, 1], true)

      const result0 = glyph_view.hit_test(geometry0)
      expect(result0?.indices).to.be.equal([])

      const result1 = glyph_view.hit_test(geometry1)
      expect(result1?.indices).to.be.equal([])

      const geometry2 = rect([0, 0], [6, 6], false)
      const geometry3 = rect([0, 0], [6, 6], true)

      const result2 = glyph_view.hit_test(geometry2)
      expect(result2?.indices).to.be.equal([0, 1, 2])

      const result3 = glyph_view.hit_test(geometry3)
      expect(result3?.indices).to.be.equal([0, 1, 2])

      const geometry4 = rect([0, 0], [6, 4], false)
      const geometry5 = rect([0, 0], [6, 4], true)

      const result4 = glyph_view.hit_test(geometry4)
      expect(result4?.indices).to.be.equal([0])

      const result5 = glyph_view.hit_test(geometry5)
      expect(result5?.indices).to.be.equal([0, 1, 2])
    })

    it("resolves indexed anchors without pointer coordinates", async () => {
      const view = await create_glyph_view(Patches.create(), {
        xs: [[0, 4, 4, 0]], ys: [[0, 0, 4, 4]],
      })
      const {xscale, yscale} = view.parent
      expect(view.scenterxy(0, NaN, NaN)).to.be.similar([xscale.compute(2), yscale.compute(2)])
    })

    it("should point hit testing with holes", async () => {
      // Outer boundary (CCW): 0,0 -> 10,0 -> 10,10 -> 0,10
      // Hole (CW): 3,3 -> 3,7 -> 7,7 -> 7,3 (reversed to be clockwise)
      const data = {
        xs: [[0, 10, 10, 0, NaN, 3, 3, 7, 7]],
        ys: [[0, 0, 10, 10, NaN, 3, 7, 7, 3]],
      }
      const glyph = Patches.create({
        xs: {field: "xs"},
        ys: {field: "ys"},
      })

      const glyph_view = await create_glyph_view(glyph, data, {
        axis_type: "linear",
        x_range: DataRange1d.create(),
        y_range: DataRange1d.create(),
      })
      const {xscale, yscale} = glyph_view.parent

      function point(x: number, y: number): HitTestGeometry {
        return {type: "point", sx: xscale.compute(x), sy: yscale.compute(y)}
      }

      // Point inside outer boundary but outside hole -> hit
      const result0 = glyph_view.hit_test(point(1, 1))
      expect(result0?.indices).to.be.equal([0])

      // Point inside hole -> no hit
      const result1 = glyph_view.hit_test(point(5, 5))
      expect(result1?.indices).to.be.equal([])

      // Point outside outer boundary -> no hit
      const result2 = glyph_view.hit_test(point(15, 15))
      expect(result2?.indices).to.be.equal([])
    })

    for (const axes of ["both", "x-only", "y-only"] as const) {
      it(`hit tests and snaps to disjoint polygons separated by ${axes} NaNs`, async () => {
        // Two disjoint squares (both CCW):
        // Square 1: 0,0 -> 5,0 -> 5,5 -> 0,5
        // Square 2: 10,0 -> 15,0 -> 15,5 -> 10,5
        const data = {
          xs: [[0, 5, 5, 0, axes == "y-only" ? 99 : NaN, 10, 15, 15, 10]],
          ys: [[0, 0, 5, 5, axes == "x-only" ? 99 : NaN, 0, 0, 5, 5]],
        }
        const glyph = Patches.create({
          xs: {field: "xs"},
          ys: {field: "ys"},
        })

        const glyph_view = await create_glyph_view(glyph, data, {
          axis_type: "linear",
          x_range: DataRange1d.create(),
          y_range: DataRange1d.create(),
        })
        const {xscale, yscale} = glyph_view.parent

        function point(x: number, y: number): HitTestGeometry {
          return {type: "point", sx: xscale.compute(x), sy: yscale.compute(y)}
        }

        // Point inside first square -> hit
        const result0 = glyph_view.hit_test(point(2, 2))
        expect(result0?.indices).to.be.equal([0])

        // Point inside second square -> hit
        const result1 = glyph_view.hit_test(point(12, 2))
        expect(result1?.indices).to.be.equal([0])
        expect(glyph_view.scenterxy(0, xscale.compute(12), yscale.compute(2)))
          .to.be.similar([xscale.compute(12.5), yscale.compute(2.5)])

        // Point between squares -> no hit
        const result2 = glyph_view.hit_test(point(7, 2))
        expect(result2?.indices).to.be.equal([])

        // Point outside both -> no hit
        const result3 = glyph_view.hit_test(point(20, 20))
        expect(result3?.indices).to.be.equal([])
      })
    }

    it("should poly hit testing", async () => {
      const data = {
        xs: [[1, 5, 3], [3, 5, 5, 3], [2, 3, 2, 1]],
        ys: [[1, 1, 3], [3, 3, 5, 5], [3, 4, 5, 4]],
      }
      const glyph = Patches.create({
        xs: {field: "xs"},
        ys: {field: "ys"},
      })

      const glyph_view = await create_glyph_view(glyph, data, {
        axis_type: "linear",
        x_range: DataRange1d.create(),
        y_range: DataRange1d.create(),
      })
      const {xscale, yscale} = glyph_view.parent

      function compute(points: Point[]): {sx: Arrayable<number>, sy: Arrayable<number>} {
        const [x=[], y=[]] = unzip(points)
        return {
          sx: xscale.v_compute(x),
          sy: yscale.v_compute(y),
        }
      }

      function poly(points: Point[], greedy: boolean): HitTestGeometry {
        return {type: "poly", ...compute(points), greedy}
      }

      const geometry0 = poly([], false)
      const geometry1 = poly([], true)

      const result0 = glyph_view.hit_test(geometry0)
      expect(result0?.indices).to.be.equal([])

      const result1 = glyph_view.hit_test(geometry1)
      expect(result1?.indices).to.be.equal([])

      const geometry2 = poly([[0, 0], [6, 0], [6, 6], [0, 6], [0, 0]], false)
      const geometry3 = poly([[0, 0], [6, 0], [6, 6], [0, 6], [0, 0]], true)

      const result2 = glyph_view.hit_test(geometry2)
      expect(result2?.indices).to.be.equal([0, 1, 2])

      const result3 = glyph_view.hit_test(geometry3)
      expect(result3?.indices).to.be.equal([0, 1, 2])

      const geometry4 = poly([[0, 0], [6, 0], [6, 4], [0, 4], [0, 0]], false)
      const geometry5 = poly([[0, 0], [6, 0], [6, 4], [0, 4], [0, 0]], true)

      const result4 = glyph_view.hit_test(geometry4)
      expect(result4?.indices).to.be.equal([0])

      const result5 = glyph_view.hit_test(geometry5)
      expect(result5?.indices).to.be.equal([0, 1, 2])
    })
  })
})
