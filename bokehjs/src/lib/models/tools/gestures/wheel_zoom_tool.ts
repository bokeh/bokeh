import type {PlotMapping} from "../../coordinates/plot_mapping"
import type {PolarPlotView} from "../../plots/polar_plot_canvas"
import type {XYPlotView} from "../../plots/xy_plot_canvas"
import {GestureTool, GestureToolView} from "./gesture_tool"
import {Modifiers, satisfies_modifiers, print_modifiers} from "./common"
import {DataRenderer, DataRendererView} from "../../renderers/data_renderer"
import type {Scale} from "../../scales/scale"
import {CompositeScale} from "../../scales/composite_scale"
import {GroupBy} from "../../misc/group_by"
import {clamp} from "core/util/math"
import {scale_range} from "core/util/zoom"
import type * as p from "core/properties"
import type {PinchEvent, ScrollEvent} from "core/ui_events"
import {Dimensions} from "core/enums"
import {logger} from "core/logging"
import type {Geometry} from "core/geometry"
import {tool_icon_wheel_zoom} from "styles/icons.css"
import {Enum, List, Ref, Or, Auto} from "core/kinds"
import type {Infer} from "core/kinds"

const ZoomTogether = Enum("none", "cross", "all")
type ZoomTogether = Infer<typeof ZoomTogether>

const Renderers = Or(List(Ref(DataRenderer)), Auto)
type Renderers = Infer<typeof Renderers>

export class WheelZoomToolView extends GestureToolView<XYPlotView | PolarPlotView> {
  declare model: WheelZoomTool

  override _scroll(ev: ScrollEvent): boolean {
    const {modifiers} = this.model
    if (!satisfies_modifiers(modifiers, ev.modifiers)) {
      this.plot_view.notify_about(`use ${print_modifiers(modifiers)} + scroll to zoom`)
      return false
    }
    const {sx, sy, delta} = ev
    this.zoom(sx, sy, delta)
    return true
  }

  override _pinch(ev: PinchEvent): void {
    const {sx, sy, scale} = ev
    const delta = scale >= 1 ? (scale - 1)*20.0 : -20.0/scale
    this.zoom(sx, sy, delta)
  }

  zoom(sx: number, sy: number, delta: number): void {
    const axis_view = this.plot_view.axis_views.find((view) => view.bbox.contains(sx, sy))
    if (axis_view != null && !this.model.zoom_on_axis) {
      return
    }

    const {frame} = this.plot_view
    if (axis_view == null && !frame.bbox.contains(sx, sy)) {
      return
    }

    const polar = this.plot_view.polar_transform
    if (polar != null) {
      if (!polar.is_valid || polar.radius == 0) {
        return
      }
      const factor = clamp(this.model.speed*delta, -0.95, 0.95)
      const viewport = this.plot_view.polar_viewport
      const scale = clamp(viewport.scale/(1 - factor), 1e-3, 1e3)
      const ratio = scale/viewport.scale
      if (ratio == 1) {
        return
      }
      const [cx, cy] = polar.center
      const next = {x: viewport.x + (sx - cx)*(1 - ratio), y: viewport.y + (sy - cy)*(1 - ratio), scale}
      this.plot_view.state.push("wheel_zoom", {polar_viewport: next})
      this.plot_view.set_polar_viewport(next)
      this.model.document?.interactive_start(this.plot_view.model)
      return
    }

    const [x_frame_scales_, y_frame_scales_] = (() => {
      const x_frame = [...frame.x_scales.values()]
      const y_frame = [...frame.y_scales.values()]

      if (axis_view == null) {
        return [x_frame, y_frame]
      } else {
        const {zoom_together} = this.model
        if (zoom_together == "all") {
          if (axis_view.dimension == 0) {
            return [x_frame, []]
          } else {
            return [[], y_frame]
          }
        } else {
          const {x_scale, y_scale} = axis_view.coordinates

          switch (zoom_together) {
            case "cross": {
              return [[x_scale], [y_scale]]
            }
            case "none": {
              if (axis_view.dimension == 0) {
                return [[x_scale], []]
              } else {
                return [[], [y_scale]]
              }
            }
          }
        }
      }
    })()

    const data_renderers = (() => {
      const {renderers} = this.model
      const data_renderers = new Set(renderers != "auto" ? renderers : this.plot_view.model.data_renderers)

      if (!this.model.hit_test) {
        return data_renderers
      } else {
        const collected_renderers = new Set<DataRenderer>()
        const hit_renderers = new Set<DataRenderer>()

        for (const renderer of data_renderers) {
          if (renderer.coordinates == null) {
            collected_renderers.add(renderer)
            continue
          }

          const geometry: Geometry = (() => {
            switch (this.model.hit_test_mode) {
              case "point": return {type: "point", sx, sy}
              case "hline": return {type: "span",  sx, sy, direction: "v"}
              case "vline": return {type: "span",  sx, sy, direction: "h"}
            }
          })()

          const candidate = this.plot_view.renderer_views.get(renderer)
          const rv = candidate instanceof DataRendererView ? candidate : this.plot_view.views.get_one(renderer)
          const did_hit = rv.hit_test(geometry)
          if (did_hit != null && !did_hit.is_empty()) {
            hit_renderers.add(rv.model)
          }
        }

        if (hit_renderers.size != 0) {
          const {hit_test_behavior} = this.model
          if (hit_test_behavior == "only_hit") {
            for (const hit of hit_renderers) {
              collected_renderers.add(hit)
            }
          } else {
            for (const group of hit_test_behavior.query_groups(hit_renderers, data_renderers)) {
              for (const renderer of group) {
                if (renderer instanceof DataRenderer && data_renderers.has(renderer)) {
                  collected_renderers.add(renderer)
                }
              }
            }
          }
        }

        return [...collected_renderers]
      }
    })()

    const x_frame_scales = new Set(x_frame_scales_)
    const y_frame_scales = new Set(y_frame_scales_)

    const x_renderer_scales = new Set<Scale>()
    const y_renderer_scales = new Set<Scale>()

    for (const renderer of data_renderers) {
      if (renderer.coordinates == null) {
        continue
      }

      const candidate = this.plot_view.renderer_views.get(renderer)
      const rv = candidate instanceof DataRendererView ? candidate : this.plot_view.views.get_one(renderer)
      const {x_scale, y_scale} = rv.coordinates

      if (x_scale instanceof CompositeScale) {
        if (x_frame_scales.has(x_scale.target_scale)) {
          x_renderer_scales.add(x_scale)
        }
      }

      if (y_scale instanceof CompositeScale) {
        if (y_frame_scales.has(y_scale.target_scale)) {
          y_renderer_scales.add(y_scale)
        }
      }
    }

    const [x_all_scales, y_all_scales] = (() => {
      if (this.model.renderers == "auto") {
        return [
          new Set([...x_frame_scales, ...x_renderer_scales]),
          new Set([...y_frame_scales, ...y_renderer_scales]),
        ]
      } else {
        return [
          x_renderer_scales,
          y_renderer_scales,
        ]
      }
    })()

    const subcoord = {x: false, y: false}

    const traverse = (scale: Scale, dim: "x" | "y") => {
      const {level} = this.model
      for (let i = 0; i < level; i++) {
        if (scale instanceof CompositeScale) {
          subcoord[dim] = true
          scale = scale.source_scale
        } else {
          logger.warn(`can't reach sub-coordinate level ${level} for ${scale} in ${dim} dimension. Stopped at ${i}`)
          break
        }
      }

      if (scale instanceof CompositeScale) {
        return scale.target_scale
      } else {
        return scale
      }
    }

    const x_scales = new Set<Scale>()
    const y_scales = new Set<Scale>()

    for (const x_scale of x_all_scales) {
      x_scales.add(traverse(x_scale, "x"))
    }
    for (const y_scale of y_all_scales) {
      y_scales.add(traverse(y_scale, "y"))
    }

    const center = (() => {
      const x = subcoord.x ? null : sx
      const y = subcoord.y ? null : sy

      if (axis_view != null) {
        return axis_view.dimension == 0 ? {x, y: null} : {x: null, y}
      } else {
        return {x, y}
      }
    })()

    // restrict to axis configured in tool's dimensions property and if
    // zoom origin is inside of frame range/domain
    const dims = this.model.dimensions
    const x_axis = dims == "width" || dims == "both"
    const y_axis = dims == "height" || dims == "both"

    const {x_target, y_target} = frame

    // The interval scaling functions assume factor < 1 (otherwise range
    // start and end can get "flipped"), so clamp to [-0.95, 0.95] here
    const factor = clamp(this.model.speed*delta, -0.95, 0.95)

    const zoom_info = scale_range(x_scales, y_scales, x_target, y_target, factor, x_axis, y_axis, center)

    this.plot_view.state.push("wheel_zoom", {range: zoom_info})

    const {maintain_focus} = this.model
    this.plot_view.update_range(zoom_info, {scrolling: true, maintain_focus})

    this.model.document?.interactive_start(this.plot_view.model, () => this.plot_view.trigger_ranges_update_event())
  }
}

export namespace WheelZoomTool {
  export type Attrs = p.AttrsOf<Props>

  export type Props = GestureTool.Props & {
    dimensions: p.Property<Dimensions>
    renderers: p.Property<Renderers>
    level: p.Property<number>
    hit_test: p.Property<boolean>
    hit_test_mode: p.Property<"point" | "hline" | "vline">
    hit_test_behavior: p.Property<GroupBy | "only_hit">
    maintain_focus: p.Property<boolean>
    zoom_on_axis: p.Property<boolean>
    zoom_together: p.Property<ZoomTogether>
    speed: p.Property<number>
    modifiers: p.Property<Modifiers>
  }
}

export interface WheelZoomTool extends WheelZoomTool.Attrs {}

export class WheelZoomTool extends GestureTool {
  declare properties: WheelZoomTool.Props
  declare __view_type__: WheelZoomToolView

  override coordinate_error(mapping: PlotMapping): string | null {
    return !mapping.is_separable && this.dimensions != "both"
      ? `${mapping.type} requires pan and wheel zoom tools with dimensions='both'` : null
  }

  static {
    this.prototype.default_view = WheelZoomToolView

    this.define<WheelZoomTool.Props>(({Bool, Int, NonNegative, Num, Or, Ref}) => ({
      dimensions:     [ Dimensions, "both" ],
      renderers:      [ Renderers, "auto" ],
      level:          [ NonNegative(Int), 0 ],
      hit_test:          [ Bool, false ],
      hit_test_mode:     [ Enum("point", "hline", "vline"), "point" ],
      hit_test_behavior: [ Or(Ref(GroupBy), Enum("only_hit")), "only_hit" ],
      maintain_focus: [ Bool, true ],
      zoom_on_axis:   [ Bool, true ],
      zoom_together:  [ ZoomTogether, "all" ],
      speed:          [ Num, 1/600 ],
      modifiers:      [ Modifiers, {} ],
    }))

  }

  override tool_name = "Wheel Zoom"
  override tool_icon = tool_icon_wheel_zoom
  override event_type = "scroll" as const
  override default_order = 10

  override get tooltip(): string {
    return this._get_dim_tooltip(this.dimensions)
  }

  override supports_auto(): boolean {
    const {alt, ctrl, shift} = this.modifiers
    return alt != null || ctrl != null || shift != null
  }
}
