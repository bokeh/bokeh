import {display, fig, grid} from "#framework/layouts"
import type {Point} from "#framework/interactive"
import {actions, xy} from "#framework/interactive"

import {PointDrawTool} from "@bokehjs/models/tools/edit/point_draw_tool"
import type {XYPlotView} from "@bokehjs/models/plots/xy_plot_canvas"
import {isFunction} from "@bokehjs/core/util/types"

type YAxis = "linear" | "log"

type Frame = {x0: number, y0: number, x1: number, y1: number}

type Case = {
  title: string
  xs: number[]
  // y values, in the middle of the frame by default
  ys?: number[] | ((y_axis_type: YAxis) => number[])
  selected?: number[]
  // pointer path in screen coordinates, given the screen position of the
  // first point and the frame of the plot
  path: (start: Point, f: Frame) => Point[]
}

describe("PointDrawTool", () => {
  const x_range: [number, number] = [0, 100]
  const y_range: [number, number] = [0.01, 100]

  // Grabbing a marker (size 20) by its rim leaves the centre of the point up
  // to R pixels away from the pointer. D is how far past the frame the pointer
  // is moved when testing the boundary.
  const R = 8
  const D = 30

  // y value that places a point in the middle of the frame
  function middle(y_axis_type: YAxis): number {
    return y_axis_type == "log" ? 1 : 50
  }

  // y values that place a point about 1.5px inside of the top/bottom edge of the frame
  const near_top = 99
  function near_bottom(y_axis_type: YAxis): number {
    return y_axis_type == "log" ? 0.011 : 1
  }

  function make_plot(y_axis_type: YAxis, c: Case) {
    // dragging modifies the data in place, so don't share arrays between plots or tests
    const ys = isFunction(c.ys) ? c.ys(y_axis_type) : c.ys ?? c.xs.map(() => middle(y_axis_type))
    const data = () => ({x: [...c.xs], y: [...ys]})

    const tool = PointDrawTool.create({add: false})
    const p = fig([200, 200], {title: c.title, x_range, y_range, y_axis_type, tools: [tool], active_drag: tool})
    // gray markers show where the points were before they were dragged
    p.scatter({...data(), size: 20, color: "lightgray"})
    const r = p.scatter({...data(), size: 20})
    tool.renderers = [r]
    return {p, r}
  }

  function frame_of(view: XYPlotView): Frame {
    const {x0, y0, x1, y1} = view.frame.bbox
    return {x0, y0, x1, y1}
  }

  // position of the first data point in screen coordinates
  function screen_of(view: XYPlotView, data: {x: number[], y: number[]}): Point {
    const {x_scale, y_scale} = view.frame
    return {x: x_scale.compute(data.x[0]), y: y_scale.compute(data.y[0])}
  }

  // Displays one plot per case in a grid, and drags the points in each plot
  // along the path of the case. The result is compared to the baseline image.
  async function drag_points(y_axis_type: YAxis, cases: Case[], columns: number) {
    const plots = cases.map((c) => make_plot(y_axis_type, c))
    const rows = []
    for (let i = 0, n = plots.length; i < n; i += columns) {
      rows.push(plots.slice(i, i + columns).map(({p}) => p))
    }
    const {view} = await display(grid(rows))

    for (const [i, c] of cases.entries()) {
      const {p, r} = plots[i]
      const pv = view.owner.get_one(p)
      const data = r.data_source.data as {x: number[], y: number[]}
      if (c.selected != null) {
        r.data_source.selected.indices = c.selected
      }
      const xys = c.path(screen_of(pv, data), frame_of(pv))
      // pointer positions are in screen coordinates, so that they can be outside of the frame
      await actions(pv, {units: "screen"}).pan_along({type: "poly", xys})
    }

    await view.ready
  }

  const drag_cases: Case[] = [
    {
      title: "grab at centre",
      xs: [50],
      path: (start) => [start, xy(start.x + 60, start.y + 50)],
    },
    {
      title: "grab at rim",
      xs: [50],
      path: (start) => {
        const grab = xy(start.x + R, start.y - R)
        return [grab, xy(grab.x - 60, grab.y + 70)]
      },
    },
    {
      // the distance covered in data space depends on the position on a log axis
      title: "another position",
      xs: [20],
      ys: [0.1],
      path: (start) => {
        const grab = xy(start.x - R, start.y - R)
        return [grab, xy(grab.x + 100, grab.y - 100)]
      },
    },
  ]

  // The marker is grabbed on the side that puts its centre outside of the
  // frame when the pointer is at the edge.
  const boundary_cases: Case[] = [
    {
      title: "left edge",
      xs: [50],
      path: (start, f) => {
        const grab = xy(start.x + R, start.y)
        return [grab, xy(f.x0 - D, grab.y + 20)]
      },
    },
    {
      title: "right edge",
      xs: [50],
      path: (start, f) => {
        const grab = xy(start.x - R, start.y)
        return [grab, xy(f.x1 + D, grab.y - 20)]
      },
    },
    {
      title: "top edge",
      xs: [50],
      path: (start, f) => {
        const grab = xy(start.x, start.y + R)
        return [grab, xy(grab.x + 20, f.y0 - D)]
      },
    },
    {
      title: "bottom edge",
      xs: [50],
      path: (start, f) => {
        const grab = xy(start.x, start.y - R)
        return [grab, xy(grab.x - 20, f.y1 + D)]
      },
    },
    {
      title: "corner",
      xs: [50],
      path: (start, f) => {
        const grab = xy(start.x - R, start.y + R)
        return [grab, xy(f.x1 + D, f.y0 - D)]
      },
    },
    {
      title: "slide along edge",
      xs: [50],
      path: (start, f) => [start, xy(start.x + 50, f.y1 + D)],
    },
    {
      title: "out and back",
      xs: [50],
      path: (start, f) => {
        const grab = xy(start.x + R, start.y - R)
        return [
          grab,
          xy(grab.x - 10, f.y1 + 2*R),
          xy(grab.x - 30, f.y1 + 2*D),
          xy(start.x - 40, f.y1 - 60),
        ]
      },
    },
    {
      title: "multiple points",
      xs: [30, 70],
      selected: [0, 1],
      path: (start, f) => [start, xy(f.x1 + D, start.y)],
    },
  ]

  // The points are about 1.5px inside of the frame, i.e. in the padding zone
  // that the pointer is not allowed to enter. Dragging them by a few pixels
  // must move them by exactly that much, without a jump to the padding
  // boundary and without the point detaching from the pointer.
  const edge_cases: Case[] = [
    {
      title: "left edge, 2px in",
      xs: [1],
      path: (start) => [start, xy(start.x + 8, start.y), xy(start.x + 2, start.y)],
    },
    {
      title: "left edge, 7px in",
      xs: [1],
      path: (start) => [start, xy(start.x + 2, start.y), xy(start.x + 7, start.y)],
    },
    {
      title: "left edge, out",
      xs: [1],
      path: (start) => [start, xy(start.x - 20, start.y)],
    },
    {
      title: "right edge, 2px in",
      xs: [99],
      path: (start) => [start, xy(start.x - 8, start.y), xy(start.x - 2, start.y)],
    },
    {
      title: "top edge, 2px in",
      xs: [50],
      ys: () => [near_top],
      path: (start) => [start, xy(start.x, start.y + 8), xy(start.x, start.y + 2)],
    },
    {
      title: "top edge, 7px in",
      xs: [50],
      ys: () => [near_top],
      path: (start) => [start, xy(start.x, start.y + 2), xy(start.x, start.y + 7)],
    },
    {
      title: "bottom edge, 2px in",
      xs: [50],
      ys: (t) => [near_bottom(t)],
      path: (start) => [start, xy(start.x, start.y - 8), xy(start.x, start.y - 2)],
    },
    {
      title: "corner, 3px in",
      xs: [1],
      ys: () => [near_top],
      path: (start) => [start, xy(start.x + 8, start.y + 8), xy(start.x + 3, start.y + 3)],
    },
  ]

  for (const y_axis_type of ["linear", "log"] as const) {
    it(`should support dragging points on a ${y_axis_type} axis`, async () => {
      await drag_points(y_axis_type, drag_cases, 3)
    })

    it(`should not jump when dragging points from the edge of the frame on a ${y_axis_type} axis`, async () => {
      await drag_points(y_axis_type, edge_cases, 4)
    })

    it(`should follow the pointer when dragging points past the frame boundary on a ${y_axis_type} axis`, async () => {
      await drag_points(y_axis_type, boundary_cases, 4)
    })
  }
})
