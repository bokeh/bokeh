import {GuideRendererView} from "./guide_renderer"
import {PolarCoordinateTransform} from "../coordinates/polar_mapping"
import type {Context2d} from "core/util/canvas"

/** Shared lifecycle for guides painted in the polar frame. */
export abstract class PolarGuideView extends GuideRendererView {
  override get has_hover(): boolean {
    return false
  }

  protected override _update_hover(_sx: number, _sy: number): void {}
  protected override _clear_hover(): void {}

  override get needs_clip(): boolean {
    return true
  }

  override get uses_plot_coordinate_system(): boolean {
    return true
  }

  protected override get requires_polar_coordinates(): boolean {
    return true
  }

  override connect_signals(): void {
    super.connect_signals()
    this.connect(this.model.change, () => this.request_paint())
  }

  protected _paint(ctx: Context2d): void {
    const transform = this.coordinates
    if (transform instanceof PolarCoordinateTransform && transform.validate()) {
      this._paint_polar(ctx, transform)
    }
  }

  protected abstract _paint_polar(ctx: Context2d, transform: PolarCoordinateTransform): void
}
