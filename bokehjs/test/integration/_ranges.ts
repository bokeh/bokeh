import type {Figure} from "@bokehjs/api/figure"
import type {GlyphRenderer} from "@bokehjs/models/renderers/glyph_renderer"
import {Range1d} from "@bokehjs/models/ranges/range1d"
import {LinearAxis} from "@bokehjs/models/axes/linear_axis"
import {display, fig} from "#framework/layouts"
import {actions, xy} from "#framework/interactive"

export async function check_secondary_range_masking(fn: (p: Figure) => GlyphRenderer) {
  const p = fig([300, 150])

  p.x_range = Range1d.create({start: 0, end: 1000})
  p.y_range = Range1d.create({start: -1000, end: 1000})

  // Set the second Y axis range to be offset from the primary Y axis range
  p.extra_y_ranges = {y_range2: Range1d.create({start: 250, end: -750})}

  p.add_layout(LinearAxis.create({y_range_name: "y_range2"}), "left")

  const gr = fn(p)
  gr.y_range_name = "y_range2"

  const {view} = await display(p)

  const [sx0, sx1] = view.frame.x_scale.r_compute(500, 500)
  const [sy0, sy1] = view.frame.y_scale.r_compute(-500, 550)

  await actions(view, {units: "screen"}).pan(xy(sx0, sy0), xy(sx1, sy1))
}
