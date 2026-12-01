import {PlotView} from "./plot_canvas"
import type {PolarPlot} from "./polar_plot"
import {CartesianFrame} from "../canvas/cartesian_frame"
import type {CartesianFrameView} from "../canvas/cartesian_frame"
import {CoordinateTransform} from "../coordinates/coordinate_transform"
import type {PolarCoordinateTransform} from "../coordinates/polar_mapping"
import type {RendererView} from "../renderers/renderer"
import type {Range} from "../ranges/range"
import {trace_polar_frame} from "../renderers/polar"
import {connect_range_signals} from "./range_manager"
import {RangesUpdate} from "core/bokeh_events"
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
    return CartesianFrame.create({place: "center", x_range: this.model.radial_range, y_range: this.model.angular_range})
  }

  protected override _initialize_coordinates(): void {
    this._initial_state.polar_viewport = {x: 0, y: 0, scale: 1}
  }

  override connect_signals(): void {
    super.connect_signals()
    const {radial_range, angular_range} = this.model.properties
    this.on_change([radial_range, angular_range], () => {
      this._coordinate_transform = null
      this._frame.setv({x_range: this.model.radial_range, y_range: this.model.angular_range})
    })
    this.on_transitive_change(this.model.properties.coordinate_system, () => {
      this._coordinate_transform = null
      for (const renderer of this.computed_renderer_views) {
        renderer.invalidate_coordinates()
      }
      this.request_repaint()
    })

    connect_range_signals(this, this.frame, () => this.state.clear())
  }

  protected override _trace_frame(ctx: Context2d, frame_box: BBox): void {
    ctx.beginPath()
    ctx.rect_bbox(frame_box)
    ctx.clip()
    ctx.beginPath()
    trace_polar_frame(ctx, this.polar_transform)
  }
}
