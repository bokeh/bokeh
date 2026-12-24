import {expect, expect_not_null} from "#framework/assertions"
import {display} from "#framework/layouts"

import {Calendar, DateRangePicker, Dates, DaysOfWeek, Months} from "@bokehjs/models/widgets"
import type {DateFilter} from "@bokehjs/models/widgets/date_filters"
import * as cal from "@bokehjs/core/util/calendar"

/** Allowed days of March 2024, which starts on Friday. */
function march(filter: DateFilter): number[] {
  const {constraint} = filter
  const days = cal.month_grid(2024, 3).flat().filter((cell) => cell.in_month).map((cell) => cell.date)
  return days.filter((date) => constraint.allows(date)).map((date) => date.day)
}

describe("models/widgets/date_filters module", () => {
  const weekends = DaysOfWeek.create({days: ["saturday", "sunday"]})
  const trip = Dates.create({dates: [["2024-03-08", "2024-03-12"], "2024-03-20"]})

  it("should support Dates, DaysOfWeek and Months", () => {
    expect(march(trip)).to.be.equal([8, 9, 10, 11, 12, 20])
    expect(march(weekends)).to.be.equal([2, 3, 9, 10, 16, 17, 23, 24, 30, 31])
    expect(march(Months.create({months: [3]})).length).to.be.equal(31)
    expect(march(Months.create({months: [4, 5]}))).to.be.equal([])
    expect(march(Months.create({months: ["march"]})).length).to.be.equal(31)
    expect(march(DaysOfWeek.create({days: [6, "sunday"]}))).to.be.equal([2, 3, 9, 10, 16, 17, 23, 24, 30, 31])
    expect(march(Months.create({months: ["february", 4]}))).to.be.equal([])
  })

  it("should validate months and days of the week", () => {
    expect(() => Months.create({months: [0 as 1]})).to.throw()
    expect(() => Months.create({months: [13 as 12]})).to.throw()
    expect(() => Months.create({months: ["jun" as "june"]})).to.throw()
    expect(() => DaysOfWeek.create({days: [0 as 1]})).to.throw()
    expect(() => DaysOfWeek.create({days: [8 as 7]})).to.throw()
  })

  it("should support combining filters", () => {
    expect(march(trip.and(weekends))).to.be.equal([9, 10])
    expect(march(trip.minus(weekends))).to.be.equal([8, 11, 12, 20])
    expect(march(trip.or(Dates.create({dates: ["2024-03-01"]})))).to.be.equal([1, 8, 9, 10, 11, 12, 20])
    expect(march(trip.not().and(weekends.not())).slice(0, 6)).to.be.equal([1, 4, 5, 6, 7, 13])
  })

  it("should follow changes of filters", async () => {
    const holidays = Dates.create({dates: ["2024-03-15"]})
    const calendar = Calendar.create({month: [2024, 3], allowed_dates: holidays.not()})
    const {view} = await display(calendar, [400, 400])
    const disabled = () => [...view.shadow_el.querySelectorAll(".bk-day[aria-disabled=true]")].map((el) => (el as HTMLElement).dataset.date)
    expect(disabled()).to.be.equal(["2024-03-15"])
    holidays.dates = ["2024-03-18"]
    await view.ready
    expect(disabled()).to.be.equal(["2024-03-18"])
  })

  describe("should support range_dates in DateRangePicker", () => {
    async function type(range_dates: DateRangePicker["range_dates"], text: string) {
      // a model can belong to a single document
      const booked = Dates.create({dates: [["2024-03-08", "2024-03-10"]]})
      const picker = DateRangePicker.create({inline: true, value: ["2024-03-01", "2024-03-02"], allowed_dates: booked.not(), range_dates})
      const {view} = await display(picker, [400, 500])
      const input_el = view.shadow_el.querySelector<HTMLInputElement>("input.bk-input")
      expect_not_null(input_el)
      input_el.value = text
      input_el.dispatchEvent(new Event("change", {bubbles: true}))
      return picker.value
    }

    it("which rejects typed ranges including days they can't include", async () => {
      expect(await type("allowed", "2024-03-05 to 2024-03-12")).to.be.equal(["2024-03-01", "2024-03-02"])
      expect(await type("allowed", "2024-03-11 to 2024-03-12")).to.be.equal(["2024-03-11", "2024-03-12"])
      expect(await type(DaysOfWeek.create({days: ["sunday"]}).not(), "2024-03-05 to 2024-03-12")).to.be.equal(["2024-03-01", "2024-03-02"])
    })

    it("which allows typed ranges spanning any days with 'any'", async () => {
      expect(await type("any", "2024-03-05 to 2024-03-12")).to.be.equal(["2024-03-05", "2024-03-12"])
      // ends still have to be days that can be selected
      expect(await type("any", "2024-03-05 to 2024-03-09")).to.be.equal(["2024-03-01", "2024-03-02"])
    })
  })
})
