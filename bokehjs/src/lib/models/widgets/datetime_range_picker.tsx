import {BaseDatetimePicker, BaseDatetimePickerView} from "./base_datetime_picker"
import type {PickerMode} from "./base_date_picker"
import {DateLike, default_time} from "./base_date_picker"
import type * as p from "core/properties"
import {RangeDates} from "./date_filters"
import type {VNode} from "core/vdom"
import type {Day, Time} from "core/util/calendar"
import {to_time, from_date, is_equal} from "core/util/calendar"

import {signal, untracked} from "@preact/signals"

export class DatetimeRangePickerView extends BaseDatetimePickerView {
  declare readonly model: DatetimeRangePicker
  declare readonly values: DatetimeRangePicker.Attrs

  get mode(): PickerMode {
    return "range"
  }

  protected override _range_dates(): RangeDates {
    return this.values.range_dates
  }

  protected override get _separator(): string {
    return " to "
  }

  protected _value_dates(): unknown[] {
    const value = this.values.value as [DateLike, DateLike] | null
    return value != null ? [...value] : []
  }

  protected _set_value(dates: Date[]): void {
    // a range within a single day is represented by [datetime, datetime]
    this.model.value = dates.length == 2 ? [this._format_for_value(dates[0]), this._format_for_value(dates[1])] : null
  }

  /**
   * Times of the start and the end of the next picked range, which can be
   * edited while there is no complete range (e.g. before its end is picked).
   */
  protected readonly _next_times = signal<[Time, Time]>([default_time, default_time])

  /** Picked range, unless a new range is being picked. */
  protected get _complete_range(): [Date, Date] | null {
    const dates = this.dates.value
    return dates.length == 2 && this._pending.value == null ? [dates[0], dates[1]] : null
  }

  protected override _range_times(): [Time, Time] {
    return this._next_times.peek()
  }

  protected override _on_select(selection: Day[]): void {
    // a new range keeps the times of the current one
    const range = untracked(() => this._complete_range)
    if (range != null) {
      const [from, to] = range
      this._next_times.value = [to_time(from)!, to_time(to)!]
    }
    super._on_select(selection)
  }

  protected override _time_editors(): VNode {
    const range = this._complete_range
    if (range != null) {
      const [from, to] = range.map((date) => to_time(date)!)
      // a range within a day can't end before it starts
      const same_day = is_equal(from_date(range[0]), from_date(range[1]))
      return (
        <>
          {this._time_row({label: "From", value: from, on_change: (value) => this._change_time(0, value), max_time: same_day ? to : null})}
          {this._time_row({label: "To", value: to, on_change: (value) => this._change_time(1, value), min_time: same_day ? from : null})}
        </>
      )
    } else {
      const [from, to] = this._next_times.value
      const change = (index: 0 | 1) => (value: Time) => {
        const times = [...this._next_times.peek()] as [Time, Time]
        times[index] = value
        this._next_times.value = times
      }
      return (
        <>
          {this._time_row({label: "From", value: from, on_change: change(0)})}
          {this._time_row({label: "To", value: to, on_change: change(1)})}
        </>
      )
    }
  }
}

export namespace DatetimeRangePicker {
  export type Attrs = p.AttrsOf<Props>

  export type Props = BaseDatetimePicker.Props & {
    range_dates: p.Property<RangeDates>
  }
}

export interface DatetimeRangePicker extends DatetimeRangePicker.Attrs {}

export class DatetimeRangePicker extends BaseDatetimePicker {
  declare properties: DatetimeRangePicker.Props
  declare __view_type__: DatetimeRangePickerView

  declare value: [DateLike, DateLike] | null

  static {
    this.prototype.default_view = DatetimeRangePickerView

    this.define<DatetimeRangePicker.Props>(({Nullable, Tuple}) => ({
      value: [ Nullable(Tuple(DateLike, DateLike)), null ],
      range_dates: [ RangeDates, "allowed" ],
    }))
  }
}
