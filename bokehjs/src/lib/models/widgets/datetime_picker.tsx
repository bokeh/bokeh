import {BaseDatetimePicker, BaseDatetimePickerView} from "./base_datetime_picker"
import {DateLike} from "./base_date_picker"
import type * as p from "core/properties"
import type {VNode} from "core/vdom"
import type {SelectionMode} from "core/util/calendar"

export class DatetimePickerView extends BaseDatetimePickerView {
  declare readonly model: DatetimePicker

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

  protected override _time_editors(): VNode {
    return this._time_editor(0)
  }
}

export namespace DatetimePicker {
  export type Attrs = p.AttrsOf<Props>

  export type Props = BaseDatetimePicker.Props & {
  }
}

export interface DatetimePicker extends DatetimePicker.Attrs {}

export class DatetimePicker extends BaseDatetimePicker {
  declare properties: DatetimePicker.Props
  declare __view_type__: DatetimePickerView

  declare value: DateLike | null

  static {
    this.prototype.default_view = DatetimePickerView

    this.define<DatetimePicker.Props>(({Nullable}) => ({
      value: [ Nullable(DateLike), null ],
    }))
  }
}
