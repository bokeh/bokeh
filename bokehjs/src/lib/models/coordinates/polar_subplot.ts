import {CoordinateContext} from "./coordinate_context"
import {PolarMapping} from "./polar_mapping"
import {Range1d} from "../ranges/range1d"
import type {PolarCoordinateTransform} from "./polar_mapping"
import type {CoordinateFrame} from "./coordinate_mapping"
import type * as p from "core/properties"

export namespace PolarSubplot {
  export type Attrs = p.AttrsOf<Props>
  export type Props = CoordinateContext.Props & {
    coordinate_system: p.Property<PolarMapping>
    radial_range: p.Property<Range1d>
    angular_range: p.Property<Range1d>
  }
}

export interface PolarSubplot extends PolarSubplot.Attrs {}

/** Owns local ranges without a canvas, toolbar, or duplicate mapping sources. */
export class PolarSubplot extends CoordinateContext {
  declare properties: PolarSubplot.Props

  override get_mapping(): PolarMapping {
    return this.coordinate_system
  }

  static {
    this.define<PolarSubplot.Props>(({Ref}) => ({
      coordinate_system: [Ref(PolarMapping), () => PolarMapping.create(), {once: true}],
      radial_range: [Ref(Range1d), () => Range1d.create({start: 0, end: 1})],
      angular_range: [Ref(Range1d), () => Range1d.create({start: 0, end: 360})],
    }))
  }

  override connect_signals(): void {
    super.connect_signals()
    this.on_transitive_change(this.properties.coordinate_system, () => this.transform_change.emit())
    for (const property of [this.properties.radial_range, this.properties.angular_range]) {
      this.on_transitive_change(property, () => this.transform_change.emit())
    }
  }

  override get ranges(): readonly [Range1d, Range1d] {
    return [this.radial_range, this.angular_range]
  }

  override get_transform(frame: CoordinateFrame): PolarCoordinateTransform {
    const context = this
    const target: CoordinateFrame = {
      get bbox() { return context.get_target_bbox(frame) },
      get x_scale() { return frame.x_scale },
      get y_scale() { return frame.y_scale },
      get x_target() { return frame.x_target },
      get y_target() { return frame.y_target },
    }
    return this.coordinate_system.get_transform(this, target)
  }
}
