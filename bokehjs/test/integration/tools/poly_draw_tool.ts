import {display, fig, grid} from "#framework/layouts"
import type {Point} from "#framework/interactive"
import {actions, xy} from "#framework/interactive"

import {PolyDrawTool} from "@bokehjs/models/tools/edit/poly_draw_tool"
import type {GlyphRenderer} from "@bokehjs/models"
import type {XsYsGlyph} from "@bokehjs/models/tools/edit/common"
import type {Figure} from "@bokehjs/api/figure"
import type {XYPlotView} from "@bokehjs/models/plots/xy_plot_canvas"

type YAxis = "linear" | "log"

type Frame = {x0: number, y0: number, x1: number, y1: number}

type Shape = {xs: number[], ys: number[]}

type Builder = (p: Figure, shapes: Shape[], color: string) => GlyphRenderer<XsYsGlyph>

type Case = {
  title: string
  glyph?: Builder
  shapes?: (y_axis_type: YAxis) => Shape[]
  selected?: number[]
  // where the first shape is grabbed, in data coordinates
  grab: (y_axis_type: YAxis) => Point
  // pointer path in screen coordinates, given the screen position of the grab
  // point and the frame of the plot
  path: (start: Point, f: Frame) => Point[]
}

describe("PolyDrawTool", () => {
  const x_range: [number, number] = [0, 100]
  const y_range: [number, number] = [0.01, 100]

  // how far past the frame the pointer is moved when testing the boundary
  const D = 30

  // y values for linear and log axes that cover a similar extent on screen
  const y = (y_axis_type: YAxis, linear: number, log: number) => y_axis_type == "log" ? log : linear

  const triangle = (t: YAxis): Shape => ({
    xs: [20, 50, 35],
    ys: [y(t, 20, 0.1), y(t, 20, 0.1), y(t, 70, 10)],
  })
  const pentagon = (t: YAxis): Shape => ({
    xs: [60, 85, 90, 75, 58],
    ys: [y(t, 30, 0.3), y(t, 25, 0.2), y(t, 55, 2), y(t, 80, 8), y(t, 60, 3)],
  })

  const patches: Builder = (p, shapes, color) => p.patches({xs: shapes.map((s) => [...s.xs]), ys: shapes.map((s) => [...s.ys]), color, fill_alpha: 0.5})
  const multi_lines: Builder = (p, shapes, color) => p.multi_line({xs: shapes.map((s) => [...s.xs]), ys: shapes.map((s) => [...s.ys]), color, line_width: 3})

  function make_plot(y_axis_type: YAxis, c: Case) {
    const shapes = (c.shapes ?? ((t) => [triangle(t)]))(y_axis_type)
    const build = c.glyph ?? patches

    const tool = PolyDrawTool.create({drag: true})
    const p = fig([200, 200], {title: c.title, x_range, y_range, y_axis_type, toolbar_location: null, tools: [tool], active_drag: tool})
    // dragging modifies the data in place, so every glyph gets its own arrays
    build(p, shapes, "lightgray")
    const r = build(p, shapes, "royalblue")
    tool.renderers = [r]
    return {p, r}
  }

  function frame_of(view: XYPlotView): Frame {
    const {x0, y0, x1, y1} = view.frame.bbox
    return {x0, y0, x1, y1}
  }

  // Displays one plot per case in a grid, and drags the shape in each plot
  // along the path of the case. The result is compared to the baseline image.
  async function drag_shapes(y_axis_type: YAxis, cases: Case[], columns: number) {
    const plots = cases.map((c) => make_plot(y_axis_type, c))
    const rows = []
    for (let i = 0, n = plots.length; i < n; i += columns) {
      rows.push(plots.slice(i, i + columns).map(({p}) => p))
    }
    const {view} = await display(grid(rows))

    for (const [i, c] of cases.entries()) {
      const {p, r} = plots[i]
      const pv = view.owner.get_one(p)
      if (c.selected != null) {
        r.data_source.selected.indices = c.selected
      }
      const {x_scale, y_scale} = pv.frame
      const g = c.grab(y_axis_type)
      const start = xy(x_scale.compute(g.x), y_scale.compute(g.y))
      // pointer positions are in screen coordinates, so that they can be outside of the frame
      await actions(pv, {units: "screen"}).pan_along({type: "poly", xys: c.path(start, frame_of(pv))})
    }

    await view.ready
  }

  const triangle_grab = (t: YAxis) => xy(35, y(t, 40, 1))
  const pentagon_grab = (t: YAxis) => xy(75, y(t, 50, 1))

  const drag_cases: Case[] = [
    {
      title: "patch",
      grab: triangle_grab,
      path: (start) => [start, xy(start.x + 40, start.y - 30)],
    },
    {
      title: "another patch",
      shapes: (t) => [pentagon(t)],
      grab: pentagon_grab,
      path: (start) => [start, xy(start.x - 50, start.y + 40)],
    },
    {
      // only the selected patch moves
      title: "two patches",
      shapes: (t) => [triangle(t), pentagon(t)],
      grab: pentagon_grab,
      path: (start) => [start, xy(start.x - 30, start.y - 30)],
    },
    {
      title: "multi line",
      glyph: multi_lines,
      shapes: (t) => [{xs: [10, 40, 70], ys: [y(t, 20, 0.1), y(t, 60, 3), y(t, 30, 0.3)]}],
      // grab on the second vertex
      grab: (t) => xy(40, y(t, 60, 3)),
      path: (start) => [start, xy(start.x + 30, start.y + 40)],
    },
  ]

  const boundary_cases: Case[] = [
    {
      title: "left edge",
      grab: triangle_grab,
      path: (start, f) => [start, xy(f.x0 - D, start.y + 20)],
    },
    {
      title: "right edge",
      shapes: (t) => [pentagon(t)],
      grab: pentagon_grab,
      path: (start, f) => [start, xy(f.x1 + D, start.y - 20)],
    },
    {
      title: "corner",
      shapes: (t) => [pentagon(t)],
      grab: pentagon_grab,
      path: (start, f) => [start, xy(f.x1 + D, f.y0 - D)],
    },
    {
      title: "slide along edge",
      grab: triangle_grab,
      path: (start, f) => [start, xy(start.x + 50, f.y1 + D)],
    },
    {
      title: "out and back",
      grab: triangle_grab,
      path: (start, f) => [
        start,
        xy(f.x0 - D, start.y),
        xy(f.x0 - 2*D, start.y + 20),
        xy(start.x - 30, start.y + 20),
      ],
    },
    {
      title: "multiple patches",
      shapes: (t) => [triangle(t), pentagon(t)],
      selected: [0, 1],
      grab: triangle_grab,
      path: (start, f) => [start, xy(f.x1 + D, start.y)],
    },
  ]

  for (const y_axis_type of ["linear", "log"] as const) {
    it(`should support dragging patches on a ${y_axis_type} axis`, async () => {
      await drag_shapes(y_axis_type, drag_cases, 4)
    })

    it(`should follow the pointer when dragging patches past the frame boundary on a ${y_axis_type} axis`, async () => {
      await drag_shapes(y_axis_type, boundary_cases, 3)
    })
  }
})
