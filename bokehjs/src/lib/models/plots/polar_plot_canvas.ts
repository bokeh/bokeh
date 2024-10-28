import {PlotView} from "./plot_canvas"
import type {PolarPlot} from "./polar_plot"
import {CartesianFrame} from "../canvas/cartesian_frame"
import type {CartesianFrameView} from "../canvas/cartesian_frame"
import {CoordinateTransform} from "../coordinates/coordinate_transform"
import type {PolarCoordinateTransform} from "../coordinates/polar_mapping"
import type {RendererView} from "../renderers/renderer"
import type {Range} from "../ranges/range"
import type {Scale} from "../scales/scale"
import {CategoricalScale} from "../scales/categorical_scale"
import {LinearScale} from "../scales/linear_scale"
import {FactorRange} from "../ranges/factor_range"
import {trace_polar_frame} from "../renderers/polar"
import {connect_range_signals} from "./range_manager"
import {RangesUpdate} from "core/bokeh_events"
import type {PanDirection} from "core/enums"
import type {BBox} from "core/util/bbox"
import type {Context2d} from "core/util/canvas"

export class PolarPlotView extends PlotView {
  declare model: PolarPlot
  declare protected _frame: CartesianFrame
  declare frame_view: CartesianFrameView

  private _coordinate_transform: PolarCoordinateTransform | null = null

  override get frame(): CartesianFrameView {
    return this.frame_view
  }

  override get coordinate_source_properties() {
    return [this._frame.properties.x_range, this._frame.properties.y_range]
  }

  override get source_scales(): Scale[] {
    return [...this.polar_transform.scales]
  }

  override get polar_transform(): PolarCoordinateTransform {
    this._coordinate_transform ??= this.model.coordinate_system.get_transform(this.model, this.frame, this.polar_viewport)
    return this._coordinate_transform
  }

  override get_coordinates(renderer?: RendererView): CoordinateTransform {
    if (renderer == null || renderer.uses_plot_coordinate_system) {
      return this.polar_transform
    }
    return new CoordinateTransform(this.frame.x_scale, this.frame.y_scale)
  }

  override reset_range(): void {
    this.pause()
    this.set_polar_viewport({x: 0, y: 0, scale: 1})
    this.model.radial_range.reset()
    this.model.angular_range.reset()
    this.unpause()
    this.trigger_ranges_update_event()
  }

  override ranges_update_event(): RangesUpdate {
    const {radial_range, angular_range} = this.model
    return new RangesUpdate(radial_range.start, radial_range.end, angular_range.start, angular_range.end)
  }

  override trigger_ranges_update_event(extra_ranges: Range[] = []): void {
    this._emit_linked_ranges_update([this.model.radial_range, this.model.angular_range, ...extra_ranges])
  }

  protected override _create_frame(): CartesianFrame {
    return CartesianFrame.create({
      place: "center", x_range: this.model.radial_range, y_range: this.model.angular_range,
      y_scale: this.model.angular_range instanceof FactorRange ? CategoricalScale.create() : LinearScale.create(),
    })
  }

  protected override _initialize_coordinates(): void {
    this._initial_state.polar_viewport = {x: 0, y: 0, scale: 1}
  }

  override connect_signals(): void {
    super.connect_signals()
    const {radial_range, angular_range} = this.model.properties
    this.on_change([radial_range, angular_range], () => {
      this._coordinate_transform = null
      const {angular_range} = this.model
      const categorical = angular_range instanceof FactorRange
      const current = this._frame.y_scale instanceof CategoricalScale
      this._frame.setv({
        x_range: this.model.radial_range, y_range: angular_range,
        ...(categorical == current ? {} : {y_scale: categorical ? CategoricalScale.create() : LinearScale.create()}),
      })
    })
    this.on_transitive_change(this.model.properties.coordinate_system, () => {
      this.request_repaint()
    })

    connect_range_signals(this, this.frame, () => this.state.clear())
  }

  protected override _paint_empty(ctx: Context2d, frame_box: BBox): void {
    // The rectangular frame also contains border outside the polar region.
    const {border_fill, border_hatch} = this.visuals
    if (border_fill.doit || border_hatch.doit) {
      ctx.save()
      this._trace_frame(ctx, frame_box)
      ctx.rect_bbox(frame_box)
      border_fill.apply(ctx, "evenodd")
      border_hatch.apply(ctx, "evenodd")
      ctx.restore()
    }
    super._paint_empty(ctx, frame_box)
  }

  protected override _trace_frame(ctx: Context2d, frame_box: BBox): void {
    ctx.beginPath()
    ctx.rect_bbox(frame_box)
    ctx.clip()
    ctx.beginPath()
    trace_polar_frame(ctx, this.polar_transform)
  }

  pan_by(direction: PanDirection, factor: number = 0.1): void {
    const polar = this.polar_transform
    if (!polar.is_valid || polar.radius == 0) {
      return
    }

    const {x, y} = (() => {
      switch (direction) {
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

    // panning moves the view, so the viewport moves in the opposite direction
    const {bbox} = this.frame
    const viewport = this.polar_viewport
    this.set_polar_viewport({
      ...viewport,
      x: viewport.x - x*factor*bbox.width,
      y: viewport.y - y*factor*bbox.height,
    })
    this.state.push("pan", {polar_viewport: {...this.polar_viewport}})
  }
}
