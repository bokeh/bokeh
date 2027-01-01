import sinon from "sinon"

import {expect} from "#framework/assertions"
import {display, fig} from "#framework/layouts"
import {expect_pixel, region_has_ink} from "#framework/pixels"
import {require_glglyph, WebGLScenario} from "#framework/webgl"
import {xy} from "#framework/interactive"

import {ColumnDataSource, LinearScale, Patches, Range1d} from "@bokehjs/models"
import type {ReglWrapper} from "@bokehjs/models/glyphs/webgl/regl_wrap"

const {cos, PI, sin} = Math

type PatchesGLInternal = {
  _poly_data: unknown
  _elements: unknown
  _pan_scale: [number, number]
  _pan_offset: [number, number]
  _draw_elements: unknown
  regl_wrapper: ReglWrapper
}

describe("PatchesGL", () => {
  it("should reuse cached geometry via affine transform on pan/moderate zoom and rebase on large zoom", async () => {
    const x_range = Range1d.create({start: 0, end: 10})
    const y_range = Range1d.create({start: 0, end: 10})
    const p = fig([300, 300], {
      output_backend: "webgl", x_range, y_range,
      x_axis_type: null, y_axis_type: null,
      background_fill_color: "white", outline_line_color: null,
      tools: "pan,wheel_zoom,reset", active_drag: "pan", active_scroll: "wheel_zoom",
    })
    const renderer = p.patches({
      xs: [[2, 5, 5, 2]],
      ys: [[2, 2, 5, 5]],
      fill_color: "red",
      fill_alpha: 1,
      line_color: "blue",
      line_width: 6,
      hatch_pattern: "/",
      hatch_color: "black",
      hatch_scale: 8,
    })
    const {view} = await display(p)
    // Test-only inspection of private PatchesGL state.
    const gl = require_glglyph(view.owner.get_one(renderer).glyph) as unknown as PatchesGLInternal
    const initial_poly_data = gl._poly_data
    const initial_elements = gl._elements
    const scenario = new WebGLScenario(view)

    expect(gl._pan_scale).to.be.equal([1, 1])
    expect(gl._pan_offset).to.be.equal([0, 0])
    expect_pixel(view, [2, 3.5], [0, 0, 255, 255])
    expect_pixel(view, [7, 7], [255, 255, 255, 255])
    expect(region_has_ink(view, [2.5, 2.5], [4.5, 4.5])).to.be.true

    await scenario.pan(xy(5, 5), xy(6.5, 6))
    expect(gl._poly_data).to.be.identical(initial_poly_data)
    expect(gl._elements).to.be.identical(initial_elements)
    expect(gl._pan_scale[0]).to.be.similar(1, 1e-4)
    expect(gl._pan_scale[1]).to.be.similar(1, 1e-4)
    expect(gl._pan_offset[0] != 0 || gl._pan_offset[1] != 0).to.be.true
    // Verify stroke and interior follow the panned data coordinates.
    expect_pixel(view, [2, 3.5], [0, 0, 255, 255])
    expect_pixel(view, [5, 3.5], [0, 0, 255, 255])
    expect_pixel(view, [1, 1], [255, 255, 255, 255])
    expect(region_has_ink(view, [2.5, 2.5], [4.5, 4.5])).to.be.true

    // Moderate zoom stays within the affine scale band and reuses cached geometry.
    await scenario.zoom(xy(3.5, 3.5), 1.5)
    expect(gl._poly_data).to.be.identical(initial_poly_data)
    expect(gl._elements).to.be.identical(initial_elements)
    expect(gl._pan_scale[0]).to.not.be.equal(1)
    expect(gl._pan_scale[1]).to.not.be.equal(1)
    expect_pixel(view, [2, 3.5], [0, 0, 255, 255])
    expect_pixel(view, [5, 3.5], [0, 0, 255, 255])
    expect(region_has_ink(view, [2.5, 2.5], [4.5, 4.5])).to.be.true

    // Large zoom beyond MAX_AFFINE_SCALE rebases geometry to unity scale.
    x_range.setv({start: 1.5, end: 4.5})
    y_range.setv({start: 1.5, end: 4.5})
    await view.ready
    expect(gl._pan_scale).to.be.equal([1, 1])
    expect(gl._pan_offset).to.be.equal([0, 0])
    expect_pixel(view, [2, 3.5], [0, 0, 255, 255])
    expect_pixel(view, [3.5, 3.5], [255, 0, 0, 255])
  })

  it("should compact non-contiguous fill runs into a single dynamic element draw", async () => {
    const n = 24
    const xs: number[][] = []
    const ys: number[][] = []
    for (let i = 0; i < n; i++) {
      const x0 = i * 2
      xs.push([x0, x0 + 1.5, x0 + 1.5, x0])
      ys.push([0, 0, 2, 2])
    }
    const source = ColumnDataSource.create({data: {xs, ys}})
    // Select every other polygon to produce 12 non-contiguous runs (> MAX_FILL_RUNS).
    source.selected.indices = Array.from({length: n / 2}, (_, k) => k * 2)

    const p = fig([480, 120], {
      output_backend: "webgl", x_range: [-1, n * 2], y_range: [-1, 3],
      x_axis_type: null, y_axis_type: null,
      background_fill_color: "white", outline_line_color: null,
    })
    const renderer = p.patches({
      source, xs: {field: "xs"}, ys: {field: "ys"},
      fill_color: "red", fill_alpha: 1, line_color: null,
      nonselection_fill_color: null,
      nonselection_line_color: null,
    })
    const {view} = await display(p)
    const renderer_view = view.owner.get_one(renderer)
    // Test-only inspection of private PatchesGL state.
    const sel_gl = require_glglyph(renderer_view.selection_glyph) as unknown as PatchesGLInternal
    expect(sel_gl._draw_elements).to.not.be.null

    for (let i = 0; i < n; i++) {
      const cx = i * 2 + 0.75
      const expected = i % 2 == 0 ? [255, 0, 0, 255] : [255, 255, 255, 255]
      expect_pixel(view, [cx, 1], expected)
    }
  })

  it("should batch disjoint strokes into one layer and preserve compositing order for overlapping strokes", async () => {
    const p = fig([300, 300], {
      output_backend: "webgl", x_range: [0, 10], y_range: [0, 10],
      x_axis_type: null, y_axis_type: null,
      background_fill_color: "white", outline_line_color: null,
    })
    // Polygons 0 and 1 are disjoint; polygon 2 overlaps polygon 1's right edge.
    const renderer = p.patches({
      xs: [
        [1, 3, 3, 1],
        [5, 7, 7, 5],
        [7, 9, 9, 7],
      ],
      ys: [
        [1, 1, 3, 3],
        [4, 4, 8, 8],
        [4, 4, 8, 8],
      ],
      fill_color: null,
      line_color: ["green", "red", "blue"],
      line_alpha: [1, 0.5, 0.5],
      line_width: 10,
    })
    const {view} = await display(p)
    // Test-only inspection of protected regl_wrapper.
    const gl = require_glglyph(view.owner.get_one(renderer).glyph) as unknown as PatchesGLInternal
    const clear_spy = sinon.spy(gl.regl_wrapper, "clear_framebuffer")
    try {
      view.invalidate_painters()
      view.paint()
      // Polygons 0 and 1 share layer 0; polygon 2 overlaps polygon 1 so goes to layer 1.
      expect(clear_spy.callCount).to.be.equal(2)
    } finally {
      clear_spy.restore()
    }

    // At x=7, y=6: blue (0,0,255, a=0.5) composited over red (255,0,0, a=0.5) over white (255,255,255):
    // After red over white: (255, 128, 128)
    // After blue over that: (128, 64, 191)
    expect_pixel(view, [7, 6], [128, 64, 191, 255])
    // Disjoint polygon 0 stroke renders solid green.
    expect_pixel(view, [1, 2], [0, 128, 0, 255])
  })

  it("should render mixed solid and dashed vectorized strokes in the same layer without bleeding between rings", async () => {
    const p = fig([400, 200], {
      output_backend: "webgl", x_range: [0, 12], y_range: [0, 6],
      x_axis_type: null, y_axis_type: null,
      background_fill_color: "white", outline_line_color: null,
    })
    const renderer = p.patches({
      xs: [
        [1, 3, 3, 1],
        [5, 7, 7, 5],
        [9, 11, 11, 9],
      ],
      ys: [
        [1, 1, 5, 5],
        [1, 1, 5, 5],
        [1, 1, 5, 5],
      ],
      fill_color: null,
      line_color: ["red", "blue", "green"],
      line_width: [6, 6, 6],
      line_dash: ["solid", [10, 10], "solid"],
      line_dash_offset: [0, 5, 0],
    })
    const {view} = await display(p)
    // Test-only inspection of protected regl_wrapper.
    const gl = require_glglyph(view.owner.get_one(renderer).glyph) as unknown as PatchesGLInternal
    const clear_spy = sinon.spy(gl.regl_wrapper, "clear_framebuffer")
    try {
      view.invalidate_painters()
      view.paint()
      // All three polygons are disjoint so they share a single stroke layer.
      expect(clear_spy.callCount).to.be.equal(1)
    } finally {
      clear_spy.restore()
    }

    // Solid polygons render at their edges.
    expect_pixel(view, [1, 3], [255, 0, 0, 255])
    expect_pixel(view, [9, 3], [0, 128, 0, 255])
    // Dashed middle polygon has ink along its edge.
    expect(region_has_ink(view, [4.8, 1.5], [5.2, 4.5])).to.be.true
    // Gaps between disjoint polygons must remain clean white (no connecting artifacts).
    expect(region_has_ink(view, [3.4, 0.5], [4.6, 5.5])).to.be.false
    expect(region_has_ink(view, [7.4, 0.5], [8.6, 5.5])).to.be.false
  })

  it("should batch hundreds of patches with holes into few stroke layers in issue #15520", async () => {
    const cols = 20
    const rows = 20
    const xs: number[][] = []
    const ys: number[][] = []
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const cx = c * 3 + 1.5
        const cy = r * 3 + 1.5
        const px: number[] = []
        const py: number[] = []
        for (let k = 0; k < 6; k++) {
          const a = (2 * PI * k) / 6
          px.push(cx + cos(a))
          py.push(cy + sin(a))
        }
        if ((r * cols + c) % 10 == 0) {
          px.push(NaN)
          py.push(NaN)
          for (let k = 0; k < 6; k++) {
            const a = (2 * PI * k) / 6
            px.push(cx + 0.4 * cos(a))
            py.push(cy + 0.4 * sin(a))
          }
        }
        xs.push(px)
        ys.push(py)
      }
    }

    const p = fig([400, 400], {
      output_backend: "webgl", x_range: [0, cols * 3], y_range: [0, rows * 3],
      x_axis_type: null, y_axis_type: null,
      background_fill_color: "white", outline_line_color: null,
      tools: "pan", active_drag: "pan",
    })
    const renderer = p.patches({
      xs, ys,
      fill_color: "steelblue", fill_alpha: 0.7,
      line_color: "black", line_width: 1,
    })
    const {view} = await display(p)
    // Test-only inspection of private PatchesGL state and protected regl_wrapper.
    const gl = require_glglyph(view.owner.get_one(renderer).glyph) as unknown as PatchesGLInternal
    const clear_spy = sinon.spy(gl.regl_wrapper, "clear_framebuffer")
    const poly_data = gl._poly_data
    try {
      await new WebGLScenario(view).pan(xy(30, 30), xy(33, 33))
      expect(gl._poly_data).to.be.identical(poly_data)
      // 400 non-overlapping hexagons with holes should batch into very few FBO passes per frame.
      expect(clear_spy.callCount).to.be.below(20)
    } finally {
      clear_spy.restore()
    }
  })

  it("should not use the linear pan fast path for custom LinearScale subclasses", async () => {
    class InsetLinearScale extends LinearScale {
      override get s_compute(): (x: number) => number {
        const {source_range: source, target_range: target} = this
        const [factor, offset] = LinearScale.linear_compute(
          source.start, source.end, target.start + 40, target.end - 40,
        )
        return (x) => factor*x + offset
      }
    }

    const x_range = Range1d.create({start: 0, end: 10})
    const y_range = Range1d.create({start: 0, end: 10})
    const p = fig([300, 300], {
      output_backend: "webgl", x_range, y_range,
      x_scale: InsetLinearScale.create(),
      x_axis_type: null, y_axis_type: null,
      background_fill_color: "white", outline_line_color: null,
    })
    const renderer = p.patches({
      xs: [[4, 7, 7, 4]],
      ys: [[2, 2, 8, 8]],
      fill_color: "red",
      fill_alpha: 1,
      line_color: null,
    })
    const {view} = await display(p)
    // Test-only inspection of private PatchesGL state.
    const gl = require_glglyph(view.owner.get_one(renderer).glyph) as unknown as PatchesGLInternal
    const scenario = new WebGLScenario(view)

    expect_pixel(view, [4.2, 5], [255, 0, 0, 255])
    expect_pixel(view, [3.8, 5], [255, 255, 255, 255])

    await scenario.mutate(() => {
      x_range.setv({start: 2, end: 12})
    })
    expect(gl._pan_offset).to.be.equal([0, 0])
    expect_pixel(view, [4.2, 5], [255, 0, 0, 255])
    expect_pixel(view, [3.8, 5], [255, 255, 255, 255])
  })

  it("should rebase on non-uniform zoom when a derived glyph uses dashed strokes", async () => {
    const x_range = Range1d.create({start: 0, end: 10})
    const y_range = Range1d.create({start: 0, end: 10})
    const p = fig([300, 300], {
      output_backend: "webgl", x_range, y_range,
      x_axis_type: null, y_axis_type: null,
      background_fill_color: "white", outline_line_color: null,
    })
    const renderer = p.patches({
      xs: [[2, 8, 8, 2]],
      ys: [[2, 2, 8, 8]],
      fill_color: null,
      line_color: "blue",
      line_width: 4,
    })
    renderer.selection_glyph = Patches.create({
      xs: {field: "xs"},
      ys: {field: "ys"},
      fill_color: null,
      line_color: "red",
      line_width: 4,
      line_dash: [8, 8],
    })
    const {view} = await display(p)
    const gl = require_glglyph(view.owner.get_one(renderer).glyph) as unknown as PatchesGLInternal

    // Non-uniform x-only zoom within [0.5, 2.0] must rebase because selection_glyph is dashed.
    x_range.setv({start: 1, end: 8})
    await view.ready
    expect(gl._pan_scale).to.be.equal([1, 1])
    expect(gl._pan_offset).to.be.equal([0, 0])
    expect_pixel(view, [2, 5], [0, 0, 255, 255])
  })

  it("should skip polygons with NaN line_width without forcing extra stroke layers", async () => {
    const p = fig([300, 300], {
      output_backend: "webgl", x_range: [0, 10], y_range: [0, 10],
      x_axis_type: null, y_axis_type: null,
      background_fill_color: "white", outline_line_color: null,
    })
    const source = ColumnDataSource.create({
      data: {
        xs: [[1, 3, 3, 1], [4, 6, 6, 4], [7, 9, 9, 7]],
        ys: [[2, 2, 8, 8], [2, 2, 8, 8], [2, 2, 8, 8]],
        lw: [4, NaN, 4],
      },
    })
    const renderer = p.patches({
      source, xs: {field: "xs"}, ys: {field: "ys"},
      fill_color: null, line_color: "blue", line_width: {field: "lw"},
    })
    const {view} = await display(p)
    const gl = require_glglyph(view.owner.get_one(renderer).glyph) as unknown as PatchesGLInternal
    const clear_spy = sinon.spy(gl.regl_wrapper, "clear_framebuffer")
    try {
      view.invalidate_painters()
      view.paint()
      // Only the two disjoint finite-width polygons should be batched into 1 stroke layer.
      expect(clear_spy.callCount).to.be.equal(1)
      expect_pixel(view, [1, 5], [0, 0, 255, 255])
      expect_pixel(view, [4, 5], [255, 255, 255, 255])
      expect_pixel(view, [7, 5], [0, 0, 255, 255])
    } finally {
      clear_spy.restore()
    }
  })

  it("should rebase when line_dash is enabled while a non-uniform affine scale is active", async () => {
    const x_range = Range1d.create({start: 0, end: 10})
    const y_range = Range1d.create({start: 0, end: 10})
    const p = fig([300, 300], {
      output_backend: "webgl", x_range, y_range,
      x_axis_type: null, y_axis_type: null,
      background_fill_color: "white", outline_line_color: null,
    })
    const renderer = p.patches({
      xs: [[2, 8, 8, 2]],
      ys: [[2, 2, 8, 8]],
      fill_color: null,
      line_color: "blue",
      line_width: 4,
    })
    const {view} = await display(p)
    const gl = require_glglyph(view.owner.get_one(renderer).glyph) as unknown as PatchesGLInternal

    // Non-uniform zoom while solid uses the affine fast path.
    x_range.setv({start: 1, end: 8})
    await view.ready
    expect(gl._pan_scale[0]).to.not.be.equal(gl._pan_scale[1])

    // Enabling dashes while non-uniform scale is active must rebase to unity scale.
    renderer.glyph.line_dash = [8, 8]
    await view.ready
    expect(gl._pan_scale).to.be.equal([1, 1])
    expect(gl._pan_offset).to.be.equal([0, 0])
  })
})
