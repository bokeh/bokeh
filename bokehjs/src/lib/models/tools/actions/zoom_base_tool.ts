import type {PlotMapping} from "../../coordinates/plot_mapping"
import {require_separable_coordinates} from "../../coordinates/compatibility"
import type {XYPlotView} from "../../plots/xy_plot_canvas"
import {PlotActionTool, PlotActionToolView} from "./plot_action_tool"
import {DataRenderer} from "../../renderers/data_renderer"
import type {Scale} from "../../scales/scale"
import {CompositeScale} from "../../scales/composite_scale"
import {Dimensions} from "core/enums"
import {scale_range} from "core/util/zoom"
import type * as p from "core/properties"
import {logger} from "core/logging"

export abstract class ZoomBaseToolView extends PlotActionToolView<XYPlotView> {
  declare model: ZoomBaseTool

  abstract get factor(): number

  doit(): void {
    // restrict to axis configured in tool's dimensions property
    const {dimensions} = this.model
    const x_axis = dimensions == "width"  || dimensions == "both"
    const y_axis = dimensions == "height" || dimensions == "both"

    const {frame} = this.plot_view
    const {x_target, y_target} = frame

    const x_frame_scales = new Map(frame.x_scales)
    const y_frame_scales = new Map(frame.y_scales)

    const {renderers, level} = this.model
    const auto = renderers == "auto"
    const data_renderers = auto ? this.plot_view.model.data_renderers : renderers

    if (!auto || (level > 0 && data_renderers.some((r) => r.coordinates != null))) {
      const x_range_names = new Set<string>()
      const y_range_names = new Set<string>()

      for (const renderer of data_renderers) {
        if (renderer.coordinates == null) {
          x_range_names.add(renderer.x_range_name)
          y_range_names.add(renderer.y_range_name)
        }
      }

      // In auto mode only exclude the enclosing scales, and only if no renderer uses them directly.
      for (const [name, scale] of x_frame_scales) {
        if ((!auto || scale == frame.x_scale) && !x_range_names.has(name)) {
          x_frame_scales.delete(name)
        }
      }
      for (const [name, scale] of y_frame_scales) {
        if ((!auto || scale == frame.y_scale) && !y_range_names.has(name)) {
          y_frame_scales.delete(name)
        }
      }
    }

    const x_scales = [...x_frame_scales.values()]
    const y_scales = [...y_frame_scales.values()]

    for (const renderer of data_renderers) {
      if (renderer.coordinates == null) {
        continue
      }

      const rv = this.plot_view.views.get_one(renderer)

      const process = (scale: Scale, dim: "x" | "y") => {
        for (let i = 0; i < level; i++) {
          if (scale instanceof CompositeScale) {
            scale = scale.source_scale
          } else {
            logger.warn(`can't reach sub-coordinate level ${level} for ${scale} in ${dim} dimension; stopped at ${i}`)
            break
          }
        }

        if (scale instanceof CompositeScale) {
          return scale.target_scale
        } else {
          return scale
        }
      }

      const {x_scale, y_scale} = rv.coordinates
      x_scales.push(process(x_scale, "x"))
      y_scales.push(process(y_scale, "y"))
    }

    const zoom_info = scale_range(x_scales, y_scales, x_target, y_target, this.factor, x_axis, y_axis)

    this.plot_view.state.push("zoom_out", {range: zoom_info})
    this.plot_view.update_range(zoom_info, {scrolling: true, maintain_focus: this.model.maintain_focus})

    this.model.document?.interactive_start(this.plot_view.model)

    this.plot_view.trigger_ranges_update_event()
  }
}

export namespace ZoomBaseTool {
  export type Attrs = p.AttrsOf<Props>

  export type Props = PlotActionTool.Props & {
    factor: p.Property<number>
    dimensions: p.Property<Dimensions>
    renderers: p.Property<DataRenderer[] | "auto">
    level: p.Property<number>
  }
}

export interface ZoomBaseTool extends ZoomBaseTool.Attrs {}

export abstract class ZoomBaseTool extends PlotActionTool {
  declare properties: ZoomBaseTool.Props
  declare __view_type__: ZoomBaseToolView

  override coordinate_error(mapping: PlotMapping): string | null {
    return require_separable_coordinates(this, mapping)
  }

  static {
    this.define<ZoomBaseTool.Props>(({Auto, Int, List, NonNegative, Or, Percent, Ref}) => ({
      factor:     [ Percent,    0.1    ],
      dimensions: [ Dimensions, "both" ],
      renderers:  [ Or(List(Ref(DataRenderer)), Auto), "auto" ],
      level:      [ NonNegative(Int), 0 ],
    }))
  }

  override get tooltip(): string {
    return this._get_dim_tooltip(this.dimensions)
  }

  abstract maintain_focus: boolean
}
