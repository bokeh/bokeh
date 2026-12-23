import {expect} from "#framework/assertions"

import * as cal from "@bokehjs/core/util/calendar"
import type {Day} from "@bokehjs/core/util/calendar"

const d = (iso: string): Day => {
  const date = cal.to_day(iso)
  if (date == null) {
    throw new Error(`invalid date '${iso}'`)
  }
  return date
}
const iso = (dates: Day[]) => dates.map(cal.to_iso)

describe("core/util/calendar module", () => {

  it("should support days_in_month() and is_leap_year()", () => {
    expect([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((m) => cal.days_in_month(2023, m)))
      .to.be.equal([31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31])
    expect(cal.days_in_month(2024, 2)).to.be.equal(29)
    expect([1900, 2000, 2023, 2024].map(cal.is_leap_year)).to.be.equal([false, true, false, true])
  })

  it("should convert days to and from ordinals, consistently with Date", () => {
    expect(cal.to_ordinal(cal.day(1970, 1, 1))).to.be.equal(0)
    expect(cal.from_ordinal(-1)).to.be.equal(cal.day(1969, 12, 31))

    const day_ms = 24*60*60*1000
    for (let ordinal = -800000; ordinal <= 800000; ordinal += 997) {
      const date = cal.from_ordinal(ordinal)
      expect(cal.to_ordinal(date)).to.be.equal(ordinal)
      const utc = new Date(ordinal*day_ms)
      expect(date).to.be.equal(cal.day(utc.getUTCFullYear(), utc.getUTCMonth() + 1, utc.getUTCDate()))
      expect<number>(cal.weekday(date)).to.be.equal(utc.getUTCDay() == 0 ? 7 : utc.getUTCDay())
    }
  })

  it("should support date arithmetic", () => {
    expect(cal.to_iso(cal.add_days(d("2024-02-28"), 1))).to.be.equal("2024-02-29")
    expect(cal.to_iso(cal.add_days(d("2024-12-31"), 1))).to.be.equal("2025-01-01")
    expect(cal.to_iso(cal.add_months(d("2024-01-31"), 1))).to.be.equal("2024-02-29")
    expect(cal.to_iso(cal.add_months(d("2023-01-31"), 1))).to.be.equal("2023-02-28")
    expect(cal.to_iso(cal.add_months(d("2024-01-15"), -1))).to.be.equal("2023-12-15")
    expect(cal.to_iso(cal.add_months(d("2024-03-31"), -13))).to.be.equal("2023-02-28")
    expect(cal.compare(d("2024-01-01"), d("2024-01-02"))).to.be.below(0)
    expect(cal.is_equal(d("2024-01-01"), cal.day(2024, 1, 1))).to.be.true
  })

  it("should convert timestamps to dates with the same wall-clock time as in UTC", () => {
    const date = cal.from_timestamp(Date.UTC(2024, 2, 15, 23, 59, 58, 500))
    const local = [date.getFullYear(), date.getMonth(), date.getDate(), date.getHours(), date.getMinutes(), date.getSeconds(), date.getMilliseconds()]
    expect(local).to.be.equal([2024, 2, 15, 23, 59, 58, 500])
    // years 0-99 aren't 1900-1999
    const year_50 = new Date(Date.UTC(2000, 5, 15, 12))
    year_50.setUTCFullYear(50)
    const early = cal.from_timestamp(year_50.getTime())
    expect([early.getFullYear(), early.getMonth(), early.getDate(), early.getHours()]).to.be.equal([50, 5, 15, 12])
  })

  it("should convert date like values to days", () => {
    expect(cal.to_day("2024-03-15")).to.be.equal(cal.day(2024, 3, 15))
    expect(cal.to_day("2024-03-15T23:59:00")).to.be.equal(cal.day(2024, 3, 15))
    expect(cal.to_day(new Date(2024, 2, 15, 23, 59))).to.be.equal(cal.day(2024, 3, 15))
    // timestamps are wall-clock time in UTC, i.e. the same day in any time zone
    expect(cal.to_day(Date.UTC(2024, 2, 15))).to.be.equal(cal.day(2024, 3, 15))
    expect(cal.to_day(Date.UTC(2024, 2, 15, 23, 59))).to.be.equal(cal.day(2024, 3, 15))
    expect(cal.to_day(Date.UTC(2024, 2, 15, 0, 1))).to.be.equal(cal.day(2024, 3, 15))
    expect(cal.to_day("2024-02-30")).to.be.null
    expect(cal.to_day("15/03/2024")).to.be.null
    expect(cal.to_day(NaN)).to.be.null
    expect(cal.to_day(Infinity)).to.be.null
    expect(cal.to_day(new Date(NaN))).to.be.null
    expect(cal.to_iso(cal.day(987, 6, 5))).to.be.equal("0987-06-05")
  })

  describe("should support month_grid()", () => {
    it("starting on Sunday", () => {
      // March 1, 2024 was a Friday
      const grid = cal.month_grid(2024, 3)
      expect(grid.length).to.be.equal(6)
      expect(grid.every((week) => week.length == 7)).to.be.true
      expect(cal.to_iso(grid[0][0].date)).to.be.equal("2024-02-25")
      expect(grid[0][0].in_month).to.be.false
      expect(cal.to_iso(grid[0][5].date)).to.be.equal("2024-03-01")
      expect(grid[0][5].in_month).to.be.true
      expect(cal.to_iso(grid[5][6].date)).to.be.equal("2024-04-06")
      expect(grid.flat().filter((cell) => cell.in_month).length).to.be.equal(31)
    })

    it("starting on Monday", () => {
      const grid = cal.month_grid(2024, 3, 1)
      expect(cal.to_iso(grid[0][0].date)).to.be.equal("2024-02-26")
      expect(grid.flat().every((cell, i) => cal.weekday(cell.date) == i % 7 + 1)).to.be.true
    })

    it("when the month starts on the first day of the week", () => {
      // September 1, 2024 was a Sunday
      const grid = cal.month_grid(2024, 9)
      expect(cal.to_iso(grid[0][0].date)).to.be.equal("2024-09-01")
    })
  })

  it("should support iso_week()", () => {
    const week = (iso: string) => cal.iso_week(d(iso))
    expect(week("2024-01-01")).to.be.equal(1)  // Monday
    expect(week("2024-01-07")).to.be.equal(1)  // Sunday
    expect(week("2024-01-08")).to.be.equal(2)
    expect(week("2024-12-29")).to.be.equal(52)
    expect(week("2024-12-30")).to.be.equal(1)  // week 1 of 2025
    expect(week("2021-01-03")).to.be.equal(53) // week 53 of 2020
    expect(week("2020-12-31")).to.be.equal(53)
    expect(week("2023-01-01")).to.be.equal(52) // week 52 of 2022
    expect(week("2026-06-15")).to.be.equal(25)
  })

  it("should support weekdays()", () => {
    expect(cal.weekdays()).to.be.equal([7, 1, 2, 3, 4, 5, 6])
    expect(cal.weekdays(1)).to.be.equal([1, 2, 3, 4, 5, 6, 7])
    expect(cal.weekdays(6)).to.be.equal([6, 7, 1, 2, 3, 4, 5])
  })

  describe("should support selectable()", () => {
    const march = cal.month_grid(2024, 3).flat().filter((cell) => cell.in_month).map((cell) => cell.date)
    const selectable_days = (constraints: cal.Constraints) => {
      const is_selectable = cal.selectable(constraints)
      return march.filter(is_selectable).map((date) => date.day)
    }

    it("without constraints", () => {
      expect(selectable_days({}).length).to.be.equal(31)
    })

    it("with min_date and max_date", () => {
      expect(selectable_days({min_date: "2024-03-29", max_date: new Date(2024, 3, 2)})).to.be.equal([29, 30, 31])
    })

    it("with disabled_dates", () => {
      const disabled_dates: cal.DateSpec[] = ["2024-03-02", ["2024-03-05", "2024-03-29"], {from: "2024-03-30", to: "2024-04-30"}]
      expect(selectable_days({disabled_dates})).to.be.equal([1, 3, 4])
    })

    it("with enabled_dates, which take precedence over disabled_dates", () => {
      const enabled_dates: cal.DateSpec[] = ["2024-03-02", ["2024-03-10", "2024-03-12"]]
      expect(selectable_days({enabled_dates, disabled_dates: ["2024-03-11"]})).to.be.equal([2, 10, 11, 12])
    })

    it("with min_date limiting enabled_dates", () => {
      const enabled_dates: cal.DateSpec[] = [["2024-03-10", "2024-03-12"]]
      expect(selectable_days({enabled_dates, min_date: "2024-03-11"})).to.be.equal([11, 12])
    })
  })

  describe("should support next_selectable()", () => {
    it("consistently with selectable()", () => {
      const all: cal.Constraints[] = [
        {min_date: "2024-03-05", max_date: "2024-03-20"},
        {disabled_dates: [["2024-03-03", "2024-03-10"], ["2024-03-08", "2024-03-12"], "2024-03-13", "2024-03-20"]},
        {min_date: "2024-03-04", max_date: "2024-03-19", disabled_dates: [["2024-03-01", "2024-03-06"], ["2024-03-18", "2024-03-25"]]},
        {enabled_dates: [["2024-03-15", "2024-03-18"], "2024-03-05", ["2024-03-17", "2024-03-22"]]},
        {min_date: "2024-03-16", max_date: "2024-03-21", enabled_dates: [["2024-03-01", "2024-03-18"], ["2024-03-20", "2024-03-31"]]},
        {enabled_dates: []},
      ]
      const n = 60
      for (const constraints of all) {
        const is_selectable = cal.selectable(constraints)
        const next_selectable = cal.next_selectable(constraints)
        for (let i = 0; i < n; i++) {
          const date = cal.add_days(d("2024-02-15"), i)
          for (const direction of [1, -1] as const) {
            const days = [...Array(2*n).keys()].map((j) => cal.add_days(date, direction*j))
            expect(next_selectable(date, direction)).to.be.equal(days.find(is_selectable) ?? null)
          }
        }
      }
    })

    it("without limits", () => {
      const next_selectable = cal.next_selectable({disabled_dates: [["0001-01-01", "2023-12-31"]]})
      expect(next_selectable(d("0500-01-01"), 1)).to.be.equal(d("2024-01-01"))
      expect(next_selectable(d("2023-12-31"), -1)).to.be.null
      expect(next_selectable(cal.add_days(d("9999-12-31"), 1), 1)).to.be.null
    })
  })

  it("should support markers_of()", () => {
    const holiday = {dates: ["2024-12-25", "2024-12-26"], label: "Holiday"}
    const vacation = {dates: [["2024-12-23", "2024-12-31"] as [string, string]], label: "Vacation", color: "red"}
    const markers_of = cal.markers_of([holiday, vacation])
    expect(markers_of(d("2024-12-22"))).to.be.equal([])
    expect(markers_of(d("2024-12-23"))).to.be.equal([{label: "Vacation", color: "red"}])
    expect(markers_of(d("2024-12-25"))).to.be.equal([{label: "Holiday"}, {label: "Vacation", color: "red"}])
    expect(cal.markers_of([])(d("2024-12-25"))).to.be.equal([])
  })

  describe("should support select() and is_selected()", () => {
    it("in single mode", () => {
      expect(iso(cal.select("single", [d("2024-03-01")], d("2024-03-05")))).to.be.equal(["2024-03-05"])
    })

    it("in range mode", () => {
      const start = cal.select("range", [], d("2024-03-10"))
      expect(iso(start)).to.be.equal(["2024-03-10"])
      const range = cal.select("range", start, d("2024-03-05"))
      expect(iso(range)).to.be.equal(["2024-03-05", "2024-03-10"])
      expect(cal.is_selected("range", range, d("2024-03-07"))).to.be.true
      expect(cal.is_selected("range", range, d("2024-03-11"))).to.be.false
      expect(iso(cal.select("range", range, d("2024-03-20")))).to.be.equal(["2024-03-20"])
      expect(iso(cal.select("range", start, d("2024-03-10")))).to.be.equal(["2024-03-10", "2024-03-10"])
    })

    it("in multiple mode", () => {
      const days = cal.select("multiple", [d("2024-03-10")], d("2024-03-05"))
      expect(iso(days)).to.be.equal(["2024-03-05", "2024-03-10"])
      expect(cal.is_selected("multiple", days, d("2024-03-07"))).to.be.false
      expect(iso(cal.select("multiple", days, d("2024-03-10")))).to.be.equal(["2024-03-05"])
    })

    it("in ranges mode", () => {
      const start = cal.select("ranges", [], d("2024-03-10"))
      expect(iso(start)).to.be.equal(["2024-03-10"])
      const one = cal.select("ranges", start, d("2024-03-05"))
      expect(iso(one)).to.be.equal(["2024-03-05", "2024-03-10"])
      // starting another range keeps complete ones
      const next = cal.select("ranges", one, d("2024-03-20"))
      expect(iso(next)).to.be.equal(["2024-03-05", "2024-03-10", "2024-03-20"])
      expect(cal.is_selected("ranges", next, d("2024-03-20"))).to.be.true
      expect(cal.is_selected("ranges", next, d("2024-03-15"))).to.be.false
      const two = cal.select("ranges", next, d("2024-03-18"))
      expect(iso(two)).to.be.equal(["2024-03-05", "2024-03-10", "2024-03-18", "2024-03-20"])
      expect(cal.ranges_of(two).map(iso)).to.be.equal([["2024-03-05", "2024-03-10"], ["2024-03-18", "2024-03-20"]])
      expect(cal.pending_of(two)).to.be.null
      // picking a day within a range removes it
      expect(iso(cal.select("ranges", two, d("2024-03-07")))).to.be.equal(["2024-03-18", "2024-03-20"])
      // overlapping ranges are merged
      const pending = cal.select("ranges", two, d("2024-03-01"))
      expect(iso(cal.select("ranges", pending, d("2024-03-19")))).to.be.equal(["2024-03-01", "2024-03-20"])
      // a single day range
      expect(iso(cal.select("ranges", next, d("2024-03-20")))).to.be.equal(["2024-03-05", "2024-03-10", "2024-03-20", "2024-03-20"])
    })

    it("in range modes with select_range()", () => {
      const ranges = [d("2024-03-05"), d("2024-03-10"), d("2024-03-20")]
      const range = cal.range_of(d("2024-03-12"), d("2024-03-08"))
      expect(iso(cal.select_range("range", ranges, range))).to.be.equal(["2024-03-08", "2024-03-12"])
      expect(iso(cal.select_range("ranges", ranges, range))).to.be.equal(["2024-03-05", "2024-03-12"])
    })
  })

  it("should support add_range()", () => {
    const r = (from: string, to: string): cal.DayRange => [d(from), d(to)]
    const ranges = [r("2024-03-01", "2024-03-03"), r("2024-03-10", "2024-03-12")]
    // adjacent ranges aren't merged
    expect(cal.add_range(ranges, r("2024-03-04", "2024-03-05")).map(iso)).to.be.equal([
      ["2024-03-01", "2024-03-03"], ["2024-03-04", "2024-03-05"], ["2024-03-10", "2024-03-12"],
    ])
    expect(cal.add_range(ranges, r("2024-03-03", "2024-03-10")).map(iso)).to.be.equal([["2024-03-01", "2024-03-12"]])
    expect(cal.add_range(ranges, r("2024-03-11", "2024-03-11")).map(iso)).to.be.equal(ranges.map(iso))
  })

  it("should support navigate()", () => {
    // 2024-03-13 was a Wednesday
    const date = d("2024-03-13")
    const nav = (key: string, options = {}) => {
      const result = cal.navigate(date, key, options)
      return result != null ? cal.to_iso(result) : null
    }
    expect(nav("ArrowLeft")).to.be.equal("2024-03-12")
    expect(nav("ArrowRight")).to.be.equal("2024-03-14")
    expect(nav("ArrowUp")).to.be.equal("2024-03-06")
    expect(nav("ArrowDown")).to.be.equal("2024-03-20")
    expect(nav("PageUp")).to.be.equal("2024-02-13")
    expect(nav("PageDown", {shift: true})).to.be.equal("2025-03-13")
    expect(nav("Home")).to.be.equal("2024-03-10")
    expect(nav("End")).to.be.equal("2024-03-16")
    expect(nav("Home", {first_weekday: 1})).to.be.equal("2024-03-11")
    expect(nav("End", {first_weekday: 1})).to.be.equal("2024-03-17")
    expect(nav("Enter")).to.be.null
  })
})

describe("core/util/calendar module's time of day", () => {
  const t = (iso: string) => {
    const value = cal.to_time(iso)
    if (value == null) {
      throw new Error(`invalid time '${iso}'`)
    }
    return value
  }

  it("should convert time like values to times", () => {
    expect(cal.to_time("09:30")).to.be.equal(cal.time(9, 30, 0))
    expect(cal.to_time("23:59:58")).to.be.equal(cal.time(23, 59, 58))
    expect(cal.to_time("2024-03-15T07:05:04")).to.be.equal(cal.time(7, 5, 4))
    expect(cal.to_time(new Date(2024, 2, 15, 13, 14, 15))).to.be.equal(cal.time(13, 14, 15))
    // timestamps are wall-clock time in UTC, e.g. Python's times (milliseconds since midnight)
    expect(cal.to_time(Date.UTC(2024, 2, 15, 13, 14, 15))).to.be.equal(cal.time(13, 14, 15))
    expect(cal.to_time(Date.UTC(2024, 2, 15, 23, 59))).to.be.equal(cal.time(23, 59, 0))
    expect(cal.to_time((9*3600 + 30*60)*1000)).to.be.equal(cal.time(9, 30, 0))
    expect(cal.to_time("24:00")).to.be.null
    expect(cal.to_time("12:60")).to.be.null
    expect(cal.to_time("noon")).to.be.null
    expect(cal.to_iso_time(cal.time(7, 5, 4))).to.be.equal("07:05:04")
  })

  it("should support step_time() with carry and wrap-around", () => {
    expect(cal.to_iso_time(cal.step_time(t("10:58"), "minute", 1, 5))).to.be.equal("11:03:00")
    expect(cal.to_iso_time(cal.step_time(t("23:59:59"), "second", 1))).to.be.equal("00:00:00")
    expect(cal.to_iso_time(cal.step_time(t("00:10"), "minute", -1, 15))).to.be.equal("23:55:00")
    expect(cal.to_iso_time(cal.step_time(t("22:00"), "hour", 3))).to.be.equal("01:00:00")
  })

  it("should support clamp_time()", () => {
    const [min, max] = [t("09:00"), t("17:00")]
    expect(cal.to_iso_time(cal.clamp_time(t("08:59"), min, max))).to.be.equal("09:00:00")
    expect(cal.to_iso_time(cal.clamp_time(t("17:00:01"), min, max))).to.be.equal("17:00:00")
    expect(cal.to_iso_time(cal.clamp_time(t("12:00"), min, max))).to.be.equal("12:00:00")
    expect(cal.to_iso_time(cal.clamp_time(t("03:00"), null, null))).to.be.equal("03:00:00")
  })

  it("should support 12-hour clock conversions", () => {
    expect([0, 1, 11, 12, 13, 23].map((h) => cal.to_12h(h))).to.be.equal([
      {hour: 12, meridiem: "AM"}, {hour: 1, meridiem: "AM"}, {hour: 11, meridiem: "AM"},
      {hour: 12, meridiem: "PM"}, {hour: 1, meridiem: "PM"}, {hour: 11, meridiem: "PM"},
    ])
    expect([cal.from_12h(12, "AM"), cal.from_12h(1, "AM"), cal.from_12h(12, "PM"), cal.from_12h(11, "PM")]).to.be.equal([0, 1, 12, 23])
  })
})
