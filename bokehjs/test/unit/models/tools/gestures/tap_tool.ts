import {expect} from "#framework/assertions"
import {display} from "#framework/layouts"

import type {Tool} from "@bokehjs/models/tools/tool"
import type {TapToolCallback} from "@bokehjs/models/tools/gestures/tap_tool"
import {TapTool} from "@bokehjs/models/tools/gestures/tap_tool"
import {Range1d} from "@bokehjs/models/ranges/range1d"
import type {XYPlotView} from "@bokehjs/models/plots/xy_plot_canvas"
import {XYPlot} from "@bokehjs/models/plots/xy_plot"
import {GlyphRenderer} from "@bokehjs/models/renderers"
import {ColumnDataSource} from "@bokehjs/models/sources"
import {Line, Quad} from "@bokehjs/models/glyphs"
import type {TapEvent, KeyModifiers} from "@bokehjs/core/ui_events"

describe("TapTool", () => {
  async function test_case(tool: Tool): Promise<XYPlotView> {
    const plot = XYPlot.create({
      x_range: Range1d.create({start: -1, end: 1}),
      y_range: Range1d.create({start: -1, end: 1}),
      width: 200,
      height: 200,
      min_border: 0,
      title: null,
      toolbar_location: null,
    })
    const data_source = ColumnDataSource.create()
    const glyph = Quad.create({left: -1, right: 0, bottom: 0, top: 1})
    const renderer = GlyphRenderer.create({glyph, data_source})
    plot.add_renderers(renderer)
    plot.add_tools(tool)
    const {view} = await display(plot)
    return view
  }

  function tap(plot_view: XYPlotView, sx: number, sy: number,
      modifiers: KeyModifiers = {ctrl: false, shift: false, alt: false}) {
    const event: TapEvent = {type: "tap", sx, sy, modifiers, native: new PointerEvent("pointerup")}
    const {ui_event_bus} = plot_view.canvas_view
    ui_event_bus._trigger(ui_event_bus.tap, event)
  }

  function doubletap(plot_view: XYPlotView, sx: number, sy: number,
      modifiers: KeyModifiers = {ctrl: false, shift: false, alt: false}) {
    const event: TapEvent = {type: "tap", sx, sy, modifiers, native: new PointerEvent("pointerup")}
    const {ui_event_bus} = plot_view.canvas_view
    ui_event_bus._trigger(ui_event_bus.doubletap, event)
  }

  it("uses glyph hit dilation for a thin line", async () => {
    let hits = 0
    const tool = TapTool.create({behavior: "inspect", callback: () => hits++})
    const source = ColumnDataSource.create({data: {x: [-0.5, 0.5], y: [0, 0]}})
    const glyph = Line.create({x: {field: "x"}, y: {field: "y"}, line_width: 1})
    const renderer = GlyphRenderer.create({glyph, data_source: source})
    const plot = XYPlot.create({
      x_range: Range1d.create({start: -1, end: 1}),
      y_range: Range1d.create({start: -1, end: 1}),
      width: 200, height: 200, min_border: 0, title: null, toolbar_location: null,
      renderers: [renderer],
    })
    plot.add_tools(tool)
    const {view} = await display(plot)
    const glyph_view = view.owner.get_one(glyph)
    const sx = (glyph_view.sx[0] + glyph_view.sx[1])/2
    const sy = glyph_view.sy[0] + 5
    tap(view, sx, sy)
    expect(hits).to.be.equal(0)
    glyph.hit_dilation = 6
    tap(view, sx, sy)
    expect(hits).to.be.equal(1)
  })

  describe("should support 'tap' gesture", () => {
    it("and trigger on 'tap' event", async () => {
      let called = false
      const callback: TapToolCallback = () => called = true
      const tool = TapTool.create({behavior: "select", gesture: "tap", callback})
      const plot_view = await test_case(tool)

      tap(plot_view, 50, 50)
      expect(called).to.be.true
    })

    it("and not trigger on 'tap' event when didn't hit a glyph", async () => {
      let called = false
      const callback: TapToolCallback = () => called = true
      const tool = TapTool.create({behavior: "select", gesture: "tap", callback})
      const plot_view = await test_case(tool)

      tap(plot_view, 150, 50)
      expect(called).to.be.false
    })

    it("and not trigger on 'doubletap' event", async () => {
      let called = false
      const callback: TapToolCallback = () => called = true
      const tool = TapTool.create({behavior: "select", gesture: "tap", callback})
      const plot_view = await test_case(tool)

      doubletap(plot_view, 50, 50)
      expect(called).to.be.false
    })

    it("and allow setting key modifiers", async () => {
      let called = false
      const callback: TapToolCallback = () => called = true
      const tool = TapTool.create({behavior: "inspect", gesture: "tap", modifiers: {shift: true, alt: true}, callback})
      const plot_view = await test_case(tool)

      tap(plot_view, 50, 50)
      expect(called).to.be.false

      tap(plot_view, 50, 50, {shift: true, ctrl: false, alt: true})
      expect(called).to.be.true
    })

    it("and report key modifiers in a callback", async () => {
      let modifiers: Partial<KeyModifiers> | undefined
      const callback: TapToolCallback = {
        execute(_, {event}) {
          modifiers = event.modifiers
        },
      }
      const tool = TapTool.create({behavior: "inspect", gesture: "tap", callback})
      const plot_view = await test_case(tool)

      tap(plot_view, 50, 50)
      expect(modifiers).to.be.equal({shift: false, ctrl: false, alt: false})

      tap(plot_view, 50, 50, {shift: true, ctrl: false, alt: false})
      expect(modifiers).to.be.equal({shift: true, ctrl: false, alt: false})

      tap(plot_view, 50, 50, {shift: true, ctrl: false, alt: true})
      expect(modifiers).to.be.equal({shift: true, ctrl: false, alt: true})
    })
  })

  describe("should support 'doubletap' gesture", () => {
    it("and not trigger on 'tap' event", async () => {
      let called = false
      const callback: TapToolCallback = () => called = true
      const tool = TapTool.create({behavior: "select", gesture: "doubletap", callback})
      const plot_view = await test_case(tool)

      tap(plot_view, 50, 50)
      expect(called).to.be.false
    })

    it("and trigger on 'doubletap' event", async () => {
      let called = false
      const callback: TapToolCallback = () => called = true
      const tool = TapTool.create({behavior: "select", gesture: "doubletap", callback})
      const plot_view = await test_case(tool)

      doubletap(plot_view, 50, 50)
      expect(called).to.be.true
    })

    it("and not trigger on 'doubletap' event when didn't hit a glyph", async () => {
      let called = false
      const callback: TapToolCallback = () => called = true
      const tool = TapTool.create({behavior: "select", gesture: "doubletap", callback})
      const plot_view = await test_case(tool)

      doubletap(plot_view, 150, 50)
      expect(called).to.be.false
    })
  })
})
