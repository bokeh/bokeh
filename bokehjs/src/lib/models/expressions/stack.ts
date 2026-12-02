import type {IndexedDataSource} from "../sources/indexed_data_source"
import {Expression} from "./expression"
import type {Arrayable} from "core/types"
import type * as p from "core/properties"

const {min} = Math

export namespace Stack {
  export type Attrs = p.AttrsOf<Props>

  export type Props = Expression.Props & {
    fields: p.Property<string[]>
    weights: p.Property<number[] | null>
    propagate_missing: p.Property<boolean>
  }
}

export interface Stack extends Stack.Attrs {}

export class Stack extends Expression {
  declare properties: Stack.Props

  static {
    this.define<Stack.Props>(({Bool, Float, Str, List, Nullable}) => ({
      fields: [ List(Str), [] ],
      weights: [ Nullable(List(Float)), null ],
      propagate_missing: [ Bool, false ],
    }))
  }

  override connect_signals(): void {
    super.connect_signals()
    this.connect(this.change, () => this._result.clear())
  }

  protected _v_compute(source: IndexedDataSource): Arrayable<number> {
    const {fields, weights, propagate_missing} = this
    if (weights != null && weights.length != fields.length) {
      throw new Error("Stack requires one weight per field")
    }

    const n = source.get_length() ?? 0
    const result = new Float64Array(n)
    for (const [j, field] of fields.entries()) {
      const column = source.get_field(field)
      const weight = weights?.[j]
      const k = propagate_missing ? n : min(n, column?.length ?? 0)
      for (let i = 0; i < k; i++) {
        const value = column?.[i]
        if (propagate_missing && value == null) {
          result[i] = NaN
        } else {
          result[i] += weight == null ? (value as number) : weight*Number(value)
        }
      }
    }
    return result
  }
}
