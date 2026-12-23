import {Model} from "../../model"
import type * as p from "core/properties"
import {List, Ref, Or, Enum} from "core/kinds"
import type {Infer} from "core/kinds"
import {Month} from "core/enums"
import type {DateConstraint} from "core/util/date_constraints"
import * as dc from "core/util/date_constraints"
import {isString} from "core/util/types"
import {DateLikeList} from "./date_marker"
import {to_specs, to_weekday, DayOfWeekLike} from "./date_specs"

export namespace DateFilter {
  export type Attrs = p.AttrsOf<Props>
  export type Props = Model.Props
}

export interface DateFilter extends DateFilter.Attrs {}

/**
 * A set of days, e.g. days that can be selected in a calendar. Filters can be
 * combined with `and()`, `or()`, `not()` and `minus()`.
 */
export abstract class DateFilter extends Model {
  declare properties: DateFilter.Props

  /**
   * The equivalent constraint. Attributes of filters are read when computing it,
   * so in computed signals it follows their changes.
   */
  abstract get constraint(): DateConstraint

  /** Days in this and all other filters. */
  and(...others: DateFilter[]): DateFilter {
    return DateIntersection.create({operands: [this, ...others]})
  }

  /** Days in this or any other filter. */
  or(...others: DateFilter[]): DateFilter {
    return DateUnion.create({operands: [this, ...others]})
  }

  /** Days not in this filter. */
  not(): DateFilter {
    return DateInversion.create({operand: this})
  }

  /** Days in this filter, but not in any other filter. */
  minus(...others: DateFilter[]): DateFilter {
    return DateDifference.create({operands: [this, ...others]})
  }
}

export namespace Dates {
  export type Attrs = p.AttrsOf<Props>
  export type Props = DateFilter.Props & {
    dates: p.Property<DateLikeList>
  }
}

export interface Dates extends Dates.Attrs {}

/** Given days and ranges of days. */
export class Dates extends DateFilter {
  declare properties: Dates.Props

  static {
    this.define<Dates.Props>({
      dates: [ DateLikeList, [] ],
    })
  }

  get constraint(): DateConstraint {
    return dc.dates(to_specs(this.dates))
  }
}

export namespace DaysOfWeek {
  export type Attrs = p.AttrsOf<Props>
  export type Props = DateFilter.Props & {
    days: p.Property<DayOfWeekLike[]>
  }
}

export interface DaysOfWeek extends DaysOfWeek.Attrs {}

/** Given days of the week, by names or ISO 8601 numbers (1 is Monday). */
export class DaysOfWeek extends DateFilter {
  declare properties: DaysOfWeek.Props

  static {
    this.define<DaysOfWeek.Props>({
      days: [ List(DayOfWeekLike), [] ],
    })
  }

  get constraint(): DateConstraint {
    return dc.weekdays(this.days.map(to_weekday))
  }
}

/** Names of months, in order. */
const month_names: Month[] = [...Month]

/** Months as numbers (1 is January). */
export const MonthNumber = Enum(1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12)
export type MonthNumber = Infer<typeof MonthNumber>

export namespace Months {
  export type Attrs = p.AttrsOf<Props>
  export type Props = DateFilter.Props & {
    months: p.Property<(Month | MonthNumber)[]>
  }
}

export interface Months extends Months.Attrs {}

/** Given months of any year, by names or numbers (1 is January). */
export class Months extends DateFilter {
  declare properties: Months.Props

  static {
    this.define<Months.Props>({
      months: [ List(Or(Month, MonthNumber)), [] ],
    })
  }

  get constraint(): DateConstraint {
    return dc.months(this.months.map((month) => isString(month) ? month_names.indexOf(month) + 1 : month))
  }
}

export namespace DateInversion {
  export type Attrs = p.AttrsOf<Props>
  export type Props = DateFilter.Props & {
    operand: p.Property<DateFilter>
  }
}

export interface DateInversion extends DateInversion.Attrs {}

/** Days not in a filter. */
export class DateInversion extends DateFilter {
  declare properties: DateInversion.Props

  static {
    this.define<DateInversion.Props>({
      operand: [ Ref(DateFilter) ],
    })
  }

  get constraint(): DateConstraint {
    return dc.not(this.operand.constraint)
  }
}

export namespace CompositeDateFilter {
  export type Attrs = p.AttrsOf<Props>
  export type Props = DateFilter.Props & {
    operands: p.Property<DateFilter[]>
  }
}

export interface CompositeDateFilter extends CompositeDateFilter.Attrs {}

/** Base class of filters combining other filters. */
export abstract class CompositeDateFilter extends DateFilter {
  declare properties: CompositeDateFilter.Props

  static {
    this.define<CompositeDateFilter.Props>({
      operands: [ List(Ref(DateFilter)) ],
    })
  }

  protected get _constraints(): DateConstraint[] {
    return this.operands.map((operand) => operand.constraint)
  }
}

export namespace DateIntersection {
  export type Attrs = p.AttrsOf<Props>
  export type Props = CompositeDateFilter.Props
}

export interface DateIntersection extends DateIntersection.Attrs {}

/** Days in all filters. */
export class DateIntersection extends CompositeDateFilter {
  declare properties: DateIntersection.Props

  get constraint(): DateConstraint {
    return dc.all_of(...this._constraints)
  }
}

export namespace DateUnion {
  export type Attrs = p.AttrsOf<Props>
  export type Props = CompositeDateFilter.Props
}

export interface DateUnion extends DateUnion.Attrs {}

/** Days in any of filters. */
export class DateUnion extends CompositeDateFilter {
  declare properties: DateUnion.Props

  get constraint(): DateConstraint {
    return dc.any_of(...this._constraints)
  }
}

export namespace DateDifference {
  export type Attrs = p.AttrsOf<Props>
  export type Props = CompositeDateFilter.Props
}

export interface DateDifference extends DateDifference.Attrs {}

/** Days in the first filter, but not in any of the others. */
export class DateDifference extends CompositeDateFilter {
  declare properties: DateDifference.Props

  get constraint(): DateConstraint {
    const [first, ...rest] = this._constraints
    return dc.all_of(first, ...rest.map(dc.not))
  }
}

/**
 * Which days a range can include: only days that can be selected (`"allowed"`),
 * any days, i.e. only ends of a range must be selectable (`"any"`), or days
 * of a filter (and ends must be selectable).
 */
export const RangeDates = Or(Enum("allowed", "any"), Ref(DateFilter))
export type RangeDates = Infer<typeof RangeDates>
