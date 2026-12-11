import {PickerBase, PickerBaseView} from "./picker_base"
import {Str, Float, Or} from "core/kinds"
import type {Infer} from "core/kinds"
import {Clock} from "core/enums"
import type * as p from "core/properties"
import type {VNode} from "core/vdom"
import type {Time} from "core/util/calendar"
import {to_time, time} from "core/util/calendar"
import {TimeControl} from "ui/time"
import * as pickers_css from "styles/widgets/pickers.css"
import {format_date, parse_date} from "../../external/flatpickr"

import {computed} from "@preact/signals"

export type TimeLike = Infer<typeof TimeLike>
export const TimeLike = Or(Str, Float)

/** Format of times in the model's value. */
const value_format = "H:i:S"

function to_date({hour, minute, second}: Time): Date {
  return new Date(2000, 0, 1, hour, minute, second)
}

export class TimePickerView extends PickerBaseView {
  declare readonly model: TimePicker
  declare readonly signals: p.SignalsOf<TimePicker.Props>
  declare readonly values: TimePicker.Attrs

  /** The picked time, parsed from the model's value. */
  readonly time = computed<Time | null>(() => {
    const {value} = this.values
    return value != null ? this._to_time(value) : null
  })

  protected _to_time(value: TimeLike): Time | null {
    const date = parse_date(value, value_format)
    return date != null ? to_time(date) : null
  }

  protected _format_value(): string {
    const time = this.time.value
    return time != null ? format_date(to_date(time), this.values.time_format) : ""
  }

  protected _parse_value(text: string): boolean {
    if (text == "") {
      this.model.value = null
      return true
    }
    const date = parse_date(text, this.values.time_format)
    const time = date != null ? to_time(date) : null
    if (time == null) {
      return false
    }
    this._set_time(time)
    return true
  }

  protected _set_time(time: Time): void {
    this.model.value = format_date(to_date(time), value_format)
  }

  protected _controls(): VNode {
    const {seconds, clock, hour_increment, minute_increment, second_increment, min_time, max_time} = this.values
    const min = min_time != null ? this._to_time(min_time) : null
    const max = max_time != null ? this._to_time(max_time) : null
    return (
      <div class={pickers_css.picker}>
        <TimeControl
          value={this.time.value ?? min ?? time(12, 0, 0)}
          on_change={(time) => this._set_time(time)}
          seconds={seconds}
          clock={clock}
          hour_increment={hour_increment}
          minute_increment={minute_increment}
          second_increment={second_increment}
          min_time={min}
          max_time={max}
          disabled={this.is_disabled.value}
        />
      </div>
    )
  }
}

export namespace TimePicker {
  export type Attrs = p.AttrsOf<Props>

  export type Props = PickerBase.Props & {
    value: p.Property<TimeLike | null>
    min_time: p.Property<TimeLike | null>
    max_time: p.Property<TimeLike | null>
    time_format: p.Property<string>
    hour_increment: p.Property<number>
    minute_increment: p.Property<number>
    second_increment: p.Property<number>
    seconds: p.Property<boolean>
    clock: p.Property<Clock>
  }
}

export interface TimePicker extends TimePicker.Attrs {}

export class TimePicker extends PickerBase {
  declare properties: TimePicker.Props
  declare __view_type__: TimePickerView

  static {
    this.prototype.default_view = TimePickerView

    this.define<TimePicker.Props>(({Bool, Int, Nullable, Positive, Str}) => ({
      value: [ Nullable(TimeLike), null ],
      min_time: [ Nullable(TimeLike), null ],
      max_time: [ Nullable(TimeLike), null ],
      time_format: [ Str, "H:i" ],
      hour_increment: [ Positive(Int), 1 ],
      minute_increment: [ Positive(Int), 1 ],
      second_increment: [ Positive(Int), 1 ],
      seconds: [ Bool, false ],
      clock: [ Clock, "24h" ],
    }))
  }
}
