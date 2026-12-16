import type {FlatpickrOptions} from "../../external/flatpickr"

import {PickerBase, PickerBaseView} from "./picker_base"
import {Str, Float, Or} from "core/kinds"
import type {Infer} from "core/kinds"
import {Clock} from "core/enums"
import type * as p from "core/properties"
import {assert} from "core/util/assert"
import {isString} from "core/util/types"

export type TimeLike = Infer<typeof TimeLike>
export const TimeLike = Or(Str, Float)

const {floor} = Math

export class TimePickerView extends PickerBaseView {
  declare model: TimePicker

  protected _to_flatpickr_time(time: TimeLike): string | Date {
    if (isString(time)) {
      return time
    }

    const milliseconds = time % 1000
    const seconds = floor(time / 1000) % 60
    const minutes = floor(time / (60*1000)) % 60
    const hours = floor(time / (60*60*1000))

    const date = new Date()
    date.setHours(hours, minutes, seconds, milliseconds)
    return date
  }

  protected _format_time(date: Date): string {
    const {picker} = this
    return picker.formatDate(date, picker.config.dateFormat)
  }

  override connect_signals(): void {
    super.connect_signals()

    const {
      value, min_time, max_time, time_format, hour_increment,
      minute_increment, second_increment, seconds, clock,
    } = this.model.properties

    this.connect(value.change, () => {
      const {value} = this.model
      if (value != null) {
        this.picker.setDate(this._to_flatpickr_time(value))
      } else {
        this.picker.clear()
      }
    })
    this.connect(min_time.change, () => {
      const {min_time} = this.model
      this.picker.set("minTime", min_time != null ? this._to_flatpickr_time(min_time) : undefined)
    })
    this.connect(max_time.change, () => {
      const {max_time} = this.model
      this.picker.set("maxTime", max_time != null ? this._to_flatpickr_time(max_time) : undefined)
    })
    this.connect(time_format.change, () => this.picker.set("altFormat", this.model.time_format))
    this.connect(hour_increment.change, () => this.picker.set("hourIncrement", this.model.hour_increment))
    this.connect(minute_increment.change, () => this.picker.set("minuteIncrement", this.model.minute_increment))
    this.connect(second_increment.change, () => this._update_second_increment())
    this.connect(seconds.change, () => this.picker.set("enableSeconds", this.model.seconds))
    this.connect(clock.change, () => this.picker.set("time_24hr", this.model.clock == "24h"))
  }

  protected override get flatpickr_options(): FlatpickrOptions {
    const {value, min_time, max_time, time_format, hour_increment, minute_increment, seconds, clock} = this.model

    const options = super.flatpickr_options

    options.enableTime = true
    options.noCalendar = true

    options.altInput = true
    options.altFormat = time_format
    options.dateFormat = "H:i:S"

    options.hourIncrement = hour_increment
    options.minuteIncrement = minute_increment
    options.enableSeconds = seconds
    options.time_24hr = clock == "24h"

    if (value != null) {
      options.defaultDate = this._to_flatpickr_time(value)
    }
    if (min_time != null) {
      options.minTime = this._to_flatpickr_time(min_time)
    }
    if (max_time != null) {
      options.maxTime = this._to_flatpickr_time(max_time)
    }

    return options
  }

  protected override _build_picker(host: HTMLElement): void {
    super._build_picker(host)
    this._update_second_increment()
  }

  protected _update_second_increment(): void {
    const {second_increment} = this.model
    this.picker.secondElement?.setAttribute("step", second_increment.toString())
  }

  protected _on_change(selected: Date[]): void {
    assert(selected.length <= 1)
    this.model.value = (() => {
      if (selected.length == 0) {
        return null
      } else {
        const [datetime] = selected
        return this._format_time(datetime)
      }
    })()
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
