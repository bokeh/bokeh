import * as sinon from "sinon"

import {expect} from "#framework/assertions"
import {display} from "#framework/layouts"

import {build_view} from "@bokehjs/core/build_views"
import type {Arrayable} from "@bokehjs/core/types"

import type {PatchesView} from "@bokehjs/models/glyphs/patches"
import {Scatter} from "@bokehjs/models/glyphs/scatter"
import {MultiLine} from "@bokehjs/models/glyphs/multi_line"
import {Patches} from "@bokehjs/models/glyphs/patches"
import {XYPlot} from "@bokehjs/models/plots/xy_plot"
import {Range1d} from "@bokehjs/models/ranges/range1d"
import {Selection} from "@bokehjs/models/selections/selection"
import {GlyphRenderer} from "@bokehjs/models/renderers/glyph_renderer"
import {RecordDataSource} from "@bokehjs/models/sources/record_data_source"
import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import type {PolyDrawToolView} from "@bokehjs/models/tools/edit/poly_draw_tool"
import {PolyDrawTool} from "@bokehjs/models/tools/edit/poly_draw_tool"

import {make_pan_event, make_tap_event, make_move_event, make_key_event} from "./_util"

export interface PolyDrawTestCase {
  data: {[key: string]: (number[] | null)[]}
  data_source: ColumnDataSource
  draw_tool_view: PolyDrawToolView
  glyph_view: PatchesView
}

async function make_testcase(data: PolyDrawTestCase["data"] = {
  xs: [[0, 0.5, 1], [0, 0.5, 1]],
  ys: [[0, -0.5, -1], [0, -0.5, -1]],
  z: [null, null],
}): Promise<PolyDrawTestCase> {
  // Note default plot dimensions is 600 x 600 (height x width)
  const plot = XYPlot.create({
    x_range: Range1d.create({start: -1, end: 1}),
    y_range: Range1d.create({start: -1, end: 1}),
  })

  const {view: plot_view} = await display(plot)

  const data_source = ColumnDataSource.create({data})

  const glyph = Patches.create({
    xs: {field: "xs"},
    ys: {field: "ys"},
  })

  const glyph_renderer = GlyphRenderer.create({glyph, data_source})
  const glyph_renderer_view = await build_view(glyph_renderer, {parent: plot_view})

  const draw_tool = PolyDrawTool.create({
    active: true,
    default_overrides: {z: "Test"},
    renderers: [glyph_renderer as any],
  })
  plot.add_tools(draw_tool)
  await plot_view.ready

  const draw_tool_view = plot_view.owner.get_one(draw_tool)
  plot_view.renderer_views.set(glyph_renderer, glyph_renderer_view)
  sinon.stub(glyph_renderer_view, "_set_data")

  return {
    data,
    data_source,
    draw_tool_view,
    glyph_view: glyph_renderer_view.glyph as PatchesView,
  }
}

describe("PolyDrawTool", (): void => {

  describe("Model", () => {

    it("should create proper tooltip", () => {
      const tool0 = PolyDrawTool.create()
      expect(tool0.tooltip).to.be.equal("Polygon Draw Tool")

      const tool1 = PolyDrawTool.create({description: "My Poly Draw"})
      expect(tool1.tooltip).to.be.equal("My Poly Draw")
    })
  })

  describe("View", () => {

    for (const kind of ["MultiLine", "Patches"]) {
      it(`keeps drawing after deleting an earlier ${kind} feature`, async () => {
        const {data_source: source, draw_tool_view: tool} = await make_testcase()
        tool.model.renderers[0].glyph = kind == "MultiLine" ? MultiLine.create() : Patches.create()
        source.selected.indices = [0]
        tool._press(make_tap_event(300, 300))
        tool._keyup(make_key_event("Backspace"))
        expect(tool._drawing).to.be.true
        tool._tap(make_tap_event(320, 320))
        tool._keyup(make_key_event("Escape"))
        expect(source.get_array<number[]>("xs")[1].length).to.be.equal(2)
        expect(source.length).to.be.equal(2)
      })
    }

    it("builds unsupported edit tools on a renderable glyph", async () => {
      const source = RecordDataSource.create({records: [{xs: [1, 2], ys: [3, 4]}]})
      const renderer = GlyphRenderer.create({glyph: MultiLine.create(), data_source: source})
      const vertices = GlyphRenderer.create({glyph: Scatter.create(), data_source: ColumnDataSource.create({data: {x: [], y: []}})})
      const tool = PolyDrawTool.create({renderers: [renderer], vertex_renderer: vertices, active: true})
      const plot = XYPlot.create({renderers: [renderer, vertices]})
      plot.add_tools(tool)
      const {view} = await display(plot)
      const draw = view.owner.get_one(tool)
      expect(draw._editable_source(renderer)).to.be.null
      expect(draw._drawing).to.be.false
    })

    it("should select patches on tap", async () => {
      const testcase = await make_testcase()
      const hit_test_stub = sinon.stub(testcase.glyph_view, "hit_test")
      hit_test_stub.returns(Selection.create({indices: [1]}))

      const tap_event = make_tap_event(300, 300)
      testcase.draw_tool_view._tap(tap_event)

      expect(testcase.data_source.selected.indices).to.be.equal([1])
    })

    it("should select multiple patches on shift-tap", async () => {
      const testcase = await make_testcase()
      const hit_test_stub = sinon.stub(testcase.glyph_view, "hit_test")
      hit_test_stub.returns(Selection.create({indices: [1]}))

      let tap_event = make_tap_event(300, 300)
      testcase.draw_tool_view._tap(tap_event)
      hit_test_stub.returns(Selection.create({indices: [0]}))
      tap_event = make_tap_event(560, 560, true)
      testcase.draw_tool_view._tap(tap_event)

      expect(testcase.data_source.selected.indices).to.be.equal([0, 1])
    })

    it("should delete shift-selected polygons by numeric index", async () => {
      const xs = Array.from({length: 12}, (_, i) => [i, i + 0.25, i + 0.5])
      const ys = xs.map(() => [0, 0.5, 0])
      const testcase = await make_testcase({xs: xs.map((row) => row.slice()), ys: ys.map((row) => row.slice()), z: xs.map(() => null)})
      const hits = sinon.stub(testcase.glyph_view, "hit_test")
      hits.returns(Selection.create({indices: [10]}))
      testcase.draw_tool_view._tap(make_tap_event(300, 300))
      hits.returns(Selection.create({indices: [2]}))
      testcase.draw_tool_view._tap(make_tap_event(300, 300, true))
      expect(testcase.data_source.selected.indices).to.be.equal([2, 10])
      testcase.draw_tool_view._keyup(make_key_event("Backspace"))
      expect(testcase.data_source.get_array("xs")).to.be.equal(xs.filter((_, i) => i != 2 && i != 10))
      expect(testcase.data_source.get_array("ys")).to.be.equal(ys.filter((_, i) => i != 2 && i != 10))
    })

    it("should delete selected on delete key", async () => {
      const testcase = await make_testcase()
      const hit_test_stub = sinon.stub(testcase.glyph_view, "hit_test")
      hit_test_stub.returns(Selection.create({indices: [1]}))

      const tap_event = make_tap_event(300, 300)
      testcase.draw_tool_view._tap(tap_event)

      const moveenter_event = make_move_event(300, 300)
      const keyup_event = make_key_event("Backspace")
      testcase.draw_tool_view._move_enter(moveenter_event)
      testcase.draw_tool_view._keyup(keyup_event)

      expect(testcase.data_source.selected.indices).to.be.equal([])
      expect(testcase.data_source.data).to.be.equal({
        xs: [[0, 0.5, 1]],
        ys: [[0, -0.5, -1]],
        z: [null],
      })
    })

    it("should clear selection on escape key", async () => {
      const testcase = await make_testcase()
      const hit_test_stub = sinon.stub(testcase.glyph_view, "hit_test")
      hit_test_stub.returns(Selection.create({indices: [1]}))

      const tap_event = make_tap_event(300, 300)
      testcase.draw_tool_view._tap(tap_event)

      const moveenter_event = make_move_event(300, 300)
      const keyup_event = make_key_event("Escape")
      testcase.draw_tool_view._move_enter(moveenter_event)
      testcase.draw_tool_view._keyup(keyup_event)

      expect(testcase.data_source.selected.indices).to.be.equal([])
      expect(testcase.data_source.data).to.be.equal(testcase.data)
    })

    it("should drag selected patch on pan", async () => {
      const testcase = await make_testcase()
      const hit_test_stub = sinon.stub(testcase.glyph_view, "hit_test")

      hit_test_stub.returns(Selection.create({indices: [1]}))
      const start_event = make_pan_event(300, 300)
      testcase.draw_tool_view._pan_start(start_event)
      const pan_event = make_pan_event(290, 290)
      testcase.draw_tool_view._pan(pan_event)
      testcase.draw_tool_view._pan_end(pan_event)

      const xdata = [[0, 0.5, 1], [-0.035398230088495575, 0.4646017699115044, 0.9646017699115044]]
      const ydata = [[0, -0.5, -1], [0.03389830508474576, -0.4661016949152542, -0.9661016949152542]]
      expect(testcase.data_source.data).to.be.equal({
        xs: xdata,
        ys: ydata,
        z: [null, null],
      })
    })

    it("should drag previously selected patch on pan", async () => {
      const testcase = await make_testcase()
      const hit_test_stub = sinon.stub(testcase.glyph_view, "hit_test")

      const start_event1 = make_tap_event(300, 300)
      hit_test_stub.returns(Selection.create({indices: [0]}))
      testcase.draw_tool_view._tap(start_event1)
      const start_event2 = make_pan_event(300, 300)
      hit_test_stub.returns(Selection.create({indices: [1]}))
      testcase.draw_tool_view._pan_start(start_event2)
      const pan_event = make_pan_event(290, 290)
      testcase.draw_tool_view._pan(pan_event)
      testcase.draw_tool_view._pan_end(pan_event)

      const xdata = [[-0.035398230088495575, 0.4646017699115044, 0.9646017699115044],
                     [-0.035398230088495575, 0.4646017699115044, 0.9646017699115044]]
      const ydata = [[0.03389830508474576, -0.4661016949152542, -0.9661016949152542],
                     [0.03389830508474576, -0.4661016949152542, -0.9661016949152542]]
      expect(testcase.data_source.data).to.be.equal({
        xs: xdata,
        ys: ydata,
        z: [null, null],
      })
    })

    it("should draw patch on press", async () => {
      const testcase = await make_testcase()
      const hit_test_stub = sinon.stub(testcase.glyph_view, "hit_test")

      hit_test_stub.returns(null)
      testcase.draw_tool_view._press(make_tap_event(300, 300))
      testcase.draw_tool_view._tap(make_tap_event(250, 250))
      testcase.draw_tool_view._press(make_tap_event(200, 200))

      const new_xs = [0.04424778761061947, -0.13274336283185842, -0.30973451327433627]
      const new_ys = [-0, 0.1694915254237288, 0.3389830508474576]
      const xdata = [[0, 0.5, 1], [0, 0.5, 1], new_xs]
      const ydata = [[0, -0.5, -1], [0, -0.5, -1], new_ys]
      expect(testcase.data_source.data).to.be.equal({
        xs: xdata,
        ys: ydata,
        z: [null, null, "Test"],
      })
    })

    it("should draw and pop patch on press", async () => {
      const testcase = await make_testcase()
      testcase.draw_tool_view.model.num_objects = 2
      const hit_test_stub = sinon.stub(testcase.glyph_view, "hit_test")

      hit_test_stub.returns(null)
      testcase.draw_tool_view._press(make_tap_event(300, 300))
      testcase.draw_tool_view._tap(make_tap_event(250, 250))
      testcase.draw_tool_view._press(make_tap_event(200, 200))

      const new_xs = [0.04424778761061947, -0.13274336283185842, -0.30973451327433627]
      const new_ys = [-0, 0.1694915254237288, 0.3389830508474576]
      const xdata = [[0, 0.5, 1], new_xs]
      const ydata = [[0, -0.5, -1], new_ys]
      expect(testcase.data_source.data).to.be.equal({
        xs: xdata,
        ys: ydata,
        z: [null, "Test"],
      })
    })

    it("should draw patch despite typed array data", async () => {
      const testcase = await make_testcase()
      const hit_test_stub = sinon.stub(testcase.glyph_view, "hit_test")

      hit_test_stub.returns(null)
      testcase.draw_tool_view._press(make_tap_event(300, 300))
      const xs = testcase.data_source.get<Arrayable<number>>("xs")
      const ys = testcase.data_source.get<Arrayable<number>>("ys")
      xs[2] = Float32Array.from(xs[2])
      ys[2] = Float32Array.from(ys[2])
      testcase.draw_tool_view._tap(make_tap_event(250, 250))
      testcase.draw_tool_view._press(make_tap_event(200, 200))

      const new_xs = [0.044247787445783615, -0.13274335861206055, -0.30973451327433627]
      const xdata = [[0, 0.5, 1], [0, 0.5, 1], new_xs]
      expect(xs).to.be.similar(xdata)

      const new_ys = [0, 0.16949152946472168, 0.3389830508474576]
      const ydata = [[0, -0.5, -1], [0, -0.5, -1], new_ys]
      expect(ys).to.be.similar(ydata)
    })

    it("should end draw patch on escape", async () => {
      const testcase = await make_testcase()
      const hit_test_stub = sinon.stub(testcase.glyph_view, "hit_test")

      hit_test_stub.returns(null)
      testcase.draw_tool_view._press(make_tap_event(300, 300))
      testcase.draw_tool_view._tap(make_tap_event(250, 250))
      testcase.draw_tool_view._move_enter(make_move_event(0, 0))
      testcase.draw_tool_view._keyup(make_key_event("Escape"))

      const new_xs = [0.04424778761061947, -0.13274336283185842]
      const new_ys = [-0, 0.1694915254237288]
      const xdata = [[0, 0.5, 1], [0, 0.5, 1], new_xs]
      const ydata = [[0, -0.5, -1], [0, -0.5, -1], new_ys]
      expect(testcase.data_source.data).to.be.equal({
        xs: xdata,
        ys: ydata,
        z: [null, null, "Test"],
      })
    })

    it("should insert default_overrides on other columns", async () => {
      const testcase = await make_testcase()
      const hit_test_stub = sinon.stub(testcase.glyph_view, "hit_test")

      hit_test_stub.returns(null)
      testcase.draw_tool_view._press(make_tap_event(300, 300))

      expect(testcase.data_source.data).to.be.similar({
        xs: [[0, 0.5, 1], [0, 0.5, 1], [0.04424778761061947, 0.04424778761061947]],
        ys: [[0, -0.5, -1], [0, -0.5, -1], [0, 0]],
        z: [null, null, "Test"],
      })
    })

    it("should not draw poly on press when tool inactive", async () => {
      const testcase = await make_testcase()
      testcase.draw_tool_view.model.active = false

      const tap_event = make_tap_event(300, 300, true)
      testcase.draw_tool_view._press(tap_event)
      expect(testcase.draw_tool_view._drawing).to.be.false
    })
  })
})
