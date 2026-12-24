import type {PlotMapping} from "../../coordinates/plot_mapping"
import type {PolarPlotView} from "../../plots/polar_plot_canvas"
import type {XYPlotView} from "../../plots/xy_plot_canvas"
import type {PolarViewport} from "../../coordinates/polar_mapping"
import {GestureTool, GestureToolView} from "./gesture_tool"
import type {RangeInfo, RangeState} from "../../plots/range_manager"
import {MenuItem} from "../../ui/menus"
import type {MenuItemLike} from "../../ui/menus"
import type {IconLike} from "../../common/kinds"
import {is_equal} from "core/util/eq"
import type {InternalKeyBinding} from "core/keyboard"
import type {Command} from "core/commands"
import type * as p from "core/properties"
import type {PanEvent} from "core/ui_events"
import {assert} from "core/util/assert"
import {Dimensions} from "core/enums"
import {PanDirection} from "core/enums"
import type {SXY} from "core/util/bbox"
import type {Interval} from "core/types"
import type {Range} from "models/ranges/range"
import type {Scale} from "models/scales/scale"
import {CategoricalScale, LinearScale} from "models/scales"
import * as icons from "styles/icons.css"

const {abs, max, min, sign} = Math

function affine_pan_interval(range: Range, start: number, end: number): Interval {
  const {min_interval, max_interval} = range
  const min_width = min_interval != null && min_interval > 0 ? min_interval : 0
  const max_width = max_interval != null && max_interval > 0 ? max_interval : Infinity
  const proposed = abs(end - start)
  const width = range.span
  if ((min_width <= proposed && proposed <= max_width) || !isFinite(proposed) || !isFinite(width)) {
    return {start, end}
  }

  const nominal = max(min_width, min(max_width, width))
  const tolerance = Number.EPSILON*max(abs(range.start), abs(range.end), width)
  if (abs(nominal - width) > tolerance || min_width > max_width) {
    return {start, end}
  }

  // Reconstruct the smaller endpoint from the signed data span. A range
  // crossing zero can recover its width exactly this way.
  const first = abs(start) >= abs(end)
  const anchor = first ? start : end
  const span = sign(first ? range.end - range.start : range.start - range.end)*nominal
  let other = anchor + span
  if (!isFinite(other)) {
    return {start, end}
  }
  const rounded = abs(other - anchor)
  if (rounded < min_width || rounded > max_width) {
    // The limit can lie between two representable widths at this coordinate.
    const direction = (rounded < min_width ? +1 : -1)*sign(span)
    const step = direction*max(Number.MIN_VALUE, (Number.EPSILON/2)*abs(other))
    const next = other + step
    const adjusted = next != other ? next : other + 2*step
    const adjusted_width = abs(adjusted - anchor)
    if (!isFinite(adjusted) || adjusted_width < min_width || adjusted_width > max_width) {
      return {start, end}
    }
    other = adjusted
  }
  return first ? {start: anchor, end: other} : {start: other, end: anchor}
}

export function update_ranges(scales: Map<string, Scale>, p0: number, p1: number, panning: boolean = false): RangeState {
  const r: RangeState = new Map()
  for (const scale of scales.values()) {
    const range = scale.source_range
    const [start, end] = scale.r_invert(p0, p1)
    if (panning && (scale.constructor == LinearScale || scale.constructor == CategoricalScale)) {
      r.set(range, affine_pan_interval(range, start, end))
    } else {
      r.set(range, {start, end})
    }
  }
  return r
}

export class PanToolView extends GestureToolView<XYPlotView | PolarPlotView> {
  declare model: PanTool

  protected pan_info?: RangeInfo

  protected state: {last_dx: number, last_dy: number, dims: Dimensions, initial_viewport?: PolarViewport} | null = null

  override initialize(): void {
    super.initialize()
    this.model.views.add(this)
  }

  override remove(): void {
    this.model.views.delete(this)
    super.remove()
  }

  override cursor(sx: number, sy: number): string | null {
    if (this.state != null) {
      const {dims} = this.state
      switch (dims == "both" ? this.model.dimensions : dims) {
        case "both":   return "move"
        case "width":  return "ew-resize"
        case "height": return "ns-resize"
      }
    }
    return super.cursor(sx, sy)
  }

  protected _interactive_dims({sx, sy}: SXY): Dimensions | null {
    const polar = this.plot_view.polar_transform
    if (polar != null) {
      return this.plot_view.frame.bbox.contains(sx, sy) ? "both" : null
    }
    const {dimensions} = this.model
    const {plot_view} = this
    const axis_view = plot_view.axis_views.find((view) => view.bbox.contains(sx, sy))
    if (axis_view != null) {
      switch (axis_view.dimension) {
        case 0: {
          if (dimensions == "width" || dimensions == "both") {
            return "width"
          }
          break
        }
        case 1: {
          if (dimensions == "height" || dimensions == "both") {
            return "height"
          }
          break
        }
      }
    } else if (plot_view.frame.bbox.contains(sx, sy)) {
      return "both"
    }

    return null
  }

  override _pan_start(ev: PanEvent): void {
    assert(this.state == null)

    const {sx, sy} = ev
    const dims = this._interactive_dims({sx, sy})
    if (dims != null) {
      this.pan_info = undefined
      this.state = {
        last_dx: 0, last_dy: 0, dims,
        initial_viewport: this.plot_view.polar_transform != null ? {...this.plot_view.polar_viewport} : undefined,
      }
      this.model.document?.interactive_start(this.plot_view.model)
    }
  }

  override _pan(ev: PanEvent): void {
    if (this.state != null) {
      this._update(ev.dx, ev.dy)
      this.model.document?.interactive_start(this.plot_view.model)
    }
  }

  override _pan_end(_e: PanEvent): void {
    if (this.state != null) {
      const {initial_viewport} = this.state
      this.state = null

      if (this.plot_view.polar_transform != null) {
        if (initial_viewport != null && !is_equal(initial_viewport, this.plot_view.polar_viewport)) {
          this.plot_view.state.push("pan", {polar_viewport: {...this.plot_view.polar_viewport}})
        }
        return
      }

      if (this.pan_info != null) {
        this.plot_view.state.push("pan", {range: this.pan_info})
      }

      this.plot_view.trigger_ranges_update_event()
    }
  }

  _update(dx: number, dy: number): void {
    const {state} = this
    assert(state != null)

    const frame = this.plot_view.frame

    const new_dx = dx - state.last_dx
    const new_dy = dy - state.last_dy

    const polar = this.plot_view.polar_transform
    if (polar != null) {
      if (!polar.is_valid || polar.radius == 0) {
        return
      }
      const viewport = this.plot_view.polar_viewport
      this.plot_view.set_polar_viewport({...viewport, x: viewport.x + new_dx, y: viewport.y + new_dy})
      state.last_dx = dx
      state.last_dy = dy
      return
    }

    const hr = frame.bbox.h_range
    const sx_low  = hr.start - new_dx
    const sx_high = hr.end - new_dx

    const vr = frame.bbox.v_range
    const sy_low  = vr.start - new_dy
    const sy_high = vr.end - new_dy

    const dims = this.model.dimensions
    const {x_scales, y_scales} = frame

    const x_axis_only = state.dims == "width"
    const y_axis_only = state.dims == "height"

    // Here we are a bit careful to only update the range info for dimensions that
    // are "in play". This is to avoid superfluous noise updates to dataranges that
    // would cause windowed auto-ranging to turn off.

    let sdx: number
    let xrs: RangeState
    if ((dims == "width" || dims == "both") && !y_axis_only) {
      sdx = -new_dx
      xrs = update_ranges(x_scales, sx_low, sx_high, sdx != 0)
    } else {
      sdx = 0
      xrs = new Map()
    }

    let sdy: number
    let yrs: RangeState
    if ((dims == "height" || dims == "both") && !x_axis_only) {
      sdy = -new_dy
      yrs = update_ranges(y_scales, sy_low, sy_high, sdy != 0)
    } else {
      sdy = 0
      yrs = new Map()
    }

    state.last_dx = dx
    state.last_dy = dy

    this.pan_info = {xrs, yrs, sdx, sdy}
    this.plot_view.update_range(this.pan_info, {panning: true})
  }

  protected _pan_by(direction: PanDirection) {
    const {dimensions} = this.model
    const do_pan = (() => {
      switch (direction) {
        case "west":
        case "east":
        case "left":
        case "right":
          return dimensions == "width" || dimensions == "both"
        case "north":
        case "south":
        case "up":
        case "down": {
          return dimensions == "height" || dimensions == "both"
        }
      }
    })()

    if (do_pan) {
      this.plot_view.pan_by(direction)
    }
  }

  override commands(): Command[] {
    return [
      ...super.commands(),
      {
        name: "pan",
        description: "Pan the plot in the given direction",
        args: [{name: "direction", type: PanDirection, description: "Direction to pan in"}],
        execute: (args) => this._pan_by(args.direction as PanDirection),
        origin: this.model,
      },
    ]
  }

  override key_bindings(): InternalKeyBinding[] {
    return [
      ...super.key_bindings(),

      {description: "Pan left",  keys: ["ArrowLeft"],  command: "pan", args: {direction: "left"},  origin: this.model},
      {description: "Pan right", keys: ["ArrowRight"], command: "pan", args: {direction: "right"}, origin: this.model},
      {description: "Pan up",    keys: ["ArrowUp"],    command: "pan", args: {direction: "up"},    origin: this.model},
      {description: "Pan down",  keys: ["ArrowDown"],  command: "pan", args: {direction: "down"},  origin: this.model},

      {description: "Pan left",  keys: ["p", "l"], command: "pan", args: {direction: "left"},  origin: this.model},
      {description: "Pan right", keys: ["p", "r"], command: "pan", args: {direction: "right"}, origin: this.model},
      {description: "Pan up",    keys: ["p", "u"], command: "pan", args: {direction: "up"},    origin: this.model},
      {description: "Pan down",  keys: ["p", "d"], command: "pan", args: {direction: "down"},  origin: this.model},
    ]
  }
}

export namespace PanTool {
  export type Attrs = p.AttrsOf<Props>

  export type Props = GestureTool.Props & {
    dimensions: p.Property<Dimensions>
  }
}

export interface PanTool extends PanTool.Attrs {}

export class PanTool extends GestureTool {
  declare properties: PanTool.Props
  declare __view_type__: PanToolView

  override coordinate_error(mapping: PlotMapping): string | null {
    return !mapping.is_separable && this.dimensions != "both"
      ? `${mapping.type} requires pan and wheel zoom tools with dimensions='both'` : null
  }

  static {
    this.prototype.default_view = PanToolView

    this.define<PanTool.Props>({
      dimensions: [ Dimensions, "both" ],
    })

  }

  override tool_name = "Pan"
  override event_type = "pan" as "pan"
  override default_order = 10

  override get tooltip(): string {
    return this._get_dim_tooltip(this.dimensions)
  }

  override get computed_icon(): IconLike {
    const icon = super.computed_icon
    if (icon != null) {
      return icon
    } else {
      switch (this.dimensions) {
        case "both":   return `.${icons.tool_icon_pan}`
        case "width":  return `.${icons.tool_icon_x_pan}`
        case "height": return `.${icons.tool_icon_y_pan}`
      }
    }
  }

  // A shared tool must respect the coordinate systems of all its views.
  readonly views = new Set<PanToolView>()

  override get menu(): MenuItemLike[] {
    const has_polar_view = () => [...this.views].some((view) => view.plot_view.polar_transform != null)
    return [
      MenuItem.create({
        icon: `.${icons.tool_icon_pan}`,
        label: "XY mode",
        tooltip: "Pan in both dimensions",
        checked: () => this.dimensions == "both",
        action: () => {
          this.dimensions = "both"
          this.active = true
        },
      }),
      MenuItem.create({
        icon: `.${icons.tool_icon_x_pan}`,
        label: "X-only",
        disabled: has_polar_view,
        tooltip: "Pan in x-dimension",
        checked: () => this.dimensions == "width",
        action: () => {
          this.dimensions = "width"
          this.active = true
        },
      }),
      MenuItem.create({
        icon: `.${icons.tool_icon_y_pan}`,
        label: "Y-only",
        disabled: has_polar_view,
        tooltip: "Pan in y-dimension",
        checked: () => this.dimensions == "height",
        action: () => {
          this.dimensions = "height"
          this.active = true
        },
      }),
    ]
  }

  override readonly toggle_key = "p"
}
