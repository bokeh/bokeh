import type {DateSpec, Weekday} from "core/util/calendar"
import {DayOfWeek} from "core/enums"
import {Enum, Or} from "core/kinds"
import type {Infer} from "core/kinds"
import {isString} from "core/util/types"
import type {DateConstraint} from "core/util/date_constraints"
import {all_of, from_props} from "core/util/date_constraints"
import type {DateLike, DateLikeList} from "./date_marker"
import type {DateFilter, RangeDates} from "./date_filters"

export function to_specs(list: DateLikeList): DateSpec[]
export function to_specs(list: DateLikeList | null): DateSpec[] | null
export function to_specs(list: DateLikeList | null): DateSpec[] | null {
  return list?.map((item) => item instanceof Array ? [item[0], item[1]] as [DateLike, DateLike] : item) ?? null
}

/** ISO 8601 numbers of days of the week (1 is Monday). */
export const weekday_of: {[key in DayOfWeek]: Weekday} = {
  monday: 1, tuesday: 2, wednesday: 3, thursday: 4, friday: 5, saturday: 6, sunday: 7,
}

/** Days of the week as numbers, like in ISO 8601 (1 is Monday, 7 is Sunday). */
export const WeekdayNumber = Enum(1, 2, 3, 4, 5, 6, 7)
export type WeekdayNumber = Infer<typeof WeekdayNumber>

/** A day of the week, given by its name or its ISO 8601 number. */
export const DayOfWeekLike = Or(DayOfWeek, WeekdayNumber)
export type DayOfWeekLike = Infer<typeof DayOfWeekLike>

/** The ISO 8601 number of a day of the week. */
export function to_weekday(day: DayOfWeekLike): Weekday {
  return isString(day) ? weekday_of[day] : day
}

/** Properties of date pickers and calendars, which determine selectable days. */
export type SelectableProps = {
  min_date: DateLike | null
  max_date: DateLike | null
  disabled_dates: DateLikeList | null
  enabled_dates: DateLikeList | null
  allowed_dates: DateFilter | null
}

/** Days that can be selected. All properties are combined, i.e. a day must be allowed by all of them. */
export function selectable_constraint({min_date, max_date, disabled_dates, enabled_dates, allowed_dates}: SelectableProps): DateConstraint {
  const constraint = from_props({min_date, max_date, disabled_dates: to_specs(disabled_dates), enabled_dates: to_specs(enabled_dates)})
  return allowed_dates != null ? all_of(constraint, allowed_dates.constraint) : constraint
}

/** Days that a range can include, or `null` if any. */
export function range_constraint(range_dates: RangeDates, selectable: DateConstraint): DateConstraint | null {
  switch (range_dates) {
    case "any":     return null
    case "allowed": return selectable
    default:        return range_dates.constraint
  }
}
