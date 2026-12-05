import {expect, expect_condition} from "#framework/assertions"
import {IndexedSubset, IndexFilter} from "@bokehjs/models"
import type {XYPlotView} from "@bokehjs/models/plots/xy_plot_canvas"
import {xy} from "#framework/interactive"
import {display, fig} from "#framework/layouts"
import {WebGLScenario, require_glglyph} from "#framework/webgl"
import type {Uint8Buffer} from "@bokehjs/models/glyphs/webgl/buffer"
import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import {GlyphRenderer} from "@bokehjs/models/renderers/glyph_renderer"
import {MultiScatter} from "@bokehjs/models/glyphs/multi_scatter"

const {abs, floor} = Math

describe("MultiScatter WebGL", () => {
  it.no_image("should preserve feature colors, selection, and mappings through updates and remaps", async () => {
    const source = ColumnDataSource.create({data: {
      xs: [[-1.5, -0.8], [0.2, 0.8, 1.4]],
      ys: [[0.8, 1.3], [-0.8, -1.2, -0.6]],
      color: ["#a855f7", "#16a34a"],
    }})
    source.selected.indices = [1]
    const glyph = MultiScatter.create({
      xs: {field: "xs"}, ys: {field: "ys"}, size: 24,
      fill_color: {field: "color"}, line_color: "white", line_width: 2,
    })
    const selection_glyph = MultiScatter.create({
      size: 30, fill_color: {field: "color"}, line_color: "black", line_width: 3,
    })
    const nonselection_glyph = MultiScatter.create({fill_alpha: 0.35, line_alpha: 0.35})
    const renderer = GlyphRenderer.create({data_source: source, glyph, selection_glyph, nonselection_glyph})
    const plot = fig([400, 300], {
      output_backend: "webgl", x_range: [-2, 2], y_range: [-2, 2],
      tools: "wheel_zoom", active_scroll: "wheel_zoom",
    })
    plot.renderers.push(renderer)
    const {view} = await display(plot)
    const renderer_view = view.owner.get_one(renderer)

    type MultiScatterGLState = {
      _feature_indices: Uint32Array
      _show_by_type: Map<string, Uint8Buffer>
      _fill_rgba: {get_array(): Uint8Array}
    }
    const main_gl = require_glglyph(renderer_view.glyph) as unknown as MultiScatterGLState
    const selection_gl = require_glglyph(renderer_view.selection_glyph) as unknown as MultiScatterGLState
    const nonselection_gl = require_glglyph(renderer_view.nonselection_glyph) as unknown as MultiScatterGLState

    function visible(state: MultiScatterGLState): number[] {
      const show = state._show_by_type.get("circle")!.get_array()
      return [...show.keys()].filter((i) => show[i] != 0)
    }

    expect(visible(selection_gl)).to.be.equal([2, 3, 4])
    expect(visible(nonselection_gl)).to.be.equal([0, 1])
    expect([...selection_gl._fill_rgba.get_array()]).to.be.equal([
      168, 85, 247, 255, 168, 85, 247, 255,
      22, 163, 74, 255, 22, 163, 74, 255, 22, 163, 74, 255,
    ])

    const scenario = new WebGLScenario(view)
    await scenario.mutate(() => {
      source.data = {
        xs: [[-1.2], [0.2, 0.6, 1.0, 1.4]],
        ys: [[1.0], [-1.0, -1.2, -0.9, -0.5]],
        color: ["#a855f7", "#16a34a"],
      }
    })
    expect(visible(selection_gl)).to.be.equal([1, 2, 3, 4])
    expect(visible(nonselection_gl)).to.be.equal([0])

    expect([...selection_gl._fill_rgba.get_array()]).to.be.equal([
      168, 85, 247, 255,
      22, 163, 74, 255, 22, 163, 74, 255, 22, 163, 74, 255, 22, 163, 74, 255,
    ])

    const feature_indices = main_gl._feature_indices
    await scenario.zoom(xy(0, 0), 1.5)
    expect(main_gl._feature_indices === feature_indices).to.be.true
    await scenario.mutate(() => {
      source.data = {
        xs: [[-1.5, -1, -0.5], [0.5, 1, 1.5]],
        ys: [[1, 1, 1], [-1, -1, -1]],
        color: ["#a855f7", "#16a34a"],
      }
    })
    expect(visible(selection_gl)).to.be.equal([3, 4, 5])
    expect(visible(nonselection_gl)).to.be.equal([0, 1, 2])
    expect([...main_gl._feature_indices]).to.be.equal([0, 0, 0, 1, 1, 1])
  })
})

function pixel(view: XYPlotView, x: number, y: number): number[] {
  const {ctx, pixel_ratio} = view.canvas_view.primary
  return Array.from(ctx.getImageData(
    floor(view.frame.x_scale.compute(x)*pixel_ratio),
    floor(view.frame.y_scale.compute(y)*pixel_ratio), 1, 1,
  ).data)
}

describe("MultiScatter backend parity", () => {
  for (const backend of ["canvas", "webgl"] as const) {
    it(`renders grouped styles and feature selection on ${backend}`, async () => {
      const p = fig([400, 300], {output_backend: backend, x_range: [0, 8], y_range: [0, 8]})
      const source = ColumnDataSource.create({data: {
        xs: [[1, 2, 3], [4, 5, 6, 7], [7]], ys: [[5, 6, 5], [2, 3, 2, 3], [6]],
        color: ["#7c3aed", "#15803d", "#c2410c"],
        marker: ["circle", "diamond", "square"], size: [22, 26, 24], angle: [0, 0.2, 0.4],
      }})
      source.selected.indices = [1]
      p.multi_scatter({source, fill_color: {field: "color"}, marker: {field: "marker"},
                       size: {field: "size"}, angle: {field: "angle"},
                       line_color: "white", line_width: 2, nonselection_alpha: 0.2})
      const {view} = await display(p)
      await new WebGLScenario(view).settle()
    })

    it.no_image(`renders feature-indexed filtering and updates on ${backend}`, async () => {
      const source = ColumnDataSource.create({data: {
        xs: [[1, 2], [3], [5, 6]], ys: [[1, 2], [3], [5, 6]],
        color: ["red", "blue", "green"], size: [24, 28, 32], angle: [0.2, 0, 0.4],
      }})
      const filter = IndexFilter.create({indices: [0, 2]})
      const p = fig([400, 300], {output_backend: backend, x_range: [0, 8], y_range: [0, 8],
                                 x_axis_type: null, y_axis_type: null, outline_line_color: null})
      p.xgrids.visible = false
      p.ygrids.visible = false
      const renderer = p.multi_scatter({
        source, view: IndexedSubset.create({filter}),
        fill_color: {field: "color"}, line_color: null, size: {field: "size"}, angle: {field: "angle"}, marker: "square",
        nonselection_alpha: 0.2, muted_alpha: 0.25})
      const {view} = await display(p)
      const scenario = new WebGLScenario(view)
      await scenario.settle()
      const check = (x: number, y: number, color: number[]) => {
        const actual = pixel(view, x, y)
        expect_condition(actual.every((v, i) => abs(v - color[i]) <= 2), `pixel ${x},${y}: ${actual}, expected ${color}`)
      }
      check(1, 1, [255, 0, 0, 255])
      check(2, 2, [255, 0, 0, 255])
      check(3, 3, [255, 255, 255, 255])
      check(6, 6, [0, 128, 0, 255])
      const glyph = view.owner.get_one(renderer).glyph
      const sx = view.frame.x_scale.compute(6)
      const sy = view.frame.y_scale.compute(6)
      expect(glyph.hit_test({type: "point", sx, sy})?.indices).to.be.equal([1])
      await scenario.mutate(() => {
        source.selection_manager.select([view.owner.get_one(renderer)], {type: "point", sx, sy}, true, "replace")
      })
      expect(source.selected.indices).to.be.equal([2])
      check(1, 1, [255, 204, 204, 255])
      check(6, 6, [0, 128, 0, 255])
      await scenario.mutate(() => { source.selected.indices = []; renderer.muted = true })
      check(6, 6, [191, 223, 191, 255])
      await scenario.mutate(() => { renderer.muted = false })

      await scenario.mutate(() => {
        source.data = {...source.data,
                       xs: [[1], [3], [4, 5, 6]], ys: [[2], [3], [5, 6, 5]],
        }
      })
      check(1, 1, [255, 255, 255, 255])
      check(1, 2, [255, 0, 0, 255])
      check(4, 5, [0, 128, 0, 255])
      await scenario.mutate(() => { p.width = 430; p.height = 330 })
      check(6, 5, [0, 128, 0, 255])
      await scenario.mutate(() => { filter.indices = [1] })
      check(3, 3, [0, 0, 255, 255])
      check(1, 2, [255, 255, 255, 255])
    })
  }
})
