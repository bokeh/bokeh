import * as sinon from "sinon"
import {restorable} from "#framework/util"
import {expect} from "#framework/assertions"
import {create_glyph_view} from "./_util"
import {Arc} from "@bokehjs/models/glyphs/arc"
import {PathPlacement} from "@bokehjs/models/graphics/path_placement"
import {NormalHead} from "@bokehjs/models/annotations/arrow_head"

import {isNumber} from "@bokehjs/core/util/types"
import {attachment_anchor, resolve_anchor} from "@bokehjs/models/renderers/attachment_anchor"

const {abs, cos, min, PI, sin} = Math

const pi = PI

describe("Arc path_markings", () => {
  for (const [direction, start, end, sweep] of [
    ["clock", 0, pi/2, pi/2],
    ["anticlock", 0, -pi/2, -pi/2],
    ["clock", 3*pi/2, pi/2, pi],
    ["anticlock", pi/2, 3*pi/2, -pi],
    ["clock", 0, 5*pi/2, 2*pi],
    ["anticlock", 0, -5*pi/2, -2*pi],
    ["clock", 5*pi/2, 0, 3*pi/2],
    ["anticlock", -5*pi/2, 0, -3*pi/2],
  ] as const) {
    for (const placement of [0, 0.25, 0.5, 0.75, 1, "middle"] as const) {
      it(`should place ${placement} on ${direction} arc from ${start} to ${end}`, async () => {
        const path_marking = isNumber(placement)
          ? PathPlacement.create({positions: [placement], marking: NormalHead.create({size: 20})})
          : PathPlacement.create({positions: placement, marking: NormalHead.create({size: 20}), inset: 999})
        const glyph = Arc.create({direction, path_markings: [path_marking]})
        const view = await create_glyph_view(glyph, {x: [0], y: [0], radius: [100], start_angle: [0], end_angle: [pi]})
        const ctx = view.canvas.create_layer().ctx
        using translate = restorable(sinon.spy(ctx, "translate"))
        using rotate = restorable(sinon.spy(ctx, "rotate"))
        using arc = restorable(sinon.spy(ctx, "arc"))
        ;(view as any)._paint(ctx, [0], {
          sx: [10], sy: [20], sradius: [100],
          start_angle: {get: () => start}, end_angle: {get: () => end},
        })
        const fraction = placement == "middle" ? 0.5 : placement
        const angle = start + fraction*sweep
        const [x, y] = translate.firstCall.args
        expect(abs(x - (10 + 100*cos(angle))) < 1e-9).to.be.true
        expect(abs(y - (20 + 100*sin(angle))) < 1e-9).to.be.true
        const chord_half_angle = min(0.2, fraction*abs(sweep))/2
        const expected_rotation = angle + (direction == "clock" ? pi - chord_half_angle : chord_half_angle)
        // Compare unit direction vectors so equivalent wrapped rotations match.
        const rotation = rotate.firstCall.args[0]
        expect(abs(cos(rotation) - cos(expected_rotation)) < 1e-9).to.be.true
        expect(abs(sin(rotation) - sin(expected_rotation)) < 1e-9).to.be.true
        expect(arc.firstCall.args.slice(3)).to.be.equal([start, start + sweep, direction == "anticlock"])
      })
    }
  }

  for (const direction of ["clock", "anticlock"] as const) {
    for (const placement of ["start", "end"] as const) {
      it(`should preserve endpoint tangents and inset for ${placement} on ${direction} arcs`, async () => {
        const glyph = Arc.create({
          direction, path_markings: [
            PathPlacement.create({positions: placement, inset: 10, marking: NormalHead.create({size: 20})}),
          ],
        })
        const view = await create_glyph_view(glyph, {x: [0], y: [0], radius: [100], start_angle: [0], end_angle: [pi]})
        const ctx = view.canvas.create_layer().ctx
        using translate = restorable(sinon.spy(ctx, "translate"))
        using rotate = restorable(sinon.spy(ctx, "rotate"))
        const sign = direction == "clock" ? 1 : -1
        ;(view as any)._paint(ctx, [0], {
          sx: [0], sy: [0], sradius: [100],
          start_angle: {get: () => 0}, end_angle: {get: () => sign*pi/2},
        })
        const angle = placement == "start" ? sign*0.1 : sign*(pi/2 - 0.1)
        expect(abs(translate.firstCall.args[0] - 100*cos(angle)) < 1e-9).to.be.true
        expect(abs(translate.firstCall.args[1] - 100*sin(angle)) < 1e-9).to.be.true
        const forward_rotation = angle + (direction == "clock" ? pi : 0)
        const expected = forward_rotation + (placement == "start" ? pi : 0)
        expect(abs(cos(rotate.firstCall.args[0]) - cos(expected)) < 1e-9).to.be.true
        expect(abs(sin(rotate.firstCall.args[0]) - sin(expected)) < 1e-9).to.be.true
      })
    }
  }

  for (const direction of ["clock", "anticlock"] as const) {
    it(`should keep zero-radius fractional markings finite for ${direction}`, async () => {
      const glyph = Arc.create({
        direction, path_markings: [0, 0.5, 1].map(placement =>
          PathPlacement.create({positions: [placement], marking: NormalHead.create({size: 20})})),
      })
      const view = await create_glyph_view(glyph, {x: [0], y: [0], radius: [0], start_angle: [0], end_angle: [pi]})
      const ctx = view.canvas.create_layer().ctx
      using translate = restorable(sinon.spy(ctx, "translate"))
      using rotate = restorable(sinon.spy(ctx, "rotate"))
      ;(view as any)._paint(ctx, [0], {
        sx: [10], sy: [20], sradius: [0],
        start_angle: {get: () => 0}, end_angle: {get: () => pi},
      })
      for (const call of translate.getCalls()) {
        expect(call.args).to.be.equal([10, 20])
      }
      expect(rotate.getCalls().every(call => Number.isFinite(call.args[0]))).to.be.true
    })
  }
})

describe("Arc bounds", () => {
  const data = {
    x: [1, 10, 5, 30],
    y: [10, 60, 30, 80],
    radius: [1, 2, 3, 4],
  }

  it("should include data-unit radii in its bounds", async () => {
    const glyph = Arc.create({radius: {field: "radius"}})
    const view = await create_glyph_view(glyph, data)

    expect(view.bounds()).to.be.equal({x0: 0, y0: 9, x1: 34, y1: 84})
  })

  it("should not interpret screen-unit radii as data-unit bounds", async () => {
    const glyph = Arc.create({radius: {field: "radius", units: "screen"}})
    const view = await create_glyph_view(glyph, data)

    expect(view.bounds()).to.be.equal({x0: 1, y0: 10, x1: 30, y1: 80})
  })
})

describe("Arc hit testing", () => {
  // Data angles 0 to pi/2 are screen angles 0 to -pi/2. Anticlockwise, that's
  // the upper right quarter on screen; clockwise, it's the other three quarters.
  async function arc_view(direction: "clock" | "anticlock", path_markings: PathPlacement[] = []) {
    const glyph = Arc.create({direction, radius: {value: 40, units: "screen"}, line_width: 2, path_markings})
    const view = await create_glyph_view(glyph, {x: [0], y: [0], start_angle: [0], end_angle: [pi/2]})
    const at = (angle: number, radius: number = 40) => ({
      sx: view.sx[0] + radius*cos(angle),
      sy: view.sy[0] + radius*sin(angle),
    })
    return {view, at}
  }

  for (const [direction, inside, outside] of [
    ["anticlock", -pi/4, 3*pi/4],
    ["clock", 3*pi/4, -pi/4],
  ] as const) {
    it(`should hit points along the ${direction} arc only`, async () => {
      const {view, at} = await arc_view(direction)
      expect(view.hit_test({type: "point", ...at(inside)})?.indices).to.be.equal([0])
      expect(view.hit_test({type: "point", ...at(inside, 41.5)})?.indices).to.be.equal([0])
      expect(view.hit_test({type: "point", ...at(inside, 45)})?.indices).to.be.equal([])
      view.model.hit_dilation = 0
      expect(view.hit_test({type: "point", ...at(inside, 41.5)})?.indices).to.be.equal([])
      view.model.hit_dilation = 6
      expect(view.hit_test({type: "point", ...at(inside, 45)})?.indices).to.be.equal([0])
      expect(view.hit_test({type: "point", ...at(outside)})?.indices).to.be.equal([])
      expect(view.hit_test({type: "point", sx: view.sx[0], sy: view.sy[0]})?.indices).to.be.equal([])
    })

    it(`should hit spans and rects crossing the ${direction} arc only`, async () => {
      const {view, at} = await arc_view(direction)
      const hit = at(inside)
      const miss = at(outside)
      expect(view.hit_test({type: "span", direction: "h", ...hit})?.indices).to.be.equal([0])
      expect(view.hit_test({type: "span", direction: "v", ...hit})?.indices).to.be.equal([0])
      expect(view.hit_test({type: "rect", sx0: hit.sx - 3, sx1: hit.sx + 3, sy0: hit.sy - 3, sy1: hit.sy + 3})?.indices).to.be.equal([0])
      expect(view.hit_test({type: "rect", sx0: miss.sx - 3, sx1: miss.sx + 3, sy0: miss.sy - 3, sy1: miss.sy + 3})?.indices).to.be.equal([])
      view.model.hit_dilation = 6
      expect(view.hit_test({type: "rect", sx0: miss.sx - 3, sx1: miss.sx + 3, sy0: miss.sy - 3, sy1: miss.sy + 3})?.indices).to.be.equal([])
    })
  }

  it("should not hit an empty, zero or invalid arc", async () => {
    const glyph = Arc.create({radius: {field: "radius", units: "screen"}})
    const view = await create_glyph_view(glyph, {
      x: [0, 0, 0], y: [0, 0, 0], radius: [0, NaN, 40], start_angle: [0, 0, NaN], end_angle: [1, 1, 1],
    })
    expect(view.hit_test({type: "point", sx: view.sx[0], sy: view.sy[0]})?.indices).to.be.equal([])
    expect(view.hit_test({type: "rect", sx0: -1000, sx1: 1000, sy0: -1000, sy1: 1000})?.indices).to.be.equal([])
  })

  it("should hit markings, and not the gap or the shaft they inset", async () => {
    // The head's tip is inset 15px from the end, and its 20px body trims the
    // shaft back to 35px from the end. At radius 40, d px back from the end is
    // at angle -pi/2 + d/40.
    const head = PathPlacement.create({positions: "end", inset: 15, marking: NormalHead.create({size: 20})})
    const {view, at} = await arc_view("anticlock", [head])
    const back = (d: number, radius: number = 40) => at(-pi/2 + d/40, radius)
    expect(view.hit_test({type: "point", ...back(5)})?.indices).to.be.equal([])       // gap before the end
    expect(view.hit_test({type: "point", ...back(25)})?.indices).to.be.equal([0])     // head
    expect(view.hit_test({type: "point", ...back(25, 53)})?.indices).to.be.equal([0]) // dilated head
    view.model.hit_dilation = 0
    expect(view.hit_test({type: "point", ...back(25, 53)})?.indices).to.be.equal([])  // beside the head
    view.model.hit_dilation = 3
    expect(view.hit_test({type: "point", ...back(34, 47)})?.indices).to.be.equal([0]) // head's base
    expect(view.hit_test({type: "point", ...back(60)})?.indices).to.be.equal([0])     // shaft
    expect(view.hit_test({type: "span", direction: "h", ...back(5)})?.indices).to.be.equal([])
    expect(view.hit_test({type: "span", direction: "h", ...back(25)})?.indices).to.be.equal([0])
  })

  // Maps local points of the marking painted for row 0 to screen points, so
  // hit testing can be checked against what is actually painted.
  function painted_marking(view: Awaited<ReturnType<typeof create_glyph_view>>) {
    const ctx = view.canvas.create_layer().ctx
    using translate = restorable(sinon.spy(ctx, "translate"))
    using rotate = restorable(sinon.spy(ctx, "rotate"))
    ;(view as any)._paint(ctx, [0])
    expect(translate.callCount).to.be.equal(1)
    const [tx, ty] = translate.firstCall.args
    const [angle] = rotate.firstCall.args
    const c = cos(angle)
    const s = sin(angle)
    return (x: number, y: number) => ({sx: tx + c*x - s*y, sy: ty + s*x + c*y})
  }

  // A NormalHead of size 20 has its tip at the local origin and its body along
  // +y, 7px either side of the axis at 14px from the tip. Its hit area extends
  // 2px beyond its outline before hit dilation.
  for (const direction of ["clock", "anticlock"] as const) {
    it(`should hit an end marking of a ${direction} arc with equal angles`, async () => {
      const head = PathPlacement.create({positions: "end", marking: NormalHead.create({size: 20})})
      const glyph = Arc.create({direction, radius: {value: 40, units: "screen"}, path_markings: [head]})
      const view = await create_glyph_view(glyph, {x: [0], y: [0], start_angle: [1], end_angle: [1]})
      const local = painted_marking(view)
      expect(view.hit_test({type: "point", ...local(0, 14)})?.indices).to.be.equal([0])
      expect(view.hit_test({type: "point", ...local(11, 14)})?.indices).to.be.equal([0])
      view.model.hit_dilation = 0
      expect(view.hit_test({type: "point", ...local(11, 14)})?.indices).to.be.equal([])
      expect(view.hit_test({type: "span", direction: "h", ...local(0, 14)})?.indices).to.be.equal([0])
      const {sx, sy} = local(0, 14)
      expect(view.hit_test({type: "rect", sx0: sx - 1, sx1: sx + 1, sy0: sy - 1, sy1: sy + 1})?.indices).to.be.equal([0])
    })

    it(`should hit markings of a tiny ${direction} arc where they are painted`, async () => {
      // A flattened quarter arc of radius 1px is a single chord, which is 45deg
      // off the arc's end tangent, so markings must not be placed along it.
      const markings = ["start", "end"] as const
      for (const positions of markings) {
        const head = PathPlacement.create({positions, marking: NormalHead.create({size: 20})})
        const glyph = Arc.create({direction, radius: {value: 1, units: "screen"}, path_markings: [head]})
        const view = await create_glyph_view(glyph, {x: [0], y: [0], start_angle: [0], end_angle: [pi/2]})
        const local = painted_marking(view)
        for (const x of [-6.5, 0, 6.5]) {
          expect(view.hit_test({type: "point", ...local(x, 14)})?.indices).to.be.equal([0])
        }
        for (const x of [-11, 11]) {
          expect(view.hit_test({type: "point", ...local(x, 14)})?.indices).to.be.equal([0])
        }
        for (const x of [-14, 14]) {
          expect(view.hit_test({type: "point", ...local(x, 14)})?.indices).to.be.equal([])
        }
      }
    })
  }
})

describe("Arc attached label anchors", () => {
  for (const [direction, start, end, sweep] of [
    ["clock", 0, pi/2, pi/2],
    ["anticlock", 0, -pi/2, -pi/2],
    ["clock", 3*pi/2, pi/2, pi],
    ["anticlock", pi/2, 3*pi/2, -pi],
    ["clock", 0, 5*pi/2, 2*pi],
    ["anticlock", 0, -5*pi/2, -2*pi],
    ["clock", 0, 0, 0],
  ] as const) {
    it(`resolves named and fractional anchors on ${direction} arc from ${start} to ${end}`, async () => {
      const glyph = Arc.create({direction, radius: {value: 40, units: "screen"}})
      // AngleSpec maps positive data angles to negative screen angles.
      const view = await create_glyph_view(glyph, {x: [0], y: [0], start_angle: [-start], end_angle: [-end]})
      for (const at of ["auto", "start", "middle", "center", "end", 0, 0.25, 0.5, 0.75, 1] as const) {
        const anchor = attachment_anchor(glyph, at)!
        const point = resolve_anchor(view, 0, anchor)!
        const fraction = isNumber(at) ? at : at == "start" ? 0 : at == "end" ? 1 : 0.5
        const angle = start + fraction*sweep
        expect(abs(point.x - (view.sx[0] + 40*cos(angle))) < 1e-5).to.be.true
        expect(abs(point.y - (view.sy[0] + 40*sin(angle))) < 1e-5).to.be.true
        const tangent = angle + (direction == "anticlock" ? -pi/2 : pi/2)
        expect(abs(cos(point.angle!) - cos(tangent)) < 1e-5).to.be.true
        expect(abs(sin(point.angle!) - sin(tangent)) < 1e-5).to.be.true
      }
    })
  }

  it("omits invalid arc geometry", async () => {
    const glyph = Arc.create({radius: {field: "radius", units: "screen"}, line_color: null})
    const view = await create_glyph_view(glyph, {
      x: [0, 0, 0], y: [0, 0, 0], radius: [-1, NaN, 10], start_angle: [0, 0, NaN], end_angle: [1, 1, 1],
    })
    for (const i of [0, 1, 2]) {
      expect(resolve_anchor(view, i, "center")).to.be.null
    }
  })
})
