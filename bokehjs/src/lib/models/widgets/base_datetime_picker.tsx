import {BaseDatePicker, BaseDatePickerView} from "./base_date_picker"
import {Clock} from "core/enums"
import type * as p from "core/properties"
import type {VNode} from "core/vdom"
import type {Time} from "core/util/calendar"
import {to_time} from "core/util/calendar"
import {TimeControl} from "ui/time"
import * as pickers_css from "styles/widgets/pickers.css"

export type TimeRowOptions = {
  label?: string
  value: Time
  on_change: (value: Time) => void
  min_time?: Time | null
  max_time?: Time | null
}

/**
 * Base view of datetime pickers, which pick days in a calendar and edit their
 * times.
 */
export abstract class BaseDatetimePickerView extends BaseDatePickerView {
  declare readonly model: BaseDatetimePicker
  declare readonly signals: p.SignalsOf<BaseDatetimePicker.Props>
  declare readonly values: BaseDatetimePicker.Attrs

  protected override get _value_format(): string {
    return "Y-m-dTH:i:S"
  }

  protected override get _with_time(): boolean {
    return true
  }

  /**
   * An editor of the time of a picked date (by its index), or of the next
   * picked date (if `null` or not picked yet).
   */
  protected _time_editor(index: number | null, label?: string): VNode {
    const dates = this.dates.value
    const value = index != null && index < dates.length ? to_time(dates[index])! : this._pending_time.value
    return this._time_row({label, value, on_change: (value) => this._change_time(index, value)})
  }

  /** A (possibly labeled) time editor. */
  protected _time_row(options: TimeRowOptions): VNode {
    const {label, value, on_change, min_time = null, max_time = null} = options
    const {seconds, clock, hour_increment, minute_increment, second_increment} = this.values
    return (
      <div class={pickers_css.time_row}>
        {label != null ? <span class={pickers_css.time_label}>{label}</span> : null}
        <TimeControl
          value={value}
          on_change={on_change}
          min_time={min_time}
          max_time={max_time}
          seconds={seconds}
          clock={clock}
          hour_increment={hour_increment}
          minute_increment={minute_increment}
          second_increment={second_increment}
          disabled={this.is_disabled.value}
        />
      </div>
    )
  }
}

export namespace BaseDatetimePicker {
  export type Attrs = p.AttrsOf<Props>

  export type Props = BaseDatePicker.Props & {
    hour_increment: p.Property<number>
    minute_increment: p.Property<number>
    second_increment: p.Property<number>
    seconds: p.Property<boolean>
    clock: p.Property<Clock>
  }
}

export interface BaseDatetimePicker extends BaseDatetimePicker.Attrs {}

export abstract class BaseDatetimePicker extends BaseDatePicker {
  declare properties: BaseDatetimePicker.Props
  declare __view_type__: BaseDatetimePickerView

  static {
    this.define<BaseDatetimePicker.Props>(({Bool, Int, Positive}) => ({
      hour_increment: [ Positive(Int), 1 ],
      minute_increment: [ Positive(Int), 1 ],
      second_increment: [ Positive(Int), 1 ],
      seconds: [ Bool, false ],
      clock: [ Clock, "24h" ],
    }))

    this.override<BaseDatetimePicker.Props>({
      date_format: "Y-m-d H:i",
    })
  }
}
