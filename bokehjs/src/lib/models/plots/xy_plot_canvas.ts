import {PlotView} from "./plot_canvas"
import type {XYPlot} from "./xy_plot"
import {CartesianFrame} from "../canvas/cartesian_frame"
import type {CartesianFrameView} from "../canvas/cartesian_frame"
import type {CoordinateTransform} from "../coordinates/coordinate_transform"
import type {RendererView} from "../renderers/renderer"
import {DataRange1d} from "../ranges/data_range1d"
import type {Range} from "../ranges/range"
import {RangeManager, connect_range_signals} from "./range_manager"
import {RangesUpdate} from "core/bokeh_events"
import {CompositeScale} from "../scales/composite_scale"
import type {Scale} from "../scales/scale"
import type {PanDirection} from "core/enums"
import {update_ranges} from "../tools/gestures/pan_tool"

export class XYPlotView extends PlotView {
  declare model: XYPlot

  override get_coordinates(renderer?: RendererView): CoordinateTransform {
    const {coordinates = null, x_range_name = "default", y_range_name = "default"} = renderer?.model ?? {}
    return coordinates != null ? coordinates.get_transform(this.frame)
      : this.model.coordinate_system.get_transform(this.frame, x_range_name, y_range_name)
  }

  override get coordinate_source_properties() {
    const {x_range, y_range, extra_x_ranges, extra_y_ranges} = this._frame.properties
    return [x_range, y_range, extra_x_ranges, extra_y_ranges]
  }

  override get source_scales(): Scale[] {
    const scales: Scale[] = [...this.frame.scales]

    for (const renderer of this.model.data_renderers) {
      if (renderer.coordinates == null) {
        continue
      }
      const rv = this.views.find_one(renderer)
      if (rv == null) {
        continue
      }
      for (const scale of rv.coordinates.scales) {
        scales.push(scale instanceof CompositeScale ? scale.source_scale : scale)
      }
    }

    return scales
  }

  declare protected _frame: CartesianFrame

  declare frame_view: CartesianFrameView

  override get frame(): CartesianFrameView {
    return this.frame_view
  }

  protected _range_manager: RangeManager

  override set invalidate_dataranges(value: boolean) {
    this._range_manager.invalidate_dataranges = value
  }

  override reset_range(): void {
    this.pause()
    this._range_manager.reset()
    this.unpause()
    this.trigger_ranges_update_event()
  }

  override ranges_update_event(): RangesUpdate {
    const {x_range, y_range} = this.model
    return new RangesUpdate(x_range.start, x_range.end, y_range.start, y_range.end)
  }

  override trigger_ranges_update_event(extra_ranges: Range[] = []): void {
    /**
     * Emits `RangesUpdate` event on all plots linked by all
     * ranges managed by this plot's range manager and linked
     * by additional context dependent ranges (`extra_ranges`).
     */
    const {x_ranges, y_ranges} = this._range_manager.ranges()
    this._emit_linked_ranges_update([...x_ranges, ...y_ranges, ...extra_ranges])
  }

  protected override _create_frame(): CartesianFrame {
    return CartesianFrame.create({
      place: "center",
      x_scale: this.model.x_scale,
      y_scale: this.model.y_scale,
      x_range: this.model.x_range,
      y_range: this.model.y_range,
      extra_x_ranges: this.model.extra_x_ranges,
      extra_y_ranges: this.model.extra_y_ranges,
      extra_x_scales: this.model.extra_x_scales,
      extra_y_scales: this.model.extra_y_scales,
      aspect_scale: this.model.aspect_scale,
      match_aspect: this.model.match_aspect,
    })
  }

  protected override _initialize_coordinates(): void {
    this._range_manager = new RangeManager(this)
  }

  override connect_signals(): void {
    super.connect_signals()
    const {
      x_range, y_range,
      x_scale, y_scale,
      extra_x_ranges, extra_y_ranges,
      extra_x_scales, extra_y_scales,
      aspect_scale, match_aspect,
    } = this.model.properties

    this.on_change([
      x_range, y_range,
      x_scale, y_scale,
      extra_x_ranges, extra_y_ranges,
      extra_x_scales, extra_y_scales,
      aspect_scale, match_aspect,
    ], () => {
      const {
        x_range, y_range,
        x_scale, y_scale,
        extra_x_ranges, extra_y_ranges,
        extra_x_scales, extra_y_scales,
        aspect_scale, match_aspect,
      } = this.model

      this._frame.setv({
        x_range, y_range,
        x_scale, y_scale,
        extra_x_ranges, extra_y_ranges,
        extra_x_scales, extra_y_scales,
        aspect_scale, match_aspect,
      })
    })

    connect_range_signals(this, this.frame, () => {
      const {ranges} = this.frame
      // Autoranged sources must settle before their initial snapshot is captured.
      this._initial_state.range = [...ranges].some((range) => range instanceof DataRange1d)
        ? undefined : this._range_manager.compute_initial(false) ?? undefined
      this.state.clear()
    })
  }

  protected override _after_coordinate_layout(): void {
    if (this.model.match_aspect) {
      this.pause()
      this._range_manager.update_dataranges()
      this.unpause(true)
    }
  }

  protected override _update_coordinate_ranges(): boolean {
    if (this._range_manager.invalidate_dataranges || this.model.window_axis != "none") {
      this._range_manager.update_dataranges()
      return true
    }
    return false
  }

  protected override _capture_initial_ranges(): void {
    this._initial_state.range ??= this._range_manager.compute_initial() ?? undefined
  }

  pan_by(direction: PanDirection, factor: number = 0.1): void {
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

    const {frame} = this

    const sdx = x*factor*frame.bbox.width
    const sdy = y*factor*frame.bbox.height

    const bbox = frame.bbox.translate(sdx, sdy)

    const xrs = update_ranges(frame.x_scales, bbox.x0, bbox.x1, sdx != 0)
    const yrs = update_ranges(frame.y_scales, bbox.y0, bbox.y1, sdy != 0)

    this.update_range({xrs, yrs, sdx, sdy}, {panning: true})
    this.state.push("pan", {range: {xrs, yrs}})
    this.trigger_ranges_update_event()
  }
}
