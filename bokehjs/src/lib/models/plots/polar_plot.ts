import {WheelZoomTool} from "../tools/gestures/wheel_zoom_tool"
import {PanTool} from "../tools/gestures/pan_tool"
import {ClickPanTool} from "../tools/actions/click_pan_tool"
import {WheelPanTool} from "../tools/gestures/wheel_pan_tool"
import {RangeTool} from "../tools/gestures/range_tool"
import {EditTool} from "../tools/edit/edit_tool"
import {ZoomOutTool} from "../tools/actions/zoom_out_tool"
import {ZoomInTool} from "../tools/actions/zoom_in_tool"
import {BoxZoomTool} from "../tools/gestures/box_zoom_tool"
import type {Glyph} from "../glyphs/glyph"
import type {Tool} from "../tools/tool"
import type {CoordinateMapping} from "../coordinates/coordinate_mapping"
import {is_polar_glyph} from "../coordinates/compatibility"
import {Plot} from "./plot"
import {PolarPlotView} from "./polar_plot_canvas"
import {PolarMapping} from "../coordinates/polar_mapping"
import {Range1d} from "../ranges/range1d"
import type * as p from "core/properties"

export namespace PolarPlot {
  export type Attrs = p.AttrsOf<Props>
  export type Props = Omit<Plot.Props, "coordinate_system"> & {
    coordinate_system: p.Property<PolarMapping>
    radial_range: p.Property<Range1d>
    angular_range: p.Property<Range1d>
  }
}

export interface PolarPlot extends PolarPlot.Attrs {}

export class PolarPlot extends Plot {
  declare properties: PolarPlot.Props
  declare __view_type__: PolarPlotView
  declare coordinate_system: PolarMapping

  override coordinates_error(coordinates: CoordinateMapping | null): string | null {
    return coordinates != null ? "Subplots and renderer-level coordinate systems require a Cartesian parent plot" : null
  }

  override glyph_error(glyph: Glyph, coordinates: CoordinateMapping | null = null): string | null {
    return this.coordinates_error(coordinates) ?? (is_polar_glyph(glyph) ? null : `${glyph.type} is not supported by PolarMapping`)
  }

  override tool_error(tool: Tool): string | null {
    if (tool instanceof BoxZoomTool || tool instanceof ZoomInTool || tool instanceof ZoomOutTool || tool instanceof EditTool || tool instanceof RangeTool || tool instanceof WheelPanTool || tool instanceof ClickPanTool) {
      return `${tool.type} is not supported by PolarMapping`
    }
    if ((tool instanceof PanTool || tool instanceof WheelZoomTool) && tool.dimensions != "both") {
      return "PolarMapping requires pan and wheel zoom tools with dimensions='both'"
    }
    return null
  }

  static {
    this.prototype.default_view = PolarPlotView
    this.define<PolarPlot.Props>(({Ref}) => ({
      coordinate_system: [ Ref(PolarMapping), () => PolarMapping.create(), {once: true} ],
      radial_range: [ Ref(Range1d), () => Range1d.create({start: 0, end: 1}) ],
      angular_range: [ Ref(Range1d), () => Range1d.create({start: 0, end: 360}) ],
    }))
  }
}
