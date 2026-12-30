import {display, fig, row} from "#framework/layouts"
import type {OutputBackend} from "@bokehjs/core/enums"
import {ColumnDataSource, Label} from "@bokehjs/models"

describe("Rect glyph", () => {
  it("should support hatch patterns and line joins", async () => {
    const fill_color = "orange"
    const line_color = "blue"
    const line_width = [1, 3, 5, 7]
    const x = [0, 1, 2, 3]
    const width = 0.85
    const height = 0.7

    function make_plot(output_backend: OutputBackend) {
      const p = fig([300, 300], {output_backend, title: output_backend})

      p.rect({
        x, y: 3, width, height, angle: 0.0, line_join: "round", fill_color,
        hatch_pattern: [".", "o", "-", "|"], line_color, line_alpha: 1.0, line_width,
      })
      p.rect({
        x, y: 2, width, height, angle: 0.2, line_join: "miter", fill_color,
        hatch_pattern: ["+", '"', ":", "@"], line_color, line_alpha: 0.7, line_width,
      })
      p.rect({
        x, y: 1, width, height, angle: 0.4, line_join: "bevel", fill_color,
        hatch_pattern: ["/", "\\", "x", ","], line_color, line_alpha: 0.4, line_width,
      })
      p.rect({
        x, y: 0, width, height, angle: 0.6, line_join: "round", fill_color,
        hatch_pattern: ["`", "v", ">", "*"], line_color, line_alpha: 0, line_width,
      })

      return p
    }

    await display(row([make_plot("canvas"), make_plot("svg"), make_plot("webgl")]))
  })

  it("should not paint rects with zero width or zero height", async () => {
    function make_plot(output_backend: OutputBackend) {
      const p = fig([300, 250], {x_range: [0, 10], y_range: [0, 10], output_backend, title: output_backend})
      p.rect({
        x: [2, 6, 6.5], y: [6, 6, 1.8], width: [2, 0, 4], height: [4, 4, 0],
        fill_color: "#3b82f6", line_color: "#111827", line_width: 4,
      })
      // Labels are annotations, because text glyphs can't be drawn with WebGL.
      const labels: [number, number, string][] = [[2, 8.3, "normal"], [6, 8.3, "width = 0"], [6.5, 2.2, "height = 0"]]
      for (const [x, y, text] of labels) {
        p.add_layout(Label.create({x, y, text, text_align: "center", text_font_size: "11px"}))
      }
      return p
    }

    await display(row([make_plot("canvas"), make_plot("webgl"), make_plot("svg")]))
  })

  it("should support adding new data point to existing glyph", async () => {
    const p = fig([200, 200])
    const source = ColumnDataSource.create({data: {x: [1], y: [2]}})
    p.rect({x: {field: "x"}, y: {field: "y"}, width: 0.1, height: 0.1, source})
    const {view} = await display(p)

    source.data = {x: [1, 1.2], y: [1, 1.2]}
    await view.ready
  })
})
