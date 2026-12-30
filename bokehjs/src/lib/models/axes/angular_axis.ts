import type {PolarCoordinateTransform} from "../coordinates/polar_mapping"
import {FactorRange} from "../ranges/factor_range"
import {PolarAxis, PolarAxisView} from "./polar_axis"
import type * as p from "core/properties"

export class AngularAxisView extends PolarAxisView {
  declare model: AngularAxis

  protected override label_values(ticks: number[], transform: PolarCoordinateTransform): number[] {
    return this.model.wrap_labels && !(transform.source.angular_range instanceof FactorRange)
      ? ticks.map((tick) => transform.normalize(tick, 0)) : ticks
  }
}

export namespace AngularAxis {
  export type Attrs = p.AttrsOf<Props>
  export type Props = PolarAxis.Props & {wrap_labels: p.Property<boolean>}
}

export interface AngularAxis extends AngularAxis.Attrs {}

export class AngularAxis extends PolarAxis {
  declare properties: AngularAxis.Props
  declare __view_type__: AngularAxisView

  override get dimension(): "angular" {
    return "angular"
  }

  static {
    this.prototype.default_view = AngularAxisView
    this.define<AngularAxis.Props>(({Bool}) => ({wrap_labels: [Bool, true]}))
  }
}
