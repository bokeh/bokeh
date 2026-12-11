import {Range} from "./range"
import * as p from "core/properties"
import {clamp} from "core/util/math"

export namespace NumericalRange {
  export type Attrs = p.AttrsOf<Props>

  export type Props = Range.Props & {
    start: p.Property<number>
    end: p.Property<number>
  }
}

export interface NumericalRange extends NumericalRange.Attrs {}

export abstract class NumericalRange extends Range {
  declare properties: NumericalRange.Props

  static {
    this.define<NumericalRange.Props, NumericalRange>(({Float}) => ({
      start: [ Float.with({allow_nan: true, allow_inf: true}), p.unset, {
        convert(value: number, obj): number {
          const [lower, upper] = obj.computed_bounds
          return clamp(value, lower, upper)
        },
      }],
      end:   [ Float.with({allow_nan: true, allow_inf: true}), p.unset, {
        convert(value: number, obj): number {
          const [lower, upper] = obj.computed_bounds
          return clamp(value, lower, upper)
        },
      }],
    }))
  }
  /*
  override set start(v: number) {
    const [lower, upper] = this.computed_bounds
    v = clamp(v, lower, upper)
    this.properties.start.set_value(v)
  }

  override set end(v: number) {
    const [lower, upper] = this.computed_bounds
    v = clamp(v, lower, upper)
    this.properties.start.set_value(v)
  }
  */
}
