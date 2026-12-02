import {BaseDatePicker, BaseDatePickerView, DateLike} from "./base_date_picker"
import type * as p from "core/properties"
import type {SelectionMode} from "core/util/calendar"

export class MultipleDatePickerView extends BaseDatePickerView {
  declare readonly model: MultipleDatePicker
  declare readonly values: MultipleDatePicker.Attrs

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
}

export namespace MultipleDatePicker {
  export type Attrs = p.AttrsOf<Props>

  export type Props = BaseDatePicker.Props & {
    separator: p.Property<string>
  }
}

export interface MultipleDatePicker extends MultipleDatePicker.Attrs {}

export class MultipleDatePicker extends BaseDatePicker {
  declare properties: MultipleDatePicker.Props
  declare __view_type__: MultipleDatePickerView

  declare value: DateLike[]

  static {
    this.prototype.default_view = MultipleDatePickerView

    this.define<MultipleDatePicker.Props>(({Str, List}) => ({
      value: [ List(DateLike), [] ],
      separator: [ Str, ", " ],
    }))
  }
}
