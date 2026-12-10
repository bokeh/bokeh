import type {Time, TimeUnit, Meridiem} from "core/util/calendar"
import {step_time, clamp_time, to_12h, from_12h} from "core/util/calendar"
import type {VNode} from "core/vdom"
import {NumberControl} from "./number"
import * as time_css from "styles/ui/time.css"

import {Component} from "preact"

export type TimeControlProps = {
  /** The shown time. */
  value: Time
  /** Called with the new time when the user changes it. */
  on_change: (value: Time) => void
  /** Whether to show seconds. */
  seconds?: boolean
  /** 12-hour clock (with AM/PM) or 24-hour clock (default). */
  clock?: "12h" | "24h"
  hour_increment?: number
  minute_increment?: number
  second_increment?: number
  min_time?: Time | null
  max_time?: Time | null
  disabled?: boolean
}

const pad = (n: number) => `${n}`.padStart(2, "0")

/**
 * Editors of hours, minutes and optionally seconds of a time of day. Each can
 * be stepped with buttons, arrow keys or the mouse wheel, or typed in. Steps
 * carry over to other units, e.g. 23:59 steps to 00:00.
 *
 * Use with `styles/ui/time.css` and `styles/ui/number.css`.
 */
export class TimeControl extends Component<TimeControlProps> {
  get is_disabled(): boolean {
    return this.props.disabled ?? false
  }

  get is_12h(): boolean {
    return this.props.clock == "12h"
  }

  protected _change(time: Time): void {
    if (!this.is_disabled) {
      const {min_time = null, max_time = null} = this.props
      this.props.on_change(clamp_time(time, min_time, max_time))
    }
  }

  protected _increment(unit: TimeUnit): number {
    const {hour_increment = 1, minute_increment = 1, second_increment = 1} = this.props
    switch (unit) {
      case "hour":   return hour_increment
      case "minute": return minute_increment
      case "second": return second_increment
    }
  }

  step(unit: TimeUnit, delta: number): void {
    this._change(step_time(this.props.value, unit, delta, this._increment(unit)))
  }

  /** Sets a typed value, which is within the field's bounds (see below). */
  protected _set_field(unit: TimeUnit, n: number): void {
    const {value} = this.props
    if (unit == "hour") {
      const hour = this.is_12h ? from_12h(n, to_12h(value.hour).meridiem) : n
      this._change({...value, hour})
    } else {
      this._change({...value, [unit]: n})
    }
  }

  protected _toggle_meridiem(): void {
    const {value} = this.props
    const {hour, meridiem} = to_12h(value.hour)
    const other: Meridiem = meridiem == "AM" ? "PM" : "AM"
    this._change({...value, hour: from_12h(hour, other)})
  }

  protected _field(unit: TimeUnit, shown: number): VNode {
    const [low, high] = unit != "hour" ? [0, 59] : this.is_12h ? [1, 12] : [0, 23]
    return (
      <NumberControl
        framed
        wheel="hover"
        value={shown}
        on_change={(n) => n != null && this._set_field(unit, n)}
        format={pad}
        low={low}
        high={high}
        bounds="reject"
        step={1}
        // steps carry over to other units, e.g. minutes to hours
        on_step={(delta) => this.step(unit, delta)}
        title={unit}
        disabled={this.is_disabled}
      />
    )
  }

  render(): VNode {
    const {value, seconds = false, disabled = false} = this.props
    const twelve = this.is_12h
    const {hour: hour_12, meridiem} = to_12h(value.hour)
    return (
      <div class={time_css.time} role="group" aria-label="Time">
        {this._field("hour", twelve ? hour_12 : value.hour)}
        <div class={time_css.separator}>:</div>
        {this._field("minute", value.minute)}
        {seconds ? <div class={time_css.separator}>:</div> : null}
        {seconds ? this._field("second", value.second) : null}
        {twelve ? (
          <button type="button" class={time_css.meridiem} disabled={disabled} onClick={() => this._toggle_meridiem()}>{meridiem}</button>
        ) : null}
      </div>
    )
  }
}
