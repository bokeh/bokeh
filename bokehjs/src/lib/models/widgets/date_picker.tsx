import {BaseDatePicker, BaseDatePickerView, DateLike} from "./base_date_picker"
import type * as p from "core/properties"
import type {SelectionMode} from "core/util/calendar"

export class DatePickerView extends BaseDatePickerView {
  declare readonly model: DatePicker

  get mode(): SelectionMode {
    return "single"
  }

  protected _value_dates(): unknown[] {
    const {value} = this.values
    return value != null ? [value] : []
  }

  protected _set_value(dates: Date[]): void {
    this.model.value = dates.length != 0 ? this._format_for_value(dates[0]) : null
  }
}

export namespace DatePicker {
  export type Attrs = p.AttrsOf<Props>
  export type Props = BaseDatePicker.Props
}

export interface DatePicker extends DatePicker.Attrs {}

export class DatePicker extends BaseDatePicker {
  declare properties: DatePicker.Props
  declare __view_type__: DatePickerView

  declare value: DateLike | null

  static {
    this.prototype.default_view = DatePickerView

    this.define<DatePicker.Props>(({Nullable}) => ({
      value: [ Nullable(DateLike), null ],
    }))
  }
}
