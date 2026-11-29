import {display, fig, row} from "#framework/layouts"
import {actions, xy} from "#framework/interactive"

import {Axis, Grid, LinearAxis} from "@bokehjs/models"

describe("Grid", () => {
  it("should support cross bounds", async () => {
    const p = fig([300, 300])
    p.scatter({x: [4, 5, 6], y: [1, 2, 3], size: 20})

    p.xaxis.fixed_location = 1.5
    p.xaxis.bounds = [4, 5]
    p.xgrid.cross_bounds = [1, 3]

    p.yaxis.fixed_location = 4.5
    p.yaxis.bounds = [1, 3]
    p.ygrid.cross_bounds = [4, 5]

    await display(p)
  })

  it("should support backgrounds and label boxes of axes with fixed_location", async () => {
    const p = fig([300, 300], {x_range: [-3, 3], y_range: [-3, 3]})
    p.scatter({x: [-2, 0, 2], y: [-2, 0, 2], size: 20})

    p.xaxis.fixed_location = -1
    p.xaxis.background_fill_color = "yellow"
    p.xaxis.background_fill_alpha = 0.5
    p.xaxis.major_label_background_fill_color = "white"
    p.xaxis.major_label_border_line_color = "gray"
    p.xaxis.major_label_padding = 2

    p.yaxis.fixed_location = 1
    p.yaxis.background_hatch_pattern = "/"
    p.yaxis.major_label_background_fill_color = "white"

    await display(p)
  })

  function hover_plot() {
    const p = fig([250, 250], {
      x_range: [0, 10],
      y_range: [0, 10],
      toolbar_location: null,
      title: null,
    })
    p.scatter({x: [2, 5, 8], y: [2, 5, 8], size: 10})
    const [yaxis] = p.left as [LinearAxis]
    p.add_layout(LinearAxis.create({ticker: yaxis.ticker, formatter: yaxis.formatter}), "right")

    const axes = [...p.below, ...p.left, ...p.right].filter((r) => r instanceof Axis)
    const grids = p.center.filter((r) => r instanceof Grid)

    for (const axis of axes) {
      axis.hover_major_label_text_color = "red"
      axis.hover_major_label_background_fill_color = "mistyrose"
      axis.hover_major_tick_line_color = "red"
      axis.hover_major_tick_line_width = 2
      axis.hover_axis_line_color = "blue"
      axis.hover_axis_line_width = 2
    }
    for (const grid of grids) {
      grid.hover_grid_line_color = "red"
      grid.hover_grid_line_width = 2
      grid.hover_band_fill_color = "lightblue"
      grid.hover_band_fill_alpha = 0.5
    }
    return p
  }

  it("should support hovering grid lines together with ticks and labels of all linked axes", async () => {
    const p = hover_plot()
    const {view} = await display(p)
    await actions(view).hover(xy(4, 6))
    await view.ready
  })

  it("should support hovering tick labels together with grid lines", async () => {
    const p0 = hover_plot()
    const p1 = hover_plot()
    const {view} = await display(row([p0, p1]))
    const view0 = view.owner.get_one(p0)
    const view1 = view.owner.get_one(p1)

    // a tick label of the left axis and of the bottom axis
    const left = view0.owner.get_one(p0.left[0] as LinearAxis)
    const below = view1.owner.get_one(p1.below[0] as LinearAxis)
    const xy0 = xy(left.bbox.right - 12, view0.frame.y_scale.compute(6))
    const xy1 = xy(view1.frame.x_scale.compute(4), below.bbox.top + 16)
    await actions(view0, {units: "screen"}).hover(xy0)
    await actions(view1, {units: "screen"}).hover(xy1)
    await view0.ready
    await view1.ready
  })

  it("should support hovering axis rules and grid bands", async () => {
    const p = hover_plot()
    const {view} = await display(p)
    await actions(view).hover(xy(3, 0))
    await view.ready
  })
})
