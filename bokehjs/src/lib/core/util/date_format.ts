/*!
 * Formatting and parsing of dates, ported from flatpickr 4.6.13
 * (src/utils/formatting.ts and src/utils/dates.ts), because its format tokens
 * are public API of pickers' `date_format` and `time_format` properties (see
 * https://flatpickr.js.org/formatting/).
 *
 * Copyright (c) 2017 Gregory Petrosyan
 * Released under the MIT license
 * https://github.com/flatpickr/flatpickr/blob/master/LICENSE.md
 */

import {from_timestamp} from "./calendar"
import {isNumber} from "./types"

const {round} = Math

const weekdays = {
  shorthand: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
  longhand: ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"],
}

const months = {
  shorthand: ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"],
  longhand: [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ],
}

const am_pm = ["AM", "PM"]

function ordinal(nth: number): string {
  const s = nth % 100
  if (s > 3 && s < 21) {
    return "th"
  }
  switch (s % 10) {
    case 1:  return "st"
    case 2:  return "nd"
    case 3:  return "rd"
    default: return "th"
  }
}

function pad(value: number | string, length: number = 2): string {
  return `000${value}`.slice(-length)
}

/** The ISO 8601 week of a local date (flatpickr's default `getWeek`). */
function week_of(given: Date): number {
  const date = new Date(given.getTime())
  date.setHours(0, 0, 0, 0)
  date.setDate(date.getDate() + 3 - (date.getDay() + 6) % 7)
  const week1 = new Date(date.getFullYear(), 0, 4)
  return 1 + round(((date.getTime() - week1.getTime()) / 86400000 - 3 + (week1.getDay() + 6) % 7) / 7)
}

type Formatter = (date: Date) => string | number

const formats: {[token: string]: Formatter} = {
  Z: (date) => date.toISOString(),
  D: (date) => weekdays.shorthand[date.getDay()],
  F: (date) => months.longhand[date.getMonth()],
  G: (date) => pad(date.getHours() % 12 != 0 ? date.getHours() % 12 : 12),
  H: (date) => pad(date.getHours()),
  J: (date) => `${date.getDate()}${ordinal(date.getDate())}`,
  K: (date) => am_pm[date.getHours() > 11 ? 1 : 0],
  M: (date) => months.shorthand[date.getMonth()],
  S: (date) => pad(date.getSeconds()),
  U: (date) => date.getTime() / 1000,
  W: (date) => week_of(date),
  Y: (date) => pad(date.getFullYear(), 4),
  d: (date) => pad(date.getDate()),
  h: (date) => date.getHours() % 12 != 0 ? date.getHours() % 12 : 12,
  i: (date) => pad(date.getMinutes()),
  j: (date) => date.getDate(),
  l: (date) => weekdays.longhand[date.getDay()],
  m: (date) => pad(date.getMonth() + 1),
  n: (date) => date.getMonth() + 1,
  s: (date) => date.getSeconds(),
  u: (date) => date.getTime(),
  w: (date) => date.getDay(),
  y: (date) => String(date.getFullYear()).substring(2),
}

/** Applies a parsed value to a date, or returns a new date. */
type Reviser = (date: Date, value: string) => Date | void

const do_nothing: Reviser = () => undefined

const revisers: {[token: string]: Reviser} = {
  D: do_nothing,
  F: (date, name) => void date.setMonth(months.longhand.indexOf(name)),
  G: (date, hour) => void date.setHours((date.getHours() >= 12 ? 12 : 0) + parseFloat(hour)),
  H: (date, hour) => void date.setHours(parseFloat(hour)),
  J: (date, day) => void date.setDate(parseFloat(day)),
  K: (date, am_or_pm) => void date.setHours(date.getHours() % 12 + 12 * (new RegExp(am_pm[1], "i").test(am_or_pm) ? 1 : 0)),
  M: (date, name) => void date.setMonth(months.shorthand.indexOf(name)),
  S: (date, seconds) => void date.setSeconds(parseFloat(seconds)),
  U: (_, seconds) => new Date(parseFloat(seconds) * 1000),
  W: (date, week) => {
    const result = new Date(date.getFullYear(), 0, 2 + (parseInt(week) - 1) * 7, 0, 0, 0, 0)
    result.setDate(result.getDate() - result.getDay()) // weeks start on Sunday, like in flatpickr's default locale
    return result
  },
  Y: (date, year) => void date.setFullYear(parseFloat(year)),
  Z: (_, iso) => new Date(iso),
  d: (date, day) => void date.setDate(parseFloat(day)),
  h: (date, hour) => void date.setHours((date.getHours() >= 12 ? 12 : 0) + parseFloat(hour)),
  i: (date, minutes) => void date.setMinutes(parseFloat(minutes)),
  j: (date, day) => void date.setDate(parseFloat(day)),
  l: do_nothing,
  m: (date, month) => void date.setMonth(parseFloat(month) - 1),
  n: (date, month) => void date.setMonth(parseFloat(month) - 1),
  s: (date, seconds) => void date.setSeconds(parseFloat(seconds)),
  u: (_, ms) => new Date(parseFloat(ms)),
  w: do_nothing,
  y: (date, year) => void date.setFullYear(2000 + parseFloat(year)),
}

const token_regex: {[token: string]: string} = {
  D: "",
  F: "",
  G: "(\\d\\d|\\d)",
  H: "(\\d\\d|\\d)",
  J: "(\\d\\d|\\d)\\w+",
  K: "",
  M: "",
  S: "(\\d\\d|\\d)",
  U: "(.+)",
  W: "(\\d\\d|\\d)",
  Y: "(\\d{4})",
  Z: "(.+)",
  d: "(\\d\\d|\\d)",
  h: "(\\d\\d|\\d)",
  i: "(\\d\\d|\\d)",
  j: "(\\d\\d|\\d)",
  l: "",
  m: "(\\d\\d|\\d)",
  n: "(\\d\\d|\\d)",
  s: "(\\d\\d|\\d)",
  u: "(.+)",
  w: "(\\d\\d|\\d)",
  y: "(\\d{2})",
}

/**
 * Formats a date with flatpickr's format tokens, e.g. `"Y-m-d H:i"`. A token
 * preceded by a backslash is kept as is.
 */
export function format_date(date: Date, format: string): string {
  const chars = format.split("")
  return chars.map((c, i) => {
    const formatter = formats[c] as Formatter | undefined
    if (formatter != null && chars[i - 1] != "\\") {
      return `${formatter(date)}`
    } else {
      return c != "\\" ? c : ""
    }
  }).join("")
}

function parse_string(value: string, format: string): Date | null {
  const text = value.trim()
  if (text == "today") {
    const date = new Date()
    date.setHours(0, 0, 0, 0)
    return date
  } else if (text.endsWith("Z") || text.endsWith("GMT")) {
    return new Date(value)
  }

  type Op = {fn: Reviser, val: string}
  const ops: Op[] = []
  let matched = false
  let regex = ""
  let match_index = 0
  for (let i = 0, n = format.length; i < n; i++) {
    const token = format[i]
    const is_backslash = token == "\\"
    const escaped = format[i - 1] == "\\" || is_backslash
    // tokens of names (e.g. `F` or `K`) have no regex and match one character,
    // so they aren't parsed, like in flatpickr
    const token_re = token_regex[token] ?? ""
    if (token_re != "" && !escaped) {
      regex += token_re
      const match = new RegExp(regex).exec(value)
      if (match != null) {
        matched = true
        match_index += 1
        const op = {fn: revisers[token], val: match[match_index]}
        // the year is applied first, e.g. for days of February 29
        if (token != "Y") {
          ops.push(op)
        } else {
          ops.unshift(op)
        }
      }
    } else if (!is_backslash) {
      regex += "."
    }
  }

  if (!matched) {
    return null
  }
  let date = new Date(new Date().getFullYear(), 0, 1, 0, 0, 0, 0)
  for (const {fn, val} of ops) {
    date = fn(date, val) ?? date
  }
  return date
}

/**
 * Parses a date like value (a string in the given format, a timestamp or a
 * `Date`) like flatpickr does, or returns `null` if it isn't a valid date.
 * Unlike in flatpickr, timestamps represent wall-clock time in UTC (see
 * `from_timestamp()`), like strings without a time zone.
 */
export function parse_date(value: Date | string | number, format: string): Date | null {
  if (isNumber(value)) {
    return Number.isFinite(value) ? from_timestamp(value) : null
  }
  const date = value instanceof Date ? new Date(value.getTime()) : parse_string(value, format)
  return date != null && !Number.isNaN(date.getTime()) ? date : null
}
