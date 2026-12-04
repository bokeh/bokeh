import {expect, expect_not_null} from "#framework/assertions"
import {display} from "#framework/layouts"

import {DatetimeRangePicker} from "@bokehjs/models/widgets"
import type {DatetimeRangePickerView} from "@bokehjs/models/widgets/datetime_range_picker"
import {paint} from "@bokehjs/core/util/defer"

describe("DatetimeRangePicker", () => {
  // limited to March 2024, so that this month is shown when nothing is picked
  const min_date = "2024-03-01"
  const max_date = "2024-03-31"

  async function display_picker(attrs: Partial<DatetimeRangePicker.Attrs> = {}) {
    const picker = DatetimeRangePicker.create({inline: true, min_date, max_date, ...attrs})
    const {view} = await display(picker, [500, 600])
    return {picker, view: view as DatetimeRangePickerView}
  }

  function rows(view: DatetimeRangePickerView): {label: string | null, fields: HTMLInputElement[]}[] {
    return [...view.shadow_el.querySelectorAll(".bk-time-row")].map((row) => ({
      label: row.querySelector(".bk-time-label")?.textContent ?? null,
      fields: [...row.querySelectorAll<HTMLInputElement>("input.bk-value")],
    }))
  }

  function times(view: DatetimeRangePickerView): string[] {
    return rows(view).map(({label, fields}) => `${label} ${fields.map((field) => field.value).join(":")}`)
  }

  async function pick(view: DatetimeRangePickerView, iso: string): Promise<void> {
    const day = view.shadow_el.querySelector<HTMLButtonElement>(`.bk-day[data-date="${iso}"]`)
    expect_not_null(day)
    day.click()
    await paint()
  }

  async function set_time(view: DatetimeRangePickerView, row: number, hour: string, minute: string): Promise<void> {
    const [hour_el, minute_el] = rows(view)[row].fields
    for (const [field, value] of [[hour_el, hour], [minute_el, minute]] as const) {
      field.value = value
      field.dispatchEvent(new Event("change", {bubbles: true}))
      await paint()
    }
  }

  it("should edit times of the start and the end before a range is picked", async () => {
    const {picker, view} = await display_picker()
    expect(times(view)).to.be.equal(["From 12:00", "To 12:00"])

    await set_time(view, 0, "09", "00")
    await set_time(view, 1, "17", "30")
    await pick(view, "2024-03-05")
    expect(times(view)).to.be.equal(["From 09:00", "To 17:30"])
    expect(picker.value).to.be.null

    await pick(view, "2024-03-08")
    expect(picker.value).to.be.equal(["2024-03-05T09:00:00", "2024-03-08T17:30:00"])
    expect(times(view)).to.be.equal(["From 09:00", "To 17:30"])
  })

  it("should keep times of the current range when picking a new one", async () => {
    const {picker, view} = await display_picker({value: ["2024-03-05T09:00:00", "2024-03-08T17:30:00"]})
    expect(times(view)).to.be.equal(["From 09:00", "To 17:30"])

    await pick(view, "2024-03-12")
    expect(times(view)).to.be.equal(["From 09:00", "To 17:30"])
    await set_time(view, 1, "18", "00")
    await pick(view, "2024-03-14")
    expect(picker.value).to.be.equal(["2024-03-12T09:00:00", "2024-03-14T18:00:00"])
  })

  it("should support a range within a day, which can't end before it starts", async () => {
    const {picker, view} = await display_picker()
    await set_time(view, 0, "17", "00")
    await set_time(view, 1, "09", "00")
    await pick(view, "2024-03-05")
    await pick(view, "2024-03-05")
    expect(picker.value).to.be.equal(["2024-03-05T09:00:00", "2024-03-05T17:00:00"])

    await set_time(view, 0, "18", "00")
    expect(picker.value).to.be.equal(["2024-03-05T17:00:00", "2024-03-05T17:00:00"])
  })
})
