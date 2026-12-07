import type {PlotMapping} from "./plot_mapping"
import {Model} from "../../model"
import {Range} from "../ranges/range"
import {BBox} from "core/util/bbox"
import {Signal0} from "core/signaling"
import type {CoordinateTransform} from "./coordinate_transform"
import type {CoordinateFrame} from "./coordinate_mapping"
import type * as p from "core/properties"

export namespace CoordinateContext {
  export type Attrs = p.AttrsOf<Props>
  export type Props = Model.Props & {
    x_target: p.Property<Range>
    y_target: p.Property<Range>
  }
}

export interface CoordinateContext extends CoordinateContext.Attrs {}

/** A lightweight source owner embedded in a Cartesian parent rectangle. */
export abstract class CoordinateContext extends Model {
  declare properties: CoordinateContext.Props

  readonly x_target_change = new Signal0(this, "x_target_change")
  readonly y_target_change = new Signal0(this, "y_target_change")
  readonly transform_change = new Signal0(this, "transform_change")

  static {
    this.define<CoordinateContext.Props>(({Ref}) => ({
      x_target: [Ref(Range)],
      y_target: [Ref(Range)],
    }))
  }

  override connect_signals(): void {
    super.connect_signals()
    for (const dimension of ["x", "y"] as const) {
      this.on_transitive_change(this.properties[`${dimension}_target`], () => this[`${dimension}_target_change`].emit())
    }
  }

  get_target_bbox(frame: CoordinateFrame): BBox {
    const [x0, x1] = frame.x_scale.r_compute(this.x_target.start, this.x_target.end)
    const [y0, y1] = frame.y_scale.r_compute(this.y_target.start, this.y_target.end)
    return BBox.from_rect({x0, x1, y0, y1})
  }

  get_mapping(parent: PlotMapping): PlotMapping {
    return parent
  }

  abstract get ranges(): readonly [Range, Range]
  abstract get_transform(frame: CoordinateFrame): CoordinateTransform
}
