import {PickerBase, PickerBaseView} from "./picker_base"
import type * as p from "core/properties"
import {Str, List, Ref, Enum, Or} from "core/kinds"
import type {Infer} from "core/kinds"
import {DateMarker, DateLike, DateLikeList} from "./date_marker"
import type {VNode} from "core/vdom"
import type {Constraints, Day, SelectionMode, Time, DateSpec, Weekday} from "core/util/calendar"
import {from_date, selectable, next_selectable, markers_of, is_equal, to_time, time, to_day, today, clamp_day} from "core/util/calendar"
import {color2css} from "core/util/color"
import {isString} from "core/util/types"
import {DayOfWeek} from "core/enums"
import {CalendarControl} from "ui/calendar"
import * as pickers_css from "styles/widgets/pickers.css"
import {format_date, parse_date} from "../../external/flatpickr"

import {signal, computed} from "@preact/signals"

export {DateLike, DateLikeList}

/** How days are picked in pickers (multiple ranges aren't supported). */
export type PickerMode = Exclude<SelectionMode, "ranges">

export function to_specs(list: DateLikeList): DateSpec[]
export function to_specs(list: DateLikeList | null): DateSpec[] | null
export function to_specs(list: DateLikeList | null): DateSpec[] | null {
  return list?.map((item) => item instanceof Array ? [item[0], item[1]] as [DateLike, DateLike] : item) ?? null
}

/** Calendar's weekday numbers, like in ISO 8601 (1 is Monday). */
export const weekday_of: {[key in DayOfWeek]: Weekday} = {
  monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6, sunday: 7,
}

/** ISO 8601 numbers of days of the week, from 1 (Monday) to 7 (Sunday). */
export const WeekdayNumber = Enum(1, 2, 3, 4, 5, 6, 7)
export type WeekdayNumber = Infer<typeof WeekdayNumber>

/** A day of the week, given by its name or its ISO 8601 number. */
export const DayOfWeekLike = Or(DayOfWeek, WeekdayNumber)
export type DayOfWeekLike = Infer<typeof DayOfWeekLike>

/** The ISO 8601 number of a day of the week. */
export function to_weekday(day: DayOfWeekLike): Weekday {
  return isString(day) ? weekday_of[day] : day
}

/** The time of a newly picked date, if there is no time to keep (like flatpickr's default). */
export const default_time = time(12, 0, 0)

export function with_time({year, month, day}: Day, {hour, minute, second}: Time): Date {
  return new Date(year, month - 1, day, hour, minute, second)
}

/**
 * Base view of date (and datetime) pickers, which pick days in a calendar.
 * Subclasses define how picked dates are stored in the model's value.
 */
export abstract class BaseDatePickerView extends PickerBaseView {
  declare readonly model: BaseDatePicker
  declare readonly signals: p.SignalsOf<BaseDatePicker.Props>
  declare readonly values: BaseDatePicker.Attrs

  /** How days are picked. */
  abstract get mode(): PickerMode

  /** Picked dates, as stored in the model's value (in order). */
  protected abstract _value_dates(): unknown[]

  /** Stores picked dates (in order) in the model's value. */
  protected abstract _set_value(dates: Date[]): void

  /** Format of dates in the model's value. */
  protected get _value_format(): string {
    return "Y-m-d"
  }

  /** Separates dates in the input. */
  protected get _separator(): string {
    return ", "
  }

  /** Whether picked dates include time, which can be edited. */
  protected get _with_time(): boolean {
    return false
  }

  /** In range mode, the first picked day, until the range is complete. */
  protected readonly _pending = signal<Day[] | null>(null)

  /** Time of the next picked date, if edited before any date was picked. */
  protected readonly _pending_time = signal<Time>(default_time)

  /** Picked dates, parsed from the model's value. */
  readonly dates = computed<Date[]>(() => {
    const format = this._value_format
    const dates: Date[] = []
    for (const value of this._value_dates()) {
      const date = parse_date(value as Date | string | number, format)
      if (date != null) {
        dates.push(date)
      }
    }
    return dates
  })

  /** Days selected in the calendar, including an incomplete range. */
  readonly selection = computed<Day[]>(() => this._pending.value ?? this.dates.value.map(from_date))

  readonly min_day = computed<Day | null>(() => {
    const {min_date} = this.values
    return min_date != null ? to_day(min_date) : null
  })

  readonly max_day = computed<Day | null>(() => {
    const {max_date} = this.values
    return max_date != null ? to_day(max_date) : null
  })

  readonly constraints = computed<Constraints>(() => {
    const {min_date, max_date, disabled_dates, enabled_dates} = this.values
    return {min_date, max_date, disabled_dates: to_specs(disabled_dates), enabled_dates: to_specs(enabled_dates)}
  })

  readonly is_selectable = computed(() => selectable(this.constraints.value))
  readonly next_selectable = computed(() => next_selectable(this.constraints.value))

  /** Markers of days, e.g. holidays. */
  readonly markers = computed(() => {
    // reading markers' attributes tracks them, so that changes to them are shown
    const specs = this.values.markers.map((marker) => {
      const {dates, label, color, css_classes} = marker
      return {dates: to_specs(dates), label, color: color != null ? color2css(color) : null, classes: css_classes}
    })
    return markers_of(specs)
  })

  protected _format_value(): string {
    const {date_format} = this.values
    return this.dates.value.map((date) => format_date(date, date_format)).join(this._separator)
  }

  protected _parse_value(text: string): boolean {
    if (text == "") {
      this._set_value([])
      return true
    }
    const {date_format} = this.values
    const parts = this.mode == "single" ? [text] : text.split(this._separator.trim()).map((part) => part.trim())
    const dates: Date[] = []
    for (const part of parts) {
      const date = parse_date(part, date_format)
      if (date == null || !this.is_selectable.peek()(from_date(date))) {
        return false
      }
      dates.push(date)
    }
    if (this.mode == "range" && dates.length != 2) {
      return false
    }
    this._pending.value = null
    this._set_value(this.mode == "single" ? dates.slice(0, 1) : dates.sort((a, b) => a.getTime() - b.getTime()))
    return true
  }

  /** The time of the given picked date, or of the next one. */
  protected _time_of(date: Date | undefined): Time {
    return date != null ? to_time(date)! : this._pending_time.peek()
  }

  /** Times of a newly picked range, by default the times of the current range. */
  protected _range_times(): [Time, Time] {
    const dates = this.dates.peek()
    return [this._time_of(dates[0]), this._time_of(dates[1])]
  }

  protected _on_select(selection: Day[]): void {
    const dates = this.dates.peek()
    switch (this.mode) {
      case "single": {
        const [day] = selection
        this._set_value([with_time(day, this._time_of(dates[0]))])
        if (!this._with_time) {
          this.close()
        }
        break
      }
      case "range": {
        if (selection.length == 1) {
          this._pending.value = selection
        } else {
          const [from, to] = selection
          const [from_time, to_time] = this._range_times()
          this._pending.value = null
          // a range within a day can't end before it starts
          const start = with_time(from, from_time)
          const end = with_time(to, to_time)
          this._set_value(start <= end ? [start, end] : [with_time(from, to_time), with_time(to, from_time)])
          if (!this._with_time) {
            this.close()
          }
        }
        break
      }
      case "multiple": {
        // keep times of already picked dates; new dates get the time of the last one
        const last = dates.at(-1)
        this._set_value(selection.map((day) => {
          const date = dates.find((date) => is_equal(from_date(date), day))
          return with_time(day, this._time_of(date ?? last))
        }))
        break
      }
    }
  }

  /** Cancels picking a started range, which keeps the picked value. */
  protected _on_cancel(): void {
    this._pending.value = null
  }

  protected override _on_close(): void {
    // like with Escape, an incomplete range is cancelled
    this._on_cancel()
  }

  /**
   * The day shown when nothing is picked, i.e. today, limited to `min_date`
   * and `max_date` (like in flatpickr).
   */
  readonly initial_date = computed<Day>(() => {
    return clamp_day(today(), this.min_day.value, this.max_day.value)
  })

  protected _calendar(): VNode {
    return (
      <CalendarControl
        mode={this.mode}
        selection={this.selection.value}
        on_select={(selection) => this._on_select(selection)}
        on_cancel={() => this._on_cancel()}
        is_selectable={this.is_selectable.value}
        next_selectable={this.next_selectable.value}
        min_day={this.min_day.value}
        max_day={this.max_day.value}
        initial_date={this.initial_date.value}
        markers={this.markers.value}
        first_weekday={to_weekday(this.values.first_day_of_week)}
        week_numbers={this.values.week_numbers}
        disabled={this.is_disabled.value}
      />
    )
  }

  /** Editors of times of picked dates (see datetime pickers). */
  protected _time_editors(): VNode | null {
    return null
  }

  protected _controls(): VNode {
    return (
      <div class={pickers_css.picker}>
        {this._calendar()}
        {this._time_editors()}
      </div>
    )
  }

  /** Updates the time of a picked date (or of the next picked date). */
  protected _change_time(index: number | null, value: Time): void {
    const dates = this.dates.peek()
    if (index == null || index >= dates.length) {
      this._pending_time.value = value
    } else {
      const updated = dates.map((date, i) => i == index ? with_time(from_date(date), value) : date)
      this._set_value(updated)
    }
  }

  protected _format_for_value(date: Date): string {
    return format_date(date, this._value_format)
  }
}

export namespace BaseDatePicker {
  export type Attrs = p.AttrsOf<Props>

  export type Props = PickerBase.Props & {
    value:          p.Property<DateLike | DateLike[] | null>
    min_date:       p.Property<DateLike | null>
    max_date:       p.Property<DateLike | null>
    disabled_dates: p.Property<DateLikeList | null>
    enabled_dates:  p.Property<DateLikeList | null>
    markers:        p.Property<DateMarker[]>
    first_day_of_week: p.Property<DayOfWeekLike>
    week_numbers:   p.Property<boolean>
    date_format:    p.Property<string>
  }
}

export interface BaseDatePicker extends BaseDatePicker.Attrs {}

export abstract class BaseDatePicker extends PickerBase {
  declare properties: BaseDatePicker.Props
  declare __view_type__: BaseDatePickerView

  static {
    this.define<BaseDatePicker.Props>(({Bool, Nullable}) => ({
      min_date:       [ Nullable(DateLike), null ],
      max_date:       [ Nullable(DateLike), null ],
      disabled_dates: [ Nullable(DateLikeList), null ],
      enabled_dates:  [ Nullable(DateLikeList), null ],
      markers:        [ List(Ref(DateMarker)), [] ],
      first_day_of_week: [ DayOfWeekLike, "monday" ],
      week_numbers:   [ Bool, false ],
      date_format:    [ Str, "Y-m-d" ],
    }))
  }
}
