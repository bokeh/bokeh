import type {Day, DayRange, SelectionMode, Weekday, Marker, MonthGridCell} from "core/util/calendar"
import {
  month_grid, weekdays, weekday, iso_week, to_date, today, add_months, is_equal, is_selected, clamp_day, days_in_month,
  compare, select, select_range, range_of, ranges_of, pending_of, navigate, to_iso, to_day,
} from "core/util/calendar"
import type {DateConstraint} from "core/util/date_constraints"
import {any_day} from "core/util/date_constraints"
import {clamp} from "core/util/math"
import {cls} from "core/vdom"
import type {VNode, TargetedEvent} from "core/vdom"
import type {GestureHandlers} from "core/ui_gestures"
import {UIGestures} from "core/ui_gestures"
import {NumberControl} from "./number"
import {SelectControl} from "./select"
import * as calendar_css from "styles/ui/calendar.css"

import {Component} from "preact"

const {floor} = Math

export type CalendarControlProps = {
  /** How days are selected. */
  mode: SelectionMode
  /**
   * Selected days. In range modes, these are ends of sorted, disjoint ranges
   * (i.e. `[from_1, to_1, from_2, to_2, ...]`), followed by the start of an
   * incomplete range, if any (see `ranges_of()`).
   */
  selection: readonly Day[]
  /** Called with the new selection when the user picks a day. */
  on_select: (selection: Day[]) => void
  /**
   * Called when the user cancels picking a started range with Escape, i.e. the
   * selection should be the same as before the range was started. If not given,
   * Escape doesn't cancel started ranges.
   */
  on_cancel?: () => void
  /**
   * Days that can be selected, by default any. Months without such days can't be
   * picked in the header and are skipped when moving by months.
   */
  constraint?: DateConstraint
  /**
   * In range modes, days that a range can include, by default any. After a range
   * is started, days that it can't reach (because of a day in between that it
   * can't include) can't be selected.
   */
  range_constraint?: DateConstraint | null
  /**
   * The first and the last day that can be shown, if limited, which limit
   * navigation to their months. They don't affect which days can be selected.
   */
  min_day?: Day | null
  max_day?: Day | null
  /** The first day of the week (see `Weekday`), by default Sunday. */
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
  /**
   * The shown month as `[year, month]` (months are 1-based). When given or
   * changed, the calendar shows this month, otherwise the month of the selection
   * or of `initial_date`.
   */
  month?: readonly [number, number] | null
  /** Called when the shown month changes, including initially. */
  on_month_change?: (year: number, month: number) => void
  /**
   * Called when the user clicks (taps or activates with the keyboard) a day,
   * including days that can't be selected, but not when the calendar is disabled.
   */
  on_day_click?: (date: Day) => void
}

/** A month as a number, to compare months easily. */
function month_index(year: number, month: number): number {
  return 12*year + (month - 1)
}

type CalendarControlState = {
  /** The focused day, which determines which month is shown. */
  focused: Day
  /** The first selected day, to follow changes of the selection made outside of the calendar. */
  first: string | null
  /** The day a range is being dragged to, if any. */
  drag_to: Day | null
  /** The day pointed at (hovered or navigated to with the keyboard) after starting a range by clicking, if any. */
  preview_to: Day | null
  /** The last `month` given in props, to follow its changes. */
  month: number | null
}

/** At most this many markers are shown on a day (all are described in its tooltip). */
const max_markers = 3

/**
 * A month view of days with navigation between months, which allows picking
 * a day, multiple days, a range of days or multiple ranges (also by dragging). Follows the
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
      preview_to: null,
      month: null,
    }
  }

  /**
   * Follows changes of the selection made outside of the calendar (e.g. by typing
   * a date), when rendering, so that the change is visible immediately. Changes made
   * by picking a day are no-ops, because the picked day is already focused. Then
   * follows changes of the shown month given in props.
   */
  static override getDerivedStateFromProps(props: CalendarControlProps, state: CalendarControlState): Partial<CalendarControlState> | null {
    const {selection, month = null} = props
    let {focused} = state
    const first = selection.length != 0 ? to_iso(selection[0]) : null
    if (first != state.first && selection.length != 0) {
      focused = selection[0]
    }
    const shown_month = month != null ? month_index(...month) : null
    if (shown_month != null && shown_month != state.month) {
      focused = add_months(focused, shown_month - month_index(focused.year, focused.month))
    }
    if (first == state.first && shown_month == state.month) {
      return null
    } else {
      return {first, month: shown_month, focused: is_equal(focused, state.focused) ? state.focused : focused}
    }
  }

  get is_disabled(): boolean {
    return this.props.disabled ?? false
  }

  protected get _constraint(): DateConstraint {
    return this.props.constraint ?? any_day
  }

  /**
   * Whether a day can be selected, i.e. it's allowed and, if a range is being
   * picked (by clicking or dragging), the range can reach it.
   */
  protected _is_selectable(date: Day): boolean {
    if (!this._constraint.allows(date)) {
      return false
    }
    const reach = this._reach()
    return reach == null || (compare(reach[0], date) <= 0 && compare(date, reach[1]) <= 0)
  }

  /** The start of a range being picked by clicking or dragging, if any. */
  protected _range_start(): Day | null {
    if (!this.is_range_mode) {
      return null
    }
    return this._drag_from ?? pending_of(this.props.selection)
  }

  /**
   * The farthest days, in both directions, that a range being picked can reach,
   * or `null` if it's not limited (or no range is being picked).
   */
  protected _reach(): DayRange | null {
    const {range_constraint = null} = this.props
    const start = range_constraint != null ? this._range_start() : null
    if (range_constraint == null || start == null) {
      return null
    }
    // it's needed for every shown day, so it's computed once per start
    const cached = this._reach_cache
    if (cached != null && cached.constraint === range_constraint && is_equal(cached.start, start)) {
      return cached.reach
    }
    const reach: DayRange = [range_constraint.extent(start, -1) ?? start, range_constraint.extent(start, 1) ?? start]
    this._reach_cache = {constraint: range_constraint, start, reach}
    return reach
  }

  protected _reach_cache: {constraint: DateConstraint, start: Day, reach: DayRange} | null = null

  protected _set_focused(update: (date: Day) => Day): void {
    // functional update, so that quick successive changes aren't lost
    this.setState((state) => ({focused: this._limit(update(state.focused), state.focused)}))
  }

  /** The first and the last month that can be shown, as numbers (see `month_index()`). */
  protected get _month_limits(): [number, number] {
    const {min_day = null, max_day = null} = this.props
    return [
      min_day != null ? month_index(min_day.year, min_day.month) : month_index(1, 1),
      max_day != null ? month_index(max_day.year, max_day.month) : month_index(9999, 12),
    ]
  }

  /**
   * Limits navigation to months of `min_day` and `max_day`. Moving beyond them goes
   * to the closest allowed day, or nowhere, if its month is already shown. All days
   * of shown months can be reached, even if they can't be selected.
   */
  protected _limit(date: Day, from: Day): Day {
    const [first, last] = this._month_limits
    const index = month_index(date.year, date.month)
    if (first <= index && index <= last) {
      return date
    }
    const {min_day = null, max_day = null} = this.props
    const limited = clamp_day(date, min_day ?? {year: 1, month: 1, day: 1}, max_day ?? {year: 9999, month: 12, day: 31})
    return limited.year == from.year && limited.month == from.month ? from : limited
  }

  /** Whether a month can be picked, i.e. it's within limits and has selectable days. */
  protected _is_month_enabled(index: number): boolean {
    const [first, last] = this._month_limits
    if (index < first || index > last) {
      return false
    }
    const date = this._constraint.next({year: floor(index/12), month: index%12 + 1, day: 1}, 1)
    return date != null && month_index(date.year, date.month) == index
  }

  /** The closest month after (1) or before (-1) the given day's that can be picked, if any. */
  protected _adjacent_month({year, month}: Day, direction: 1 | -1): number | null {
    const [first, last] = this._month_limits
    const index = month_index(year, month) + direction
    if (direction == 1 ? index > last : index < first) {
      return null
    }
    const adjacent = {year: floor(index/12), month: index%12 + 1}
    const day = direction == 1 ? 1 : days_in_month(adjacent.year, adjacent.month)
    const date = this._constraint.next({...adjacent, day}, direction)
    return date != null ? month_index(date.year, date.month) : null
  }

  /** The same day of the adjacent month (see `_adjacent_month()`), if any. */
  protected _move_month(date: Day, direction: 1 | -1): Day {
    const index = this._adjacent_month(date, direction)
    return index != null ? add_months(date, index - month_index(date.year, date.month)) : date
  }

  /** Shows the next (1) or the previous (-1) month. */
  go_to_month(direction: 1 | -1): void {
    this._set_focused((date) => this._move_month(date, direction))
  }

  protected _go_to_year(update: (year: number) => number): void {
    this._set_focused((date) => add_months(date, 12*(update(date.year) - date.year)))
  }

  /** Clicks a day, which picks it, if it's selectable. */
  activate(date: Day): void {
    if (!this.is_disabled) {
      this.props.on_day_click?.(date)
      this.pick(date)
    }
  }

  pick(date: Day): void {
    if (!this.is_disabled && this._is_selectable(date)) {
      const {mode, selection, on_select} = this.props
      this.setState({focused: date})
      on_select(select(mode, selection, date))
    }
  }

  /** The day under the pointer, if any (with touch, events target where the touch started). */
  protected _date_at(event: PointerEvent): Day | null {
    const root = this._grid_el?.getRootNode()
    if (!(root instanceof Document || root instanceof ShadowRoot)) {
      return null
    }
    const el = root.elementFromPoint(event.clientX, event.clientY)?.closest<HTMLElement>("[data-date]")
    return el?.dataset.date != null ? to_day(el.dataset.date) : null
  }

  /**
   * The day a range being picked would end at, when the pointer is over the given
   * day. Beyond the range's reach, it's the farthest selectable day it can reach
   * toward the pointer, so that dragging and previewing stop there.
   */
  protected _range_end_at(date: Day | null): Day | null {
    if (date == null || this.is_disabled || this._is_selectable(date)) {
      return date
    }
    const start = this._range_start()
    const reach = this._reach()
    if (start == null || reach == null) {
      return null
    }
    const direction = compare(date, start) < 0 ? -1 : 1
    const [from, to] = reach
    if (direction == 1 ? compare(date, to) <= 0 : compare(from, date) <= 0) {
      return null // within reach, but can't be selected
    }
    // the start is selectable, so searching back toward it finds a day
    const end = this._constraint.next(direction == 1 ? to : from, direction == 1 ? -1 : 1)
    return end != null && this._is_selectable(end) ? end : start
  }

  /** Whether ranges are picked, which can be also dragged. */
  get is_range_mode(): boolean {
    const {mode} = this.props
    return mode == "range" || mode == "ranges"
  }

  // In range modes, a range can be selected by dragging from one day to another.

  protected _start_drag(event: PointerEvent): void {
    if (this.is_range_mode) {
      // a dragged range starts anew, i.e. isn't limited by a range started by clicking
      const date = this._date_at(event)
      if (date != null && !this.is_disabled && this._constraint.allows(date)) {
        this._drag_from = date
        this.setState({drag_to: date})
      }
    }
  }

  protected _update_drag(event: PointerEvent): void {
    if (this._drag_from != null) {
      const date = this._range_end_at(this._date_at(event))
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
    // releasing over a day that can't be selected ends the range where it was dragged to
    const date = event != null ? this._date_at(event) : null
    const to = date != null ? this._range_end_at(date) ?? this.state.drag_to : null
    this._drag_from = null
    this.setState({drag_to: null})
    if (to == null) {
      return
    } else if (is_equal(from, to)) {
      this.activate(from) // releasing on the initial day is a click, which starts a range
    } else {
      const {mode, selection, on_select} = this.props
      this.setState({focused: to})
      on_select(select_range(mode as "range" | "ranges", selection, range_of(from, to)))
    }
  }

  protected _tap(event: PointerEvent): void {
    const date = this._date_at(event)
    if (date != null) {
      this.activate(date)
    }
  }

  // After a range is started by clicking, the range up to the hovered day is previewed.

  protected _on_pointer_move = (event: TargetedEvent<HTMLDivElement, PointerEvent>): void => {
    if (!this.is_range_mode || event.pointerType == "touch" || this._drag_from != null) {
      return
    }
    const date = this._range_end_at(this._date_at(event))
    const {preview_to} = this.state
    if (date == null ? preview_to != null : preview_to == null || !is_equal(date, preview_to)) {
      this.setState({preview_to: date})
    }
  }

  protected _on_pointer_leave = (): void => {
    if (this.state.preview_to != null) {
      this.setState({preview_to: null})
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

  /** Notifies about the shown month, if it isn't the one given in props. */
  protected _notify_month(prev: Day | null): void {
    const {focused} = this.state
    const {month = null, on_month_change} = this.props
    const shown = month_index(focused.year, focused.month)
    const changed = prev == null || shown != month_index(prev.year, prev.month)
    if (changed && (month == null || month_index(...month) != shown)) {
      on_month_change?.(focused.year, focused.month)
    }
  }

  override componentDidMount(): void {
    this._notify_month(null)
  }

  override componentDidUpdate(_prev_props: CalendarControlProps, prev_state: CalendarControlState): void {
    this._notify_month(prev_state.focused)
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
    if (this.is_disabled || event.defaultPrevented) {
      return
    }
    if (event.key == "Escape") {
      this._escape(event)
      return
    }
    const {focused} = this.state
    if (event.key == "Enter" || event.key == " ") {
      event.preventDefault()
      this.activate(focused)
      return
    }
    const {first_weekday = 7} = this.props
    const target = (() => {
      // like buttons in the header
      if (!event.shiftKey && (event.key == "PageUp" || event.key == "PageDown")) {
        return this._move_month(focused, event.key == "PageUp" ? -1 : 1)
      } else {
        return navigate(focused, event.key, {shift: event.shiftKey, first_weekday})
      }
    })()
    if (target != null) {
      event.preventDefault()
      const date = this._limit(target, focused)
      this._move_focus = true
      this.setState({focused: date, preview_to: this._is_selectable(date) ? date : null})
    }
  }

  /**
   * Escape cancels dragging a range (like a cancelled pan, see `_end_drag()`), or else
   * picking a started range. Then it's handled, e.g. it doesn't close a pane.
   */
  protected _escape(event: KeyboardEvent): void {
    if (this._drag_from != null) {
      event.preventDefault()
      this._end_drag(null)
      return
    }
    const {on_cancel, selection} = this.props
    if (on_cancel != null && this.is_range_mode && pending_of(selection) != null) {
      event.preventDefault()
      on_cancel()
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
    const {focused} = this.state
    const {year, month} = focused
    const [first, last] = this._month_limits
    const [first_year, last_year] = [floor(first/12), floor(last/12)]
    const month_label = new Intl.DateTimeFormat(locale, {month: "long"})
    const month_names = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((month) => month_label.format(to_date({year: 2023, month, day: 1})))
    return (
      <div class={calendar_css.header}>
        <button type="button" class={cls(calendar_css.nav, calendar_css.prev)} aria-label="Previous month" disabled={disabled || this._adjacent_month(focused, -1) == null} onClick={() => this.go_to_month(-1)}/>
        <div class={calendar_css.month_year}>
          <SelectControl
            options={month_names.map((label, i) => ({label, disabled: !this._is_month_enabled(month_index(year, i + 1))}))}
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
              on_change={(value) => value != null && this._go_to_year(() => value)}
              low={first_year}
              high={last_year}
              bounds="reject"
              step={1}
              can_increment={year < last_year}
              can_decrement={year > first_year}
              on_step={(delta) => this._go_to_year((year) => clamp(year + delta, first_year, last_year))}
              title="Year"
              disabled={disabled}
            />
          </div>
        </div>
        <button type="button" class={cls(calendar_css.nav, calendar_css.next)} aria-label="Next month" disabled={disabled || this._adjacent_month(focused, 1) == null} onClick={() => this.go_to_month(1)}/>
      </div>
    )
  }

  /** The selection, including a range being dragged. */
  protected _shown(): readonly Day[] {
    const from = this._drag_from
    const {drag_to} = this.state
    const {mode, selection} = this.props
    if (from != null && drag_to != null && !is_equal(from, drag_to)) {
      return select_range(mode as "range" | "ranges", selection, range_of(from, drag_to))
    } else {
      return selection
    }
  }

  render(): VNode {
    const {mode, first_weekday = 7, locale = "en-US", markers = () => [], disabled = false, week_numbers = false} = this.props
    const {focused} = this.state
    const {year, month} = focused

    const month_name = new Intl.DateTimeFormat(locale, {month: "long", year: "numeric"}).format(to_date({year, month, day: 1}))
    const weekday_name = new Intl.DateTimeFormat(locale, {weekday: "short"})
    const day_name = new Intl.DateTimeFormat(locale, {dateStyle: "full"})
    const current = today()

    // 2023-01-01 is a Sunday, so that `weekday` (1 is Monday) can be used as an offset
    const weekday_names = weekdays(first_weekday).map((weekday) => weekday_name.format(to_date({year: 2023, month: 1, day: 1 + weekday})))

    const shown = this._shown()
    const ranges = this.is_range_mode ? ranges_of(shown) : []
    const range_at = (date: Day): DayRange | null => {
      return ranges.find(([from, to]) => compare(from, date) <= 0 && compare(date, to) <= 0) ?? null
    }

    // A started range (i.e. its first day) and the range it would become, up to the pointed day.
    const {preview_to} = this.state
    const pending = this.is_range_mode && this._drag_from == null && !disabled ? pending_of(shown) : null
    const preview = pending != null ? range_of(pending, preview_to ?? pending) : null
    const in_preview = (date: Day): boolean => {
      return preview != null && compare(preview[0], date) <= 0 && compare(date, preview[1]) <= 0
    }

    return (
      <div class={cls(calendar_css.calendar, week_numbers ? calendar_css.with_week_numbers : null)}>
        {this._header()}
        <div class={calendar_css.weekdays} aria-hidden="true">
          {week_numbers ? <div class={calendar_css.week_number}>Wk</div> : null}
          {weekday_names.map((name) => <div class={calendar_css.weekday}>{name}</div>)}
        </div>
        <div
          ref={this._grid_ref}
          class={cls(calendar_css.days, this.is_range_mode ? calendar_css.draggable : null)}
          role="grid"
          aria-label={month_name}
          onKeyDown={this._on_key_down}
          onPointerMove={this._on_pointer_move}
          onPointerLeave={this._on_pointer_leave}
        >
          {month_grid(year, month, first_weekday).map((week) => (
            <div class={calendar_css.week} role="row">
              {week_numbers ? this._week_number(week) : null}
              {week.map(({date, in_month}) => {
                const selectable = this._is_selectable(date)
                const selected = is_selected(mode, shown, date)
                const committed = range_at(date)
                const previewed = committed == null && in_preview(date)
                const range = committed ?? (previewed ? preview : null)
                const range_start = range != null && is_equal(date, range[0])
                const range_end = range != null && is_equal(date, range[1])
                const preview_end = previewed && pending != null && !is_equal(date, pending) && (range_start || range_end)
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
                      (committed != null ? range_start || range_end : selected && !preview_end) ? calendar_css.selected : null,
                      range != null ? calendar_css.in_range : null,
                      previewed ? calendar_css.preview : null,
                      preview_end ? calendar_css.preview_end : null,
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
                    onClick={(event) => event.detail == 0 && this.activate(date)}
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
