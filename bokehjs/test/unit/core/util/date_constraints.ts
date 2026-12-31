import {expect} from "#framework/assertions"

import * as cal from "@bokehjs/core/util/calendar"
import type {Day} from "@bokehjs/core/util/calendar"
import type {DateConstraint, DateConstraintProps} from "@bokehjs/core/util/date_constraints"
import {all_of, any_day, any_of, between, dates, from_props, months, not, weekdays} from "@bokehjs/core/util/date_constraints"

const d = (iso: string): Day => cal.to_day(iso)!

/** Allowed days of March 2024, which starts on Friday. */
function march(constraint: DateConstraint): number[] {
  const days = cal.month_grid(2024, 3).flat().filter((cell) => cell.in_month).map((cell) => cell.date)
  return days.filter((date) => constraint.allows(date)).map((date) => date.day)
}

describe("core/util/date_constraints module", () => {
  it("should support any_day", () => {
    expect(march(any_day).length).to.be.equal(31)
  })

  it("should support between()", () => {
    expect(march(between("2024-03-29", new Date(2024, 3, 2)))).to.be.equal([29, 30, 31])
    expect(march(between(null, "2024-03-03"))).to.be.equal([1, 2, 3])
    expect(march(between("2024-03-30", null))).to.be.equal([30, 31])
    expect(march(between("2024-03-30", "2024-03-03"))).to.be.equal([])
  })

  it("should support dates()", () => {
    const constraint = dates(["2024-03-02", ["2024-03-05", "2024-03-07"], {from: "2024-03-30", to: "2024-04-30"}])
    expect(march(constraint)).to.be.equal([2, 5, 6, 7, 30, 31])
  })

  it("should support weekdays() and months()", () => {
    expect(march(weekdays([6, 7]))).to.be.equal([2, 3, 9, 10, 16, 17, 23, 24, 30, 31])
    expect(march(months([3, 5])).length).to.be.equal(31)
    expect(march(months([5]))).to.be.equal([])
  })

  it("should support all_of(), any_of() and not()", () => {
    const weekends = weekdays([6, 7])
    const trip = dates([["2024-03-08", "2024-03-12"]])
    expect(march(all_of(weekends, trip))).to.be.equal([9, 10])
    expect(march(all_of(trip, not(weekends)))).to.be.equal([8, 11, 12])
    expect(march(any_of(trip, dates(["2024-03-20"])))).to.be.equal([8, 9, 10, 11, 12, 20])
    expect(march(any_of())).to.be.equal([])
  })

  describe("should support from_props()", () => {
    it("without constraints", () => {
      expect(march(from_props({})).length).to.be.equal(31)
    })

    it("with min_date and max_date", () => {
      expect(march(from_props({min_date: "2024-03-29", max_date: new Date(2024, 3, 2)}))).to.be.equal([29, 30, 31])
    })

    it("with disabled_dates", () => {
      const disabled_dates: cal.DateSpec[] = ["2024-03-02", ["2024-03-05", "2024-03-29"], {from: "2024-03-30", to: "2024-04-30"}]
      expect(march(from_props({disabled_dates}))).to.be.equal([1, 3, 4])
    })

    it("with enabled_dates, which take precedence over disabled_dates", () => {
      const enabled_dates: cal.DateSpec[] = ["2024-03-02", ["2024-03-10", "2024-03-12"]]
      expect(march(from_props({enabled_dates, disabled_dates: ["2024-03-11"]}))).to.be.equal([2, 10, 11, 12])
    })

    it("with min_date limiting enabled_dates", () => {
      const enabled_dates: cal.DateSpec[] = [["2024-03-10", "2024-03-12"]]
      expect(march(from_props({enabled_dates, min_date: "2024-03-11"}))).to.be.equal([11, 12])
    })
  })

  describe("should support next()", () => {
    it("consistently with allows()", () => {
      const props: DateConstraintProps[] = [
        {min_date: "2024-03-05", max_date: "2024-03-20"},
        {disabled_dates: [["2024-03-03", "2024-03-10"], ["2024-03-08", "2024-03-12"], "2024-03-13", "2024-03-20"]},
        {min_date: "2024-03-04", max_date: "2024-03-19", disabled_dates: [["2024-03-01", "2024-03-06"], ["2024-03-18", "2024-03-25"]]},
        {enabled_dates: [["2024-03-15", "2024-03-18"], "2024-03-05", ["2024-03-17", "2024-03-22"]]},
        {min_date: "2024-03-16", max_date: "2024-03-21", enabled_dates: [["2024-03-01", "2024-03-18"], ["2024-03-20", "2024-03-31"]]},
        {enabled_dates: []},
      ]
      const window = between("2024-02-20", "2024-05-20")
      const trip = dates([["2024-03-08", "2024-03-19"]])
      const all = [
        ...props.map(from_props),
        all_of(window, weekdays([1, 3])),
        all_of(window, months([2, 4]), not(weekdays([6, 7]))),
        all_of(window, any_of(all_of(trip, weekdays([2])), months([4]), dates(["2024-03-03"]))),
        all_of(window, not(any_of(trip, months([3])))),
      ]
      const n = 60
      for (const constraint of all) {
        for (let i = 0; i < n; i++) {
          const date = cal.add_days(d("2024-02-15"), i)
          for (const direction of [1, -1] as const) {
            const days = [...Array(2*n).keys()].map((j) => cal.add_days(date, direction*j))
            expect(constraint.next(date, direction)).to.be.equal(days.find((date) => constraint.allows(date)) ?? null)
          }
        }
      }
    })

    it("over long gaps", () => {
      const constraint = not(dates([["0001-01-01", "2023-12-31"]]))
      expect(constraint.next(d("0500-01-01"), 1)).to.be.equal(d("2024-01-01"))
      expect(constraint.next(d("2023-12-31"), -1)).to.be.null
      const mondays = all_of(weekdays([1]), between("5000-01-01", null))
      expect(mondays.next(d("0001-01-01"), 1)).to.be.equal(d("5000-01-06"))
    })

    it("within supported years", () => {
      expect(any_day.next(cal.add_days(d("9999-12-31"), 1), 1)).to.be.null
      expect(any_day.next(cal.add_days(d("9999-12-31"), 1), -1)).to.be.equal(d("9999-12-31"))
      expect(any_day.next(cal.add_days(d("0001-01-01"), -1), -1)).to.be.null
    })

    it("when no day is ever allowed", () => {
      expect(all_of(weekdays([1]), weekdays([2])).next(d("2024-03-01"), 1)).to.be.null
      expect(any_of().next(d("2024-03-01"), -1)).to.be.null
    })
  })

  describe("should support extent() and includes()", () => {
    it("consistently with allows()", () => {
      const window = between("2024-02-20", "2024-05-20")
      const all = [
        from_props({disabled_dates: [["2024-03-03", "2024-03-10"], ["2024-03-08", "2024-03-12"], "2024-03-13", "2024-03-20"]}),
        all_of(window, not(weekdays([6, 7]))),
        all_of(window, any_of(dates([["2024-03-08", "2024-03-19"]]), months([4]))),
        all_of(window, not(dates(["2024-03-15", ["2024-04-01", "2024-04-03"]]))),
      ]
      const n = 60
      for (const constraint of all) {
        for (let i = 0; i < n; i++) {
          const date = cal.add_days(d("2024-02-15"), i)
          for (const direction of [1, -1] as const) {
            const days = [...Array(2*n).keys()].map((j) => cal.add_days(date, direction*j))
            const k = days.findIndex((date) => !constraint.allows(date))
            const expected = k == -1 ? undefined : k == 0 ? null : days[k - 1]
            if (expected !== undefined) {
              expect(constraint.extent(date, direction)).to.be.equal(expected)
            }
          }
          for (let j = 0; j < 20; j++) {
            const to = cal.add_days(date, j)
            const expected = [...Array(j + 1).keys()].every((k) => constraint.allows(cal.add_days(date, k)))
            expect(constraint.includes(date, to)).to.be.equal(expected)
          }
        }
      }
    })

    it("within supported years", () => {
      expect(any_day.extent(d("2024-03-01"), 1)).to.be.equal(d("9999-12-31"))
      expect(any_day.extent(d("2024-03-01"), -1)).to.be.equal(d("0001-01-01"))
      expect(between("2024-03-01", null).extent(d("2024-03-10"), -1)).to.be.equal(d("2024-03-01"))
    })

    it("with an empty range", () => {
      expect(any_of().includes(d("2024-03-02"), d("2024-03-01"))).to.be.true
    })
  })
})
