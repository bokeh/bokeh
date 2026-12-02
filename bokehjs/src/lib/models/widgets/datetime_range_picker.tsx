import {BaseDatetimePicker, BaseDatetimePickerView} from "./base_datetime_picker"
import {DateLike} from "./base_date_picker"
import type * as p from "core/properties"
import type {VNode} from "core/vdom"
import type {SelectionMode} from "core/util/calendar"

export class DatetimeRangePickerView extends BaseDatetimePickerView {
  declare readonly model: DatetimeRangePicker

  get mode(): SelectionMode {
    return "range"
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

  protected override _time_editors(): VNode {
    if (this.dates.value.length == 2 && this._pending.value == null) {
      return <>{this._time_editor(0, "From")}{this._time_editor(1, "To")}</>
    } else {
      return this._time_editor(null)
    }
  }
}

export namespace DatetimeRangePicker {
  export type Attrs = p.AttrsOf<Props>

  export type Props = BaseDatetimePicker.Props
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
    }))
  }
}
