import {isArray} from "@bokehjs/core/util/types"
import {entries} from "@bokehjs/core/util/object"
import {assert} from "@bokehjs/core/util/assert"
import {ScatterView} from "@bokehjs/models/glyphs/scatter"
import {MultiScatterView} from "@bokehjs/models/glyphs/multi_scatter"
import * as sinon from "sinon"
import {expect} from "#framework/assertions"
import {display} from "#framework/layouts"
import {actions, xy} from "#framework/interactive"
import {
  ColumnDataSource, GlyphRenderer, MultiScatter, XYPlot, Range1d, Scatter,
  Selection, PolyEditTool, PolyDrawTool,
} from "@bokehjs/models"
import {make_key_event, make_pan_event, make_tap_event, make_move_event} from "./_util"

const {floor} = Math

async function testcase(source = ColumnDataSource.create({data: {
  xs: [[0, 1, 2]], ys: [[0, 1, 0]], name: ["group"],
}}), backend: "canvas" | "webgl" = "canvas", show_vertices: boolean = true) {
  const renderer = GlyphRenderer.create<GlyphRenderer<MultiScatter>>({glyph: MultiScatter.create({size: 15}), data_source: source})
  const vertex_source = ColumnDataSource.create({data: {x: [], y: []}})
  const vertex_renderer = GlyphRenderer.create({glyph: Scatter.create(), data_source: vertex_source})
  const tool = PolyEditTool.create({renderers: [renderer], vertex_renderer, active: true})
  const plot = XYPlot.create({output_backend: backend,
                              x_range: Range1d.create({start: -1, end: 10}), y_range: Range1d.create({start: -1, end: 10}),
                              renderers: [renderer, vertex_renderer]})
  plot.add_tools(tool)
  const {view} = await display(plot)
  const tool_view = view.owner.get_one(tool)
  const feature_hit = sinon.stub(view.owner.get_one(renderer).glyph, "hit_test").returns(Selection.create({indices: [0]}))
  const vertex_hit = sinon.stub(view.owner.get_one(vertex_renderer).glyph, "hit_test").returns(null)
  if (show_vertices) {
    tool_view._press(make_tap_event(300, 300))
  }
  return {source, renderer, vertex_source, vertex_renderer, tool, plot, view, tool_view, vertex_hit, feature_hit}
}

async function drawing_testcase() {
  const t = await testcase()
  t.tool.active = false
  const tool = PolyDrawTool.create({renderers: [t.renderer], vertex_renderer: t.vertex_renderer, default_overrides: {name: "new"}})
  t.plot.add_tools(tool)
  await t.view.ready
  tool.active = true
  return {...t, draw: t.view.owner.get_one(tool)}
}

describe("MultiScatter editing", () => {
  it("refreshes handles once per source update and disconnects on deactivation", async () => {
    const t = await testcase()
    let updates = 0
    t.vertex_source.change.connect(() => updates++)
    t.source.data = {xs: [[4, 5]], ys: [[6, 7]], name: ["group"]}
    expect(updates).to.be.equal(1)
    expect(t.vertex_source.data).to.be.equal({x: [4, 5], y: [6, 7]})
    updates = 0
    t.source.stream({xs: [[8]], ys: [[9]], name: ["appended"]})
    expect(updates).to.be.equal(1)
    expect(t.vertex_source.data).to.be.equal({x: [4, 5], y: [6, 7]})
    updates = 0
    t.source.patch({xs: [[0, [2, 3]]], ys: [[0, [4, 5]]]})
    expect(updates).to.be.equal(1)
    expect(t.vertex_source.data).to.be.equal({x: [2, 3], y: [4, 5]})
    t.tool.active = false
    updates = 0
    t.source.data = {xs: [[1]], ys: [[2]], name: ["later"]}
    expect(updates).to.be.equal(0)
    expect(t.vertex_source.data).to.be.equal({x: [], y: []})
    await t.view.ready
  })

  it("keeps handles on the same feature when an earlier row is removed", async () => {
    const t = await testcase(ColumnDataSource.create({data: {
      xs: [[0], [2, 3], [6]], ys: [[0], [2, 3], [6]], name: ["first", "edited", "last"],
    }}))
    t.feature_hit.returns(Selection.create({indices: [1]}))
    t.tool_view._press(make_tap_event(300, 300))
    t.source.data = Object.fromEntries(entries(t.source.data).map(([key, values]) => [key, values.slice(1)]))
    expect(t.tool_view._cur_index).to.be.equal(0)
    expect(t.vertex_source.data).to.be.equal({x: [2, 3], y: [2, 3]})
    t.source.data = {xs: [[6], [8]], ys: [[6], [8]], name: ["last", "replacement"]}
    expect(t.tool_view._cur_index).to.be.null
    expect(t.vertex_source.data).to.be.equal({x: [], y: []})
    await t.view.ready
  })

  it("clears handles when deleting a feature leaves previously ambiguous attributes", async () => {
    const t = await testcase(ColumnDataSource.create({data: {
      xs: [[0, 1], [4, 5]], ys: [[0, 1], [4, 5]], name: ["shared", "shared"],
    }}))
    t.source.data = {xs: [[4, 5]], ys: [[4, 5]], name: ["shared"]}
    expect(t.tool_view._cur_index).to.be.null
    expect(t.vertex_source.data).to.be.equal({x: [], y: []})
    await t.view.ready
  })

  for (const trailing of [false, true]) {
    it(`does not adopt an unrelated single-member replacement, trailing=${trailing}`, async () => {
      const t = await drawing_testcase()
      t.draw._press(make_tap_event(300, 300))
      const replacement = {xs: [[0, 1, 2], [7]], ys: [[0, 1, 0], [8]], name: ["group", "replacement"]}
      if (trailing) {
        replacement.xs.push([9])
        replacement.ys.push([9])
        replacement.name.push("last")
      }
      const expected = structuredClone(replacement)
      t.source.data = replacement
      expect(t.draw._drawing).to.be.false
      expect(t.source.data).to.be.equal(expected)
      await t.view.ready
    })
  }

  it("cancels a member drag if the edited feature is deleted", async () => {
    const t = await testcase(ColumnDataSource.create({data: {
      xs: [[0, 1], [4, 5]], ys: [[0, 1], [4, 5]], name: ["edited", "remaining"],
    }}))
    t.vertex_source.selected.indices = [0]
    t.tool_view._pan_start(make_pan_event(300, 300))
    t.source.data = {xs: [[4, 5]], ys: [[4, 5]], name: ["remaining"]}
    t.tool_view._pan_end(make_pan_event(320, 320))
    expect(t.source.data).to.be.equal({xs: [[4, 5]], ys: [[4, 5]], name: ["remaining"]})
    expect(t.tool_view._cur_index).to.be.null
    expect(t.vertex_source.data).to.be.equal({x: [], y: []})
    await t.view.ready
  })

  for (const gesture of ["insert", "drag"]) {
    it(`preserves local member ${gesture} coordinates across a server echo`, async () => {
      const t = await testcase()
      t.vertex_hit.returns(Selection.create({indices: [0]}))
      if (gesture == "insert") {
        t.tool_view._press(make_tap_event(300, 300))
        t.tool_view._move(make_move_event(310, 310))
      } else {
        t.tool_view._pan_start(make_pan_event(300, 300))
        t.tool_view._pan(make_pan_event(310, 310))
      }
      t.source.setv({data: structuredClone(t.source.data)}, {check_eq: false})
      expect(t.vertex_source.get_array<number>("x")).to.be.identical(t.source.get_array<number[]>("xs")[0])
      if (gesture == "insert") {
        t.tool_view._tap(make_tap_event(320, 320))
        t.tool_view._press(make_tap_event(330, 330))
        expect(t.source.get_array<number[]>("xs")[0].length).to.be.equal(5)
        expect(t.tool_view._drawing).to.be.false
      } else {
        t.tool_view._pan_end(make_pan_event(320, 320))
        const {x_scale} = t.view.owner.get_one(t.renderer).coordinates
        expect(t.source.get_array<number[]>("xs")[0][0]).to.be.similar(x_scale.invert(320) - x_scale.invert(300))
      }
      await t.view.ready
    })
  }

  it("ignores a press away from handles during insertion", async () => {
    const t = await testcase()
    t.vertex_hit.returns(Selection.create({indices: [0]}))
    t.tool_view._press(make_tap_event(300, 300))
    const data = structuredClone(t.source.data)
    const selected = t.vertex_source.selected.indices.slice()
    t.vertex_hit.returns(null)
    t.feature_hit.returns(null)
    t.tool_view._press(make_tap_event(360, 360))
    expect(t.tool_view._drawing).to.be.true
    expect(t.vertex_source.selected.indices).to.be.equal(selected)
    expect(t.source.data).to.be.equal(data)
    t.vertex_hit.returns(Selection.create({indices: selected}))
    t.tool_view._press(make_tap_event(360, 360))
    expect(t.tool_view._drawing).to.be.false
    expect(t.source.data).to.be.equal(data)
    await t.view.ready
  })

  it("preserves newer taps when an earlier server echo arrives", async () => {
    const t = await drawing_testcase()
    t.draw._press(make_tap_event(300, 300))
    t.draw._tap(make_tap_event(310, 310))
    const echo = structuredClone(t.source.data)
    t.draw._tap(make_tap_event(320, 320))
    t.source.data = echo
    expect(t.draw._drawing).to.be.true
    t.draw._press(make_tap_event(340, 340))
    const {x_scale, y_scale} = t.view.owner.get_one(t.renderer).coordinates
    expect(t.source.get_array("xs")[1]).to.be.similar([300, 310, 320, 340].map((x) => x_scale.invert(x)))
    expect(t.source.get_array("ys")[1]).to.be.similar([300, 310, 320, 340].map((y) => y_scale.invert(y)))
    expect(t.draw._drawing).to.be.false
    await t.view.ready
  })

  for (const backend of ["canvas", "webgl"] as const) {
    it(`renders hittable editing handles and moves a member on ${backend}`, async () => {
      const t = await testcase(undefined, backend, false)
      t.vertex_hit.restore()
      t.feature_hit.restore()
      assert(t.vertex_renderer.glyph instanceof Scatter)
      t.vertex_renderer.glyph.setv({size: 10, fill_color: "red", line_color: null})
      assert(t.view.owner.get_one(t.renderer).glyph instanceof MultiScatterView)
      await actions(t.view, {pause: 0}).press(xy(0, 0))
      await t.view.ready
      const handles = t.view.owner.get_one(t.vertex_renderer).glyph
      assert(handles instanceof ScatterView)
      expect(handles.data_size).to.be.equal(3)
      const sx = handles.sx[0]
      const sy = handles.sy[0]
      expect(handles.hit_test({type: "point", sx, sy})?.indices).to.be.equal([0])
      const {ctx, pixel_ratio} = t.view.canvas_view.primary
      expect(Array.from(ctx.getImageData(floor(sx*pixel_ratio), floor(sy*pixel_ratio), 1, 1).data)).to.be.equal([255, 0, 0, 255])
      t.vertex_renderer.glyph.setv({size: 14, fill_color: "white", line_color: "black", line_width: 2})
      await t.view.ready
      expect(Array.from(ctx.getImageData(floor(sx*pixel_ratio), floor(sy*pixel_ratio), 1, 1).data)).to.be.equal([255, 255, 255, 255])
      const {x_scale, y_scale} = t.view.owner.get_one(t.vertex_renderer).coordinates
      await actions(t.view, {pause: 0}).pan(xy(0, 0), xy(x_scale.invert(sx + 20), y_scale.invert(sy - 20)), 2)
      expect(t.source.get_array<number[]>("xs")[0][0]).to.be.similar(x_scale.invert(sx + 20))
      expect(t.source.get_array<number[]>("ys")[0][0]).to.be.similar(y_scale.invert(sy - 20))
      expect(t.source.get_field("name")).to.be.equal(["group"])
      await t.view.ready
    })
  }

  it("inserts and deletes members without splitting a feature", async () => {
    const t = await testcase()
    t.vertex_hit.returns(Selection.create({indices: [0]}))
    t.tool_view._press(make_tap_event(300, 300))
    t.tool_view._move(make_move_event(320, 320))
    t.tool_view._press(make_tap_event(330, 330))
    expect(t.source.get_array<number[]>("xs")[0].length).to.be.equal(4)
    t.vertex_source.selected.indices = [0, 1]
    t.tool_view._keyup(make_key_event("Backspace"))
    expect(t.source.get_array<number[]>("xs")[0].length).to.be.equal(2)
    t.vertex_source.selected.indices = [0, 1]
    t.tool_view._keyup(make_key_event("Backspace"))
    expect(t.source.data).to.be.equal({xs: [[]], ys: [[]], name: ["group"]})
    expect(t.source.length).to.be.equal(1)
    await t.view.ready
  })

  it("continues drawing after translating an unfinished group", async () => {
    const t = await drawing_testcase()
    t.draw._press(make_tap_event(300, 300))
    t.draw._tap(make_tap_event(310, 310))
    t.draw._move(make_move_event(315, 315))
    const xs = t.source.get_array<number[]>("xs")[1].slice()
    const ys = t.source.get_array<number[]>("ys")[1].slice()
    t.feature_hit.returns(Selection.create({indices: [1]}))
    t.source.selected.indices = [1]
    t.draw._pan_start(make_pan_event(300, 300))
    t.draw._pan_end(make_pan_event(320, 320))
    expect(t.draw._drawing).to.be.true
    const {x_scale, y_scale} = t.view.owner.get_one(t.renderer).coordinates
    const dx = x_scale.invert(320) - x_scale.invert(300)
    const dy = y_scale.invert(320) - y_scale.invert(300)
    expect(t.source.get_array<number[]>("xs")[1]).to.be.similar(xs.map((x) => x + dx))
    expect(t.source.get_array<number[]>("ys")[1]).to.be.similar(ys.map((y) => y + dy))
    t.draw._press(make_tap_event(340, 340))
    expect(t.draw._drawing).to.be.false
    expect(t.source.get_field("name")).to.be.equal(["group", "new"])
    await t.view.ready
  })

  for (const remove of [false, true]) {
    it(`cancels one provisional member on deactivation or removal, remove=${remove}`, async () => {
      const t = await testcase()
      const original = structuredClone(t.source.data)
      t.vertex_hit.returns(Selection.create({indices: [0]}))
      t.tool_view._press(make_tap_event(300, 300))
      t.tool_view._move(make_move_event(320, 320))
      if (remove) {
        t.plot.toolbar.tools = t.plot.toolbar.tools.filter((tool) => tool != t.tool)
      } else {
        t.tool.active = false
      }
      await t.view.ready
      expect(t.source.data).to.be.equal(original)
      expect(t.vertex_source.data).to.be.equal({x: [], y: []})
    })
  }

  it("clears the editing target on Escape and source replacement", async () => {
    const t = await testcase()
    const original = structuredClone(t.source.data)
    t.tool_view._keyup(make_key_event("Escape"))
    expect(t.tool_view._selected_renderer).to.be.null
    expect(t.source.data).to.be.equal(original)
    t.tool_view._press(make_tap_event(300, 300))
    const replacement = ColumnDataSource.create({data: {xs: [[4]], ys: [[5]], name: ["replacement"]}})
    t.renderer.data_source = replacement
    expect(t.tool_view._selected_renderer).to.be.null
    expect(t.vertex_source.data).to.be.equal({x: [], y: []})
    await t.view.ready
    t.tool_view._press(make_tap_event(300, 300))
    expect(t.vertex_source.data).to.be.equal({x: [4], y: [5]})
  })

  it("cleans up a provisional member in the old source on replacement", async () => {
    const t = await testcase()
    const original = structuredClone(t.source.data)
    t.vertex_hit.returns(Selection.create({indices: [0]}))
    t.tool_view._press(make_tap_event(300, 300))
    const replacement = ColumnDataSource.create({data: {xs: [[4]], ys: [[5]], name: ["replacement"]}})
    t.renderer.data_source = replacement
    expect(t.source.data).to.be.equal(original)
    expect(replacement.data).to.be.equal({xs: [[4]], ys: [[5]], name: ["replacement"]})
    await t.view.ready
  })

  it("keeps drawing after deleting an earlier feature", async () => {
    const t = await drawing_testcase()
    t.source.selected.indices = [0]
    t.draw._press(make_tap_event(300, 300))
    t.draw._keyup(make_key_event("Backspace"))
    expect(t.draw._drawing).to.be.true
    expect(t.source.length).to.be.equal(1)
    t.draw._tap(make_tap_event(320, 320))
    t.draw._keyup(make_key_event("Escape"))
    expect(t.source.get_array<number[]>("xs")[0].length).to.be.equal(2)
    expect(t.source.get_field("name")).to.be.equal(["new"])
    await t.view.ready
  })

  for (const trim of [false, true]) {
    for (const typed of [false, true]) {
      it(`continues after an ordinary or retained coordinate echo, trim=${trim}, typed=${typed}`, async () => {
        const t = await drawing_testcase()
        t.draw._press(make_tap_event(300, 300))
        t.draw._tap(make_tap_event(310, 310))
        t.source.data = Object.fromEntries(entries(t.source.data).map(([key, values]) => [key,
                                                                                          Array.from(trim ? values.slice(1) : values, (value) =>
            isArray(value) ? typed ? Float64Array.from(value) : value.slice() : value),
        ]))
        expect(t.draw._drawing).to.be.true
        t.draw._move(make_move_event(330, 330))
        t.draw._press(make_tap_event(340, 340))
        const {x_scale, y_scale} = t.view.owner.get_one(t.renderer).coordinates
        const index = trim ? 0 : 1
        expect(Array.from(t.source.get_array<number[]>("xs")[index])).to.be.similar([300, 310, 340].map((x) => x_scale.invert(x)))
        expect(Array.from(t.source.get_array<number[]>("ys")[index])).to.be.similar([300, 310, 340].map((y) => y_scale.invert(y)))
        expect(t.source.get_field("name")).to.be.equal(trim ? ["new"] : ["group", "new"])
        expect(t.draw._drawing).to.be.false
        await t.view.ready
      })
    }
  }

  it("cancels a drawing on source replacement without changing the new source", async () => {
    const t = await drawing_testcase()
    t.draw._press(make_tap_event(300, 300))
    const replacement = ColumnDataSource.create({data: {xs: [[6, 7]], ys: [[6, 7]], name: ["replacement"]}})
    t.renderer.data_source = replacement
    expect(t.draw._drawing).to.be.false
    expect(t.source.get_array<number[]>("xs")[1].length).to.be.equal(1)
    t.draw._move(make_move_event(320, 320))
    expect(replacement.data).to.be.equal({xs: [[6, 7]], ys: [[6, 7]], name: ["replacement"]})
    await t.view.ready
  })

  it("keeps an external append intact while cleaning up the old drawing", async () => {
    const t = await drawing_testcase()
    t.draw._press(make_tap_event(300, 300))
    t.source.data = {...t.source.data,
                     xs: [...t.source.get_array("xs"), [6, 7]], ys: [...t.source.get_array("ys"), [6, 7]],
                     name: ["group", "new", "external"],
    }
    expect(t.draw._drawing).to.be.false
    expect(t.source.get_array<number[]>("xs")[1].length).to.be.equal(1)
    expect(t.source.get_array<number[]>("xs")[2]).to.be.equal([6, 7])
    expect(t.source.get_field("name")).to.be.equal(["group", "new", "external"])
    await t.view.ready
  })
})
