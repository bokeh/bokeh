import {expect, expect_condition} from "#framework/assertions"
import type {Range1d} from "@bokehjs/models"
import {IndexedSubset, IndexFilter} from "@bokehjs/models"
import type {XYPlotView} from "@bokehjs/models/plots/xy_plot_canvas"
import {display, fig} from "#framework/layouts"
import {WebGLScenario, require_glglyph} from "#framework/webgl"
import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"

const {abs, floor} = Math

function pixel(view: XYPlotView, x: number, y: number): number[] {
  const {ctx, pixel_ratio} = view.canvas_view.primary
  return Array.from(ctx.getImageData(
    floor(view.frame.x_scale.compute(x)*pixel_ratio),
    floor(view.frame.y_scale.compute(y)*pixel_ratio), 1, 1,
  ).data)
}

async function setup(backend: "canvas" | "webgl") {
  const source = ColumnDataSource.create({
    data: {
      xs: [[1, 2], [3], [5, 6]], ys: [[1, 2], [3], [5, 6]],
      color: ["red", "blue", "green"], size: [24, 28, 32], angle: [0.2, 0, 0.4],
    },
  })
  const filter = IndexFilter.create({indices: [0, 2]})
  const p = fig([400, 300], {
    output_backend: backend, x_range: [0, 8], y_range: [0, 8],
    x_axis_type: null, y_axis_type: null, outline_line_color: null,
  })
  p.xgrids.visible = false
  p.ygrids.visible = false
  const renderer = p.multi_scatter({
    source, view: IndexedSubset.create({filter}),
    fill_color: {field: "color"}, line_color: null, size: {field: "size"}, angle: {field: "angle"}, marker: "square",
    nonselection_alpha: 0.2, muted_alpha: 0.25,
  })
  const {view} = await display(p)
  const scenario = new WebGLScenario(view)
  await scenario.settle()
  const check = (x: number, y: number, color: number[]) => {
    const actual = pixel(view, x, y)
    expect_condition(actual.every((v, i) => abs(v - color[i]) <= 2), `pixel ${x},${y}: ${actual}, expected ${color}`)
  }
  if (backend == "webgl") {
    require_glglyph(view.owner.get_one(renderer).glyph)
  }
  return {source, filter, p, renderer, view, scenario, check}
}

describe("MultiScatter backend parity", () => {
  for (const backend of ["canvas", "webgl"] as const) {
    it(`renders grouped styles and feature selection on ${backend}`, async () => {
      const p = fig([400, 300], {output_backend: backend, x_range: [0, 8], y_range: [0, 8]})
      const source = ColumnDataSource.create({
        data: {
          xs: [[1, 2, 3], [4, 5, 6, 7], [7]], ys: [[5, 6, 5], [2, 3, 2, 3], [6]],
          color: ["#7c3aed", "#15803d", "#c2410c"],
          marker: ["circle", "diamond", "square"], size: [22, 26, 24], angle: [0, 0.2, 0.4],
        },
      })
      source.selected.indices = [1]
      p.multi_scatter({
        source, fill_color: {field: "color"}, marker: {field: "marker"},
        size: {field: "size"}, angle: {field: "angle"},
        line_color: "white", line_width: 2, nonselection_alpha: 0.2,
      })
      const {view} = await display(p)
      await new WebGLScenario(view).settle()
    })

    it.no_image(`renders feature-indexed filtering, selection and muting on ${backend}`, async () => {
      const {source, renderer, view, scenario, check} = await setup(backend)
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
      check(6, 6, [0, 128, 0, 255])
    })

    it.no_image(`updates grouped coordinates and marker styles on ${backend}`, async () => {
      const {source, filter, p, renderer, view, scenario, check} = await setup(backend)
      const glyph = view.owner.get_one(renderer).glyph
      await scenario.mutate(() => {
        source.data = {
          ...source.data,
          xs: [[1], [3], [4, 5, 6]], ys: [[2], [3], [5, 6, 5]],
        }
      })
      check(1, 1, [255, 255, 255, 255])
      check(1, 2, [255, 0, 0, 255])
      check(4, 5, [0, 128, 0, 255])
      await scenario.mutate(() => { p.width = 430; p.height = 330 })
      check(6, 5, [0, 128, 0, 255])
      await scenario.mutate(() => {
        const range = p.x_range as Range1d
        range.start = -2
        range.end = 10
      })
      check(6, 5, [0, 128, 0, 255])
      await scenario.mutate(() => { filter.indices = [1] })
      check(3, 3, [0, 0, 255, 255])
      check(1, 2, [255, 255, 255, 255])
      await scenario.mutate(() => {
        source.data = {...source.data, markers: ["square", null, "square"]}
        renderer.glyph.marker = {field: "markers"}
        filter.indices = [0, 1, 2]
      })
      check(3, 3, [255, 255, 255, 255])
      check(1, 2, [255, 0, 0, 255])
      check(6, 5, [0, 128, 0, 255])
      if (backend == "webgl") {
        require_glglyph(glyph)
      }
      await scenario.mutate(() => {
        renderer.glyph.marker = {value: "square"}
        filter.indices = [1]
      })
      check(3, 3, [0, 0, 255, 255])
    })
  }
})
