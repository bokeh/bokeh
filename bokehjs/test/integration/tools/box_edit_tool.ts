import {display, fig, grid} from "#framework/layouts"
import type {Point} from "#framework/interactive"
import {PlotActions, actions, xy} from "#framework/interactive"

import type {BoxLikeGlyph} from "@bokehjs/models/tools/edit/box_edit_tool"
import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import {BoxEditTool} from "@bokehjs/models/tools/edit/box_edit_tool"
import type {GlyphRenderer} from "@bokehjs/models"
import type {Figure} from "@bokehjs/api/figure"
import type {XYPlotView} from "@bokehjs/models/plots/xy_plot_canvas"

type YAxis = "linear" | "log"

type Frame = {x0: number, y0: number, x1: number, y1: number}

// extent of a box in data coordinates
type Bounds = {left: number, right: number, bottom: number, top: number}

type Builder = (p: Figure, bs: Bounds[], color: string) => GlyphRenderer<BoxLikeGlyph>

type Case = {
  title: string
  glyph?: Builder
  // horizontal center and half width of every box
  boxes?: [number, number][]
  selected?: number[]
  // pointer path in screen coordinates, given the screen position of the
  // center of the first box and the frame of the plot
  path: (start: Point, f: Frame) => Point[]
}

describe("BoxEditTool", () => {
  describe("should support moving", () => {
    async function move<T extends BoxLikeGlyph>(glyph: (p: Figure) => GlyphRenderer<T>, height: number = 200) {
      const box_edit = BoxEditTool.create()
      const p = fig([200, height], {
        x_range: [-1, 2],
        y_range: [-1, 2],
        toolbar_location: null,
        tools: [box_edit],
        active_drag: box_edit,
      })

      const r = glyph(p)
      box_edit.renderers.push(r)

      const {view} = await display(p)
      const actions = new PlotActions(view)
      await actions.pan(xy(0.25, 0.25), xy(1.25, 1.25), 2)
    }

    it("Rect glyph", async () => {
      await move((p) => p.rect({x: [0], y: [0], width: [1], height: [1]}))
    })

    it("Block glyph", async () => {
      await move((p) => p.block({x: [0], y: [0], width: [1], height: [1]}))
    })

    it("Quad glyph", async () => {
      await move((p) => p.quad({left: [0], right: [1], top: [1], bottom: [0]}))
    })

    it("HBar glyph", async () => {
      // A 201px plot has a 174px frame, so this 3-unit y-range maps height=1
      // to exactly 58px and avoids platform-dependent bounding-box rounding.
      await move((p) => p.hbar({y: [0], height: [1], left: [0], right: [1]}), 201)
    })

    it("VBar glyph", async () => {
      await move((p) => p.vbar({x: [0], width: [1], top: [1], bottom: [0]}))
    })

    it("HStrip glyph", async () => {
      await move((p) => p.hstrip({y0: [0], y1: [1]}))
    })

    it("VStrip glyph", async () => {
      await move((p) => p.vstrip({x0: [0], x1: [1]}))
    })
  })

  const x_range: [number, number] = [0, 100]
  const y_range: [number, number] = [0.01, 100]

  // Where the pointer is moved relative to the frame when testing the
  // boundary. D is how far past the frame the pointer is moved.
  const D = 30

  // Extent of a box in the middle of the frame. A log axis shows y from 0.01
  // to 100 and a linear axis from 0.01 to 100 as well, so the same extent is
  // not used for both: it is chosen to have a similar size on screen.
  function box(y_axis_type: YAxis, center: number = 50, half_width: number = 20): Bounds {
    const [bottom, top] = y_axis_type == "log" ? [0.3, 3] : [35, 65]
    return {left: center - half_width, right: center + half_width, bottom, top}
  }

  const cx = (b: Bounds) => (b.left + b.right)/2
  const cy = (b: Bounds) => (b.bottom + b.top)/2
  const width = (b: Bounds) => b.right - b.left
  const height = (b: Bounds) => b.top - b.bottom

  // One builder per glyph. The color of the gray reference boxes shows where
  // the boxes were before they were dragged.
  const glyphs: {[kind: string]: Builder} = {
    rect: (p, bs, color) => p.rect({x: bs.map(cx), y: bs.map(cy), width: bs.map(width), height: bs.map(height), color}),
    block: (p, bs, color) => p.block({x: bs.map((b) => b.left), y: bs.map((b) => b.bottom), width: bs.map(width), height: bs.map(height), color}),
    quad: (p, bs, color) => p.quad({left: bs.map((b) => b.left), right: bs.map((b) => b.right), top: bs.map((b) => b.top), bottom: bs.map((b) => b.bottom), color}),
    hbar: (p, bs, color) => p.hbar({y: bs.map(cy), height: bs.map(height), left: bs.map((b) => b.left), right: bs.map((b) => b.right), color}),
    vbar: (p, bs, color) => p.vbar({x: bs.map(cx), width: bs.map(width), top: bs.map((b) => b.top), bottom: bs.map((b) => b.bottom), color}),
    hstrip: (p, bs, color) => p.hstrip({y0: bs.map((b) => b.bottom), y1: bs.map((b) => b.top), color}),
    vstrip: (p, bs, color) => p.vstrip({x0: bs.map((b) => b.left), x1: bs.map((b) => b.right), color}),
  }

  function make_plot(y_axis_type: YAxis, c: Case) {
    const bs = (c.boxes ?? [[50, 20]]).map(([center, half_width]) => box(y_axis_type, center, half_width))
    const build = c.glyph ?? glyphs.rect

    const tool = BoxEditTool.create()
    const p = fig([200, 200], {title: c.title, x_range, y_range, y_axis_type, toolbar_location: null, tools: [tool], active_drag: tool})
    // dragging modifies the data in place, so every glyph gets its own arrays
    build(p, bs, "lightgray")
    const r = build(p, bs, "royalblue")
    tool.renderers = [r]
    return {p, r, bs}
  }

  function frame_of(view: XYPlotView): Frame {
    const {x0, y0, x1, y1} = view.frame.bbox
    return {x0, y0, x1, y1}
  }

  // The first box is grabbed at its data center. Hit testing of a Rect only
  // considers the center of the box as a candidate on non-linear axes.
  function grab_of(view: XYPlotView, b: Bounds): Point {
    const {x_scale, y_scale} = view.frame
    return {x: x_scale.compute(cx(b)), y: y_scale.compute(cy(b))}
  }

  // Displays one plot per case in a grid, and drags the boxes in each plot
  // along the path of the case. The result is compared to the baseline image.
  async function drag_boxes(y_axis_type: YAxis, cases: Case[], columns: number) {
    const plots = cases.map((c) => make_plot(y_axis_type, c))
    const rows = []
    for (let i = 0, n = plots.length; i < n; i += columns) {
      rows.push(plots.slice(i, i + columns).map(({p}) => p))
    }
    const {view} = await display(grid(rows))

    for (const [i, c] of cases.entries()) {
      const {p, r, bs} = plots[i]
      const pv = view.owner.get_one(p)
      if (c.selected != null) {
        r.data_source.selected.indices = c.selected
      }
      const xys = c.path(grab_of(pv, bs[0]), frame_of(pv))
      // pointer positions are in screen coordinates, so that they can be outside of the frame
      await actions(pv, {units: "screen"}).pan_along({type: "poly", xys})
    }

    await view.ready
  }

  // The cases fill the rows of the grid completely, as the layout drops cells of an incomplete row.
  const drag_cases: Case[] = [
    ...Object.entries(glyphs).map(([kind, glyph]): Case => ({
      title: kind,
      glyph,
      path: (start) => [start, xy(start.x + 40, start.y - 30)],
    })),
    {
      title: "multiple boxes",
      boxes: [[25, 12], [70, 12]],
      selected: [0, 1],
      path: (start) => [start, xy(start.x + 20, start.y - 30)],
    },
  ]

  const boundary_cases: Case[] = [
    {
      title: "left edge",
      path: (start, f) => [start, xy(f.x0 - D, start.y + 20)],
    },
    {
      title: "right edge",
      path: (start, f) => [start, xy(f.x1 + D, start.y - 20)],
    },
    {
      title: "corner",
      path: (start, f) => [start, xy(f.x1 + D, f.y0 - D)],
    },
    {
      title: "slide along edge",
      path: (start, f) => [start, xy(start.x + 50, f.y1 + D)],
    },
    {
      title: "out and back",
      path: (start, f) => [
        start,
        xy(f.x0 - D, start.y),
        xy(f.x0 - 2*D, start.y + 20),
        xy(start.x - 30, start.y + 20),
      ],
    },
    {
      title: "multiple boxes",
      boxes: [[25, 12], [70, 12]],
      selected: [0, 1],
      path: (start, f) => [start, xy(f.x1 + D, start.y)],
    },
  ]

  for (const y_axis_type of ["linear", "log"] as const) {
    it(`should support dragging boxes on a ${y_axis_type} axis`, async () => {
      await drag_boxes(y_axis_type, drag_cases, 4)
    })

    it(`should follow the pointer when dragging boxes past the frame boundary on a ${y_axis_type} axis`, async () => {
      await drag_boxes(y_axis_type, boundary_cases, 3)
    })
  }

  // Integer columns can't hold the fractional size that results from moving a
  // box on a non-linear axis, so the size must not be written to them.
  it("should keep boxes with integer sizes visible when dragging them on a log axis", async () => {
    const source = () => ColumnDataSource.create({data: {x: [2], y: [4], width: new Int32Array([1]), height: [2]}})
    const tool = BoxEditTool.create()
    const p = fig([200, 200], {x_range: [1, 100], y_range: [0, 10], x_axis_type: "log", toolbar_location: null, tools: [tool], active_drag: tool})
    p.block({x: {field: "x"}, y: {field: "y"}, width: {field: "width"}, height: {field: "height"}, source: source(), color: "lightgray"})
    const rr = p.block({x: {field: "x"}, y: {field: "y"}, width: {field: "width"}, height: {field: "height"}, source: source(), color: "royalblue"})
    tool.renderers = [rr]

    const {view} = await display(p)
    const {x_scale, y_scale} = view.frame
    const start = xy(x_scale.compute(2.5), y_scale.compute(5))
    await actions(view, {units: "screen"}).pan_along({type: "poly", xys: [start, xy(start.x - 10, start.y)]})
    await view.ready
  })
})
