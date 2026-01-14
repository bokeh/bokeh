import {ZoomBaseTool, ZoomBaseToolView} from "./zoom_base_tool"
import {tool_icon_zoom_in} from "styles/icons.css"
import type * as p from "core/properties"
import type {InternalKeyBinding} from "core/keyboard"

export class ZoomInToolView extends ZoomBaseToolView {
  declare model: ZoomInTool

  get factor(): number {
    return this.model.factor
  }

  override key_bindings(): InternalKeyBinding[] {
    return [
      ...super.key_bindings(),
      {description: "Zoom In", keys: ["+"], command: "zoom_in", action: () => this.doit(), origin: this.model},
      {description: "Zoom In", keys: ["z", "i"], command: "zoom_in", action: () => this.doit(), origin: this.model},
    ]
  }
}

export namespace ZoomInTool {
  export type Attrs = p.AttrsOf<Props>
  export type Props = ZoomBaseTool.Props
}

export interface ZoomInTool extends ZoomInTool.Attrs {}

export class ZoomInTool extends ZoomBaseTool {
  declare properties: ZoomInTool.Props
  declare __view_type__: ZoomInToolView

  readonly maintain_focus: boolean = true

  static {
    this.prototype.default_view = ZoomInToolView
  }

  override tool_name = "Zoom In"
  override tool_icon = tool_icon_zoom_in
}
