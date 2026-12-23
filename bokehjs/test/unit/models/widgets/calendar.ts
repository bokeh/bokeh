import {expect, expect_not_null} from "#framework/assertions"
import {display} from "#framework/layouts"

import {Calendar} from "@bokehjs/models/widgets"
import type {CalendarView} from "@bokehjs/models/widgets/calendar"
import {DayClick} from "@bokehjs/core/bokeh_events"
import {paint} from "@bokehjs/core/util/defer"

describe("Calendar", () => {
  async function display_calendar(attrs: Partial<Calendar.Attrs> = {}) {
    const calendar = Calendar.create({month: [2024, 3], ...attrs})
    const {view} = await display(calendar, [500, 600])
    return {calendar, view}
  }

  function day_el(view: CalendarView, iso: string): HTMLButtonElement {
    const day = view.shadow_el.querySelector<HTMLButtonElement>(`.bk-day[data-date="${iso}"]`)
    expect_not_null(day)
    return day
  }

  async function pick(view: CalendarView, ...isos: string[]): Promise<void> {
    for (const iso of isos) {
      day_el(view, iso).click()
      await paint()
    }
  }

  function times(view: CalendarView): string[] {
    return [...view.shadow_el.querySelectorAll(".bk-time-row")].map((row) => {
      const label = row.querySelector(".bk-time-label")?.textContent
      const fields = [...row.querySelectorAll<HTMLInputElement>("input")].map((input) => input.value)
      return `${label != null ? `${label} ` : ""}${fields.join(":")}`
    })
  }

  async function set_hour(view: CalendarView, row: number, hour: string): Promise<void> {
    const [hour_el] = view.shadow_el.querySelectorAll(".bk-time-row")[row].querySelectorAll("input")
    hour_el.value = hour
    hour_el.dispatchEvent(new Event("change", {bubbles: true}))
    await paint()
  }

  it("should select a single day and announce clicks on any days", async () => {
    const {calendar, view} = await display_calendar({disabled_dates: ["2024-03-14"]})
    const clicks: string[] = []
    calendar.on_event(DayClick, (event) => clicks.push(event.date))

    await pick(view, "2024-03-14") // disabled
    expect(calendar.selection).to.be.equal([])
    await pick(view, "2024-03-15")
    expect(calendar.selection).to.be.equal(["2024-03-15"])
    expect(clicks).to.be.equal(["2024-03-14", "2024-03-15"])
  })

  it("should toggle days in multiple mode", async () => {
    const {calendar, view} = await display_calendar({mode: "multiple", selection: ["2024-03-11"]})
    await pick(view, "2024-03-13", "2024-03-05", "2024-03-11")
    expect(calendar.selection).to.be.equal(["2024-03-05", "2024-03-13"])
  })

  it("should select a range in range mode", async () => {
    const {calendar, view} = await display_calendar({mode: "range"})
    await pick(view, "2024-03-12")
    expect(calendar.selection).to.be.equal([])
    await pick(view, "2024-03-05")
    expect(calendar.selection).to.be.equal([["2024-03-05", "2024-03-12"]])
  })

  it("should select multiple ranges in ranges mode", async () => {
    const {calendar, view} = await display_calendar({mode: "ranges", selection: ["2024-03-20"]})
    await pick(view, "2024-03-05", "2024-03-07")
    expect(calendar.selection).to.be.equal([["2024-03-05", "2024-03-07"], ["2024-03-20", "2024-03-20"]])
    await pick(view, "2024-03-06") // removes the range
    expect(calendar.selection).to.be.equal([["2024-03-20", "2024-03-20"]])
  })

  it("should start weeks on first_day_of_week, given by its name or ISO 8601 number", async () => {
    const calendar = Calendar.create({month: [2024, 3]})
    const {view} = await display(calendar, [400, 400])
    const first = () => view.shadow_el.querySelector(".bk-weekday")?.textContent
    expect(first()).to.be.equal("Mon")
    calendar.first_day_of_week = 7
    await view.ready
    expect(first()).to.be.equal("Sun")
    calendar.first_day_of_week = "saturday"
    await view.ready
    expect(first()).to.be.equal("Sat")
    expect(() => calendar.first_day_of_week = 0 as 1).to.throw()
  })

  it("should follow and report the shown month", async () => {
    const {calendar, view} = await display_calendar({month: null, selection: ["2024-05-10"]})
    expect(calendar.month).to.be.equal([2024, 5])
    calendar.month = [2025, 1]
    await paint()
    expect(view.shadow_el.querySelector(".bk-day[data-date='2025-01-15']")).to.not.be.null
    view.shadow_el.querySelector<HTMLButtonElement>(".bk-next")!.click()
    await paint()
    expect(calendar.month).to.be.equal([2025, 2])
  })

  it("should edit the time of the most recently picked day", async () => {
    const {calendar, view} = await display_calendar({mode: "multiple", time: true, selection: ["2024-03-11T09:00:00"]})
    // initially the last day
    expect(times(view)).to.be.equal(["09:00"])
    await set_hour(view, 0, "08")
    expect(calendar.selection).to.be.equal(["2024-03-11T08:00:00"])
    // a new day gets the time of the edited one
    await pick(view, "2024-03-13")
    expect(calendar.selection).to.be.equal(["2024-03-11T08:00:00", "2024-03-13T08:00:00"])
    await set_hour(view, 0, "15")
    expect(calendar.selection).to.be.equal(["2024-03-11T08:00:00", "2024-03-13T15:00:00"])
  })

  it("should edit times of the most recently picked range", async () => {
    const {calendar, view} = await display_calendar({mode: "ranges", time: true, selection: [["2024-03-04T09:00:00", "2024-03-06T17:00:00"]]})
    expect(times(view)).to.be.equal(["From 09:00", "To 17:00"])
    // while a new range is picked, times of the next range are edited
    await pick(view, "2024-03-12")
    expect(times(view)).to.be.equal(["From 12:00", "To 12:00"])
    await pick(view, "2024-03-12")
    expect(times(view)).to.be.equal(["From 12:00", "To 12:00"])
    await set_hour(view, 1, "18")
    await set_hour(view, 0, "19") // can't end before it starts
    expect(calendar.selection).to.be.equal([
      ["2024-03-04T09:00:00", "2024-03-06T17:00:00"],
      ["2024-03-12T18:00:00", "2024-03-12T18:00:00"],
    ])
  })

  it("should not allow any interaction when disabled", async () => {
    const {calendar, view} = await display_calendar({disabled: true, selection: ["2024-03-11"]})
    const clicks: string[] = []
    calendar.on_event(DayClick, (event) => clicks.push(event.date))
    await pick(view, "2024-03-15")
    expect(calendar.selection).to.be.equal(["2024-03-11"])
    expect(clicks).to.be.equal([])
  })

  it("should show timestamps as wall-clock time in UTC", async () => {
    // e.g. Python's naive datetimes (see #15781)
    const selection = [Date.UTC(2024, 2, 11, 23, 30)]
    const {calendar, view} = await display_calendar({mode: "multiple", time: true, selection})
    expect(day_el(view, "2024-03-11").classList.contains("bk-selected")).to.be.true
    expect(times(view)).to.be.equal(["23:30"])
    await pick(view, "2024-03-13")
    expect(calendar.selection).to.be.equal(["2024-03-11T23:30:00", "2024-03-13T23:30:00"])
  })

  function escape(view: CalendarView, iso: string): void {
    day_el(view, iso).dispatchEvent(new KeyboardEvent("keydown", {key: "Escape", bubbles: true, cancelable: true}))
  }

  it("should keep the range until a started one is complete in range mode", async () => {
    const {calendar, view} = await display_calendar({mode: "range", selection: [["2024-03-04", "2024-03-06"]]})
    await pick(view, "2024-03-13")
    expect(calendar.selection).to.be.equal([["2024-03-04", "2024-03-06"]])
    expect(day_el(view, "2024-03-04").classList.contains("bk-selected")).to.be.false
    await pick(view, "2024-03-15")
    expect(calendar.selection).to.be.equal([["2024-03-13", "2024-03-15"]])
  })

  it("should cancel a started range with Escape", async () => {
    const {calendar, view} = await display_calendar({mode: "range", selection: [["2024-03-04", "2024-03-06"]]})
    await pick(view, "2024-03-13")
    escape(view, "2024-03-13")
    await view.ready
    expect(calendar.selection).to.be.equal([["2024-03-04", "2024-03-06"]])
    expect(day_el(view, "2024-03-04").classList.contains("bk-selected")).to.be.true
    expect(view.shadow_el.querySelectorAll(".bk-preview").length).to.be.equal(0)
    // the next click starts a range again
    await pick(view, "2024-03-20", "2024-03-21")
    expect(calendar.selection).to.be.equal([["2024-03-20", "2024-03-21"]])

    calendar.mode = "ranges"
    await view.ready
    await pick(view, "2024-03-25")
    escape(view, "2024-03-25")
    await view.ready
    expect(calendar.selection).to.be.equal([["2024-03-20", "2024-03-21"]])
    await pick(view, "2024-03-11", "2024-03-12")
    expect(calendar.selection).to.be.equal([["2024-03-11", "2024-03-12"], ["2024-03-20", "2024-03-21"]])
  })
})
