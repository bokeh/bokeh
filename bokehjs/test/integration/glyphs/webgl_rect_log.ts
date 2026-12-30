import {display, fig, row} from "#framework/layouts"
import type {OutputBackend} from "@bokehjs/core/enums"

describe("Rect glyph on log axes", () => {
  it("should render rects within their data bounds", async () => {
    function make_plot(output_backend: OutputBackend) {
      const p = fig([300, 240], {
        output_backend,
        x_axis_type: "log",
        y_axis_type: "log",
        x_range: [0.5, 10],
        y_range: [0.5, 10],
      })
      p.rect({
        x: [2.2, 4.8],
        y: [3.0, 4.2],
        width: [1.6, 1.4],
        height: [2.0, 1.8],
        fill_color: "#1f77b4",
        fill_alpha: 0.8,
        line_color: "#d62728",
        line_width: 2,
      })
      return p
    }

    await display(row([make_plot("canvas"), make_plot("webgl")]))
  })
})

