// Only flatpickr's formatting and parsing of dates is used, because its format
// tokens are public API of pickers' `date_format` and `time_format` properties.
import {createDateFormatter, createDateParser} from "flatpickr/dist/esm/utils/dates.js"

const formatter = createDateFormatter({})
const parser = createDateParser({})

/**
 * Formats a date with flatpickr's format tokens, e.g. `"Y-m-d H:i"`.
 */
export function format_date(date: Date, format: string): string {
  return formatter(date, format)
}

/**
 * Parses a date like value (a string in the given format, a timestamp or a
 * `Date`) like flatpickr does, or returns `null` if it isn't a valid date.
 */
export function parse_date(value: Date | string | number, format: string): Date | null {
  const date = parser(value, format)
  return date != null && !Number.isNaN(date.getTime()) ? date : null
}
