/**
 * Expressions of date filters, e.g. `` d`~(Saturday | Sunday) - ${holidays}` ``.
 *
 * They read like in Python, where the same names and operators are available.
 */

import type {DayOfWeek, Month} from "core/enums"
import {isArray} from "core/util/types"
import type {Expression} from "./parser"
import {Parser, IDENT, UNARY, BINARY, FAILURE} from "./parser"
import type {DateLike, DateLikeList} from "../models/widgets/date_marker"
import {
  DateFilter,
  Dates,
  DaysOfWeek,
  Months,
  DateInversion,
  DateIntersection,
  DateUnion,
  DateDifference,
} from "../models/widgets/date_filters"

const days_of_week = new Map<string, DayOfWeek>([
  ["Monday", "monday"],
  ["Tuesday", "tuesday"],
  ["Wednesday", "wednesday"],
  ["Thursday", "thursday"],
  ["Friday", "friday"],
  ["Saturday", "saturday"],
  ["Sunday", "sunday"],
])

const months = new Map<string, Month>([
  ["January", "january"],
  ["February", "february"],
  ["March", "march"],
  ["April", "april"],
  ["May", "may"],
  ["June", "june"],
  ["July", "july"],
  ["August", "august"],
  ["September", "september"],
  ["October", "october"],
  ["November", "november"],
  ["December", "december"],
])

/**
 * A filter built by an expression, before it's turned into models. Days of the
 * week and months made by an expression can be merged, e.g. `Saturday | Sunday`
 * gives one `DaysOfWeek`, whereas substituted filters are kept as given.
 */
type Term =
  {kind: "days", days: DayOfWeek[]} |
  {kind: "months", months: Month[]} |
  {kind: "filter", filter: DateFilter} |
  {kind: "not", operand: Term} |
  {kind: "and", operands: Term[]} |
  {kind: "or", operands: Term[]} |
  {kind: "minus", operands: Term[]}

function union_of(left: Term, right: Term): Term {
  if (left.kind == "days" && right.kind == "days") {
    return {kind: "days", days: [...new Set([...left.days, ...right.days])]}
  } else if (left.kind == "months" && right.kind == "months") {
    return {kind: "months", months: [...new Set([...left.months, ...right.months])]}
  } else {
    // `a | b | c` gives one union of three filters
    const operands = (term: Term) => term.kind == "or" ? term.operands : [term]
    return {kind: "or", operands: [...operands(left), ...operands(right)]}
  }
}

function intersection_of(left: Term, right: Term): Term {
  const operands = (term: Term) => term.kind == "and" ? term.operands : [term]
  return {kind: "and", operands: [...operands(left), ...operands(right)]}
}

function difference_of(left: Term, right: Term): Term {
  // `a - b - c` is `a` without days of `b` or `c`
  const operands = left.kind == "minus" ? left.operands : [left]
  return {kind: "minus", operands: [...operands, right]}
}

function to_filter(term: Term): DateFilter {
  switch (term.kind) {
    case "days":   return DaysOfWeek.create({days: term.days})
    case "months": return Months.create({months: term.months})
    case "filter": return term.filter
    case "not":    return DateInversion.create({operand: to_filter(term.operand)})
    case "and":    return DateIntersection.create({operands: term.operands.map(to_filter)})
    case "or":     return DateUnion.create({operands: term.operands.map(to_filter)})
    case "minus":  return DateDifference.create({operands: term.operands.map(to_filter)})
  }
}

/** A value substituted in an expression, i.e. a filter, a date or a list of dates and ranges of dates. */
export type DateSubstitution = DateFilter | DateLike | DateLikeList

function to_term(value: DateSubstitution): Term {
  if (value instanceof DateFilter) {
    return {kind: "filter", filter: value}
  } else {
    // validated by `Dates`
    const dates = isArray(value) ? value : [value]
    return {kind: "filter", filter: Dates.create({dates})}
  }
}

function evaluate(ast: Expression, subs: DateSubstitution[]): Term {
  switch (ast.type) {
    case IDENT: {
      const {name} = ast
      if (name.startsWith("$")) {
        const i = Number(name.slice(1))
        if (Number.isInteger(i) && 0 <= i && i < subs.length) {
          return to_term(subs[i])
        } else {
          throw new Error(`invalid reference: ${name}`)
        }
      }
      const day = days_of_week.get(name)
      if (day != null) {
        return {kind: "days", days: [day]}
      }
      const month = months.get(name)
      if (month != null) {
        return {kind: "months", months: [month]}
      }
      throw new Error(`unknown identifier: ${name}`)
    }
    case UNARY: {
      if (ast.operator == "~") {
        return {kind: "not", operand: evaluate(ast.argument, subs)}
      } else {
        throw new Error(`unsupported operator: ${ast.operator}`)
      }
    }
    case BINARY: {
      const combine = (() => {
        switch (ast.operator) {
          case "|": return union_of
          case "&": return intersection_of
          case "-": return difference_of
          default:
            throw new Error(`unsupported operator: ${ast.operator}`)
        }
      })()
      return combine(evaluate(ast.left, subs), evaluate(ast.right, subs))
    }
    default:
      throw new Error("only names of days of the week and months, substitutions, ~, |, & and - are supported")
  }
}

/**
 * A date filter given by an expression of names of days of the week (`Monday`
 * to `Sunday`) and months (`January` to `December`), substituted filters, dates
 * and lists of dates (see `Dates`), combined with `~` (days not in a filter),
 * `&` (days in both filters), `|` (days in either filter) and `-` (days in the
 * first filter, but not in the second), e.g.:
 *
 * ```ts
 * Calendar.create({allowed_dates: d`~(Saturday | Sunday) - ${holidays}`})
 * ```
 *
 * Each evaluation gives new models, except for substituted filters.
 */
export function d(strings: TemplateStringsArray, ...subs: DateSubstitution[]): DateFilter {
  const [head, ...tail] = strings
  const input = head + tail.map((s, i) => `($${i})${s}`).join("")

  const ast = new Parser(input).parse()
  if (ast.type == FAILURE) {
    throw new Error(ast.message)
  }
  return to_filter(evaluate(ast, subs))
}
