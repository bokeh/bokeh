import {InspectTool, InspectToolView} from "./inspect_tool"
import * as resolve from "../../common/resolve"
import {MenuItem} from "../../ui/menus"
import type {MenuItemLike} from "../../ui/menus"
import {bounding_box, div, position} from "core/dom"
import {Anchor} from "core/enums"
import type * as p from "core/properties"
import type {MoveEvent} from "core/ui_events"
import type {XY} from "core/util/bbox"
import {is_equal} from "core/util/eq"
import {SVGRenderingContext2D} from "core/util/svg"
import type {CanvasLayer} from "core/util/canvas"
import {loupe, loupe_background} from "styles/canvas.css"
import * as icons from "styles/icons.css"

const {min} = Math
const frame_inset = 8 // CSS pixels between the frame and a fixed lens, allowing room for its rim and shadow

export class LoupeToolView extends InspectToolView {
  declare model: LoupeTool

  private _pointer: XY | null = null
  private readonly _background = div({class: loupe_background})
  private readonly _el = div({class: loupe}, this._background)
  private _lens?: CanvasLayer

  override connect_signals(): void {
    super.connect_signals()
    const {location, size, magnification} = this.model.properties
    this.on_change([location, size, magnification], () => this._redraw())
    this.connect(this.plot_view.primary_repainted, () => this._redraw(true))
  }

  override remove(): void {
    this._clear()
    super.remove()
  }

  override deactivate(): void {
    this._clear()
  }

  override _move_enter(ev: MoveEvent): void {
    this._move(ev)
  }

  override _move({sx, sy, native}: MoveEvent): void {
    if (this.model.active) {
      this._pointer = {x: native.clientX, y: native.clientY}
      this._draw(sx, sy)
    }
  }

  override _move_exit(): void {
    this._clear()
  }

  private _clear(): void {
    this._pointer = null
    if (this._lens != null) {
      this._el.remove()
      this._lens.el.remove()
      delete this._lens
    }
  }

  private _redraw(refresh = false): void {
    if (this._pointer != null) {
      // The canvas can move under a stationary pointer during layout.
      const {x, y} = bounding_box(this.plot_view.canvas_view.events_el).relativize(this._pointer)
      this._draw(x, y, refresh)
    }
  }

  private _draw(sx: number, sy: number, refresh = false): void {
    const {frame: {bbox}, canvas_view} = this.plot_view
    const {location, magnification} = this.model
    const size = min(this.model.size, bbox.width, bbox.height)
    if (size == 0 || !bbox.contains(sx, sy)) {
      this._clear()
      return
    }

    // Only move the lens. Its center always shows the original pointer position.
    const r = size/2
    const [cx, cy] = (() => {
      if (location == "auto") {
        return bbox.shrink_by(r).clip(sx, sy)
      }

      const {x, y} = resolve.anchor(location)
      const inset = bbox.shrink_by(min(r + frame_inset, bbox.width/2, bbox.height/2))
      return [inset.left + x*inset.width, inset.top + y*inset.height]
    })()
    position(this._el, {x: cx - r, y: cy - r, width: size, height: size})

    // Use the theme background for transparent pixels, leaving the area outside the frame shaded.
    const half = r/magnification
    position(this._background, bbox.translate(half - sx, half - sy).scale(magnification))

    const needs_paint = this._lens == null || refresh
    if (this._lens == null) {
      this._lens = canvas_view.create_layer()
      this._el.append(this._lens.el)
    }
    // Keep the lens above both overlay layers and below the event surface.
    if (this._el.parentNode == null) {
      canvas_view.events_el.before(this._el)
    }
    const lens = this._lens
    lens.resize(size, size)

    // SVG drawImage clones the whole plot. Move the viewport over one copy
    // until the plot repaints, even when the pointer moves across the frame.
    const {ctx} = lens
    const svg = ctx instanceof SVGRenderingContext2D ? ctx.get_svg() : null
    if (svg != null) {
      svg.setAttribute("viewBox", `${sx - half} ${sy - half} ${2*half} ${2*half}`)
      if (!needs_paint) {
        return
      }
    }

    const {primary} = canvas_view
    lens.prepare()
    // Undo the lens layer’s half-pixel shift before applying magnification.
    ctx.translate(-0.5, -0.5)
    if (svg == null) {
      ctx.scale(magnification, magnification)
      ctx.translate(half - sx, half - sy)
    }
    ctx.beginPath()
    ctx.rect_bbox(bbox)
    ctx.clip()
    // CanvasLayer.prepare() also shifted the source in its own CSS coordinates.
    ctx.translate(-0.5, -0.5)
    ctx.scale(1/primary.pixel_ratio, 1/primary.pixel_ratio)
    ctx.drawImage(primary.canvas, 0, 0)
    lens.finish()
  }
}

export namespace LoupeTool {
  export type Attrs = p.AttrsOf<Props>

  export type Props = InspectTool.Props & {
    location: p.Property<"auto" | Anchor>
    size: p.Property<number>
    magnification: p.Property<number>
  }
}

export interface LoupeTool extends LoupeTool.Attrs {}

export class LoupeTool extends InspectTool {
  declare properties: LoupeTool.Props
  declare __view_type__: LoupeToolView

  static {
    this.prototype.default_view = LoupeToolView

    this.define<LoupeTool.Props>(({Auto, Int, Num, Or, Positive}) => ({
      location: [ Or(Auto, Anchor), "auto" ],
      size: [ Positive(Int), 160 ],
      magnification: [ Positive(Num), 3 ],
    }))
  }

  override tool_name = "Loupe"
  override tool_icon = icons.tool_icon_loupe

  private _locations?: MenuItemLike[]

  private _location_item(location: "auto" | Anchor, label: string, icon: string): MenuItem {
    const anchor = resolve.normalized_anchor(location)
    return MenuItem.create({
      icon: `.${icon}`, label, tooltip: label,
      checked: () => is_equal(resolve.normalized_anchor(this.location), anchor),
      action: () => this.setv({location, active: true}),
    })
  }

  override get menu(): MenuItemLike[] {
    return this._locations ??= [
      this._location_item("auto", "Follow pointer", icons.tool_icon_loupe),
      null,
      this._location_item("top_left", "Top left", icons.tool_icon_loupe_top_left),
      this._location_item("top", "Top", icons.tool_icon_loupe_top),
      this._location_item("top_right", "Top right", icons.tool_icon_loupe_top_right),
      this._location_item("left", "Left", icons.tool_icon_loupe_left),
      this._location_item("center", "Center", icons.tool_icon_loupe_center),
      this._location_item("right", "Right", icons.tool_icon_loupe_right),
      this._location_item("bottom_left", "Bottom left", icons.tool_icon_loupe_bottom_left),
      this._location_item("bottom", "Bottom", icons.tool_icon_loupe_bottom),
      this._location_item("bottom_right", "Bottom right", icons.tool_icon_loupe_bottom_right),
    ]
  }
}
