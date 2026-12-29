import {display, fig} from "#framework/layouts"

import {HTMLLabel} from "@bokehjs/models"

describe("HTMLLabel annotation", () => {

  it("should allow overriding properties with CSS stylesheets", async () => {
    const plot = fig([200, 200], {x_range: [0, 10], y_range: [0, 10]})

    const label = HTMLLabel.create({
      x: 1,
      y: 1,
      text: "Label",
      text_font_size: "3em",
      padding: 5,
      background_fill_color: "red",
      border_radius: 0,
      stylesheets: [`
      :host {
        padding: 20px;
        background-color: yellow;
        border-radius: 10px;
        border: 1px solid black;
      }
      `],
    })
    plot.add_layout(label)

    await display(plot)
  })

  it("should not crop level='overlay' at canvas coordinates", async () => {
    const plot = fig([400, 400], {x_range: [1, 5], y_range: [0, 16]})
    plot.line([1, 2, 3, 4, 5], [6, 7, 2, 4, 15], {legend_label: "Temp", line_width: 2})

    const label = HTMLLabel.create({
      x: 0,
      y: 200,
      text: "Sample Label",
      text_color: "black",
      level: "overlay",
      x_units: "canvas",
      y_units: "canvas",
    })
    plot.add_layout(label)

    await display(plot)
  })
})
