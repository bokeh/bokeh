import {BaseDatetimePicker, BaseDatetimePickerView} from "./base_datetime_picker"
import {DateLike} from "./base_date_picker"
import type * as p from "core/properties"
import type {VNode} from "core/vdom"
import type {SelectionMode} from "core/util/calendar"

export class MultipleDatetimePickerView extends BaseDatetimePickerView {
  declare readonly model: MultipleDatetimePicker
  declare readonly values: MultipleDatetimePicker.Attrs

  get mode(): SelectionMode {
    return "multiple"
  }

  protected override get _separator(): string {
    return this.values.separator
  }

  protected _value_dates(): unknown[] {
    return this.values.value as DateLike[]
  }

  protected _set_value(dates: Date[]): void {
    this.model.value = dates.map((date) => this._format_for_value(date))
  }

  // like flatpickr, the time applies to the last picked date
  protected override _time_editors(): VNode {
    const n = this.dates.value.length
    return this._time_editor(n != 0 ? n - 1 : null)
  }
}

export namespace MultipleDatetimePicker {
  export type Attrs = p.AttrsOf<Props>

  export type Props = BaseDatetimePicker.Props & {
    separator: p.Property<string>
  }
}

export interface MultipleDatetimePicker extends MultipleDatetimePicker.Attrs {}

export class MultipleDatetimePicker extends BaseDatetimePicker {
  declare properties: MultipleDatetimePicker.Props
  declare __view_type__: MultipleDatetimePickerView

  declare value: DateLike[]

  static {
    this.prototype.default_view = MultipleDatetimePickerView

    this.define<MultipleDatetimePicker.Props>(({Str, List}) => ({
      value: [ List(DateLike), [] ],
      separator: [ Str, ", " ],
    }))
  }
}
