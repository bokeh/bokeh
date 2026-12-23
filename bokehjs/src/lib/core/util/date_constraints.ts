/**
 * Constraints on days, e.g. which days can be selected in a calendar.
 *
 * Constraints are sets of days, which can be combined (see `all_of()`, `any_of()`
 * and `not()`). A constraint doesn't only tell whether a day is allowed, but also
 * for how long the answer stays the same, so that looking for the closest allowed
 * day goes over runs of days instead of days, no matter how constraints are combined.
 */

import type {Day, DateLike, DateSpec, Weekday} from "./calendar"
import {days_in_month, from_ordinal, to_day, to_ordinal, to_ranges, weekday} from "./calendar"

const {min, max} = Math

/** Forwards (1) or backwards (-1) in time. */
export type Direction = 1 | -1

/** Consecutive days that are either all allowed or all not allowed. */
export type Run = {
  readonly allowed: boolean
  /**
   * The last day of the run (as an ordinal, see `to_ordinal()`) in the given
   * direction, possibly infinite. A run may end earlier than it has to, i.e.
   * the next one may have the same answer.
   */
  readonly until: number
}

/** Years supported by calendars. */
const first_ordinal = to_ordinal({year: 1, month: 1, day: 1})
const last_ordinal = to_ordinal({year: 9999, month: 12, day: 31})

/**
 * How many runs are considered when looking for an allowed day. This is only
 * relevant for combinations that never allow any day, but none of their parts
 * tells that on its own, e.g. Mondays that are Tuesdays.
 */
const max_runs = 5000

export abstract class DateConstraint {
  /** The run of days starting with the given day (as an ordinal) in the given direction. */
  abstract run(ordinal: number, direction: Direction): Run

  /** Whether a day is allowed. */
  allows(date: Day): boolean {
    return this.run(to_ordinal(date), 1).allowed
  }

  /**
   * The closest allowed day on or after (1) or on or before (-1) a day, or `null`
   * if there's none in years 1-9999.
   */
  next(date: Day, direction: Direction): Day | null {
    const start = to_ordinal(date)
    let ordinal = direction == 1 ? max(start, first_ordinal) : min(start, last_ordinal)
    for (let i = 0; i < max_runs && first_ordinal <= ordinal && ordinal <= last_ordinal; i++) {
      const {allowed, until} = this.run(ordinal, direction)
      if (allowed) {
        return from_ordinal(ordinal)
      }
      ordinal = until + direction
    }
    return null
  }

  /**
   * The farthest day in the given direction, such that it and all days between
   * it and the given day are allowed, or `null` if the given day isn't allowed.
   * Limited to years 1-9999 (and to `max_runs` runs, so it may end earlier).
   */
  extent(date: Day, direction: Direction): Day | null {
    const start = to_ordinal(date)
    const limit = direction == 1 ? last_ordinal : first_ordinal
    let ordinal = start
    for (let i = 0; i < max_runs; i++) {
      const {allowed, until} = this.run(ordinal, direction)
      if (!allowed) {
        return ordinal != start ? from_ordinal(ordinal - direction) : null
      }
      if (direction == 1 ? until >= limit : until <= limit) {
        return from_ordinal(limit)
      }
      ordinal = until + direction
    }
    return from_ordinal(ordinal - direction)
  }

  /** Whether all days from `from` to `to` (both included) are allowed. */
  includes(from: Day, to: Day): boolean {
    const end = to_ordinal(to)
    let ordinal = to_ordinal(from)
    while (ordinal <= end) {
      const {allowed, until} = this.run(ordinal, 1)
      if (!allowed) {
        return false
      }
      ordinal = until + 1
    }
    return true
  }
}

/** The closer, in the given direction, of the ends of runs. */
function closest(runs: readonly Run[], direction: Direction): number {
  const ends = runs.map(({until}) => until)
  return direction == 1 ? min(...ends) : max(...ends)
}

/** The farther, in the given direction, of the ends of runs. */
function farthest(runs: readonly Run[], direction: Direction): number {
  const ends = runs.map(({until}) => until)
  return direction == 1 ? max(...ends) : min(...ends)
}

class Ranges extends DateConstraint {
  /** Ranges of ordinals, both ends included. */
  constructor(readonly ranges: readonly (readonly [number, number])[]) {
    super()
  }

  run(ordinal: number, direction: Direction): Run {
    const containing = this.ranges.filter(([from, to]) => from <= ordinal && ordinal <= to)
    if (containing.length != 0) {
      const runs = containing.map(([from, to]) => ({allowed: true, until: direction == 1 ? to : from}))
      return {allowed: true, until: farthest(runs, direction)}
    } else {
      const ahead = this.ranges
        .filter(([from, to]) => from <= to && (direction == 1 ? from > ordinal : to < ordinal))
        .map(([from, to]) => ({allowed: false, until: direction == 1 ? from - 1 : to + 1}))
      return {allowed: false, until: closest(ahead, direction)} // infinite, if there are none
    }
  }
}

class Weekdays extends DateConstraint {
  constructor(readonly weekdays: ReadonlySet<Weekday>) {
    super()
  }

  run(ordinal: number, _direction: Direction): Run {
    return {allowed: this.weekdays.has(weekday(from_ordinal(ordinal))), until: ordinal}
  }
}

class Months extends DateConstraint {
  constructor(readonly months: ReadonlySet<number>) {
    super()
  }

  run(ordinal: number, direction: Direction): Run {
    const {year, month} = from_ordinal(ordinal)
    const until = to_ordinal({year, month, day: direction == 1 ? days_in_month(year, month) : 1})
    return {allowed: this.months.has(month), until}
  }
}

class AllOf extends DateConstraint {
  constructor(readonly constraints: readonly DateConstraint[]) {
    super()
  }

  run(ordinal: number, direction: Direction): Run {
    const runs = this.constraints.map((constraint) => constraint.run(ordinal, direction))
    const rejecting = runs.filter(({allowed}) => !allowed)
    if (rejecting.length == 0) {
      return {allowed: true, until: closest(runs, direction)}
    } else {
      return {allowed: false, until: farthest(rejecting, direction)} // any of them is enough to reject
    }
  }
}

class Not extends DateConstraint {
  constructor(readonly constraint: DateConstraint) {
    super()
  }

  run(ordinal: number, direction: Direction): Run {
    const {allowed, until} = this.constraint.run(ordinal, direction)
    return {allowed: !allowed, until}
  }
}

/** Allows days and ranges of days. */
export function dates(specs: readonly DateSpec[]): DateConstraint {
  return new Ranges(to_ranges(specs))
}

/** Allows days not before `from` and not after `to` (both included), if given and valid. */
export function between(from: DateLike | null, to: DateLike | null): DateConstraint {
  const from_day = from != null ? to_day(from) : null
  const to_day_ = to != null ? to_day(to) : null
  return new Ranges([[
    from_day != null ? to_ordinal(from_day) : -Infinity,
    to_day_ != null ? to_ordinal(to_day_) : Infinity,
  ]])
}

/** Allows days of the week (1 is Monday, see `Weekday`). */
export function weekdays(weekdays: Iterable<Weekday>): DateConstraint {
  return new Weekdays(new Set(weekdays))
}

/** Allows months of any year (1 is January). */
export function months(months: Iterable<number>): DateConstraint {
  return new Months(new Set(months))
}

/** Allows days allowed by all constraints, i.e. any day, if there are none. */
export function all_of(...constraints: DateConstraint[]): DateConstraint {
  return new AllOf(constraints)
}

/** Allows days allowed by any of constraints, i.e. no days, if there are none. */
export function any_of(...constraints: DateConstraint[]): DateConstraint {
  return not(all_of(...constraints.map(not)))
}

/** Allows days that aren't allowed by the constraint. */
export function not(constraint: DateConstraint): DateConstraint {
  return new Not(constraint)
}

/** Allows any day. */
export const any_day: DateConstraint = all_of()

/** Properties of date pickers and calendars constraining days. */
export type DateConstraintProps = {
  min_date?: DateLike | null
  max_date?: DateLike | null
  /** Days that can't be selected. */
  disabled_dates?: DateSpec[] | null
  /** If given, only these days can be selected (and `disabled_dates` is ignored). */
  enabled_dates?: DateSpec[] | null
}

/** The constraint equivalent to the given properties. */
export function from_props({min_date = null, max_date = null, disabled_dates = null, enabled_dates = null}: DateConstraintProps): DateConstraint {
  const constraints = [between(min_date, max_date)]
  if (enabled_dates != null) {
    constraints.push(dates(enabled_dates))
  } else if (disabled_dates != null) {
    constraints.push(not(dates(disabled_dates)))
  }
  return all_of(...constraints)
}
