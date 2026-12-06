import {compose_scale} from "../scales/util"
import type {PlotMapping} from "./plot_mapping"
import {CoordinateContext} from "./coordinate_context"
import {Scale} from "../scales/scale"
import {LinearScale} from "../scales/linear_scale"
import {Range} from "../ranges/range"
import {DataRange1d} from "../ranges/data_range1d"
import type {CartesianFrameView} from "../canvas/cartesian_frame"
import type * as p from "core/properties"

export {CoordinateTransform} from "./coordinate_transform"
import {CoordinateTransform} from "./coordinate_transform"
export type CoordinateFrame = Pick<CartesianFrameView, "bbox" | "x_scale" | "y_scale" | "x_target" | "y_target">

export namespace CoordinateMapping {
  export type Attrs = p.AttrsOf<Props>

  export type Props = CoordinateContext.Props & {
    x_source: p.Property<Range>
    y_source: p.Property<Range>
    x_scale: p.Property<Scale>
    y_scale: p.Property<Scale>
  }
}

export interface CoordinateMapping extends CoordinateMapping.Attrs {}

export class CoordinateMapping extends CoordinateContext {
  declare properties: CoordinateMapping.Props

  get_mapping(parent: PlotMapping): PlotMapping {
    return parent
  }

  static {
    this.define<CoordinateMapping.Props>(({Ref}) => ({
      x_source: [ Ref(Range), () => DataRange1d.create() ],
      y_source: [ Ref(Range), () => DataRange1d.create() ],
      x_scale: [ Ref(Scale), () => LinearScale.create() ],
      y_scale: [ Ref(Scale), () => LinearScale.create() ],
    }))
  }

  override connect_signals(): void {
    super.connect_signals()
    for (const property of [this.properties.x_source, this.properties.y_source]) {
      this.on_transitive_change(property, () => this.transform_change.emit())
    }
  }

  override get ranges(): readonly [Range, Range] {
    return [this.x_source, this.y_source]
  }

  override get_transform(frame: CoordinateFrame): CoordinateTransform {
    const xscale = compose_scale(this.x_scale, this.x_source, this.x_target, frame.x_scale)
    const yscale = compose_scale(this.y_scale, this.y_source, this.y_target, frame.y_scale)

    return new CoordinateTransform(xscale, yscale)
  }
}
