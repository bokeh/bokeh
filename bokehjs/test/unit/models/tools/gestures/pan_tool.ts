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
import {Range1d, LinearAxis, XYPlot} from "@bokehjs/models"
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
