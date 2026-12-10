import type {Day, SelectionMode, Weekday, Marker, MonthGridCell} from "core/util/calendar"
import {
  month_grid, weekdays, weekday, iso_week, to_date, today, add_months, is_equal, is_selected,
  compare, select, navigate, to_iso, to_day,
} from "core/util/calendar"
import {cls} from "core/vdom"
import type {VNode, TargetedEvent} from "core/vdom"
import type {GestureHandlers} from "core/ui_gestures"
import {UIGestures} from "core/ui_gestures"
import {NumberControl} from "./number"
import {SelectControl} from "./select"
import * as calendar_css from "styles/ui/calendar.css"

import {Component} from "preact"

export type CalendarControlProps = {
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

type CalendarControlState = {
  /** The focused day, which determines which month is shown. */
  focused: Day
  /** The first selected day, to follow changes of the selection made outside of the calendar. */
  first: string | null
  /** The day a range is being dragged to, if any. */
  drag_to: Day | null
}

/** At most this many markers are shown on a day (all are described in its tooltip). */
const max_markers = 3

/**
 * A month view of days with navigation between months, which allows picking
 * a day, a range of days (also by dragging) or multiple days. Follows the
 * WAI-ARIA date picker dialog pattern's grid, i.e. days are navigated with
 * the keyboard and only the focused day is in the tab order.
 *
 * Use with `styles/ui/calendar.css`, `styles/ui/select.css`, `styles/ui/number.css`,
 * `styles/buttons.css` and `styles/panes.css`.
 */
export class CalendarControl extends Component<CalendarControlProps, CalendarControlState> {
  protected _grid_el: HTMLDivElement | null = null
  protected _gestures: UIGestures | null = null

  /** Whether the focus should be moved to the focused day's button (after keyboard navigation). */
  protected _move_focus: boolean = false

  /** The day a range is dragged from, if any. */
  protected _drag_from: Day | null = null

  constructor(props: CalendarControlProps) {
    super(props)
    const {selection, initial_date} = props
    this.state = {
      focused: selection.length != 0 ? selection[0] : initial_date ?? today(),
      first: selection.length != 0 ? to_iso(selection[0]) : null,
      drag_to: null,
    }
  }

  /**
   * Follows changes of the selection made outside of the calendar (e.g. by typing
   * a date), when rendering, so that the change is visible immediately. Changes made
   * by picking a day are no-ops, because the picked day is already focused.
   */
  static override getDerivedStateFromProps(props: CalendarControlProps, state: CalendarControlState): Partial<CalendarControlState> | null {
    const {selection} = props
    const first = selection.length != 0 ? to_iso(selection[0]) : null
    if (first == state.first) {
      return null
    } else if (selection.length != 0 && !is_equal(selection[0], state.focused)) {
      return {first, focused: selection[0]}
    } else {
      return {first}
    }
  }

  get is_disabled(): boolean {
    return this.props.disabled ?? false
  }

  protected _is_selectable(date: Day): boolean {
    const {is_selectable} = this.props
    return is_selectable == null || is_selectable(date)
  }

  protected _set_focused(update: (date: Day) => Day): void {
    // functional update, so that quick successive changes aren't lost
    this.setState((state) => ({focused: update(state.focused)}))
  }

  go_to_month(n: number): void {
    this._set_focused((date) => add_months(date, n))
  }

  pick(date: Day): void {
    if (!this.is_disabled && this._is_selectable(date)) {
      const {mode, selection, on_select} = this.props
      this.setState({focused: date})
      on_select(select(mode, selection, date))
    }
  }

  /** The selectable day under the pointer, if any (with touch, events target where the touch started). */
  protected _day_at(event: PointerEvent): Day | null {
    const root = this._grid_el?.getRootNode()
    if (!(root instanceof Document || root instanceof ShadowRoot)) {
      return null
    }
    const el = root.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-date]")
    const date = el?.dataset.date != null ? to_day(el.dataset.date) : null
    return date != null && !this.is_disabled && this._is_selectable(date) ? date : null
  }

  // In range mode, a range can be selected by dragging from one day to another.

  protected _start_drag(event: PointerEvent): void {
    if (this.props.mode == "range") {
      const date = this._day_at(event)
      if (date != null) {
        this._drag_from = date
        this.setState({drag_to: date})
      }
    }
  }

  protected _update_drag(event: PointerEvent): void {
    if (this._drag_from != null) {
      const date = this._day_at(event)
      const {drag_to} = this.state
      if (date != null && (drag_to == null || !is_equal(date, drag_to))) {
        this.setState({drag_to: date})
      }
    }
  }

  protected _end_drag(event: PointerEvent | null): void {
    const from = this._drag_from
    if (from == null) {
      return
    }
    this._drag_from = null
    this.setState({drag_to: null})
    const to = event != null ? this._day_at(event) : null
    if (to == null) {
      return
    } else if (is_equal(from, to)) {
      this.pick(from) // releasing on the initial day is a click, which starts a range
    } else {
      this.setState({focused: to})
      this.props.on_select(compare(from, to) < 0 ? [from, to] : [to, from])
    }
  }

  protected _tap(event: PointerEvent): void {
    const date = this._day_at(event)
    if (date != null) {
      this.pick(date)
    }
  }

  /** Pointer interaction with days is handled by UIGestures. */
  protected readonly _gesture_handlers: GestureHandlers = {
    on_tap: (event) => this._tap(event.native),
    // quick successive taps (e.g. picking both ends of a range) are separate taps
    on_doubletap: (event) => this._tap(event.native),
    // a press (a pointer held still), like a pan, starts dragging a range
    on_press: (event) => this._start_drag(event.native),
    on_move: (event) => this._update_drag(event.native),
    on_pressup: (event) => {
      if (this._drag_from != null) {
        this._end_drag(event.native)
      } else {
        this._tap(event.native)
      }
    },
    on_pan_start: (event) => this._start_drag(event.native),
    on_pan: (event) => this._update_drag(event.native),
    on_pan_end: (event) => this._end_drag(event.native),
    on_pan_cancel: () => this._end_drag(null),
  }

  protected _grid_ref = (el: HTMLDivElement | null): void => {
    if (el !== this._grid_el) {
      this._gestures?.remove()
      this._gestures = null
      this._grid_el = el
      if (el != null) {
        this._gestures = new UIGestures(el, this._gesture_handlers)
        this._gestures.connect_signals()
      }
    }
  }

  override componentDidUpdate(): void {
    if (this._move_focus) {
      this._move_focus = false
      this._grid_el?.querySelector<HTMLElement>("[tabindex='0']")?.focus()
    }
  }

  override componentWillUnmount(): void {
    this._gestures?.remove()
    this._gestures = null
  }

  protected _on_key_down = (event: TargetedEvent<HTMLDivElement, KeyboardEvent>): void => {
    if (this.is_disabled) {
      return
    }
    const {focused} = this.state
    if (event.key == "Enter" || event.key == " ") {
      event.preventDefault()
      this.pick(focused)
      return
    }
    const {first_weekday = 0} = this.props
    const date = navigate(focused, event.key, {shift: event.shiftKey, first_weekday})
    if (date != null) {
      event.preventDefault()
      this._move_focus = true
      this.setState({focused: date})
    }
  }

  /** The ISO week number of a week of a month view, i.e. of its Thursday (any first weekday). */
  protected _week_number(week: readonly MonthGridCell[]): VNode {
    const thursday = week.find(({date}) => weekday(date) == 4)!
    const n = iso_week(thursday.date)
    return <div class={calendar_css.week_number} role="rowheader" aria-label={`Week ${n}`}>{n}</div>
  }

  protected _header(): VNode {
    const {locale = "en-US", disabled = false} = this.props
    const {year, month} = this.state.focused
    const month_label = new Intl.DateTimeFormat(locale, {month: "long"})
    const month_names = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((month) => month_label.format(to_date({year: 2023, month, day: 1})))
    return (
      <div class={calendar_css.header}>
        <button type="button" class={cls(calendar_css.nav, calendar_css.prev)} aria-label="Previous month" disabled={disabled} onClick={() => this.go_to_month(-1)}/>
        <div class={calendar_css.month_year}>
          <SelectControl
            options={month_names.map((label) => ({label}))}
            active={month - 1}
            title="Month"
            wheel="hover"
            disabled={disabled}
            on_change={(i) => this._set_focused((date) => add_months(date, i + 1 - date.month))}
          />
          <div class={calendar_css.year}>
            <NumberControl
              framed
              wheel="hover"
              value={year}
              on_change={(value) => value != null && this._set_focused((date) => add_months(date, 12*(value - date.year)))}
              low={1}
              high={9999}
              bounds="reject"
              step={1}
              on_step={(delta) => this.go_to_month(12*delta)}
              title="Year"
              disabled={disabled}
            />
          </div>
        </div>
        <button type="button" class={cls(calendar_css.nav, calendar_css.next)} aria-label="Next month" disabled={disabled} onClick={() => this.go_to_month(1)}/>
      </div>
    )
  }

  /** The selection, or a range being dragged in its place. */
  protected _shown(): readonly Day[] {
    const from = this._drag_from
    const {drag_to} = this.state
    if (from != null && drag_to != null && !is_equal(from, drag_to)) {
      return compare(from, drag_to) < 0 ? [from, drag_to] : [drag_to, from]
    } else {
      return this.props.selection
    }
  }

  render(): VNode {
    const {mode, first_weekday = 0, locale = "en-US", markers = () => [], disabled = false, week_numbers = false} = this.props
    const {focused} = this.state
    const {year, month} = focused

    const month_name = new Intl.DateTimeFormat(locale, {month: "long", year: "numeric"}).format(to_date({year, month, day: 1}))
    const weekday_name = new Intl.DateTimeFormat(locale, {weekday: "short"})
    const day_name = new Intl.DateTimeFormat(locale, {dateStyle: "full"})
    const current = today()

    // 2023-01-01 is a sunday, so that `weekday` can be used as an offset
    const weekday_names = weekdays(first_weekday).map((weekday) => weekday_name.format(to_date({year: 2023, month: 1, day: 1 + weekday})))

    const shown = this._shown()
    const range = mode == "range" && shown.length == 2 ? shown : null

    return (
      <div class={cls(calendar_css.calendar, week_numbers ? calendar_css.with_week_numbers : null)}>
        {this._header()}
        <div class={calendar_css.weekdays} aria-hidden="true">
          {week_numbers ? <div class={calendar_css.week_number}>Wk</div> : null}
          {weekday_names.map((name) => <div class={calendar_css.weekday}>{name}</div>)}
        </div>
        <div
          ref={this._grid_ref}
          class={cls(calendar_css.days, mode == "range" ? calendar_css.draggable : null)}
          role="grid"
          aria-label={month_name}
          onKeyDown={this._on_key_down}
        >
          {month_grid(year, month, first_weekday).map((week) => (
            <div class={calendar_css.week} role="row">
              {week_numbers ? this._week_number(week) : null}
              {week.map(({date, in_month}) => {
                const selectable = this._is_selectable(date)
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
                    onClick={(event) => event.detail == 0 && this.pick(date)}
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
}
