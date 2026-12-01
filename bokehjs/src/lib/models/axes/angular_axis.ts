import {PolarAxis} from "./polar_axis"
import type * as p from "core/properties"

export namespace AngularAxis {
  export type Attrs = p.AttrsOf<Props>
  export type Props = PolarAxis.Props & {wrap_labels: p.Property<boolean>}
}

export interface AngularAxis extends AngularAxis.Attrs {}

export class AngularAxis extends PolarAxis {
  declare properties: AngularAxis.Props

  override get dimension(): "angular" {
    return "angular"
  }

  static {
    this.define<AngularAxis.Props>(({Bool}) => ({wrap_labels: [Bool, true]}))
  }
}
