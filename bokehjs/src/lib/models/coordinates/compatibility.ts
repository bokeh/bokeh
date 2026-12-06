import type {Glyph} from "../glyphs/glyph"
import {Scatter} from "../glyphs/scatter"
import {ClickPanTool} from "../tools/actions/click_pan_tool"
import {ZoomInTool} from "../tools/actions/zoom_in_tool"
import {ZoomOutTool} from "../tools/actions/zoom_out_tool"
import {EditTool} from "../tools/edit/edit_tool"
import {BoxZoomTool} from "../tools/gestures/box_zoom_tool"
import {PanTool} from "../tools/gestures/pan_tool"
import {RangeTool} from "../tools/gestures/range_tool"
import {WheelPanTool} from "../tools/gestures/wheel_pan_tool"
import {WheelZoomTool} from "../tools/gestures/wheel_zoom_tool"
import type {Tool} from "../tools/tool"

export function is_polar_glyph(glyph: Glyph): boolean {
  // The high-level PolarFigure API checks the prototype before constructing the glyph.
  return glyph instanceof Scatter || glyph == Scatter.prototype
}

export function polar_tool_error(tool: Tool): string | null {
  if (tool instanceof BoxZoomTool || tool instanceof ZoomInTool || tool instanceof ZoomOutTool || tool instanceof EditTool || tool instanceof RangeTool || tool instanceof WheelPanTool || tool instanceof ClickPanTool) {
    return `${tool.type} is not supported by PolarMapping`
  }
  if ((tool instanceof PanTool || tool instanceof WheelZoomTool) && tool.dimensions != "both") {
    return "PolarMapping requires pan and wheel zoom tools with dimensions='both'"
  }
  return null
}
