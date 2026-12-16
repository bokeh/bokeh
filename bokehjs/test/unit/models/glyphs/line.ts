import * as sinon from "sinon"
import {restorable} from "#framework/util"
import {expect} from "#framework/assertions"
import {create_glyph_view} from "./_util"
import {PolarLine} from "@bokehjs/models/glyphs/polar_line"
import {Patch} from "@bokehjs/models/glyphs/patch"
import type {Context2d} from "@bokehjs/core/util/canvas"
import {Line, LineView, is_line_glyph, is_line_view} from "@bokehjs/models/glyphs/line"
import {NormalHead} from "@bokehjs/models/annotations/arrow_head"
import {PathPlacement} from "@bokehjs/models/graphics/path_placement"
import {isNumber} from "@bokehjs/core/util/types"

describe("Line path_markings", () => {
  for (const placement of ["middle", 0.5] as const) {
    for (const [x, endpoints] of [
      [[0, 90, 95, 100], [0, 1]],
      [[0, 5, 10, 100], [2, 3]],
      [[0, 90, NaN, 95, 100], [0, 1]],
    ]) {
      it(`should select the ${placement} head with its actual path segment for x=${x}`, async () => {
        const glyph = Line.create({
          path_markings: [
          isNumber(placement)
            ? PathPlacement.create({positions: [placement], marking: NormalHead.create({size: 12})})
            : PathPlacement.create({positions: placement, marking: NormalHead.create({size: 12})}),
          ],
        })
        const view = await create_glyph_view(glyph, {x, y: x.map(value => isFinite(value) ? 50 : NaN)})
        const {renderer} = view
        const selected_marking = [...renderer.selection_glyph.path_markings.values()][0].marking
        const nonselected_marking = [...renderer.nonselection_glyph.path_markings.values()][0].marking
        using selected_paint = restorable(sinon.spy(selected_marking, "paint"))
        using nonselected_paint = restorable(sinon.spy(nonselected_marking, "paint"))
        const ctx = view.canvas.create_layer().ctx
        for (const selection of [endpoints, [endpoints[0]]]) {
          renderer.model.data_source.selected.indices = selection
          await renderer.ready
          selected_paint.resetHistory()
          nonselected_paint.resetHistory()
          renderer.paint(ctx)
          if (selection.length == 2) {
            sinon.assert.calledOnce(selected_paint)
            sinon.assert.notCalled(nonselected_paint)
          } else {
            sinon.assert.notCalled(selected_paint)
            sinon.assert.calledOnce(nonselected_paint)
          }
        }
      })
    }
  }

  for (const placement of ["start", "end"] as const) {
    it(`should hit visible heads and trimmed shafts without losing Line selection indices at ${placement}`, async () => {
      const glyph = Line.create({
        x: {field: "x"}, y: {field: "y"},
        path_markings: [
          PathPlacement.create({positions: placement, inset: 20, marking: NormalHead.create({size: 12})}),
        ],
      })
      const view = await create_glyph_view(glyph, {x: [0, 50, 100], y: [50, 50, 50]})
      const sx = placement == "end" ? view.sx[2] : view.sx[0], sy = view.sy[2]
      const sign = placement == "end" ? -1 : 1
      const segment = placement == "end" ? 1 : 0
      expect(view.hit_test({type: "point", sx: sx + sign*2, sy})?.line_indices).to.be.equal([])
      expect(view.hit_test({type: "span", direction: "h", sx: sx + sign*2, sy})?.line_indices).to.be.equal([])
      expect(view.hit_test({type: "span", direction: "h", sx: sx + sign*45, sy})?.line_indices).to.be.equal([segment])
      const head = view.hit_test({type: "point", sx: sx + sign*26, sy})!
      expect(head.line_indices).to.be.equal([segment])
      expect(head.selected_glyphs.includes(glyph)).to.be.true
      expect(view.hit_test({type: "point", sx: sx + sign*45, sy})?.line_indices).to.be.equal([segment])
      expect((view as any)._compute_can_use_webgl()).to.be.false
    })
  }
})

describe("Line family guards", () => {
  it("recognizes Cartesian and native polar models", () => {
    expect(is_line_glyph(Line.create())).to.be.true
    expect(is_line_glyph(PolarLine.create())).to.be.true
    expect(is_line_glyph(Patch.create())).to.be.false
  })

  it("recognizes Cartesian views without accepting other families", async () => {
    expect(is_line_view(await create_glyph_view(Line.create(), {x: [1, 2], y: [1, 2]}))).to.be.true
    expect(is_line_view(await create_glyph_view(Patch.create(), {x: [1, 2, 3], y: [1, 3, 1]}))).to.be.false
  })
})

describe("LineView subclasses", () => {
  it("can override painting and call the shared implementation through super", async () => {
    let paints = 0
    class DerivedLineView extends LineView {
      protected override _paint(ctx: Context2d, indices: Int32Array, data?: Partial<Line.Data>): void {
        paints++
        super._paint(ctx, indices, data)
      }
    }
    class DerivedLine extends Line {
      static {
        this.prototype.default_view = DerivedLineView
      }
    }
    const view = await create_glyph_view(DerivedLine.create(), {x: [1, 2], y: [1, 2]})
    expect(view).to.be.instanceof(DerivedLineView)
    expect(paints > 0).to.be.true
  })
})
