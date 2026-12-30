import {expect} from "#framework/assertions"
import {display, fig} from "#framework/layouts"
import {expect_pixel} from "#framework/pixels"
import {restorable} from "#framework/util"
import {spy, stub} from "sinon"

import {GeometryDataSource, IndexFilter, NormalHead, ScatterMarking} from "@bokehjs/models"
import {resolve_anchor} from "@bokehjs/models/renderers/attachment_anchor"
import {TextBox} from "@bokehjs/core/graphics"
import type {HitTestRect} from "@bokehjs/core/geometry"
import {settings} from "@bokehjs/core/settings"
import {sorted} from "@bokehjs/core/util/array"

describe("Geometry line attachments", () => {
  it("anchors labels and field-backed markings to lines in the original feature row", async () => {
    const source = GeometryDataSource.create({
      geometries: [
        {type: "Point", coordinates: [1, 1]},
        {type: "Polygon", coordinates: [[[1, 7], [3, 7], [1, 8], [1, 7]]]},
        {
          type: "GeometryCollection",
          geometries: [
            {type: "LineString", coordinates: [[1, 5], [3, 5]]},
            {type: "Polygon", coordinates: [[[4, 7], [6, 7], [4, 8], [4, 7]]]},
            {type: "LineString", coordinates: [[7, 5], [9, 5]]},
          ],
        },
        {type: "MultiPoint", coordinates: [[7, 1], [9, 1]]},
      ],
      data: {name: ["point", "polygon", "route", "points"], fractions: [[], [], [0.75], []]},
    })
    const p = fig([400, 300], {x_range: [0, 10], y_range: [0, 10], x_axis_type: null, y_axis_type: null})
    const renderer = p.geometry({source, line_width: 3, line_color: "blue"})
    renderer.view.filter = IndexFilter.create({indices: [1, 2, 3]})
    renderer.add_labels("name", {at: 0.25, y_offset: 18})
    renderer.add_axis_labels({at: "end", side: "right", template: "End @name"})
    const dot = renderer.add_path_marking(ScatterMarking.create({size: 18, fill_color: "red"}), {at: {field: "fractions"}})
    const {view} = await display(p)
    const {glyph} = view.owner.get_one(renderer)
    const {xscale} = glyph.renderer
    expect(resolve_anchor(glyph, 0, "start")).to.be.null
    expect(resolve_anchor(glyph, 2, "end")).to.be.null
    expect(resolve_anchor(glyph, 1, 0.25)?.x).to.be.similar(xscale.compute(2))
    expect(resolve_anchor(glyph, 1, "end")?.x).to.be.similar(xscale.compute(9))
    expect_pixel(view, [8, 5], [255, 0, 0, 255])
    const labels = view.canvas_view.overlays_el.querySelectorAll("[data-axis-label-anchor]")
    expect([...labels].map((el) => el.textContent)).to.be.equal(["End route"])

    using draw = restorable(spy(glyph.path_markings.get(dot)!.marking, "paint"))
    using text = restorable(spy(TextBox.prototype, "paint"))
    view.export("png")
    expect(draw.args.map(([, i]) => i)).to.be.equal([1])
    expect(sorted((text.thisValues as TextBox[]).map((box) => box.text))).to.be.equal(["End route", "route"])

    renderer.glyph.geometry_types = ["point", "polygon"]
    await view.ready
    expect(resolve_anchor(glyph, 1, "end")).to.be.null
    draw.resetHistory()
    text.resetHistory()
    view.export("png")
    expect(draw.callCount).to.be.equal(0)
    expect(text.callCount).to.be.equal(0)
  })

  for (const output_backend of ["canvas", "webgl", "svg"] as const) {
    it(`places one head per multipart line and hits only its visible shaft and markings on ${output_backend}`, async () => {
      using _force_webgl = restorable(stub(settings, "force_webgl").get(() => false))
      const p = fig([420, 240], {output_backend, x_range: [0, 10], y_range: [0, 10]})
      const renderer = p.geometry([
        {type: "MultiLineString", coordinates: []},
        {type: "MultiLineString", coordinates: [[[1, 5], [3, 5]], [[7, 5], [9, 5]]]},
      ], {line_width: 3})
      const end = renderer.add_path_marking(NormalHead.create({size: 16}), {at: "end", inset: 18})
      const start = renderer.add_arrowheads({at: "start"})
      const {view} = await display(p)
      const {glyph} = view.owner.get_one(renderer)
      expect(glyph.has_webgl()).to.be.false
      using draw_end = restorable(spy(glyph.path_markings.get(end)!.marking, "paint"))
      using draw_start = restorable(spy(glyph.path_markings.get(start)!.marking, "paint"))
      view.export(output_backend == "svg" ? "svg" : "png")
      expect(draw_end.args.map(([, i]) => i)).to.be.equal([1])
      expect(draw_start.args.map(([, i]) => i)).to.be.equal([1])
      const {xscale, yscale} = glyph.renderer
      const sx = xscale.compute(9)
      const sy = yscale.compute(5)
      const hit = (sx: number, dy = 0) => glyph.hit_test({type: "point", sx, sy: sy + dy})?.indices
      expect(hit(xscale.compute(2))).to.be.equal([1])
      // The line component's point-hit dilation applies to both the shaft and the arrow tip.
      expect(hit(xscale.compute(2), 4)).to.be.equal([1])
      expect(hit(xscale.compute(2), 5)).to.be.equal([])
      expect(hit(sx - 14)).to.be.equal([1])
      expect(hit(xscale.compute(5))).to.be.equal([])
      expect(hit(sx - 4)).to.be.equal([])
      expect(hit(sx - 28, 4)).to.be.equal([1])
      expect(glyph.hit_test({type: "span", direction: "h", sx: sx - 4, sy})?.indices).to.be.equal([])
      const box: HitTestRect = {type: "rect", sx0: sx - 30, sx1: sx - 26, sy0: sy + 3, sy1: sy + 5, greedy: true}
      expect(glyph.hit_test(box)?.indices).to.be.equal([1])
      expect(glyph.hit_test({...box, greedy: false} as HitTestRect)?.indices).to.be.equal([])
      renderer.glyph.path_markings = []
      await view.ready
      expect(glyph.has_webgl()).to.be.equal(output_backend == "webgl")
      expect(hit(sx - 4)).to.be.equal([1])
    })
  }
})
