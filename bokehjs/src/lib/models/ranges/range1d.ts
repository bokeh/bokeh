import {NumericalRange} from "./numerical_range"
import type * as p from "core/properties"

const {max, min} = Math

export namespace Range1d {
  export type Attrs = p.AttrsOf<Props>

  export type Props = NumericalRange.Props & {
    reset_start: p.Property<number | null>
    reset_end: p.Property<number | null>
  } & Internal

  export type Internal = {
    _reset_start: p.Property<number>
    _reset_end: p.Property<number>
  }
}

export interface Range1d extends Range1d.Attrs {}

export class Range1d extends NumericalRange {
  declare properties: Range1d.Props

  static {
    this.internal<Range1d.Internal>(({Float}) => ({
      _reset_start: [ Float.with({allow_nan: true, allow_inf: true}) ],
      _reset_end: [ Float.with({allow_nan: true, allow_inf: true}) ],
    }))

    this.define<Range1d.Props, Range1d>(({Float, Nullable}) => ({
      reset_start: [ Nullable(Float), null, {
        on_update(reset_start, self) {
          self._reset_start = reset_start ?? self.start
        },
      }],
      reset_end: [ Nullable(Float), null, {
        on_update(reset_end, self) {
          self._reset_end = reset_end ?? self.end
        },
      }],
    }))

    this.override<Range1d.Props>({
      start: 0,
      end:   1,
    })
  }

  protected _set_auto_bounds(): void {
    if (this.bounds == "auto") {
      const min = Math.min(this._reset_start, this._reset_end)
      const max = Math.max(this._reset_start, this._reset_end)
      this.computed_bounds = [min, max]
    }
  }

  override initialize(): void {
    super.initialize()
    this._set_auto_bounds()
  }

  get min(): number {
    return min(this.start, this.end)
  }

  get max(): number {
    return max(this.start, this.end)
  }

  reset(): void {
    this._set_auto_bounds()
    const {_reset_start, _reset_end} = this
    if (this.start != _reset_start || this.end != _reset_end) {
      this.setv({start: _reset_start, end: _reset_end})
    } else {
      this.change.emit()
    }
  }

  map(fn: (v: number) => number): Range1d {
    return Range1d.create({start: fn(this.start), end: fn(this.end)})
  }

  widen(v: number): Range1d {
    let {start, end} = this
    if (this.is_reversed) {
      start += v
      end -= v
    } else {
      start -= v
      end += v
    }
    return Range1d.create({start, end})
  }
}
