import * as sinon from "sinon"
import {restorable} from "#framework/util"
import {expect} from "#framework/assertions"

import {create_glyph_view} from "./_util"
import {NormalHead, OpenHead, VeeHead} from "@bokehjs/models/annotations/arrow_head"
import {Segment} from "@bokehjs/models/glyphs/segment"
import {PathPlacement} from "@bokehjs/models/graphics/path_placement"

const {hypot} = Math

describe("Segment", () => {
  for (const [Head, distance] of [[OpenHead, 15], [VeeHead, 28]] as const) {
    for (const placement of ["start", "end"] as const) {
      it(`should keep the shaft connected to ${Head.name} at the ${placement}`, async () => {
        const glyph = Segment.create({
          path_markings: [
            PathPlacement.create({positions: placement, marking: Head.create({size: 40})}),
          ],
        })
        const view = await create_glyph_view(glyph, {x0: [0], y0: [50], x1: [100], y1: [50]})
        const sx = placement == "end" ? view.sx1[0] - distance : view.sx0[0] + distance
        expect(view.hit_test({type: "point", sx, sy: view.sy0[0]})?.indices).to.be.equal([0])
      })
    }
  }

  for (const placement of ["start", "end"] as const) {
    it(`should hit a decorated segment only where its shaft or marking is visible at ${placement}`, async () => {
      const marking = NormalHead.create({size: 12})
      const path_marking = PathPlacement.create({marking, positions: placement, inset: 20})
      const glyph = Segment.create({
        x0: {field: "x0"},
        y0: {field: "y0"},
        x1: {field: "x1"},
        y1: {field: "y1"},
        path_markings: [path_marking],
      })
      const glyph_view = await create_glyph_view(glyph, {
        x0: [0], y0: [50], x1: [100], y1: [50],
      })

      const sx0 = glyph_view.sx0[0]
      const sy0 = glyph_view.sy0[0]
      const sx1 = glyph_view.sx1[0]
      const sy1 = glyph_view.sy1[0]
      const length = hypot(sx1 - sx0, sy1 - sy0)
      const ux = (sx1 - sx0)/length
      const uy = (sy1 - sy0)/length
      const from_end = (distance: number) => placement == "end"
        ? {sx: sx1 - distance*ux, sy: sy1 - distance*uy}
        : {sx: sx0 + distance*ux, sy: sy0 + distance*uy}

      expect(glyph_view.hit_test({type: "point", ...from_end(2)})?.indices).to.be.equal([])
      expect(glyph_view.hit_test({type: "point", ...from_end(26)})?.indices).to.be.equal([0])
      // The arrowhead extends beyond the shaft's data-space bounding box.
      const wing = from_end(30)
      expect(glyph_view.hit_test({type: "point", sx: wing.sx - 4*uy, sy: wing.sy + 4*ux})?.indices).to.be.equal([0])
      expect(glyph_view.hit_test({type: "point", ...from_end(45)})?.indices).to.be.equal([0])
    })
  }

  for (const placement of ["start", "end"] as const) {
    for (const [inset, x1] of [[-20, 150], [250, 150], [20, 50]]) {
      it(`should preserve ${placement} painting and hits for inset=${inset}, x1=${x1}`, async () => {
        const glyph = Segment.create({
          path_markings: [
            PathPlacement.create({positions: placement, inset, marking: NormalHead.create({size: 12})}),
          ],
        })
        const view = await create_glyph_view(glyph, {x0: [50], y0: [50], x1: [x1], y1: [50]})
        const [path_marking] = view.path_markings.values()
        const ctx = view.canvas.create_layer().ctx
        using paint = restorable(sinon.stub(path_marking.marking, "paint"))
        using translate = restorable(sinon.spy(ctx, "translate"))
        const sign = placement == "start" ? 1 : -1
        const sy = view.sy0[0]
        const tip = (placement == "start" ? view.sx0[0] : view.sx1[0]) + (x1 == 50 ? 0 : sign*inset)
        ;(view as any)._paint(ctx, [0])
        sinon.assert.calledOnceWithExactly(translate, tip, sy)
        sinon.assert.calledOnce(paint)
        expect(view.hit_test({type: "point", sx: tip + sign*6, sy})?.indices).to.be.equal([0])
      })
    }
  }

  it("should query and hit segments within half their line width plus hit dilation", async () => {
    // A horizontal segment has a zero-height bounding box, so the spatial
    // query has to reach as far as the widest line's threshold.
    const glyph = Segment.create({line_width: {field: "line_width"}})
    const view = await create_glyph_view(glyph, {x0: [0, 0], y0: [50, 20], x1: [100, 100], y1: [50, 20], line_width: [10, 1]})
    const sx = (view.sx0[0] + view.sx1[0])/2
    const sy = view.sy0[0]
    expect(view.hit_test({type: "point", sx, sy: sy - 7.5})?.indices).to.be.equal([0])
    expect(view.hit_test({type: "point", sx, sy: sy + 8.5})?.indices).to.be.equal([])
    const thin = view.sy0[1]
    expect(view.hit_test({type: "point", sx, sy: thin - 3})?.indices).to.be.equal([1])
    expect(view.hit_test({type: "point", sx, sy: thin - 4})?.indices).to.be.equal([])

    glyph.hit_dilation = 0
    expect(view.hit_test({type: "point", sx, sy: sy + 4.5})?.indices).to.be.equal([0])
    expect(view.hit_test({type: "point", sx, sy: sy - 6})?.indices).to.be.equal([])
    expect(view.hit_test({type: "point", sx, sy: thin - 0.25})?.indices).to.be.equal([1])
    expect(view.hit_test({type: "point", sx, sy: thin - 1.5})?.indices).to.be.equal([])
  })

  it("should hit segments parallel to a span within the line threshold", async () => {
    const glyph = Segment.create({line_width: {field: "line_width"}})
    const view = await create_glyph_view(glyph, {x0: [0, 0], y0: [50, 20], x1: [100, 100], y1: [50, 20], line_width: [10, 1]})
    const sx = view.sx0[0]
    const [thick, thin] = view.sy0
    expect(view.hit_test({type: "span", direction: "v", sx, sy: thick - 4.5})?.indices).to.be.equal([0])
    expect(view.hit_test({type: "span", direction: "v", sx, sy: thick - 6})?.indices).to.be.equal([])
    expect(view.hit_test({type: "span", direction: "v", sx, sy: thin - 2})?.indices).to.be.equal([1])
    expect(view.hit_test({type: "span", direction: "v", sx, sy: thin - 2.5})?.indices).to.be.equal([])
  })
})
