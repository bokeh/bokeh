import type {Day, SelectionMode, Weekday, Time, TimeUnit, Meridiem, Marker, MonthGridCell} from "./calendar"
import {
  month_grid, weekdays, weekday, iso_week, to_date, today, add_months, is_equal, is_selected,
  compare, select, navigate, to_iso, to_day, step_time, clamp_time, to_12h, from_12h,
} from "./calendar"
import {cls} from "../vdom"
import type {GestureHandlers} from "../ui_gestures"
import {UIGestures} from "../ui_gestures"
import {NumberControl} from "../../ui/number"
import {SelectControl} from "../../ui/select"
import * as calendar_css from "styles/calendar.css"

import type {VNode, TargetedKeyboardEvent} from "preact"
import {useEffect, useLayoutEffect, useRef, useState} from "preact/hooks"

export {calendar_css}

export type CalendarProps = {
  /** How days are selected. */
  mode: SelectionMode
  /**
   * Selected days. In range mode, an incomplete range has one day and a
   * complete range two (possibly equal) days.
   */
  selection: readonly Day[]
  /** Called with the new selection when the user picks a day. */
  on_select: (selection: Day[]) => void
  /** Whether a day can be selected, e.g. given `min_date` and `max_date`. */
  is_selectable?: (date: Day) => boolean
  /** The first day of the week, 0 (default) is Sunday. */
  first_weekday?: Weekday
  /** Locale of month and weekday names. Defaults to `"en-US"`. */
  locale?: string
  /** The day that is initially shown and focused, if nothing is selected. */
  initial_date?: Day
  /** Markers of a day, e.g. holidays. */
  markers?: (date: Day) => readonly Marker[]
  /** Whether the calendar is disabled, i.e. shown, but doesn't allow any interaction. */
  disabled?: boolean
  /** Whether to show ISO 8601 week numbers in front of weeks. */
  week_numbers?: boolean
}

/** The ISO week number of a week of a month view, i.e. of its Thursday (any first weekday). */
function week_number(week: readonly MonthGridCell[]): VNode {
  const thursday = week.find(({date}) => weekday(date) == 4)!
  const n = iso_week(thursday.date)
  return <div class={calendar_css.week_number} role="rowheader" aria-label={`Week ${n}`}>{n}</div>
}

/** At most this many markers are shown on a day (all are described in its tooltip). */
const max_markers = 3

/**
 * A month view of days with navigation between months, which allows picking
 * a day, a range of days or multiple days.
 */
export function Calendar(props: CalendarProps): VNode {
  const {mode, selection, on_select, is_selectable = () => true, first_weekday = 0, locale = "en-US", markers = () => [], disabled = false, week_numbers = false} = props

  // The focused day determines which month is shown.
  const [focused, set_focused] = useState<Day>(() => selection.length != 0 ? selection[0] : props.initial_date ?? today())
  // Whether the focus should be moved to the focused day's button (after keyboard navigation).
  const move_focus = useRef(false)
  const grid_ref = useRef<HTMLDivElement>(null)

  // Follow changes of the selection made outside of the calendar (e.g. by typing a date),
  // when rendering, so that the change is visible immediately. Changes made by picking a
  // day are no-ops, because the picked day is already focused.
  const first = selection.length != 0 ? to_iso(selection[0]) : null
  const last_first = useRef(first)
  if (last_first.current != first) {
    last_first.current = first
    if (selection.length != 0 && !is_equal(selection[0], focused)) {
      set_focused(selection[0])
    }
  }

  useEffect(() => {
    if (move_focus.current) {
      move_focus.current = false
      grid_ref.current?.querySelector<HTMLElement>("[tabindex='0']")?.focus()
    }
  })

  const {year, month} = focused
  const month_name = new Intl.DateTimeFormat(locale, {month: "long", year: "numeric"}).format(to_date({year, month, day: 1}))
  const month_label = new Intl.DateTimeFormat(locale, {month: "long"})
  const month_names = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((month) => month_label.format(to_date({year: 2023, month, day: 1})))
  const weekday_name = new Intl.DateTimeFormat(locale, {weekday: "short"})
  const day_name = new Intl.DateTimeFormat(locale, {dateStyle: "full"})
  const current = today()

  // A sunday, so that `weekday` can be used as an offset.
  const weekday_names = weekdays(first_weekday).map((weekday) => weekday_name.format(to_date({year: 2023, month: 1, day: 1 + weekday})))

  const pick = (date: Day) => {
    if (!disabled && is_selectable(date)) {
      set_focused(date)
      on_select(select(mode, selection, date))
    }
  }

  // In range mode, a range can be selected by dragging from one day to another.
  const drag = useRef<Day | null>(null)
  const [drag_to, set_drag_to] = useState<Day | null>(null)

  /** The selectable day under the pointer, if any (with touch, events target where the touch started). */
  const day_at = (event: PointerEvent): Day | null => {
    const root = grid_ref.current?.getRootNode()
    if (!(root instanceof Document || root instanceof ShadowRoot)) {
      return null
    }
    const el = root.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-date]")
    const date = el?.dataset.date != null ? to_day(el.dataset.date) : null
    return date != null && !disabled && is_selectable(date) ? date : null
  }

  const start_drag = (event: PointerEvent) => {
    if (mode == "range") {
      const date = day_at(event)
      if (date != null) {
        drag.current = date
        set_drag_to(date)
      }
    }
  }

  const update_drag = (event: PointerEvent) => {
    if (drag.current != null) {
      const date = day_at(event)
      if (date != null && (drag_to == null || !is_equal(date, drag_to))) {
        set_drag_to(date)
      }
    }
  }

  const end_drag = (event: PointerEvent | null) => {
    const from = drag.current
    if (from == null) {
      return
    }
    drag.current = null
    set_drag_to(null)
    const to = event != null ? day_at(event) : null
    if (to == null) {
      return
    } else if (is_equal(from, to)) {
      pick(from) // releasing on the initial day is a click, which starts a range
    } else {
      set_focused(to)
      on_select(compare(from, to) < 0 ? [from, to] : [to, from])
    }
  }

  // Pointer interaction is handled by UIGestures, which reads the latest handlers.
  const gestures_ref = useRef<GestureHandlers>({})
  gestures_ref.current = {
    on_tap: (event) => {
      const date = day_at(event.native)
      if (date != null) {
        pick(date)
      }
    },
    // quick successive taps (e.g. picking both ends of a range) are separate taps
    on_doubletap: (event) => gestures_ref.current.on_tap?.(event),
    // a press (a pointer held still), like a pan, starts dragging a range
    on_press: (event) => start_drag(event.native),
    on_move: (event) => update_drag(event.native),
    on_pressup: (event) => {
      if (drag.current != null) {
        end_drag(event.native)
      } else {
        gestures_ref.current.on_tap?.(event)
      }
    },
    on_pan_start: (event) => start_drag(event.native),
    on_pan: (event) => update_drag(event.native),
    on_pan_end: (event) => end_drag(event.native),
    on_pan_cancel: () => end_drag(null),
  }

  useLayoutEffect(() => {
    const {current: grid} = grid_ref
    if (grid == null) {
      return
    }
    const handlers: GestureHandlers = {
      on_tap: (event) => gestures_ref.current.on_tap?.(event),
      on_doubletap: (event) => gestures_ref.current.on_doubletap?.(event),
      on_press: (event) => gestures_ref.current.on_press?.(event),
      on_move: (event) => gestures_ref.current.on_move?.(event),
      on_pressup: (event) => gestures_ref.current.on_pressup?.(event),
      on_pan_start: (event) => gestures_ref.current.on_pan_start?.(event),
      on_pan: (event) => gestures_ref.current.on_pan?.(event),
      on_pan_end: (event) => gestures_ref.current.on_pan_end?.(event),
      on_pan_cancel: (event) => gestures_ref.current.on_pan_cancel?.(event),
    }
    const gestures = new UIGestures(grid, handlers)
    gestures.connect_signals()
    return () => gestures.remove()
  }, [])

  // functional update, so that quick successive clicks aren't lost
  const go_to_month = (n: number) => set_focused((date) => add_months(date, n))

  const on_key_down = (event: TargetedKeyboardEvent<HTMLDivElement>) => {
    if (disabled) {
      return
    }
    if (event.key == "Enter" || event.key == " ") {
      event.preventDefault()
      pick(focused)
      return
    }
    const date = navigate(focused, event.key, {shift: event.shiftKey, first_weekday})
    if (date != null) {
      event.preventDefault()
      move_focus.current = true
      set_focused(date)
    }
  }

  // a range being dragged is shown in place of the selection
  const dragged = drag.current != null && drag_to != null && !is_equal(drag.current, drag_to)
    ? (compare(drag.current, drag_to) < 0 ? [drag.current, drag_to] : [drag_to, drag.current])
    : null
  const shown = dragged ?? selection
  const range = mode == "range" && shown.length == 2 ? shown : null

  return (
    <div class={cls(calendar_css.calendar, week_numbers ? calendar_css.with_week_numbers : null)}>
      <div class={calendar_css.header}>
        <button type="button" class={cls(calendar_css.nav, calendar_css.prev)} aria-label="Previous month" disabled={disabled} onClick={() => go_to_month(-1)}/>
        <div class={calendar_css.month_year}>
          <SelectControl
            options={month_names.map((label) => ({label}))}
            active={month - 1}
            title="Month"
            wheel="hover"
            disabled={disabled}
            on_change={(i) => set_focused((date) => add_months(date, i + 1 - date.month))}
          />
          <div class={calendar_css.year}>
            <NumberControl
              framed
              wheel="hover"
              value={year}
              on_change={(value) => value != null && set_focused((date) => add_months(date, 12*(value - date.year)))}
              low={1}
              high={9999}
              bounds="reject"
              step={1}
              on_step={(delta) => go_to_month(12*delta)}
              title="Year"
              disabled={disabled}
            />
          </div>
        </div>
        <button type="button" class={cls(calendar_css.nav, calendar_css.next)} aria-label="Next month" disabled={disabled} onClick={() => go_to_month(1)}/>
      </div>
      <div class={calendar_css.weekdays} aria-hidden="true">
        {week_numbers ? <div class={calendar_css.week_number}>Wk</div> : null}
        {weekday_names.map((name) => <div class={calendar_css.weekday}>{name}</div>)}
      </div>
      <div
        ref={grid_ref}
        class={cls(calendar_css.days, mode == "range" ? calendar_css.draggable : null)}
        role="grid"
        aria-label={month_name}
        onKeyDown={on_key_down}
      >
        {month_grid(year, month, first_weekday).map((week) => (
          <div class={calendar_css.week} role="row">
            {week_numbers ? week_number(week) : null}
            {week.map(({date, in_month}) => {
              const selectable = is_selectable(date)
              const selected = is_selected(mode, shown, date)
              const range_start = range != null && is_equal(date, range[0])
              const range_end = range != null && is_equal(date, range[1])
              const in_range = range != null && compare(range[0], date) < 0 && compare(date, range[1]) < 0
              const day_markers = markers(date)
              const labels = day_markers.map((marker) => marker.label).filter((label) => label != null && label != "")
              const name = day_name.format(to_date(date))
              return (
                <button
                  type="button"
                  role="gridcell"
                  class={cls(
                    calendar_css.day,
                    !in_month ? calendar_css.other_month : null,
                    is_equal(date, current) ? calendar_css.today : null,
                    selected && !in_range ? calendar_css.selected : null,
                    in_range ? calendar_css.in_range : null,
                    range_start ? calendar_css.range_start : null,
                    range_end ? calendar_css.range_end : null,
                    day_markers.length != 0 ? calendar_css.marked : null,
                    ...day_markers.flatMap((marker) => marker.classes ?? []),
                  )}
                  data-date={to_iso(date)}
                  title={labels.length != 0 ? labels.join("\n") : undefined}
                  aria-label={labels.length != 0 ? `${name}, ${labels.join(", ")}` : name}
                  aria-selected={selected}
                  aria-disabled={!selectable}
                  tabIndex={is_equal(date, focused) ? 0 : -1}
                  disabled={disabled}
                  // pointer clicks are handled as taps, these are e.g. from assistive technology
                  onClick={(event) => event.detail == 0 && pick(date)}
                >
                  {date.day}
                  {day_markers.length != 0 && (
                    <span class={calendar_css.markers} aria-hidden="true">
                      {day_markers.slice(0, max_markers).map((marker) => (
                        <span class={calendar_css.marker} style={marker.color != null ? {"--marker-color": marker.color} : undefined}/>
                      ))}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
        ))}
      </div>
    </div>
  )
}

export type TimeProps = {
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

/**
 * Editors of hours, minutes and optionally seconds of a time of day. Each can
 * be stepped with buttons or arrow keys, or typed in.
 */
export function TimeEditor(props: TimeProps): VNode {
  const {value, on_change, seconds = false, clock = "24h", disabled = false} = props
  const {min_time = null, max_time = null} = props
  const increments: {[unit in TimeUnit]: number} = {
    hour: props.hour_increment ?? 1,
    minute: props.minute_increment ?? 1,
    second: props.second_increment ?? 1,
  }

  const change = (time: Time) => {
    if (!disabled) {
      on_change(clamp_time(time, min_time, max_time))
    }
  }
  const step = (unit: TimeUnit, delta: number) => change(step_time(value, unit, delta, increments[unit]))

  const pad = (n: number) => `${n}`.padStart(2, "0")
  const twelve = clock == "12h"
  const {hour: hour_12, meridiem} = to_12h(value.hour)

  // typed values are within the field's bounds (see below)
  const set_field = (unit: TimeUnit, n: number) => {
    change(unit == "hour" ? {...value, hour: twelve ? from_12h(n, meridiem) : n} : {...value, [unit]: n})
  }

  // a function and not a component, so that inputs aren't remounted (and don't lose focus) on changes
  const field = (unit: TimeUnit, shown: number) => {
    const [low, high] = unit != "hour" ? [0, 59] : twelve ? [1, 12] : [0, 23]
    return (
      <NumberControl
        framed
        wheel="hover"
        value={shown}
        on_change={(n) => n != null && set_field(unit, n)}
        format={pad}
        low={low}
        high={high}
        bounds="reject"
        step={1}
        // steps carry over to other units, e.g. minutes to hours
        on_step={(delta) => step(unit, delta)}
        title={unit}
        disabled={disabled}
      />
    )
  }

  const toggle_meridiem = () => {
    const other: Meridiem = meridiem == "AM" ? "PM" : "AM"
    change({...value, hour: from_12h(hour_12, other)})
  }

  return (
    <div class={calendar_css.time} role="group" aria-label="Time">
      {field("hour", twelve ? hour_12 : value.hour)}
      <div class={calendar_css.separator}>:</div>
      {field("minute", value.minute)}
      {seconds ? <div class={calendar_css.separator}>:</div> : null}
      {seconds ? field("second", value.second) : null}
      {twelve ? (
        <button type="button" class={calendar_css.meridiem} disabled={disabled} onClick={toggle_meridiem}>{meridiem}</button>
      ) : null}
    </div>
  )
}
