import {expect} from "#framework/assertions"

import type {DataOf} from "./_util"
import {create_glyph_view} from "./_util"
import {VSpan} from "@bokehjs/models/glyphs/vspan"
import type {Geometry} from "@bokehjs/core/geometry"

describe("VSpan", () => {

  it("should calculate bounds", async () => {
    const glyph = VSpan.create()
    const data = {x: [0, 1, 2, 3]} satisfies DataOf<VSpan>
    const glyph_view = await create_glyph_view(glyph, data)
    const bounds = glyph_view.bounds()
    expect(bounds).to.be.equal({x0: 0, x1: 3, y0: NaN, y1: NaN})
  })

  it("should calculate log bounds", async () => {
    const glyph = VSpan.create()
    const data = {x: [0, 1, 2, 3]} satisfies DataOf<VSpan>
    const glyph_view = await create_glyph_view(glyph, data)
    const log_bounds = glyph_view.log_bounds()
    expect(log_bounds).to.be.equal({x0: 1, x1: 3, y0: NaN, y1: NaN})
  })

  describe("_hit_point", () => {

    it("should return indices of the VSpan that was hit", async () => {
      const glyph = VSpan.create()
      const data = {x: [0, 10, 50, 90]} satisfies DataOf<VSpan>
      const glyph_view = await create_glyph_view(glyph, data, {axis_type: "linear"})

      const {x_scale, y_scale} = glyph_view.parent.coordinates
      function compute(x: number, y: number) {
        return {sx: x_scale.compute(x), sy: y_scale.compute(y)}
      }

      const geometry0: Geometry = {type: "point", ...compute(0,  50)}
      const geometry1: Geometry = {type: "point", ...compute(10, 50)}
      const geometry2: Geometry = {type: "point", ...compute(50, 50)}
      const geometry3: Geometry = {type: "point", ...compute(90, 50)}
      const geometry4: Geometry = {type: "point", ...compute(95, 50)}

      const result0 = glyph_view.hit_test(geometry0)
      const result1 = glyph_view.hit_test(geometry1)
      const result2 = glyph_view.hit_test(geometry2)
      const result3 = glyph_view.hit_test(geometry3)
      const result4 = glyph_view.hit_test(geometry4)

      expect(result0?.indices).to.be.equal([0])
      expect(result1?.indices).to.be.equal([1])
      expect(result2?.indices).to.be.equal([2])
      expect(result3?.indices).to.be.equal([3])
      expect(result4?.indices).to.be.equal([])
    })

    it("should add hit dilation to half of line_width", async () => {
      const glyph = VSpan.create({line_width: 10})
      const data = {x: [50]} satisfies DataOf<VSpan>
      const glyph_view = await create_glyph_view(glyph, data, {axis_type: "linear"})

      const {x_scale, y_scale} = glyph_view.parent.coordinates
      const sx = x_scale.compute(50)
      const sy = y_scale.compute(50)

      expect(glyph_view.hit_test({type: "point", sx: sx + 7.5, sy})?.indices).to.be.equal([0])
      expect(glyph_view.hit_test({type: "point", sx: sx + 8.5, sy})?.indices).to.be.equal([])

      glyph.hit_dilation = 0
      expect(glyph_view.hit_test({type: "point", sx: sx + 4, sy})?.indices).to.be.equal([0])
      expect(glyph_view.hit_test({type: "point", sx: sx + 6, sy})?.indices).to.be.equal([])
    })
  })
})
