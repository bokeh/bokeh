import {expect} from "#framework/assertions"

import {d} from "@bokehjs/api/date_expr"
import type {DateFilter} from "@bokehjs/models/widgets/date_filters"
import {
  Dates,
  DaysOfWeek,
  Months,
  DateInversion,
  DateIntersection,
  DateUnion,
  DateDifference,
} from "@bokehjs/models/widgets/date_filters"
import {day} from "@bokehjs/core/util/calendar"

/** The structure of a filter, for comparisons. */
function describe_filter(filter: DateFilter): unknown {
  if (filter instanceof DaysOfWeek) {
    return {days: filter.days}
  } else if (filter instanceof Months) {
    return {months: filter.months}
  } else if (filter instanceof Dates) {
    return {dates: filter.dates}
  } else if (filter instanceof DateInversion) {
    return {not: describe_filter(filter.operand)}
  } else if (filter instanceof DateIntersection) {
    return {and: filter.operands.map(describe_filter)}
  } else if (filter instanceof DateUnion) {
    return {or: filter.operands.map(describe_filter)}
  } else if (filter instanceof DateDifference) {
    return {minus: filter.operands.map(describe_filter)}
  } else {
    throw new Error("unexpected filter")
  }
}

describe("api/date_expr module", () => {
  describe("should support d`` template literals", () => {
    it("with names of days of the week and months", () => {
      expect(describe_filter(d`Saturday`)).to.be.equal({days: ["saturday"]})
      expect(describe_filter(d`June`)).to.be.equal({months: ["june"]})
    })

    it("which merge unions of days of the week and of months", () => {
      expect(describe_filter(d`Saturday | Sunday | Saturday`)).to.be.equal({days: ["saturday", "sunday"]})
      expect(describe_filter(d`June | (July | August)`)).to.be.equal({months: ["june", "july", "august"]})
      expect(describe_filter(d`Saturday | June`)).to.be.equal({or: [{days: ["saturday"]}, {months: ["june"]}]})
    })

    it("with ~, &, | and -", () => {
      expect(describe_filter(d`~(Saturday | Sunday)`)).to.be.equal({not: {days: ["saturday", "sunday"]}})
      expect(describe_filter(d`June & Saturday & ~Monday`)).to.be.equal({
        and: [{months: ["june"]}, {days: ["saturday"]}, {not: {days: ["monday"]}}],
      })
      expect(describe_filter(d`June | Saturday | ~Monday`)).to.be.equal({
        or: [{months: ["june"]}, {days: ["saturday"]}, {not: {days: ["monday"]}}],
      })
      expect(describe_filter(d`June - Saturday - Sunday`)).to.be.equal({
        minus: [{months: ["june"]}, {days: ["saturday"]}, {days: ["sunday"]}],
      })
    })

    it("with precedence of operators like in Python", () => {
      // ~ binds tightest, then -, &, |
      expect(describe_filter(d`~Monday - Tuesday`)).to.be.equal({
        minus: [{not: {days: ["monday"]}}, {days: ["tuesday"]}],
      })
      expect(describe_filter(d`June | July - Monday`)).to.be.equal({
        or: [{months: ["june"]}, {minus: [{months: ["july"]}, {days: ["monday"]}]}],
      })
      expect(describe_filter(d`June | July & Monday`)).to.be.equal({
        or: [{months: ["june"]}, {and: [{months: ["july"]}, {days: ["monday"]}]}],
      })
      expect(describe_filter(d`June - (July - Monday)`)).to.be.equal({
        minus: [{months: ["june"]}, {minus: [{months: ["july"]}, {days: ["monday"]}]}],
      })
    })

    it("with substituted filters, dates and lists of dates", () => {
      const holidays = Dates.create({dates: ["2027-03-26"]})
      const filter = d`~(Saturday | Sunday) - ${holidays}`
      expect(filter).to.be.instanceof(DateDifference)
      expect((filter as DateDifference).operands[1]).to.be.identical(holidays)

      // substituted filters aren't merged
      const weekends = DaysOfWeek.create({days: ["saturday", "sunday"]})
      expect(describe_filter(d`${weekends} | Friday`)).to.be.equal({
        or: [{days: ["saturday", "sunday"]}, {days: ["friday"]}],
      })

      const date = new Date(Date.UTC(2027, 2, 1))
      expect(describe_filter(d`Monday | ${"2027-03-26"} | ${date}`)).to.be.equal({
        or: [{days: ["monday"]}, {dates: ["2027-03-26"]}, {dates: [date]}],
      })
      expect(describe_filter(d`Monday - ${["2027-03-01", ["2027-03-10", "2027-03-12"]]}`)).to.be.equal({
        minus: [{days: ["monday"]}, {dates: ["2027-03-01", ["2027-03-10", "2027-03-12"]]}],
      })
      expect(() => d`Monday | ${true as unknown as string}`).to.throw()
    })

    it("which give days like the equivalent filters", () => {
      const holidays = Dates.create({dates: ["2027-03-26"]})
      const {constraint} = d`~(Saturday | Sunday) - ${holidays}`
      const march = Array.from({length: 31}, (_, i) => i + 1)
      const days = march.filter((i) => constraint.allows(day(2027, 3, i)))
      expect(days).to.be.equal([1, 2, 3, 4, 5, 8, 9, 10, 11, 12, 15, 16, 17, 18, 19, 22, 23, 24, 25, 29, 30, 31])
    })

    it("which give new models on each evaluation", () => {
      const weekends = () => d`Saturday | Sunday`
      expect(weekends()).to.not.be.identical(weekends())
    })

    it("which report unsupported expressions", () => {
      expect(() => d`Saturdy`).to.throw(Error, "unknown identifier: Saturdy")
      expect(() => d`saturday`).to.throw(Error, "unknown identifier: saturday")
      expect(() => d`!Monday`).to.throw(Error, "unsupported operator: !")
      expect(() => d`-Monday`).to.throw(Error, "unsupported operator: -")
      expect(() => d`Monday + Tuesday`).to.throw(Error, "unsupported operator: +")
      expect(() => d`Monday ^ Tuesday`).to.throw(Error, "unsupported operator: ^")
      expect(() => d`"2027-03-01"`).to.throw(Error, /only names of days of the week and months/)
      expect(() => d`Monday(1)`).to.throw(Error, /only names of days of the week and months/)
      expect(() => d`Monday |`).to.throw()
      expect(() => d`$0`).to.throw(Error, "invalid reference: $0")
    })
  })
})
