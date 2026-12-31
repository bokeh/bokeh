import {Widget, WidgetView} from "./widget"
import {DateMarker, DateLike, DateLikeList} from "./date_marker"
import {default_time} from "./base_date_picker"
import {to_specs, to_weekday, selectable_constraint, range_constraint, DayOfWeekLike} from "./date_specs"
import {DateFilter, RangeDates} from "./date_filters"
import type {StyleSheetLike} from "core/dom"
import type * as p from "core/properties"
import type {VNode} from "core/vdom"
import {cls, UIComponent} from "core/vdom"
import {Enum, Int, List, Ref, Tuple} from "core/kinds"
import type {Infer} from "core/kinds"
import {Clock} from "core/enums"
import {DayClick} from "core/bokeh_events"
import type {Day, DayRange, Time} from "core/util/calendar"
import {
  to_day, to_time, to_iso, to_iso_time, is_equal, clamp_day, today, markers_of,
  ranges_of, pending_of, time_to_seconds,
} from "core/util/calendar"
import type {DateConstraint} from "core/util/date_constraints"
import {color2css} from "core/util/color"
import {CalendarControl} from "ui/calendar"
import {TimeControl} from "ui/time"
import * as panes_css from "styles/panes.css"
import * as buttons_css from "styles/buttons.css"
import * as select_css from "styles/ui/select.css"
import * as number_css from "styles/ui/number.css"
import * as calendar_css from "styles/ui/calendar.css"
import * as time_css from "styles/ui/time.css"
import * as pickers_css from "styles/widgets/pickers.css"

import {signal, computed} from "@preact/signals"

export type CalendarMode = Infer<typeof CalendarMode>
export const CalendarMode = Enum("single", "multiple", "range", "ranges")

export type CalendarItem = DateLike | [DateLike, DateLike]

/** A day with a time (the time is irrelevant without time editors). */
type Point = {day: Day, time: Time}

/** A selected day (`from` equals `to`) or a range of days. */
type Item = {from: Point, to: Point}

function to_point(value: DateLike): Point | null {
  const day = to_day(value)
  return day != null ? {day, time: to_time(value) ?? default_time} : null
}

function same_days(item: Item, [from, to]: DayRange): boolean {
  return is_equal(item.from.day, from) && is_equal(item.to.day, to)
}

export class CalendarView extends WidgetView {
  declare readonly model: Calendar
  declare readonly signals: p.SignalsOf<Calendar.Props>
  declare readonly values: Calendar.Attrs

  override stylesheets(): StyleSheetLike[] {
    return [
      ...super.stylesheets(),
      panes_css.default, buttons_css.default, select_css.default, number_css.default,
      calendar_css.default, time_css.default, pickers_css.default,
    ]
  }

  get is_range_mode(): boolean {
    const {mode} = this.values
    return mode == "range" || mode == "ranges"
  }

  /** Selected items, parsed from the model's selection (invalid ones are skipped). */
  readonly items = computed<Item[]>(() => {
    const items: Item[] = []
    for (const value of this.values.selection) {
      const [from, to] = value instanceof Array ? [to_point(value[0]), to_point(value[1])] : [to_point(value), to_point(value)]
      if (from != null && to != null) {
        items.push({from, to})
      }
    }
    return items
  })

  /** In range modes, the start of a range being picked. */
  protected readonly _pending = signal<Day | null>(null)

  /** The days of the most recently picked item, whose times are edited. */
  protected readonly _active = signal<DayRange | null>(null)

  /** Times of the next picked item, if edited when no item is active. */
  protected readonly _next_times = signal<[Time, Time]>([default_time, default_time])

  /**
   * Days selected in the calendar (see `CalendarControl`). In `"range"` mode, a
   * started range replaces the selected one, which is kept in the selection
   * until the started range is complete (or restored, if cancelled).
   */
  readonly calendar_selection = computed<Day[]>(() => {
    const items = this.items.value
    if (this.is_range_mode) {
      const pending = this._pending.value
      if (pending != null && this.values.mode == "range") {
        return [pending]
      }
      const days = items.flatMap(({from, to}) => [from.day, to.day])
      return pending != null ? [...days, pending] : days
    } else {
      return items.map(({from}) => from.day)
    }
  })

  /**
   * The item whose times are edited, i.e. the most recently picked one, or the
   * last one (e.g. initially). There is none while a new range is being picked.
   */
  readonly active_item = computed<Item | null>(() => {
    if (this._pending.value != null) {
      return null
    }
    const items = this.items.value
    const active = this._active.value
    const found = active != null ? items.find((item) => same_days(item, active)) : undefined
    return found ?? items.at(-1) ?? null
  })

  readonly min_day = computed<Day | null>(() => {
    const {min_date} = this.values
    return min_date != null ? to_day(min_date) : null
  })

  readonly max_day = computed<Day | null>(() => {
    const {max_date} = this.values
    return max_date != null ? to_day(max_date) : null
  })

  /** Days that can be selected. */
  readonly constraint = computed(() => {
    const {min_date, max_date, disabled_dates, enabled_dates, allowed_dates} = this.values
    return selectable_constraint({min_date, max_date, disabled_dates, enabled_dates, allowed_dates})
  })

  /** Days that a range can include, or `null` if any. */
  readonly range_constraint = computed<DateConstraint | null>(() => {
    return range_constraint(this.values.range_dates, this.constraint.value)
  })

  readonly markers = computed(() => {
    // reading markers' attributes tracks them, so that changes to them are shown
    const specs = this.values.markers.map((marker) => {
      const {dates, label, color, css_classes} = marker
      return {dates: to_specs(dates), label, color: color != null ? color2css(color) : null, classes: css_classes}
    })
    return markers_of(specs)
  })

  /** The day shown when nothing is selected, i.e. today, limited to `min_date` and `max_date`. */
  readonly initial_date = computed<Day>(() => {
    return clamp_day(today(), this.min_day.value, this.max_day.value)
  })

  protected _format(point: Point): string {
    return this.values.time ? `${to_iso(point.day)}T${to_iso_time(point.time)}` : to_iso(point.day)
  }

  protected _set_items(items: Item[]): void {
    this.model.selection = items.map((item) => {
      return this.is_range_mode ? [this._format(item.from), this._format(item.to)] : this._format(item.from)
    })
  }

  /** Times of a new item, i.e. of the active item, or as edited before picking it. */
  protected _new_times(): [Time, Time] {
    const active = this.active_item.peek()
    return active != null ? [active.from.time, active.to.time] : this._next_times.peek()
  }

  protected _on_select(selection: Day[]): void {
    const items = this.items.peek()
    const [from_time, to_time] = this._new_times()

    // in "range" mode, the selected range is replaced when the started one is complete
    const pending = this.is_range_mode ? pending_of(selection) : null
    if (pending != null && this.values.mode == "range") {
      this._pending.value = pending
      this._active.value = null
      return
    }

    if (!this.is_range_mode) {
      // days keep their times
      const updated = selection.map((day) => items.find((item) => is_equal(item.from.day, day)) ?? {
        from: {day, time: from_time},
        to: {day, time: from_time},
      })
      const added = selection.find((day) => !items.some((item) => is_equal(item.from.day, day)))
      this._active.value = added != null ? [added, added] : null
      this._set_items(updated)
      return
    }

    const ranges = ranges_of(selection)
    // ranges keep times of their ends, e.g. when merged
    const updated = ranges.map(([from, to]) => {
      const start = items.find((item) => is_equal(item.from.day, from))?.from.time ?? from_time
      const end = items.find((item) => is_equal(item.to.day, to))?.to.time ?? to_time
      // a range within a day can't end before it starts
      const [a, b] = is_equal(from, to) && time_to_seconds(start) > time_to_seconds(end) ? [end, start] : [start, end]
      return {from: {day: from, time: a}, to: {day: to, time: b}}
    })
    const added = ranges.find((range) => !items.some((item) => same_days(item, range)))
    this._pending.value = pending
    if (added != null) {
      this._active.value = added
    } else if (pending != null || updated.length < items.length) {
      this._active.value = null
    }
    this._set_items(updated)
  }

  /** Cancels picking a started range, which keeps the selection. */
  protected _on_cancel(): void {
    this._pending.value = null
  }

  protected _change_time(end: "from" | "to", time: Time): void {
    const active = this.active_item.peek()
    if (active == null) {
      const times = [...this._next_times.peek()] as [Time, Time]
      times[end == "from" ? 0 : 1] = time
      this._next_times.value = times
    } else {
      const items = this.items.peek()
      const updated = items.map((item) => {
        if (item !== active) {
          return item
        } else if (this.is_range_mode) {
          return {...item, [end]: {day: item[end].day, time}}
        } else {
          return {from: {day: item.from.day, time}, to: {day: item.to.day, time}}
        }
      })
      this._set_items(updated)
    }
  }

  protected _time_row(label: string | null, value: Time, end: "from" | "to", min_time: Time | null = null, max_time: Time | null = null): VNode {
    const {seconds, clock, hour_increment, minute_increment, second_increment} = this.values
    return (
      <div class={pickers_css.time_row}>
        {label != null ? <span class={pickers_css.time_label}>{label}</span> : null}
        <TimeControl
          value={value}
          on_change={(value) => this._change_time(end, value)}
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

  protected _time_editors(): VNode | null {
    if (!this.values.time) {
      return null
    }
    const active = this.active_item.value
    const [from, to] = active != null ? [active.from.time, active.to.time] : this._next_times.value
    if (this.is_range_mode) {
      // a range within a day can't end before it starts
      const same_day = active != null && is_equal(active.from.day, active.to.day)
      return (
        <>
          {this._time_row("From", from, "from", null, same_day ? to : null)}
          {this._time_row("To", to, "to", same_day ? from : null, null)}
        </>
      )
    } else {
      return this._time_row(null, from, "from")
    }
  }

  protected _on_month_change(year: number, month: number): void {
    const current = this.model.month
    if (current == null || current[0] != year || current[1] != month) {
      this.model.month = [year, month]
    }
  }

  protected _on_day_click(date: Day): void {
    this.model.trigger_event(new DayClick(to_iso(date)))
  }

  override component(): VNode {
    const {mode, month, first_day_of_week, week_numbers} = this.values
    return (
      <UIComponent parent={this.resolved_props}>
        <div class={cls(pickers_css.picker, pickers_css.framed)}>
          <CalendarControl
            mode={mode}
            selection={this.calendar_selection.value}
            on_select={(selection) => this._on_select(selection)}
            on_cancel={() => this._on_cancel()}
            constraint={this.constraint.value}
            range_constraint={this.range_constraint.value}
            min_day={this.min_day.value}
            max_day={this.max_day.value}
            initial_date={this.initial_date.value}
            markers={this.markers.value}
            first_weekday={to_weekday(first_day_of_week)}
            week_numbers={week_numbers}
            month={month}
            on_month_change={(year, month) => this._on_month_change(year, month)}
            on_day_click={(date) => this._on_day_click(date)}
            disabled={this.is_disabled.value}
          />
          {this._time_editors()}
        </div>
      </UIComponent>
    )
  }
}

export namespace Calendar {
  export type Attrs = p.AttrsOf<Props>

  export type Props = Widget.Props & {
    mode:              p.Property<CalendarMode>
    selection:         p.Property<CalendarItem[]>
    month:             p.Property<[number, number] | null>
    time:              p.Property<boolean>
    min_date:          p.Property<DateLike | null>
    max_date:          p.Property<DateLike | null>
    disabled_dates:    p.Property<DateLikeList | null>
    enabled_dates:     p.Property<DateLikeList | null>
    allowed_dates:     p.Property<DateFilter | null>
    range_dates:       p.Property<RangeDates>
    markers:           p.Property<DateMarker[]>
    first_day_of_week: p.Property<DayOfWeekLike>
    week_numbers:      p.Property<boolean>
    hour_increment:    p.Property<number>
    minute_increment:  p.Property<number>
    second_increment:  p.Property<number>
    seconds:           p.Property<boolean>
    clock:             p.Property<Clock>
  }
}

export interface Calendar extends Calendar.Attrs {}

/**
 * A standalone calendar for selecting days, multiple days, a range of days or
 * multiple ranges, optionally with times.
 */
export class Calendar extends Widget {
  declare properties: Calendar.Props
  declare __view_type__: CalendarView

  static {
    this.prototype.default_view = CalendarView

    this.define<Calendar.Props>(({Bool, Nullable, Or, Positive}) => ({
      mode:              [ CalendarMode, "single" ],
      selection:         [ List(Or(DateLike, Tuple(DateLike, DateLike))), [] ],
      month:             [ Nullable(Tuple(Int, Int)), null ],
      time:              [ Bool, false ],
      min_date:          [ Nullable(DateLike), null ],
      max_date:          [ Nullable(DateLike), null ],
      disabled_dates:    [ Nullable(DateLikeList), null ],
      enabled_dates:     [ Nullable(DateLikeList), null ],
      allowed_dates:     [ Nullable(Ref(DateFilter)), null ],
      range_dates:       [ RangeDates, "allowed" ],
      markers:           [ List(Ref(DateMarker)), [] ],
      first_day_of_week: [ DayOfWeekLike, "monday" ],
      week_numbers:      [ Bool, false ],
      hour_increment:    [ Positive(Int), 1 ],
      minute_increment:  [ Positive(Int), 1 ],
      second_increment:  [ Positive(Int), 1 ],
      seconds:           [ Bool, false ],
      clock:             [ Clock, "24h" ],
    }))
  }
}
