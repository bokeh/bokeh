/**
 * Calendar logic of date pickers, independent of rendering.
 *
 * Dates are represented as calendar days (year, month, day), so that this
 * module doesn't depend on time zones. Conversion from `Date` objects and
 * timestamps uses local time.
 */

import {isString, isNumber, isArray} from "./types"

const {floor, min, max, ceil} = Math

export type Day = {
  readonly year: number
  /** 1-based month, i.e. 1 is January. */
  readonly month: number
  /** 1-based day of the month. */
  readonly day: number
}

/** A day of the week, numbered like in ISO 8601, i.e. 1 is Monday and 7 is Sunday. */
export type Weekday = 1 | 2 | 3 | 4 | 5 | 6 | 7

export function day(year: number, month: number, day: number): Day {
  return {year, month, day}
}

export function is_leap_year(year: number): boolean {
  return (year % 4 == 0 && year % 100 != 0) || year % 400 == 0
}

export function days_in_month(year: number, month: number): number {
  switch (month) {
    case 2: return is_leap_year(year) ? 29 : 28
    case 4: case 6: case 9: case 11: return 30
    default: return 31
  }
}

/** Days since 1970-01-01, which allows simple arithmetic and comparison. */
export function to_ordinal({year, month, day}: Day): number {
  // https://howardhinnant.github.io/date_algorithms.html#days_from_civil
  const y = month <= 2 ? year - 1 : year
  const era = floor(y / 400)
  const yoe = y - era*400
  const doy = floor((153*(month + (month > 2 ? -3 : 9)) + 2) / 5) + day - 1
  const doe = yoe*365 + floor(yoe/4) - floor(yoe/100) + doy
  return era*146097 + doe - 719468
}

export function from_ordinal(ordinal: number): Day {
  // https://howardhinnant.github.io/date_algorithms.html#civil_from_days
  const z = ordinal + 719468
  const era = floor(z / 146097)
  const doe = z - era*146097
  const yoe = floor((doe - floor(doe/1460) + floor(doe/36524) - floor(doe/146096)) / 365)
  const doy = doe - (365*yoe + floor(yoe/4) - floor(yoe/100))
  const mp = floor((5*doy + 2) / 153)
  const d = doy - floor((153*mp + 2) / 5) + 1
  const m = mp < 10 ? mp + 3 : mp - 9
  return {year: yoe + era*400 + (m <= 2 ? 1 : 0), month: m, day: d}
}

export function weekday(date: Day): Weekday {
  // 1970-01-01 was a Thursday
  return ((to_ordinal(date) % 7 + 10) % 7 + 1) as Weekday
}

export function compare(a: Day, b: Day): number {
  return to_ordinal(a) - to_ordinal(b)
}

/** The closest day not before `min_day` and not after `max_day`, if given. */
export function clamp_day(date: Day, min_day: Day | null, max_day: Day | null): Day {
  if (min_day != null && compare(date, min_day) < 0) {
    return min_day
  } else if (max_day != null && compare(date, max_day) > 0) {
    return max_day
  } else {
    return date
  }
}

export function is_equal(a: Day, b: Day): boolean {
  return a.year == b.year && a.month == b.month && a.day == b.day
}

export function add_days(date: Day, n: number): Day {
  return from_ordinal(to_ordinal(date) + n)
}

/**
 * Adds months, keeping the day of the month, unless the target month is
 * shorter, e.g. one month after January 31 is the last day of February.
 */
export function add_months(date: Day, n: number): Day {
  const index = date.year*12 + (date.month - 1) + n
  const year = floor(index / 12)
  const month = index - year*12 + 1
  return {year, month, day: min(date.day, days_in_month(year, month))}
}

export function today(): Day {
  return from_date(new Date())
}

export function from_date(date: Date): Day {
  return {year: date.getFullYear(), month: date.getMonth() + 1, day: date.getDate()}
}

export function to_date({year, month, day}: Day): Date {
  return new Date(year, month - 1, day)
}

/** Formats a day as ISO 8601 date (`YYYY-MM-DD`). */
export function to_iso({year, month, day}: Day): string {
  const pad = (n: number, width: number) => `${n}`.padStart(width, "0")
  return `${pad(year, 4)}-${pad(month, 2)}-${pad(day, 2)}`
}

const iso_date = /^(\d{4})-(\d{2})-(\d{2})/

/**
 * Converts a timestamp (milliseconds since the epoch) to a local date with the
 * same wall-clock time as the timestamp has in UTC.
 *
 * Bokeh's timestamps (e.g. Python's naive datetimes) represent wall-clock time
 * in UTC, so they have to be shown the same in all time zones, and written back
 * unchanged (as wall-clock time, see `format_date()`).
 */
export function from_timestamp(timestamp: number): Date {
  const utc = new Date(timestamp)
  const date = new Date(
    utc.getUTCFullYear(), utc.getUTCMonth(), utc.getUTCDate(),
    utc.getUTCHours(), utc.getUTCMinutes(), utc.getUTCSeconds(), utc.getUTCMilliseconds(),
  )
  date.setFullYear(utc.getUTCFullYear()) // otherwise years 0-99 are 1900-1999
  return date
}

/**
 * Converts a date like value (`Date`, timestamp in milliseconds or a string
 * starting with an ISO 8601 date) to a day, or `null` if it isn't valid.
 * Timestamps represent wall-clock time in UTC (see `from_timestamp()`).
 */
export function to_day(value: Date | string | number): Day | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : from_date(value)
  } else if (isNumber(value)) {
    if (!Number.isFinite(value)) {
      return null
    }
    const date = new Date(value)
    return {year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate()}
  } else {
    const match = iso_date.exec(value.trim())
    if (match == null) {
      return null
    }
    const [, y, m, d] = match
    const date = {year: Number(y), month: Number(m), day: Number(d)}
    const valid = 1 <= date.month && date.month <= 12 && 1 <= date.day && date.day <= days_in_month(date.year, date.month)
    return valid ? date : null
  }
}

export type MonthGridCell = {
  readonly date: Day
  /** Whether the day belongs to the displayed month. */
  readonly in_month: boolean
}

/**
 * Days shown in a month view, i.e. 6 weeks starting on `first_weekday` on
 * or before the first day of the month, including days of the neighboring
 * months. The number of weeks is fixed, so that the view's height doesn't
 * change between months.
 */
export function month_grid(year: number, month: number, first_weekday: Weekday = 7): MonthGridCell[][] {
  const first = day(year, month, 1)
  const offset = (weekday(first) - first_weekday + 7) % 7
  const start = to_ordinal(first) - offset
  const weeks: MonthGridCell[][] = []
  for (let w = 0; w < 6; w++) {
    const week: MonthGridCell[] = []
    for (let d = 0; d < 7; d++) {
      const date = from_ordinal(start + w*7 + d)
      week.push({date, in_month: date.year == year && date.month == month})
    }
    weeks.push(week)
  }
  return weeks
}

/** Weekdays in the order shown in a month view. */
export function weekdays(first_weekday: Weekday = 7): Weekday[] {
  return [0, 1, 2, 3, 4, 5, 6].map((i) => ((first_weekday - 1 + i) % 7 + 1) as Weekday)
}

type DateLike = Date | string | number

/** A date, or an inclusive range of dates, like in `disabled_dates` and `enabled_dates`. */
/**
 * The ISO 8601 week number of a day, i.e. weeks start on Monday and the first
 * week of a year is the one with its first Thursday (so a few days at the
 * start or the end of a year may belong to a week of the adjacent year).
 */
export function iso_week(date: Day): number {
  // the Thursday of the (Monday based) week determines its year
  const thursday = add_days(date, 4 - weekday(date))
  const day_of_year = to_ordinal(thursday) - to_ordinal(day(thursday.year, 1, 1)) + 1
  return ceil(day_of_year/7)
}

export type DateSpec = DateLike | [DateLike, DateLike] | {from: DateLike, to: DateLike}

/** Inclusive ranges of ordinals (see `to_ordinal()`). */
type Ranges = [number, number][]

function to_ranges(specs: readonly DateSpec[]): Ranges {
  const ranges: Ranges = []
  for (const spec of specs) {
    const [from, to] = (() => {
      if (isArray(spec)) {
        return spec
      } else if (isString(spec) || isNumber(spec) || spec instanceof Date) {
        return [spec, spec]
      } else {
        return [spec.from, spec.to]
      }
    })()
    const from_day = to_day(from)
    const to_day_ = to_day(to)
    if (from_day != null && to_day_ != null) {
      ranges.push([to_ordinal(from_day), to_ordinal(to_day_)])
    }
  }
  return ranges
}

export type Constraints = {
  min_date?: DateLike | null
  max_date?: DateLike | null
  /** Days that can't be selected. */
  disabled_dates?: DateSpec[] | null
  /** If given, only these days can be selected (and `disabled_dates` is ignored). */
  enabled_dates?: DateSpec[] | null
}

/** Constraints in terms of ordinals (see `to_ordinal()`). */
type CompiledConstraints = {
  min_ordinal: number
  max_ordinal: number
  enabled: Ranges | null
  disabled: Ranges
}

function compile(constraints: Constraints): CompiledConstraints {
  const min_day = constraints.min_date != null ? to_day(constraints.min_date) : null
  const max_day = constraints.max_date != null ? to_day(constraints.max_date) : null
  const min_ordinal = min_day != null ? to_ordinal(min_day) : -Infinity
  const max_ordinal = max_day != null ? to_ordinal(max_day) : Infinity
  const enabled = constraints.enabled_dates != null ? to_ranges(constraints.enabled_dates) : null
  const disabled = constraints.disabled_dates != null ? to_ranges(constraints.disabled_dates) : []
  return {min_ordinal, max_ordinal, enabled, disabled}
}

/**
 * A predicate telling whether a day can be selected, given the constraints
 * of a date picker.
 */
export function selectable(constraints: Constraints): (date: Day) => boolean {
  const {min_ordinal, max_ordinal, enabled, disabled} = compile(constraints)
  return (date: Day) => {
    const ordinal = to_ordinal(date)
    if (ordinal < min_ordinal || ordinal > max_ordinal) {
      return false
    } else if (enabled != null) {
      return in_ranges(ordinal, enabled)
    } else {
      return !in_ranges(ordinal, disabled)
    }
  }
}

/**
 * A function giving the closest day that can be selected, on or after a day (if
 * `direction` is 1), or on or before it (if -1), or `null` if there's none in
 * years 1-9999. It goes over ranges of days, not days, so it's fast, no matter
 * how far the day is.
 */
export function next_selectable(constraints: Constraints): (date: Day, direction: 1 | -1) => Day | null {
  const {min_ordinal, max_ordinal, enabled, disabled} = compile(constraints)
  const low = max(min_ordinal, to_ordinal(day(1, 1, 1)))
  const high = min(max_ordinal, to_ordinal(day(9999, 12, 31)))

  return (date: Day, direction: 1 | -1) => {
    const start = direction == 1 ? max(to_ordinal(date), low) : min(to_ordinal(date), high)
    const found = (() => {
      if (enabled != null) {
        // the closest day of each range, if it doesn't end earlier
        const candidates = direction == 1
          ? enabled.filter(([from, to]) => from <= to && to >= start).map(([from]) => max(from, start))
          : enabled.filter(([from, to]) => from <= to && from <= start).map(([, to]) => min(to, start))
        return direction == 1 ? min(...candidates) : max(...candidates)
      } else {
        let ordinal = start
        while (true) {
          const range = disabled.find(([from, to]) => from <= ordinal && ordinal <= to)
          if (range == null) {
            return ordinal
          }
          ordinal = direction == 1 ? range[1] + 1 : range[0] - 1
        }
      }
    })()
    return low <= found && found <= high ? from_ordinal(found) : null
  }
}

function in_ranges(ordinal: number, ranges: Ranges): boolean {
  return ranges.some(([from, to]) => from <= ordinal && ordinal <= to)
}

/** Marks days in a calendar, e.g. holidays. */
export type Marker = {
  /** A description of marked days, e.g. shown as a tooltip. */
  label?: string | null
  /** A CSS color of the marker. */
  color?: string | null
  /** CSS classes added to marked days. */
  classes?: readonly string[]
}

export type MarkerSpec = Marker & {
  /** Marked days or ranges of days. */
  dates: readonly DateSpec[]
}

/**
 * A function giving markers of a day (in the given order).
 */
export function markers_of(specs: readonly MarkerSpec[]): (date: Day) => Marker[] {
  const compiled = specs.map(({dates, ...marker}) => ({marker, ranges: to_ranges(dates)}))
  return (date: Day) => {
    const ordinal = to_ordinal(date)
    return compiled.filter(({ranges}) => in_ranges(ordinal, ranges)).map(({marker}) => marker)
  }
}

/**
 * How days are selected: a single day, multiple days, a range of days, or
 * multiple ranges of days.
 */
export type SelectionMode = "single" | "multiple" | "range" | "ranges"

/** An inclusive range of days, `from <= to`. */
export type DayRange = [Day, Day]

/**
 * Complete ranges of a selection in `"range"` or `"ranges"` mode, where the
 * selection is a flat list of sorted, disjoint ranges' ends, i.e. `[from_1,
 * to_1, from_2, to_2, ...]`, followed by the start of an incomplete range,
 * if any.
 */
export function ranges_of(selection: readonly Day[]): DayRange[] {
  const ranges: DayRange[] = []
  for (let i = 0; i + 1 < selection.length; i += 2) {
    ranges.push([selection[i], selection[i + 1]])
  }
  return ranges
}

/** The start of an incomplete range of a selection in range modes, if any. */
export function pending_of(selection: readonly Day[]): Day | null {
  return selection.length % 2 == 1 ? selection[selection.length - 1] : null
}

/** A sorted range of two days, in any order. */
export function range_of(a: Day, b: Day): DayRange {
  return compare(a, b) <= 0 ? [a, b] : [b, a]
}

/**
 * Adds a range to sorted, disjoint ranges, merging overlapping ones (i.e.
 * sharing at least one day).
 */
export function add_range(ranges: readonly DayRange[], range: DayRange): DayRange[] {
  const sorted = [...ranges, range].sort(([a], [b]) => compare(a, b))
  const merged: DayRange[] = []
  for (const [from, to] of sorted) {
    const last = merged.at(-1)
    if (last != null && compare(from, last[1]) <= 0) {
      if (compare(to, last[1]) > 0) {
        last[1] = to
      }
    } else {
      merged.push([from, to])
    }
  }
  return merged
}

function in_range([from, to]: DayRange, date: Day): boolean {
  return compare(from, date) <= 0 && compare(date, to) <= 0
}

/**
 * Updates a selection when a day is picked:
 *
 * - in `"single"` mode replaces it,
 * - in `"multiple"` mode toggles the day (keeping days sorted),
 * - in `"range"` mode starts or completes a range (an incomplete range has one
 *   day, a complete one two sorted days, possibly equal),
 * - in `"ranges"` mode completes a range (merging overlapping ones), removes a
 *   range when a day within it is picked, or starts a new range.
 *
 * In range modes, the selection is a flat list of ranges' ends (see `ranges_of()`).
 */
export function select(mode: SelectionMode, selection: readonly Day[], date: Day): Day[] {
  switch (mode) {
    case "single": {
      return [date]
    }
    case "multiple": {
      const selected = selection.some((d) => is_equal(d, date))
      const days = selected ? selection.filter((d) => !is_equal(d, date)) : [...selection, date]
      return days.sort(compare)
    }
    case "range": {
      const pending = pending_of(selection)
      return pending != null ? range_of(pending, date) : [date]
    }
    case "ranges": {
      const ranges = ranges_of(selection)
      const pending = pending_of(selection)
      if (pending != null) {
        return add_range(ranges, range_of(pending, date)).flat()
      }
      const i = ranges.findIndex((range) => in_range(range, date))
      if (i != -1) {
        return ranges.filter((_, j) => j != i).flat()
      } else {
        return [...ranges.flat(), date]
      }
    }
  }
}

/**
 * Selects a range of days, e.g. by dragging, replacing the range in `"range"`
 * mode, or adding it in `"ranges"` mode (dropping an incomplete range).
 */
export function select_range(mode: "range" | "ranges", selection: readonly Day[], range: DayRange): Day[] {
  if (mode == "range") {
    return [...range]
  } else {
    return add_range(ranges_of(selection), range).flat()
  }
}

/**
 * Whether a day is selected, i.e. it's a selected day, lies within a
 * (complete) selected range, or starts an incomplete range.
 */
export function is_selected(mode: SelectionMode, selection: readonly Day[], date: Day): boolean {
  switch (mode) {
    case "single":
    case "multiple": {
      return selection.some((d) => is_equal(d, date))
    }
    case "range":
    case "ranges": {
      const pending = pending_of(selection)
      return (pending != null && is_equal(pending, date)) || ranges_of(selection).some((range) => in_range(range, date))
    }
  }
}

export type NavigationKey = "ArrowLeft" | "ArrowRight" | "ArrowUp" | "ArrowDown" | "PageUp" | "PageDown" | "Home" | "End"

/**
 * Moves the focused day of a month view in response to a key press: arrows by
 * a day or a week, PageUp/PageDown by a month (by a year with Shift), and
 * Home/End to the first/last day of the week. Returns `null` for other keys.
 */
export function navigate(date: Day, key: string, options: {shift?: boolean, first_weekday?: Weekday} = {}): Day | null {
  const {shift=false, first_weekday=7} = options
  switch (key as NavigationKey) {
    case "ArrowLeft":  return add_days(date, -1)
    case "ArrowRight": return add_days(date, 1)
    case "ArrowUp":    return add_days(date, -7)
    case "ArrowDown":  return add_days(date, 7)
    case "PageUp":     return add_months(date, shift ? -12 : -1)
    case "PageDown":   return add_months(date, shift ? 12 : 1)
    case "Home":       return add_days(date, -((weekday(date) - first_weekday + 7) % 7))
    case "End":        return add_days(date, 6 - (weekday(date) - first_weekday + 7) % 7)
    default:           return null
  }
}

/** A time of day. */
export type Time = {
  /** 0–23 */
  readonly hour: number
  readonly minute: number
  readonly second: number
}

export type TimeUnit = "hour" | "minute" | "second"

const unit_seconds: {[unit in TimeUnit]: number} = {hour: 3600, minute: 60, second: 1}
const seconds_per_day = 86400

export function time(hour: number, minute: number = 0, second: number = 0): Time {
  return {hour, minute, second}
}

/** Seconds since midnight. */
export function time_to_seconds({hour, minute, second}: Time): number {
  return hour*3600 + minute*60 + second
}

export function time_from_seconds(seconds: number): Time {
  const s = ((seconds % seconds_per_day) + seconds_per_day) % seconds_per_day
  return {hour: floor(s / 3600), minute: floor(s % 3600 / 60), second: s % 60}
}

const iso_time = /^(?:\d{4}-\d{2}-\d{2}[T ])?(\d{1,2}):(\d{2})(?::(\d{2}))?/

/**
 * Converts a time like value (`Date`, timestamp in milliseconds or a string
 * with ISO 8601 time, optionally preceded by a date) to a time of day, or
 * `null` if it isn't valid. Timestamps represent wall-clock time in UTC (see
 * `from_timestamp()`), e.g. milliseconds since midnight of Python's times.
 */
export function to_time(value: Date | string | number): Time | null {
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : {hour: value.getHours(), minute: value.getMinutes(), second: value.getSeconds()}
  } else if (isNumber(value)) {
    if (!Number.isFinite(value)) {
      return null
    }
    const date = new Date(value)
    return {hour: date.getUTCHours(), minute: date.getUTCMinutes(), second: date.getUTCSeconds()}
  } else {
    const match = iso_time.exec(value.trim())
    if (match == null) {
      return null
    }
    const [, h, m] = match
    const s = match[3] as string | undefined // optional group
    const result = {hour: Number(h), minute: Number(m), second: s != null ? Number(s) : 0}
    return result.hour < 24 && result.minute < 60 && result.second < 60 ? result : null
  }
}

/** Formats a time as ISO 8601 time (`HH:MM:SS`). */
export function to_iso_time({hour, minute, second}: Time): string {
  const pad = (n: number) => `${n}`.padStart(2, "0")
  return `${pad(hour)}:${pad(minute)}:${pad(second)}`
}

/**
 * Steps a time by `delta` increments of a unit, carrying into larger units
 * and wrapping around midnight, e.g. 23:59 plus one minute is 00:00.
 */
export function step_time(value: Time, unit: TimeUnit, delta: number, increment: number = 1): Time {
  return time_from_seconds(time_to_seconds(value) + delta*increment*unit_seconds[unit])
}

/** Limits a time to the given (inclusive) bounds. */
export function clamp_time(value: Time, min_time: Time | null, max_time: Time | null): Time {
  const seconds = time_to_seconds(value)
  if (min_time != null && seconds < time_to_seconds(min_time)) {
    return min_time
  } else if (max_time != null && seconds > time_to_seconds(max_time)) {
    return max_time
  } else {
    return value
  }
}

export type Meridiem = "AM" | "PM"

/** The hour on a 12-hour clock (1–12) and the meridiem. */
export function to_12h(hour: number): {hour: number, meridiem: Meridiem} {
  return {hour: hour % 12 == 0 ? 12 : hour % 12, meridiem: hour < 12 ? "AM" : "PM"}
}

/** The hour on a 24-hour clock (0–23), given an hour on a 12-hour clock and the meridiem. */
export function from_12h(hour: number, meridiem: Meridiem): number {
  return hour % 12 + (meridiem == "PM" ? 12 : 0)
}
