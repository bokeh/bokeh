import {CoordinateTransform} from "../expressions/coordinate_transform"
import type {IndexedDataSource} from "../sources/indexed_data_source"
import {Direction} from "core/enums"
import type {Indices} from "core/types"
import * as p from "core/properties"

const {cos, min, sin} = Math

export namespace PolarTransform {
  export type Attrs = p.AttrsOf<Props>

  export type Props = CoordinateTransform.Props & {
    radius: p.DistanceSpec
    angle: p.AngleSpec
    direction: p.Property<Direction>
  }
}

export interface PolarTransform extends PolarTransform.Attrs {}

export class PolarTransform extends CoordinateTransform {
  declare properties: PolarTransform.Props

  static {
    this.define<PolarTransform.Props>({
      radius: [ p.DistanceSpec, {field: "radius"} ],
      angle: [ p.AngleSpec, {field: "angle"} ],
      direction: [ Direction, "anticlock" ],
    })
  }

  protected _v_compute(source: IndexedDataSource, indices?: Indices) {
    const radius = this.properties.radius.uniform(source, indices)
    const angle = this.properties.angle.uniform(source, indices)

    const coeff = this.direction == "anticlock" ? -1 : 1

    const n = min(radius.length, angle.length)
    const x = new Float64Array(n)
    const y = new Float64Array(n)

    for (let i = 0; i < n; i++) {
      const radius_i = radius.get(i)
      const angle_i = angle.get(i)*coeff

      x[i] = radius_i*cos(angle_i)
      y[i] = radius_i*sin(angle_i)
    }

    return {x, y}
  }
}
