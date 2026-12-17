import {expect} from "#framework/assertions"
import {display} from "#framework/layouts"

import {figure} from "@bokehjs/api/figure"
import {polar_figure} from "@bokehjs/api/polar_figure"
import type {Tool} from "@bokehjs/models/tools/tool"
import type {TapToolCallback} from "@bokehjs/models/tools/gestures/tap_tool"
import {TapTool} from "@bokehjs/models/tools/gestures/tap_tool"
import {Range1d} from "@bokehjs/models/ranges/range1d"
import type {Plot, PlotView} from "@bokehjs/models/plots/plot"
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

  function tap(plot_view: PlotView, sx: number, sy: number,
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

  async function check_shared_line(plot: Plot, line: GlyphRenderer): Promise<void> {
    const {view} = await display(plot)
    const {selected} = line.data_source
    const coordinates = view.get_coordinates()
    tap(view, ...coordinates.compute(1, 30))
    expect(selected.indices).to.be.equal([0])
    expect(selected.selected_glyph).to.be.identical(line.glyph)
    tap(view, ...coordinates.compute(4, 120))
    expect(selected.indices).to.be.equal([3])
    expect(selected.selected_glyph).to.be.identical(line.glyph)
    expect(selected.line_indices).to.be.equal([2])
    tap(view, ...coordinates.compute(4, 120))
    expect(selected.is_empty()).to.be.true
  }

  it("keeps a shared line selected when tapping a different marker", async () => {
    const p = figure({x_range: [0, 5], y_range: [0, 180], tools: "tap"})
    const source = ColumnDataSource.create({data: {x: [1, 2, 3, 4], y: [30, 60, 90, 120]}})
    const line = p.line({source})
    p.scatter({source, size: 12})
    await check_shared_line(p, line)
  })

  it("keeps a shared polar line selected with the markers drawn first", async () => {
    const p = polar_figure({radial_range: [0, 5], tools: "tap"})
    const source = ColumnDataSource.create({data: {radius: [1, 2, 3, 4], theta: [30, 60, 90, 120]}})
    p.scatter({source, size: 12})
    const line = p.line({source})
    await check_shared_line(p, line)
  })

  it("selects every MultiLine row within tap tolerance", async () => {
    const p = figure({x_range: [0, 5], y_range: [0, 5], height: 300, tools: "tap"})
    const r = p.multi_line([[1, 4], [1, 4], [1, 4]], [[2, 2], [2.03, 2.03], [3, 3]], {line_width: 8})
    const {view} = await display(p)
    tap(view, ...view.get_coordinates().compute(2, 2))
    expect(r.data_source.selected.indices).to.be.equal([0, 1])
  })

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
