import {actions, xy} from "#framework/interactive"
import {display, fig} from "#framework/layouts"

import type {Figure} from "@bokehjs/api/plotting"
import {BoxSelectTool, CrosshairTool, LoupeTool} from "@bokehjs/models"

describe("LoupeTool", () => {
  async function setup(attrs: Partial<Figure.Attrs> = {}, location: LoupeTool["location"] = "auto") {
    const plot = fig([260, 220], {
      x_range: [0, 10], y_range: [0, 10], tools: [], ...attrs,
    })
    plot.add_tools(LoupeTool.create({size: 100, location}))
    plot.scatter([0, 0.4, 5, 5.4], [10, 9.6, 5, 4.6], {
      size: 6, color: ["red", "orange", "blue", "green"], line_color: null,
    })
    const {view} = await display(plot)
    return actions(view)
  }

  it("magnifies marks under the center ring", async () => {
    const ui = await setup()
    await ui.hover(xy(5, 5))
  })

  it("shades only the clipped part of a transparent frame at a corner", async () => {
    const ui = await setup({background_fill_color: null})
    await ui.hover(xy(0, 10))
  })

  it("shows the opposite corner in a fixed SVG lens", async () => {
    const ui = await setup({output_backend: "svg"}, "bottom_right")
    await ui.hover(xy(0, 10))
  })

  it("draws the lens over crosshairs", async () => {
    const ui = await setup({tools: [CrosshairTool.create()]})
    await ui.hover(xy(5, 5))
  })

  it("draws the lens over a selection box on WebGL plots", async () => {
    const select = BoxSelectTool.create({persistent: true})
    const ui = await setup({tools: [select], output_backend: "webgl"})
    await ui.pan(xy(2, 8), xy(5, 5), 4)
  })
})
