import {BaseDatePicker, BaseDatePickerView, DateLike} from "./base_date_picker"
import type {PickerMode} from "./base_date_picker"
import type * as p from "core/properties"
import {RangeDates} from "./date_filters"

export class DateRangePickerView extends BaseDatePickerView {
  declare readonly model: DateRangePicker
  declare readonly values: DateRangePicker.Attrs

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
    // a single day range is represented by [date, date]
    this.model.value = dates.length == 2 ? [this._format_for_value(dates[0]), this._format_for_value(dates[1])] : null
  }
}

export namespace DateRangePicker {
  export type Attrs = p.AttrsOf<Props>

  export type Props = BaseDatePicker.Props & {
    range_dates: p.Property<RangeDates>
  }
}

export interface DateRangePicker extends DateRangePicker.Attrs {}

export class DateRangePicker extends BaseDatePicker {
  declare properties: DateRangePicker.Props
  declare __view_type__: DateRangePickerView

  declare value: [DateLike, DateLike] | null

  static {
    this.prototype.default_view = DateRangePickerView

    this.define<DateRangePicker.Props>(({Nullable, Tuple}) => ({
      value: [ Nullable(Tuple(DateLike, DateLike)), null ],
      range_dates: [ RangeDates, "allowed" ],
    }))
  }
}
