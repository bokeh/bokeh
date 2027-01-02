import {expect, expect_instanceof} from "#framework/assertions"

import {display} from "#framework/layouts"
import {XYPlot} from "@bokehjs/models/plots/xy_plot"
import {GlyphRenderer} from "@bokehjs/models/renderers/glyph_renderer"
import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import {GeometryDataSource} from "@bokehjs/models/sources/geometry_data_source"
import {Scatter} from "@bokehjs/models/glyphs/scatter"

import {create_glyph_view} from "./_util"
import type {HitTestRect} from "@bokehjs/core/geometry"
import {MultiScatter, MultiScatterView} from "@bokehjs/models/glyphs/multi_scatter"

const {abs} = Math

describe("MultiScatter", () => {
  // Issue #16034
  it("rejects a non-columnar source on a directly constructed renderer", () => {
    const data_source = GeometryDataSource.create()
    expect(() => GlyphRenderer.create({glyph: MultiScatter.create(), data_source})).to.throw(Error, /MultiScatter requires a ColumnarDataSource/)
  })

  it("rejects a non-columnar source before add_glyph attaches the renderer", () => {
    const plot = XYPlot.create()
    expect(() => plot.add_glyph(MultiScatter.create(), GeometryDataSource.create())).to.throw(Error, /MultiScatter requires a ColumnarDataSource/)
    expect(plot.renderers).to.be.equal([])
  })

  it("allows nested columns and an explicit interaction glyph with add_glyph", () => {
    const source = ColumnDataSource.create({data: {xs: [[1, 2]], ys: [[3, 4]]}})
    const hover_glyph = MultiScatter.create({size: 10})
    const renderer = XYPlot.create().add_glyph(MultiScatter.create(), source, {hover_glyph})
    expect(renderer.data_source).to.be.identical(source)
    expect(renderer.hover_glyph).to.be.identical(hover_glyph)
  })

  for (const attr of ["selection_glyph", "nonselection_glyph", "hover_glyph", "muted_glyph"] as const) {
    it(`checks the source for an explicit ${attr}`, () => {
      const data_source = GeometryDataSource.create()
      const glyph = Scatter.create()
      expect(() => GlyphRenderer.create({data_source, glyph, [attr]: MultiScatter.create()})).to.throw(Error, /MultiScatter requires a ColumnarDataSource/)
    })
  }

  it("checks the source before replacing the glyph", () => {
    const glyph = Scatter.create()
    const renderer: GlyphRenderer = GlyphRenderer.create({glyph, data_source: GeometryDataSource.create()})
    expect(() => {
      renderer.glyph = MultiScatter.create()
    }).to.throw(Error, /MultiScatter requires a ColumnarDataSource/)
    expect(renderer.glyph).to.be.identical(glyph)
  })

  for (const axis_type of ["linear", "log"] as const) {
    it(`dilates point hits by screen pixels on ${axis_type} axes`, async () => {
      const glyph = MultiScatter.create({size: {field: "size"}})
      const view = await create_glyph_view(glyph, {
        xs: [[10], [60]], ys: [[10], [60]], size: [8, 20],
      }, {axis_type})
      expect(glyph.hit_dilation).to.be.equal(0)
      for (const [i, size] of [8, 20].entries()) {
        const sx = view.sxs.get(i)[0] + size/2 + 5
        const sy = view.sys.get(i)[0]
        expect(view.hit_test({type: "point", sx, sy})?.indices).to.be.equal([])
      }
      glyph.hit_dilation = 6
      for (const [i, size] of [8, 20].entries()) {
        const sx = view.sxs.get(i)[0] + size/2 + 5
        const sy = view.sys.get(i)[0]
        expect(view.hit_test({type: "point", sx, sy})?.indices).to.be.equal([i])
        expect(view.hit_test({type: "point", sx: sx + 2, sy})?.indices).to.be.equal([])
        const rect: HitTestRect = {
          type: "rect", sx0: sx - 1, sx1: sx + 1,
          sy0: sy - 1, sy1: sy + 1, greedy: true,
        }
        expect(view.hit_test(rect)?.indices).to.be.equal([])
      }
    })
  }

  it("treats each nested coordinate sequence as one feature", async () => {
    const glyph = MultiScatter.create({
      xs: {field: "xs"},
      ys: {field: "ys"},
      size: 2,
    })
    const glyph_view = await create_glyph_view(glyph, {
      xs: [[0, 1], [20, 40, 30]],
      ys: [[0, 1], [40, 20, 30]],
    })

    expect(glyph_view.bounds()).to.be.equal({x0: 0, y0: 0, x1: 40, y1: 40})

    const sx = glyph_view.sxs.get(1)[2]
    const sy = glyph_view.sys.get(1)[2]
    expect(glyph_view.hit_test({type: "point", sx, sy})?.indices).to.be.equal([1])
    const rect: HitTestRect = {
      type: "rect",
      greedy: true,
      sx0: sx - 1,
      sx1: sx + 1,
      sy0: sy - 1,
      sy1: sy + 1,
    }
    expect(glyph_view.hit_test({...rect, greedy: false} as HitTestRect)?.indices).to.be.equal([])
    expect(glyph_view.hit_test(rect)?.indices).to.be.equal([1])
  })

  it("returns a feature only once and anchors hover at the nearest member", async () => {
    const glyph = MultiScatter.create({size: 10})
    const view = await create_glyph_view(glyph, {xs: [[10, 20, 30], [80]], ys: [[10, 20, 30], [80]]})
    const sx = view.sxs.get(0)
    const sy = view.sys.get(0)
    expect(view.scenterxy(0, sx[1] + 1, sy[1] + 1)).to.be.equal([sx[1], sy[1]])
    expect(view.scenterxy(0, NaN, NaN)).to.be.equal([sx[0], sy[0]])
    expect(view.hit_test({type: "rect", sx0: 0, sy0: 0, sx1: 100, sy1: 200})?.indices).to.be.equal([0])
    expect(view.hit_test({type: "span", direction: "h", sx: sx[1], sy: sy[1]})?.indices).to.be.equal([0])
    expect(view.hit_test({type: "poly", sx: [0, 100, 100, 0], sy: [0, 0, 200, 200]})?.indices).to.be.equal([0])
  })

  it("skips missing members when resolving an indexed anchor", async () => {
    const view = await create_glyph_view(MultiScatter.create(), {xs: [[NaN, 10], []], ys: [[NaN, 20], []]})
    expect(view.scenterxy(0, NaN, NaN)).to.be.equal([view.sxs.get(0)[1], view.sys.get(0)[1]])
    expect(view.scenterxy(1, NaN, NaN).every(Number.isNaN)).to.be.true
  })

  it("projects grouped coordinates without changing source data", async () => {
    class ProjectedPlot extends XYPlot {
      override use_map = true
    }
    const source = ColumnDataSource.create({data: {xs: [[1, 2], []], ys: [[1, 2], []]}})
    const renderer = GlyphRenderer.create({glyph: MultiScatter.create(), data_source: source})
    const plot = ProjectedPlot.create({width: 200, height: 200, renderers: [renderer]})
    const {view: plot_view} = await display(plot)
    const view = plot_view.owner.get_one(renderer).glyph
    expect_instanceof(view, MultiScatterView)
    expect(abs(view.xs.get(0)[0] - 111319.490793) < 0.01).to.be.true
    expect(abs(view.ys.get(0)[0] - 111325.142866) < 0.01).to.be.true
    expect(view.xs.get(1).length).to.be.equal(0)
    expect(view.renderer.model.data_source.get_field("xs")).to.be.equal([[1, 2], []])
  })
})
