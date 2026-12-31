import {Scale} from "../scales/scale"
import type * as p from "core/properties"

export namespace CompositeScale {
  export type Attrs = p.AttrsOf<Props>

  export type Props = Scale.Props & {
    source_scale: p.Property<Scale>
    target_scale: p.Property<Scale>
  }
}

export interface CompositeScale extends CompositeScale.Attrs {}

export class CompositeScale extends Scale {
  declare properties: CompositeScale.Props

  static {
    this.define<CompositeScale.Props>(({Ref}) => ({
      source_scale: [ Ref(Scale) ],
      target_scale: [ Ref(Scale) ],
    }))
  }

  get s_compute(): (x: number) => number {
    const source_compute = this.source_scale.s_compute
    const target_compute = this.target_scale.s_compute
    return (x) => target_compute(source_compute(x))
  }

  get s_invert(): (sx: number) => number {
    const source_invert = this.source_scale.s_invert
    const target_invert = this.target_scale.s_invert
    return (sx) => source_invert(target_invert(sx))
  }
}
