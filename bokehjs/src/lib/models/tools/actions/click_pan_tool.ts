import type {PlotMapping} from "../../coordinates/plot_mapping"
import {require_separable_coordinates} from "../../coordinates/compatibility"
import type {XYPlotView} from "../../plots/xy_plot_canvas"
import {PlotActionTool, PlotActionToolView} from "./plot_action_tool"
import {update_ranges} from "../gestures/pan_tool"
import type {IconLike} from "../../common/kinds"
import {Num} from "core/kinds"
import {PanDirection} from "core/enums"
import type * as p from "core/properties"
import * as icons from "styles/icons.css"

export class ClickPanToolView extends PlotActionToolView<XYPlotView> {
  declare model: ClickPanTool

  doit(): void {
    const direction = (() => {
      switch (this.model.direction) {
        case "left":
        case "west":
          return {x: -1, y: 0}
        case "right":
        case "east":
          return {x: +1, y: 0}
        case "up":
        case "north":
          return {x: 0, y: -1}
        case "down":
        case "south":
          return {x: 0, y: +1}
      }
    })()

    const {frame} = this.plot_view
    const {factor} = this.model

    const x_offset = direction.x*factor*frame.bbox.width
    const y_offset = direction.y*factor*frame.bbox.height

    const bbox = frame.bbox.translate(x_offset, y_offset)

    const xrs = update_ranges(frame.x_scales, bbox.x0, bbox.x1, x_offset != 0)
    const yrs = update_ranges(frame.y_scales, bbox.y0, bbox.y1, y_offset != 0)
    this.plot_view.update_range({xrs, yrs}, {panning: true})
  }
}

export namespace ClickPanTool {
  export type Attrs = p.AttrsOf<Props>

  export type Props = PlotActionTool.Props & {
    direction: p.Property<PanDirection>
    factor: p.Property<number>
  }
}

export interface ClickPanTool extends ClickPanTool.Attrs {}

export class ClickPanTool extends PlotActionTool {
  declare properties: ClickPanTool.Props
  declare __view_type__: ClickPanToolView

  override coordinate_error(mapping: PlotMapping): string | null {
    return require_separable_coordinates(this, mapping)
  }

  static {
    this.prototype.default_view = ClickPanToolView

    this.define<ClickPanTool.Props>({
      direction: [ PanDirection ],
      factor: [ Num, 0.1 ],
    })

  }

  override tool_name = "Click Pan"

  override get tooltip(): string {
    switch (this.direction) {
      case "left":  return this.tr("Pan left")
      case "right": return this.tr("Pan right")
      case "up":    return this.tr("Pan up")
      case "down":  return this.tr("Pan down")
      case "west":  return this.tr("Pan west")
      case "east":  return this.tr("Pan east")
      case "north": return this.tr("Pan north")
      case "south": return this.tr("Pan south")
    }
  }

  override get computed_icon(): IconLike {
    const icon = super.computed_icon
    if (icon != null) {
      return icon
    } else {
      switch (this.direction) {
        case "left":
        case "west":
          return `.${icons.tool_icon_pan_left}`
        case "right":
        case "east":
          return `.${icons.tool_icon_pan_right}`
        case "up":
        case "north":
          return `.${icons.tool_icon_pan_up}`
        case "down":
        case "south":
          return `.${icons.tool_icon_pan_down}`
      }
    }
  }
}
