import {expect} from "#framework/assertions"

import {create_glyph_view} from "./_util"
import {MultiScatter} from "@bokehjs/models/glyphs/multi_scatter"
import {GroupedMarkerGL} from "@bokehjs/models/glyphs/webgl/grouped_marker"
import type {ReglWrapper} from "@bokehjs/models/glyphs/webgl/regl_wrap"

const {abs} = Math

describe("MultiScatter", () => {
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
    expect((glyph_view as any)._compute_can_use_webgl()).to.be.true

    const sx = glyph_view.sxs.get(1)[2]
    const sy = glyph_view.sys.get(1)[2]
    expect(glyph_view.hit_test({type: "point", sx, sy})?.indices).to.be.equal([1])
    expect(glyph_view.hit_test({
      type: "rect",
      sx0: sx - 1,
      sx1: sx + 1,
      sy0: sy - 1,
      sy1: sy + 1,
    })?.indices).to.be.equal([1])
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
    const view = await create_glyph_view(MultiScatter.create(), {xs: [[1, 2], []], ys: [[1, 2], []]})
    const project = view as unknown as {_project_data(): void}
    project._project_data()
    expect(abs(view.xs.get(0)[0] - 111319.490793) < 0.01).to.be.true
    expect(abs(view.ys.get(0)[0] - 111325.142866) < 0.01).to.be.true
    expect(view.xs.get(1).length).to.be.equal(0)
    expect(view.renderer.model.data_source.get_field("xs")).to.be.equal([[1, 2], []])
  })

  it("falls back from WebGL when marker values are not supported", async () => {
    const view = await create_glyph_view(MultiScatter.create({marker: {field: "marker"}}), {
      xs: [[1], [2]], ys: [[1], [2]], marker: ["circle", null],
    })
    const backend = view as unknown as {_compute_can_use_webgl(): boolean}
    expect(backend._compute_can_use_webgl()).to.be.false
  })

  it("flattens geometry and repeats feature-level values for WebGL buffers", async () => {
    const glyph = MultiScatter.create({
      xs: {field: "xs"},
      ys: {field: "ys"},
      size: {field: "size"},
      marker: {field: "marker"},
      fill_color: {field: "fill_color"},
    })
    const glyph_view = await create_glyph_view(glyph, {
      xs: [[0, 1], [2, 3, 4]],
      ys: [[1, 0], [4, 3, 2]],
      size: [8, 16],
      marker: ["circle", "square"],
      fill_color: ["#a855f7", "#16a34a"],
    })
    const buffer = () => ((_: unknown) => {})
    const regl_wrapper = {buffer} as unknown as ReglWrapper
    const glglyph = new GroupedMarkerGL(regl_wrapper, glyph_view)

    glglyph.set_data_changed()
    glglyph.set_data()

    type GroupedMarkerGLState = {
      _feature_indices: Uint32Array
      _point_offsets: Uint32Array
      _marker_indices(indices: Int32Array): Uint32Array
      _widths: {get_array(): Float32Array}
      _marker_types: Iterable<string>
      _fill_rgba: {get_array(): Uint8Array}
      _set_visuals(): void
    }
    const state = glglyph as unknown as GroupedMarkerGLState
    expect([...state._feature_indices]).to.be.equal([0, 0, 1, 1, 1])
    expect([...state._point_offsets]).to.be.equal([0, 2, 5])
    expect([...state._marker_indices(Int32Array.of(1))]).to.be.equal([2, 3, 4])
    expect([...state._widths.get_array()]).to.be.equal([8, 8, 16, 16, 16])
    expect([...state._marker_types]).to.be.equal(["circle", "circle", "square", "square", "square"])

    state._set_visuals()
    expect([...state._fill_rgba.get_array()]).to.be.equal([
      168, 85, 247, 255, 168, 85, 247, 255,
      22, 163, 74, 255, 22, 163, 74, 255, 22, 163, 74, 255,
    ])

    const feature_indices = state._feature_indices
    const point_offsets = state._point_offsets
    glglyph.set_data(false)
    expect(state._feature_indices === feature_indices).to.be.true
    expect(state._point_offsets === point_offsets).to.be.true
  })
})
