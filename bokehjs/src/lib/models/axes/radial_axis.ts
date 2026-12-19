import {PolarAxis} from "./polar_axis"
import type * as p from "core/properties"

export namespace RadialAxis {
  export type Attrs = p.AttrsOf<Props>
  export type Props = PolarAxis.Props
}

export interface RadialAxis extends RadialAxis.Attrs {}

export class RadialAxis extends PolarAxis {
  declare properties: RadialAxis.Props

  override get dimension(): "radial" {
    return "radial"
  }
}
