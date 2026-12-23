import {expect} from "#framework/assertions"
import {create_glyph_view} from "./_util"
import {Line} from "@bokehjs/models/glyphs/line"
import {MultiLine} from "@bokehjs/models/glyphs/multi_line"
import {Segment} from "@bokehjs/models/glyphs/segment"
import {Bezier} from "@bokehjs/models/glyphs/bezier"
import {Step} from "@bokehjs/models/glyphs/step"
import {Scatter} from "@bokehjs/models/glyphs/scatter"
import {Circle} from "@bokehjs/models/glyphs/circle"
import {HSpan} from "@bokehjs/models/glyphs/hspan"
import {VSpan} from "@bokehjs/models/glyphs/vspan"

describe("point hit_dilation", () => {
  it("adds pixels to Line hits without changing span hits", async () => {
    const view = await create_glyph_view(Line.create({line_width: 1}), {x: [0, 100], y: [50, 50]})
    const sx = (view.sx[0] + view.sx[1])/2
    const sy = view.sy[0] + 5
    expect(view.model.hit_dilation).to.be.equal(3)
    expect(view.hit_test({type: "point", sx, sy})?.line_indices).to.be.equal([])
    view.model.hit_dilation = 0
    expect(view.hit_test({type: "point", sx, sy: view.sy[0] + 1})?.line_indices).to.be.equal([])
    view.model.hit_dilation = 6
    expect(view.hit_test({type: "point", sx, sy})?.line_indices).to.be.equal([0])
    expect(view.hit_test({type: "span", direction: "v", sx, sy})?.line_indices).to.be.equal([])
  })

  it("uses the same pixel expansion on MultiLine, Bezier, and Step", async () => {
    const multiline = await create_glyph_view(MultiLine.create(), {xs: [[0, 100]], ys: [[50, 50]]})
    const msx = (multiline.sxs.get(0)[0] + multiline.sxs.get(0)[1])/2
    const msy = multiline.sys.get(0)[0] + 5
    expect(multiline.hit_test({type: "point", sx: msx, sy: msy})?.indices).to.be.equal([])
    multiline.model.hit_dilation = 6
    expect(multiline.hit_test({type: "point", sx: msx, sy: msy})?.indices).to.be.equal([0])

    const bezier = await create_glyph_view(Bezier.create(), {
      x0: [0], y0: [50], cx0: [30], cy0: [50], cx1: [70], cy1: [50], x1: [100], y1: [50],
    })
    const bsx = (bezier.sx0[0] + bezier.sx1[0])/2
    const bsy = bezier.sy0[0] + 5
    expect(bezier.hit_test({type: "point", sx: bsx, sy: bsy})?.indices).to.be.equal([])
    bezier.model.hit_dilation = 6
    expect(bezier.hit_test({type: "point", sx: bsx, sy: bsy})?.indices).to.be.equal([0])

    const step = await create_glyph_view(Step.create(), {x: [0, 100], y: [50, 50]})
    const ssx = (step.sx[0] + step.sx[1])/2
    const ssy = step.sy[0] + 5
    expect(step.hit_test({type: "point", sx: ssx, sy: ssy})?.line_indices).to.be.equal([])
    step.model.hit_dilation = 6
    expect(step.hit_test({type: "point", sx: ssx, sy: ssy})?.line_indices).to.be.equal([0])
  })

  it("hits a curved Bezier at its painted midpoint", async () => {
    const view = await create_glyph_view(Bezier.create({line_width: 1}), {
      x0: [1], y0: [3], cx0: [2], cy0: [8], cx1: [8], cy1: [2], x1: [9], y1: [7],
    })
    const sx = view.renderer.xscale.compute(5)
    const sy = view.renderer.yscale.compute(5)
    expect(view.hit_test({type: "point", sx, sy})?.indices).to.be.equal([0])
    expect(view.hit_test({type: "point", sx, sy: sy + 5})?.indices).to.be.equal([])
    view.model.hit_dilation = 6
    expect(view.hit_test({type: "point", sx, sy: sy + 5})?.indices).to.be.equal([0])
  })

  it("widens Segment's spatial query under linear and log scales", async () => {
    for (const axis_type of ["linear", "log"] as const) {
      const view = await create_glyph_view(Segment.create({line_width: 1}),
        {x0: [10], y0: [50], x1: [100], y1: [50]}, {axis_type})
      const sx = (view.sx0[0] + view.sx1[0])/2
      const sy = view.sy0[0] + 5
      expect(view.hit_test({type: "point", sx, sy})?.indices).to.be.equal([])
      view.model.hit_dilation = 6
      expect(view.hit_test({type: "point", sx, sy})?.indices).to.be.equal([0])
    }
  })

  it("uses the widest vector Segment stroke for its spatial query", async () => {
    const data = {x0: [10, 10], y0: [30, 50], x1: [100, 100], y1: [30, 50], lw: [1, 20]}
    const view = await create_glyph_view(Segment.create({line_width: {field: "lw"}}), data)
    const sx = (view.sx0[1] + view.sx1[1])/2
    const sy = view.sy0[1] + 8
    expect(view.hit_test({type: "point", sx, sy})?.indices).to.be.equal([1])
  })

  it("adds pixels to marker and circle hit radii", async () => {
    const scatter = await create_glyph_view(Scatter.create({size: 4}), {x: [50], y: [50]})
    const circle = await create_glyph_view(Circle.create({radius: {value: 2, units: "screen"}}), {x: [50], y: [50]})
    for (const view of [scatter, circle]) {
      const sx = view.sx[0], sy = view.sy[0]
      expect(view.model.hit_dilation).to.be.equal(0)
      expect(view.hit_test({type: "point", sx: sx + 3, sy})?.indices).to.be.equal([])
      view.model.hit_dilation = 2
      expect(view.hit_test({type: "point", sx: sx + 3, sy})?.indices).to.be.equal([0])
    }
  })

  it("uses screen radius for data-radius circles on log scales", async () => {
    const view = await create_glyph_view(Circle.create({radius: {value: 5, units: "data"}}),
      {x: [10], y: [10]}, {axis_type: "log"})
    const sx = view.sx[0] + view.sradius[0] + 1
    const sy = view.sy[0]
    expect(view.hit_test({type: "point", sx, sy})?.indices).to.be.equal([])
    view.model.hit_dilation = 2
    expect(view.hit_test({type: "point", sx, sy})?.indices).to.be.equal([0])
  })

  it("does not change rectangle selection", async () => {
    const circle = await create_glyph_view(Circle.create({radius: {value: 2, units: "screen"}}), {x: [50], y: [50]})
    const scatter = await create_glyph_view(Scatter.create({size: 4}), {x: [50], y: [50]})
    for (const view of [circle, scatter]) {
      const sx = view.sx[0], sy = view.sy[0]
      const geometry = {type: "rect" as const, sx0: sx - 1, sx1: sx + 1, sy0: sy - 1, sy1: sy + 1}
      expect(view.hit_test(geometry)?.indices).to.be.equal([0])
      view.model.hit_dilation = 5
      expect(view.hit_test(geometry)?.indices).to.be.equal([0])
    }
  })

  it("dilates horizontal and vertical spans", async () => {
    const hspan = await create_glyph_view(HSpan.create({line_width: 1}), {y: [50]})
    const hsy = hspan.sy[0] + 5
    expect(hspan.hit_test({type: "point", sx: 100, sy: hsy})?.indices).to.be.equal([])
    hspan.model.hit_dilation = 6
    expect(hspan.hit_test({type: "point", sx: 100, sy: hsy})?.indices).to.be.equal([0])

    const vspan = await create_glyph_view(VSpan.create({line_width: 1}), {x: [50]})
    const vsx = vspan.sx[0] + 5
    expect(vspan.hit_test({type: "point", sx: vsx, sy: 100})?.indices).to.be.equal([])
    vspan.model.hit_dilation = 6
    expect(vspan.hit_test({type: "point", sx: vsx, sy: 100})?.indices).to.be.equal([0])
  })

  it("includes rounded spans at the point-hit boundary", async () => {
    const h0 = await create_glyph_view(HSpan.create({line_width: 1}), {y: [50]})
    const y = h0.renderer.yscale.invert(h0.sy[0] + 0.51)
    const hspan = await create_glyph_view(HSpan.create({line_width: 1}), {y: [y]})
    expect(hspan.sy[0] - hspan.renderer.yscale.compute(y) > 0.4).to.be.true
    expect(hspan.hit_test({type: "point", sx: 100, sy: hspan.sy[0] + 3.4})?.indices).to.be.equal([0])

    const v0 = await create_glyph_view(VSpan.create({line_width: 1}), {x: [50]})
    const x = v0.renderer.xscale.invert(v0.sx[0] + 0.51)
    const vspan = await create_glyph_view(VSpan.create({line_width: 1}), {x: [x]})
    expect(vspan.sx[0] - vspan.renderer.xscale.compute(x) > 0.4).to.be.true
    expect(vspan.hit_test({type: "point", sx: vspan.sx[0] + 3.4, sy: 100})?.indices).to.be.equal([0])
  })
})
