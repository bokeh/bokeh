import * as sinon from "sinon"

import {expect} from "#framework/assertions"
import type {XY} from "#framework/interactive"
import {actions, xy} from "#framework/interactive"
import {display} from "#framework/layouts"
import {restorable} from "#framework/util"

import type {Tool} from "@bokehjs/models/tools/tool"
import {PanTool} from "@bokehjs/models/tools/gestures/pan_tool"
import {WheelZoomTool} from "@bokehjs/models/tools/gestures/wheel_zoom_tool"
import type {XYPlotView} from "@bokehjs/models/plots/xy_plot_canvas"
import {FactorRange, Range1d, LinearAxis, XYPlot} from "@bokehjs/models"
import type {Figure} from "@bokehjs/api/figure"
import {figure} from "@bokehjs/api/figure"
import {no_repeated} from "@bokehjs/core/util/iterator"

describe("PanTool", () => {

  async function mkplot(tool: Tool): Promise<XYPlotView> {
    const plot = XYPlot.create({
      width: 400,
      height: 400,
      min_border: 0,
      x_range: Range1d.create({start: 0, end: 1}),
      y_range: Range1d.create({start: 0, end: 1}),
    })
    plot.add_tools(tool)
    plot.add_layout(LinearAxis.create(), "above")
    plot.add_layout(LinearAxis.create(), "left")
    const {view} = await display(plot)
    return view
  }

  async function expect_cursor(plot_view: XYPlotView, xy0: XY, xy1: XY, cursor: string): Promise<void> {
    const ac = actions(plot_view, {units: "screen"})
    const {ui_event_bus} = plot_view.canvas_view

    using spy_cursor = restorable(sinon.spy(ui_event_bus, "set_cursor"))

    await ac.pan(xy0, xy1, 5)

    const cursors = spy_cursor.args.map(([cursor]) => cursor ?? "default")
    expect([...no_repeated(cursors)]).to.be.equal([...no_repeated(["default", cursor, "default"])])
  }

  it("should not be cancelled with Escape", async () => {
    async function pan(escape: boolean): Promise<[number, number]> {
      const tool = PanTool.create({dimensions: "both"})
      const plot_view = await mkplot(tool)
      const ac = actions(plot_view, {units: "screen"})

      const events = [...ac._pan({type: "line", xy0: xy(200, 200), xy1: xy(260, 200)})]
      const pointerup = events.pop()!
      await ac.emit(events)
      if (escape) {
        const event = new KeyboardEvent("keydown", {key: "Escape", bubbles: true, cancelable: true})
        document.dispatchEvent(event)
        expect(event.defaultPrevented).to.be.false
      }
      await ac.emit([pointerup])

      const {start, end} = plot_view.model.x_range as Range1d
      return [start, end]
    }

    const expected = await pan(false)
    expect(expected).to.not.be.similar([0, 1])
    expect(await pan(true)).to.be.similar(expected)
  })

  for (const [start, end] of [[0, 10], [10, 0]]) {
    it(`should pan [${start}, ${end}] after zooming to a fractional minimum interval`, async () => {
      const x_range = Range1d.create({start, end, min_interval: 0.1})
      const pan = PanTool.create({dimensions: "width"})
      const zoom = WheelZoomTool.create({dimensions: "width"})
      const plot = figure({
        x_range, y_range: [0, 10], width: 420, height: 350, min_border: 0,
        toolbar_location: null, tools: [pan, zoom],
      })
      plot.toolbar.active_drag = pan
      plot.toolbar.active_scroll = zoom
      const {view} = await display(plot)
      const ac = actions(view, {units: "screen"})
      const from = xy(210, 175)
      const to = xy(154, 175)
      // Zoom across a power of two so the endpoints have different precisions.
      const focus = xy(342, 175)

      await ac.scroll(focus, -700)
      await ac.scroll(focus, -700)
      expect(x_range.span).to.be.similar(0.1, 1e-12)

      const [x0, x1] = x_range.interval
      await ac.scroll(focus, -700)
      expect(x_range.interval).to.be.similar([x0, x1], 1e-12)

      const offset = (to.x - from.x)*(x1 - x0)/view.frame.bbox.width
      await ac.pan(from, to, 5)
      expect(x_range.interval).to.be.similar([x0 - offset, x1 - offset], 1e-12)

      await ac.pan(to, from, 5)
      expect(x_range.interval).to.be.similar([x0, x1], 1e-12)
    })
  }

  async function fixed_pan_plot(axes: Partial<Figure.Attrs>, dimensions: "width" | "both" = "width"): Promise<XYPlotView> {
    const plot = figure({
      y_range: [0, 1], x_axis_type: null, y_axis_type: null, ...axes, x_axis_location: null, y_axis_location: null,
      width: 420, height: 350, min_border: 0, min_border_left: 26,
      toolbar_location: null, tools: [PanTool.create({dimensions})],
    })
    const {view} = await display(plot)
    // The inverted endpoints depend on the screen coordinates of the frame edges.
    expect(view.frame.bbox.h_range).to.be.equal({start: 26, end: 420})
    return view
  }

  for (const min_interval of [0.1, 3e-7]) {
    it(`should pan near and across zero at a minimum interval of ${min_interval}`, async () => {
      const x_range = Range1d.create({min_interval})
      const view = await fixed_pan_plot({x_range})
      const ac = actions(view, {units: "screen"})
      const from = xy(210, 175)
      const tolerance = min_interval*1e-12
      // A negative fraction places zero outside the initial range.
      for (const [fraction, dx] of [[0.355, -56], [0.382, -56], [0.5, -56], [-0.16, 56]]) {
        const low = -fraction*min_interval
        const high = low + min_interval
        const to = xy(from.x + dx, from.y)
        for (const [start, end] of [[low, high], [high, low]]) {
          x_range.setv({start, end})
          expect(x_range.span).to.be.equal(min_interval)
          const shift = (from.x - to.x)*(end - start)/view.frame.bbox.width

          // Two pointer positions produce a single nonzero pan update.
          await ac.pan(from, to, 2)
          expect(x_range.interval).to.be.similar([start + shift, end + shift], tolerance)
          expect(x_range.span).to.be.similar(min_interval, tolerance)
          await ac.pan(to, from, 2)
          expect(x_range.interval).to.be.similar([start, end], tolerance)
        }
      }
    })
  }

  for (const [start, end] of [[0.9, 1.2], [100.25, 100.55]]) {
    it(`should pan [${start}, ${end}] both ways at equal minimum and maximum intervals of 0.3`, async () => {
      // No two floats near these endpoints are exactly 0.3 apart.
      const x_range = Range1d.create({start, end, min_interval: 0.3, max_interval: 0.3})
      const view = await fixed_pan_plot({x_range})
      const ac = actions(view, {units: "screen"})
      const from = xy(210, 175)
      for (const dx of [-56, 56]) {
        x_range.setv({start, end})
        const shift = -dx*(end - start)/view.frame.bbox.width
        await ac.pan(from, xy(from.x + dx, from.y), 2)
        expect(x_range.interval).to.be.similar([start + shift, end + shift], 1e-12)
        expect(x_range.span).to.be.similar(0.3, 1e-12)
      }
    })
  }

  it("should restore pans at fractional interval limits after undo and redo", async () => {
    const width = 0.1
    const cases = [
      [-0.382*width, -56, "min_interval"], [-0.348, 56, "min_interval"], [-0.35, 56, "max_interval"],
    ] as const
    for (const [start, dx, limit] of cases) {
      const x_range = Range1d.create({start, end: start + width, [limit]: width})
      const view = await fixed_pan_plot({x_range})
      const ac = actions(view, {units: "screen"})
      const initial = x_range.interval
      await ac.pan(xy(210, 175), xy(210 + dx, 175), 2)
      const panned = x_range.interval
      const shift = -dx*width/view.frame.bbox.width
      expect(panned).to.be.similar([initial[0] + shift, initial[1] + shift], 1e-12)
      view.state.undo()
      expect(x_range.interval).to.be.equal(initial)
      view.state.redo()
      expect(x_range.interval).to.be.equal(panned)
      expect(limit == "min_interval" ? x_range.span >= width : x_range.span <= width).to.be.true
    }
  })

  it("should pan a categorical range at its fractional minimum interval up to its bound", async () => {
    const x_range = FactorRange.create({
      factors: ["A"], range_padding_units: "absolute", range_padding: 0.7,
      min_interval: 2.4, bounds: [-0.9, 2],
    })
    const view = await fixed_pan_plot({x_range})
    const ac = actions(view, {units: "screen"})
    expect(x_range.interval).to.be.equal([-0.7, 1.7])
    await ac.pan(xy(210, 175), xy(266, 175), 2)
    expect(x_range.start).to.be.equal(-0.9)
    expect(x_range.end).to.be.similar(1.5, 1e-12)
  })

  it("should pan a reversed linear range shared with an inactive logarithmic axis", async () => {
    const start = 3.48e-7
    const end = 4.8e-8
    const x_range = Range1d.create({start, end, min_interval: 3e-7})
    const view = await fixed_pan_plot({x_range, y_range: x_range, y_axis_type: "log"})
    const ac = actions(view, {units: "screen"})
    await ac.pan(xy(210, 175), xy(266, 175), 2)
    const shift = -56*(end - start)/view.frame.bbox.width
    expect(x_range.interval).to.be.similar([start + shift, end + shift], 1e-19)
  })

  it("should honor the vertical logarithmic proposal when both axes pan a shared range", async () => {
    const min_interval = 2**-25
    const [start, end] = [1, 1 + min_interval]
    const x_range = Range1d.create({start, end, min_interval})
    const view = await fixed_pan_plot({x_range, y_range: x_range, y_axis_type: "log"}, "both")
    expect(view.frame.bbox.v_range).to.be.equal({start: 0, end: 350})
    const ac = actions(view, {units: "screen"})
    const from = xy(210, 175)
    const to = xy(266, 119)
    await ac.pan(from, to, 2)
    expect(x_range.interval).to.be.equal([start, end])
    await ac.pan(to, from, 2)
    expect(x_range.span).to.be.above(min_interval)
  })

  for (const min_interval of [2**-24, 2**-25]) {
    it(`should keep a logarithmic range at its minimum of ${min_interval} when panning would shrink it`, async () => {
      const low = 1
      const high = low + min_interval
      const x_range = Range1d.create({start: low, end: high, min_interval})
      const view = await fixed_pan_plot({x_range, x_axis_type: "log"})
      const ac = actions(view, {units: "screen"})
      const from = xy(210, 175)
      for (const [start, end, dx] of [[low, high, 56], [high, low, -56]]) {
        x_range.setv({start, end})
        const to = xy(from.x + dx, from.y)
        await ac.pan(from, to, 2)
        expect(x_range.interval).to.be.equal([start, end])
        await ac.pan(to, from, 2)
        expect(x_range.span).to.be.above(min_interval)
      }
    })
  }

  it("should enforce the minimum interval when a log pan changes the span", async () => {
    const x_range = Range1d.create({start: 1, end: 10, min_interval: 9})
    const plot = figure({x_range, x_axis_type: "log", y_range: [0, 1], tools: [PanTool.create({dimensions: "width"})]})
    const {view} = await display(plot)
    const ac = actions(view, {units: "screen"})
    const from = xy(200, 200)
    const to = xy(260, 200)

    await ac.pan(from, to, 5)
    expect(x_range.interval).to.be.similar([1, 10], 1e-12)
    await ac.pan(to, from, 5)
    expect(x_range.span).to.be.above(9)
  })

  describe("should support cursor", () => {
    it("width dimensions='both'", async () => {
      const tool = PanTool.create({dimensions: "both"})
      const plot_view = await mkplot(tool)

      await expect_cursor(plot_view, xy(200, 200), xy(220, 220), "move")
      await expect_cursor(plot_view, xy(200, 10), xy(220, 10), "ew-resize")
      await expect_cursor(plot_view, xy(0, 200), xy(0, 220), "ns-resize")
    })

    it("width dimensions='width'", async () => {
      const tool = PanTool.create({dimensions: "width"})
      const plot_view = await mkplot(tool)

      await expect_cursor(plot_view, xy(200, 200), xy(220, 220), "ew-resize")
      await expect_cursor(plot_view, xy(200, 10), xy(220, 10), "ew-resize")
      await expect_cursor(plot_view, xy(0, 200), xy(0, 220), "default")
    })

    it("width dimensions='height'", async () => {
      const tool = PanTool.create({dimensions: "height"})
      const plot_view = await mkplot(tool)

      await expect_cursor(plot_view, xy(200, 200), xy(220, 220), "ns-resize")
      await expect_cursor(plot_view, xy(200, 10), xy(220, 10), "default")
      await expect_cursor(plot_view, xy(0, 200), xy(0, 220), "ns-resize")
    })
  })
})
