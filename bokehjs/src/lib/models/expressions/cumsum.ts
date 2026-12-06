import type {IndexedDataSource} from "../sources/indexed_data_source"
import {Expression} from "./expression"
import type {Arrayable, Indices} from "core/types"
import type * as p from "core/properties"

export namespace CumSum {
  export type Attrs = p.AttrsOf<Props>

  export type Props = Expression.Props & {
    field: p.Property<string>
    include_zero: p.Property<boolean>
  }
}

export interface CumSum extends CumSum.Attrs {}

export class CumSum extends Expression {
  declare properties: CumSum.Props

  static {
    this.define<CumSum.Props>(({Bool, Str}) => ({
      field:        [ Str         ],
      include_zero: [ Bool, false ],
    }))
  }

  protected _v_compute(source: IndexedDataSource, indices?: Indices): Arrayable<number> {
    const n = source.get_length() ?? 0
    const result = new Float64Array(n)
    const column = (source.get_field(this.field) ?? []) as number[]
    if (indices == null) {
      if (n > 0) {
        const offset = this.include_zero ? 1 : 0
        result[0] = this.include_zero ? 0 : column[0]
        for (let i = 1; i < n; i++) {
          result[i] = result[i-1] + column[i-offset]
        }
      }
    } else {
      let sum = 0
      for (const i of indices) {
        if (i >= n) {
          break
        }
        if (this.include_zero) {
          result[i] = sum
          sum += column[i]
        } else {
          sum += column[i]
          result[i] = sum
        }
      }
    }
    return result
  }
}
