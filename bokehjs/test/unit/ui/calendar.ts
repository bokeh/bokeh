import {expect, expect_not_null} from "#framework/assertions"

import {CalendarControl} from "@bokehjs/ui/calendar"
import type {CalendarControlProps} from "@bokehjs/ui/calendar"
import * as cal from "@bokehjs/core/util/calendar"
import type {Day} from "@bokehjs/core/util/calendar"
import {any_of, dates, from_props, not, weekdays} from "@bokehjs/core/util/date_constraints"
import {div, MouseButton} from "@bokehjs/core/dom"
import {paint} from "@bokehjs/core/util/defer"

import {h, render} from "preact"
import type {ComponentType} from "preact"

async function mount<P>(component: ComponentType<P>, props: P): Promise<{el: HTMLElement, update: (props: P) => Promise<void>, dispose: () => void}> {
  const el = div()
  document.body.append(el)
  const update = async (props: P) => {
    render(h(component, props as P & {}), el)
    await paint()
  }
  await update(props)
  return {el, update, dispose: () => { render(null, el); el.remove() }}
}

const d = (iso: string): Day => cal.to_day(iso)!

/** The month and the year shown in calendar's header. */
function shown_month(el: HTMLElement): string {
  const month = el.querySelector("[role=combobox] .bk-value")?.textContent
  const year = el.querySelector<HTMLInputElement>(".bk-year input")?.value
  return `${month} ${year}`
}

describe("ui/calendar module", () => {
  describe("should support CalendarControl", () => {
    function days(el: HTMLElement): HTMLButtonElement[] {
      return [...el.querySelectorAll<HTMLButtonElement>("button.bk-day")]
    }
    function day_el(el: HTMLElement, iso: string): HTMLButtonElement {
      const button = el.querySelector<HTMLButtonElement>(`button.bk-day[data-date="${iso}"]`)
      expect_not_null(button)
      return button
    }
    function props(overrides: Partial<CalendarControlProps> = {}): CalendarControlProps {
      return {mode: "single", selection: [d("2024-03-13")], on_select: () => {}, ...overrides}
    }

    it("which shows the month of the selected day", async () => {
      const {el, dispose} = await mount(CalendarControl, props())
      try {
        expect(shown_month(el)).to.be.equal("March 2024")
        expect(days(el).length).to.be.equal(42)
        expect(days(el)[0].dataset.date).to.be.equal("2024-02-25")
        expect([...el.querySelectorAll(".bk-weekday")].map((e) => e.textContent)).to.be.equal(["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"])
        const selected = day_el(el, "2024-03-13")
        expect(selected.classList.contains("bk-selected")).to.be.true
        expect(selected.tabIndex).to.be.equal(0)
        expect(day_el(el, "2024-02-25").classList.contains("bk-other-month")).to.be.true
      } finally {
        dispose()
      }
    })

    it("which shows markers of days", async () => {
      const markers = cal.markers_of([
        {dates: ["2024-03-15"], label: "Holiday", color: "red", classes: ["holiday"]},
        {dates: [["2024-03-14", "2024-03-15"]], label: "Trip"},
        {dates: ["2024-03-15"]},
        {dates: ["2024-03-15"], label: ""},
      ])
      const {el, dispose} = await mount(CalendarControl, props({markers}))
      try {
        const marked = day_el(el, "2024-03-15")
        expect(marked.classList.contains("bk-marked")).to.be.true
        expect(marked.classList.contains("holiday")).to.be.true
        expect(marked.title).to.be.equal("Holiday\nTrip")
        expect(marked.getAttribute("aria-label")).to.be.equal("Friday, March 15, 2024, Holiday, Trip")
        const dots = [...marked.querySelectorAll<HTMLElement>(".bk-marker")]
        expect(dots.length).to.be.equal(3)
        expect(dots[0].style.getPropertyValue("--marker-color")).to.be.equal("red")
        expect(dots[1].style.getPropertyValue("--marker-color")).to.be.equal("")
        expect(marked.textContent).to.be.equal("15")

        const unmarked = day_el(el, "2024-03-13")
        expect(unmarked.classList.contains("bk-marked")).to.be.false
        expect(unmarked.title).to.be.equal("")
        expect(unmarked.querySelector(".bk-markers")).to.be.null
        expect(day_el(el, "2024-03-14").title).to.be.equal("Trip")
      } finally {
        dispose()
      }
    })

    it("which shows week numbers", async () => {
      const week_numbers = (el: HTMLElement) => [...el.querySelectorAll(".bk-week .bk-week-number")].map((e) => e.textContent)
      const {el, update, dispose} = await mount(CalendarControl, props({selection: [d("2024-12-11")], week_numbers: true, first_weekday: 1}))
      try {
        expect(el.querySelector(".bk-weekdays")?.firstElementChild?.textContent).to.be.equal("Wk")
        // December 2024 starts on Sunday, the last day of week 48
        expect(week_numbers(el)).to.be.equal(["48", "49", "50", "51", "52", "1"])
        // weeks starting on Sunday are numbered by their Thursdays
        await update(props({selection: [d("2024-12-11")], week_numbers: true, first_weekday: 7}))
        expect(week_numbers(el)).to.be.equal(["49", "50", "51", "52", "1", "2"])
        await update(props({selection: [d("2024-12-11")]}))
        expect(el.querySelector(".bk-week-number")).to.be.null
      } finally {
        dispose()
      }
    })

    it("which picks a month and a year in its header", async () => {
      const {el, dispose} = await mount(CalendarControl, props())
      try {
        const month = el.querySelector<HTMLButtonElement>("[role=combobox]")!
        month.click()
        await paint()
        const options = [...el.querySelectorAll<HTMLElement>("[role=option]")]
        expect(options.map((option) => option.textContent)).to.be.equal([
          "January", "February", "March", "April", "May", "June",
          "July", "August", "September", "October", "November", "December",
        ])
        options[9].click()
        await paint()
        expect(shown_month(el)).to.be.equal("October 2024")

        const year = el.querySelector<HTMLInputElement>(".bk-year input")!
        const key = async (key: string) => {
          year.dispatchEvent(new KeyboardEvent("keydown", {key, bubbles: true}))
          await paint()
        }
        await key("ArrowUp")
        expect(shown_month(el)).to.be.equal("October 2025")
        await key("PageDown")
        expect(shown_month(el)).to.be.equal("October 2015")
        year.value = "1999"
        year.dispatchEvent(new Event("change", {bubbles: true}))
        await paint()
        expect(shown_month(el)).to.be.equal("October 1999")
        expect(day_el(el, "1999-10-13").tabIndex).to.be.equal(0)
      } finally {
        dispose()
      }
    })

    it("which starts weeks on first_weekday", async () => {
      const {el, dispose} = await mount(CalendarControl, props({first_weekday: 1}))
      try {
        expect(days(el)[0].dataset.date).to.be.equal("2024-02-26")
        expect(el.querySelector(".bk-weekday")?.textContent).to.be.equal("Mon")
      } finally {
        dispose()
      }
    })

    it("which navigates between months", async () => {
      const {el, dispose} = await mount(CalendarControl, props())
      try {
        el.querySelector<HTMLButtonElement>(".bk-next")!.click()
        await paint()
        expect(shown_month(el)).to.be.equal("April 2024")
        el.querySelector<HTMLButtonElement>(".bk-prev")!.click()
        el.querySelector<HTMLButtonElement>(".bk-prev")!.click()
        await paint()
        expect(shown_month(el)).to.be.equal("February 2024")
      } finally {
        dispose()
      }
    })

    describe("which limits navigation to months of min_day and max_day", () => {
      const limits = {
        min_day: d("2023-11-10"),
        max_day: d("2024-03-20"),
        constraint: from_props({min_date: "2023-11-10", max_date: "2024-03-20"}),
      }
      const focused = (el: HTMLElement) => el.querySelector<HTMLElement>(".bk-day[tabindex='0']")!.dataset.date
      const prev = (el: HTMLElement) => el.querySelector<HTMLButtonElement>(".bk-prev")!
      const next = (el: HTMLElement) => el.querySelector<HTMLButtonElement>(".bk-next")!
      const year = (el: HTMLElement) => el.querySelector<HTMLInputElement>(".bk-year input")!
      const key = async (el: HTMLElement, key: string, shiftKey: boolean = false) => {
        el.dispatchEvent(new KeyboardEvent("keydown", {key, shiftKey, bubbles: true, cancelable: true}))
        await paint()
      }
      // whether the year can be incremented and decremented
      const year_steps = (el: HTMLElement) => [...el.querySelectorAll(".bk-year button")].map((button) => button.getAttribute("aria-disabled") != "true")
      const enabled_months = async (el: HTMLElement) => {
        const month = el.querySelector<HTMLButtonElement>("[role=combobox]")!
        month.click()
        await paint()
        const options = [...el.querySelectorAll<HTMLElement>("[role=option]:not([aria-disabled=true])")].map((option) => option.textContent)
        month.click()
        await paint()
        return options
      }

      it("in its header", async () => {
        const {el, dispose} = await mount(CalendarControl, props(limits))
        try {
          expect(next(el).disabled).to.be.true
          expect(prev(el).disabled).to.be.false
          expect(await enabled_months(el)).to.be.equal(["January", "February", "March"])

          expect(year_steps(el)).to.be.equal([false, true])

          // goes to the closest allowed month, because March 2023 isn't allowed
          await key(year(el), "ArrowDown")
          expect(shown_month(el)).to.be.equal("November 2023")
          expect(focused(el)).to.be.equal("2023-11-10")
          expect(prev(el).disabled).to.be.true
          expect(next(el).disabled).to.be.false
          expect(year_steps(el)).to.be.equal([true, false])
          expect(await enabled_months(el)).to.be.equal(["November", "December"])

          next(el).click()
          await paint()
          expect(shown_month(el)).to.be.equal("December 2023")
          // there are no earlier years, so the month doesn't change either
          await key(year(el), "PageDown")
          expect(shown_month(el)).to.be.equal("December 2023")
          await key(year(el), "PageUp")
          expect(shown_month(el)).to.be.equal("March 2024")

          year(el).value = "2025"
          year(el).dispatchEvent(new Event("change", {bubbles: true}))
          await paint()
          expect(shown_month(el).startsWith("March")).to.be.true
          expect(next(el).disabled).to.be.true
        } finally {
          dispose()
        }
      })

      it("with the keyboard", async () => {
        const {el, dispose} = await mount(CalendarControl, props({...limits, selection: [d("2024-03-31")]}))
        try {
          const grid = el.querySelector<HTMLElement>("[role=grid]")!
          await key(grid, "ArrowRight")
          await key(grid, "PageDown")
          expect(focused(el)).to.be.equal("2024-03-31")
          await key(grid, "PageUp", true)
          expect(focused(el)).to.be.equal("2023-11-10")
          await key(grid, "ArrowLeft") // can't be selected, but it's in a shown month
          expect(focused(el)).to.be.equal("2023-11-09")
        } finally {
          dispose()
        }
      })

      it("allowing to return from months outside of them", async () => {
        const {el, dispose} = await mount(CalendarControl, props({...limits, selection: [d("2025-06-15")]}))
        try {
          expect(shown_month(el)).to.be.equal("June 2025")
          expect(next(el).disabled).to.be.true
          expect(await enabled_months(el)).to.be.equal([])
          prev(el).click()
          await paint()
          expect(focused(el)).to.be.equal("2024-03-15")
        } finally {
          dispose()
        }
      })
    })

    it("which skips months without selectable days", async () => {
      const constraint = from_props({
        enabled_dates: [["2025-03-01", "2025-05-31"], "2025-08-15", ["2026-03-01", "2026-05-31"]],
      })
      const {el, dispose} = await mount(CalendarControl, props({
        selection: [d("2025-04-10")],
        constraint,
      }))
      try {
        el.querySelector<HTMLButtonElement>("[role=combobox]")!.click()
        await paint()
        const options = [...el.querySelectorAll("[role=option]:not([aria-disabled=true])")].map((option) => option.textContent)
        expect(options).to.be.equal(["March", "April", "May", "August"])

        const prev = el.querySelector<HTMLButtonElement>(".bk-prev")!
        const next = el.querySelector<HTMLButtonElement>(".bk-next")!
        const click = async (button: HTMLButtonElement) => {
          button.click()
          await paint()
          return shown_month(el)
        }
        expect(await click(next)).to.be.equal("May 2025")
        expect(await click(next)).to.be.equal("August 2025")
        expect(await click(next)).to.be.equal("March 2026")
        expect(await click(prev)).to.be.equal("August 2025")
        expect(await click(prev)).to.be.equal("May 2025")

        const key = async (key: string) => {
          el.querySelector("[role=grid]")!.dispatchEvent(new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true}))
          await paint()
          return shown_month(el)
        }
        expect(await key("PageDown")).to.be.equal("August 2025")
        expect(await key("PageUp")).to.be.equal("May 2025")
        await key("PageUp")
        expect(await key("PageUp")).to.be.equal("March 2025")
        expect(prev.disabled).to.be.true
        expect(await key("PageUp")).to.be.equal("March 2025")
      } finally {
        dispose()
      }
    })

    it("which selects days, except those that aren't selectable", async () => {
      const selections: string[][] = []
      const constraint = from_props({max_date: "2024-03-20"})
      const {el, dispose} = await mount(CalendarControl, props({on_select: (s) => selections.push(s.map(cal.to_iso)), constraint}))
      try {
        day_el(el, "2024-03-15").click()
        day_el(el, "2024-03-21").click()
        expect(selections).to.be.equal([["2024-03-15"]])
        expect(day_el(el, "2024-03-21").getAttribute("aria-disabled")).to.be.equal("true")
      } finally {
        dispose()
      }
    })

    it("which shows a selected range", async () => {
      const {el, dispose} = await mount(CalendarControl, props({mode: "range", selection: [d("2024-03-10"), d("2024-03-13")]}))
      try {
        expect(day_el(el, "2024-03-10").classList.contains("bk-range-start")).to.be.true
        expect(day_el(el, "2024-03-11").classList.contains("bk-in-range")).to.be.true
        expect(day_el(el, "2024-03-13").classList.contains("bk-range-end")).to.be.true
        expect(day_el(el, "2024-03-14").getAttribute("aria-selected")).to.be.equal("false")
      } finally {
        dispose()
      }
    })

    it("which shows and reports the given month", async () => {
      const months: string[] = []
      const on_month_change = (year: number, month: number) => months.push(`${year}-${month}`)
      const {el, update, dispose} = await mount(CalendarControl, props({month: [2024, 6], on_month_change}))
      try {
        expect(shown_month(el)).to.be.equal("June 2024")
        expect(months).to.be.equal([])
        el.querySelector<HTMLButtonElement>(".bk-next")!.click()
        await paint()
        expect(shown_month(el)).to.be.equal("July 2024")
        expect(months).to.be.equal(["2024-7"])
        await update(props({month: [2024, 7], on_month_change}))
        expect(shown_month(el)).to.be.equal("July 2024")
        await update(props({month: [2025, 1], on_month_change}))
        expect(shown_month(el)).to.be.equal("January 2025")
        expect(months).to.be.equal(["2024-7"])
      } finally {
        dispose()
      }
    })

    it("which reports the initial month, if not given", async () => {
      const months: string[] = []
      const {dispose} = await mount(CalendarControl, props({on_month_change: (year, month) => months.push(`${year}-${month}`)}))
      try {
        expect(months).to.be.equal(["2024-3"])
      } finally {
        dispose()
      }
    })

    it("which reports clicks on any days", async () => {
      const clicks: string[] = []
      const selections: string[][] = []
      const constraint = not(dates(["2024-03-14"]))
      const {el, update, dispose} = await mount(CalendarControl, props({
        constraint,
        on_select: (s) => selections.push(s.map(cal.to_iso)),
        on_day_click: (date) => clicks.push(cal.to_iso(date)),
      }))
      try {
        day_el(el, "2024-03-14").click() // not selectable
        day_el(el, "2024-03-15").click()
        expect(clicks).to.be.equal(["2024-03-14", "2024-03-15"])
        expect(selections).to.be.equal([["2024-03-15"]])
        await update(props({disabled: true, on_day_click: (date) => clicks.push(cal.to_iso(date))}))
        day_el(el, "2024-03-16").click()
        expect(clicks).to.be.equal(["2024-03-14", "2024-03-15"])
      } finally {
        dispose()
      }
    })

    it("which shows multiple selected ranges", async () => {
      const selection = [d("2024-03-04"), d("2024-03-06"), d("2024-03-13"), d("2024-03-13"), d("2024-03-18")]
      const {el, dispose} = await mount(CalendarControl, props({mode: "ranges", selection}))
      try {
        const selected = days(el).filter((day) => day.getAttribute("aria-selected") == "true").map((day) => day.dataset.date)
        expect(selected).to.be.equal(["2024-03-04", "2024-03-05", "2024-03-06", "2024-03-13", "2024-03-18"])
        expect(day_el(el, "2024-03-05").classList.contains("bk-in-range")).to.be.true
        expect(day_el(el, "2024-03-13").classList.contains("bk-range-start")).to.be.true
        expect(day_el(el, "2024-03-13").classList.contains("bk-range-end")).to.be.true
        expect(day_el(el, "2024-03-18").classList.contains("bk-selected")).to.be.true
      } finally {
        dispose()
      }
    })

    it("which cancels a started range with Escape", async () => {
      let cancelled = 0
      const on_cancel = () => cancelled++
      const escape = (el: HTMLElement) => {
        const event = new KeyboardEvent("keydown", {key: "Escape", bubbles: true, cancelable: true})
        day_el(el, "2024-03-13").dispatchEvent(event)
        return event.defaultPrevented
      }
      const started = [d("2024-03-04"), d("2024-03-06"), d("2024-03-13")]
      const {el, update, dispose} = await mount(CalendarControl, props({mode: "ranges", selection: started, on_cancel}))
      try {
        // handled, so that e.g. a pane isn't dismissed
        expect(escape(el)).to.be.true
        expect(cancelled).to.be.equal(1)
        // nothing to cancel, so e.g. a pane can be dismissed
        await update(props({mode: "ranges", selection: started.slice(0, 2), on_cancel}))
        expect(escape(el)).to.be.false
        await update(props({mode: "single", selection: [d("2024-03-13")], on_cancel}))
        expect(escape(el)).to.be.false
        // without on_cancel()
        await update(props({mode: "ranges", selection: started}))
        expect(escape(el)).to.be.false
        expect(cancelled).to.be.equal(1)
      } finally {
        dispose()
      }
    })

    it("which previews a started range up to the pointed day", async () => {
      const selection = [d("2024-03-04"), d("2024-03-06"), d("2024-03-13")]
      const {el, update, dispose} = await mount(CalendarControl, props({mode: "ranges", selection}))
      const classes = (iso: string) => {
        const {classList} = day_el(el, iso)
        return ["bk-selected", "bk-in-range", "bk-preview", "bk-preview-end"].filter((name) => classList.contains(name))
      }
      const point = async (iso: string | null) => {
        const target = iso != null ? day_el(el, iso) : el
        const {left, top, width, height} = target.getBoundingClientRect()
        const clientX = iso != null ? left + width/2 : -1
        const clientY = iso != null ? top + height/2 : -1
        target.dispatchEvent(new PointerEvent(iso != null ? "pointermove" : "pointerleave", {bubbles: true, clientX, clientY, pointerType: "mouse"}))
        await paint()
      }
      try {
        // the started range is outlined
        expect(classes("2024-03-13")).to.be.equal(["bk-selected", "bk-in-range", "bk-preview"])
        expect(classes("2024-03-04")).to.be.equal(["bk-selected", "bk-in-range"])

        await point("2024-03-16")
        expect(classes("2024-03-13")).to.be.equal(["bk-selected", "bk-in-range", "bk-preview"])
        expect(classes("2024-03-14")).to.be.equal(["bk-in-range", "bk-preview"])
        expect(classes("2024-03-16")).to.be.equal(["bk-in-range", "bk-preview", "bk-preview-end"])
        expect(classes("2024-03-17")).to.be.equal([])

        // backwards, over a selected range
        await point("2024-03-05")
        expect(classes("2024-03-05")).to.be.equal(["bk-in-range"])
        expect(classes("2024-03-06")).to.be.equal(["bk-selected", "bk-in-range"])
        expect(classes("2024-03-08")).to.be.equal(["bk-in-range", "bk-preview"])

        await point(null)
        expect(classes("2024-03-14")).to.be.equal([])

        // with the keyboard, from the focused day (the first selected one)
        day_el(el, "2024-03-04").dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowDown", bubbles: true}))
        await paint()
        expect(classes("2024-03-11")).to.be.equal(["bk-in-range", "bk-preview", "bk-preview-end"])
        expect(classes("2024-03-12")).to.be.equal(["bk-in-range", "bk-preview"])

        // nothing is previewed without a started range
        await update(props({mode: "ranges", selection: selection.slice(0, 2)}))
        await point("2024-03-16")
        expect(el.querySelectorAll(".bk-preview").length).to.be.equal(0)
      } finally {
        dispose()
      }
    })

    it("which limits a started range to days it can reach", async () => {
      const selections: string[][] = []
      // weekends can't be picked, but can be included; the 13th can't be either
      const constraint = not(any_of(weekdays([6, 7]), dates(["2024-03-13"])))
      const range_constraint = not(dates(["2024-03-13"]))
      const on_select = (s: Day[]) => selections.push(s.map(cal.to_iso))
      const {el, update, dispose} = await mount(CalendarControl, props({mode: "range", selection: [], initial_date: d("2024-03-01"), constraint, range_constraint, on_select}))
      const enabled = (...isos: string[]) => isos.map((iso) => day_el(el, `2024-03-${iso}`).getAttribute("aria-disabled") != "true")
      try {
        expect(enabled("08", "09", "11", "12", "13", "14", "15")).to.be.equal([true, false, true, true, false, true, true])
        await update(props({mode: "range", selection: [d("2024-03-11")], constraint, range_constraint, on_select}))
        // the 13th can't be included, so days after it can't be reached
        expect(enabled("01", "08", "09", "11", "12", "13", "14", "15")).to.be.equal([true, true, false, true, true, false, false, false])
        day_el(el, "2024-03-15").click()
        day_el(el, "2024-03-12").click()
        expect(selections).to.be.equal([["2024-03-11", "2024-03-12"]])

        // a started range can span days that can't be picked
        await update(props({mode: "range", selection: [d("2024-03-15")], constraint, range_constraint, on_select}))
        day_el(el, "2024-03-19").click()
        expect(selections.at(-1)).to.be.equal(["2024-03-15", "2024-03-19"])
      } finally {
        dispose()
      }
    })

    it("which follows selection changed from outside", async () => {
      const {el, update, dispose} = await mount(CalendarControl, props())
      try {
        await update(props({selection: [d("2024-06-02")]}))
        expect(shown_month(el)).to.be.equal("June 2024")
        expect(el.querySelector<HTMLElement>("[tabindex='0']")?.dataset.date).to.be.equal("2024-06-02")
      } finally {
        dispose()
      }
    })

    describe("which selects days with a pointer", () => {
      // events of a pointer target the element where it was pressed, like with touch
      function pointer(el: HTMLElement, type: string, at: HTMLElement): void {
        const {left, top, width, height} = at.getBoundingClientRect()
        const buttons = type == "pointerup" ? 0 : MouseButton.Left
        const init = {clientX: left + width/2, clientY: top + height/2, isPrimary: true, pointerType: "mouse", pointerId: 1, buttons, bubbles: true, composed: true}
        el.dispatchEvent(new PointerEvent(type, init))
      }

      async function mount_range(overrides: Partial<CalendarControlProps> = {}) {
        const selections: string[][] = []
        const mounted = await mount(CalendarControl, props({
          mode: "range", selection: [], initial_date: d("2024-03-13"),
          on_select: (s) => selections.push(s.map(cal.to_iso)), ...overrides,
        }))
        return {...mounted, selections}
      }

      async function drag(el: HTMLElement, from: string, to: string): Promise<void> {
        const from_el = day_el(el, from)
        pointer(from_el, "pointerdown", from_el)
        pointer(from_el, "pointermove", day_el(el, to))
        await paint()
        expect(el.querySelectorAll(".bk-in-range").length).to.be.above(0)
        pointer(from_el, "pointerup", day_el(el, to))
        await paint()
      }

      it("by tapping", async () => {
        const {el, dispose, selections} = await mount_range()
        try {
          const day = day_el(el, "2024-03-05")
          pointer(day, "pointerdown", day)
          pointer(day, "pointerup", day)
          await paint()
          expect(selections).to.be.equal([["2024-03-05"]])
        } finally {
          dispose()
        }
      })

      it("by tapping both ends of a range quickly", async () => {
        const {el, update, dispose, selections} = await mount_range()
        try {
          const day0 = day_el(el, "2024-03-05")
          pointer(day0, "pointerdown", day0)
          pointer(day0, "pointerup", day0)
          await update(props({mode: "range", selection: [d("2024-03-05")], on_select: (s) => selections.push(s.map(cal.to_iso))}))
          const day1 = day_el(el, "2024-03-09")
          pointer(day1, "pointerdown", day1)
          pointer(day1, "pointerup", day1) // a double tap
          await paint()
          expect(selections).to.be.equal([["2024-03-05"], ["2024-03-05", "2024-03-09"]])
        } finally {
          dispose()
        }
      })

      it("by dragging a range forwards", async () => {
        const {el, dispose, selections} = await mount_range()
        try {
          await drag(el, "2024-03-05", "2024-03-12")
          expect(selections).to.be.equal([["2024-03-05", "2024-03-12"]])
        } finally {
          dispose()
        }
      })

      it("by dragging another range in ranges mode", async () => {
        const {el, dispose, selections} = await mount_range({mode: "ranges", selection: [d("2024-03-01"), d("2024-03-02")]})
        try {
          await drag(el, "2024-03-12", "2024-03-05")
          expect(selections).to.be.equal([["2024-03-01", "2024-03-02", "2024-03-05", "2024-03-12"]])
        } finally {
          dispose()
        }
      })

      it("by dragging a range backwards", async () => {
        const {el, dispose, selections} = await mount_range()
        try {
          await drag(el, "2024-03-12", "2024-03-05")
          expect(selections).to.be.equal([["2024-03-05", "2024-03-12"]])
        } finally {
          dispose()
        }
      })

      it("but not by dragging to days that aren't selectable", async () => {
        const {el, dispose, selections} = await mount_range({constraint: from_props({max_date: "2024-03-10"})})
        try {
          const from_el = day_el(el, "2024-03-05")
          pointer(from_el, "pointerdown", from_el)
          pointer(from_el, "pointermove", day_el(el, "2024-03-12"))
          pointer(from_el, "pointerup", day_el(el, "2024-03-12"))
          await paint()
          expect(selections).to.be.equal([])
        } finally {
          dispose()
        }
      })

      it("but not by dragging beyond days that a range can't include", async () => {
        const range_constraint = not(dates(["2024-03-08"]))
        const {el, dispose, selections} = await mount_range({constraint: range_constraint, range_constraint})
        try {
          const from_el = day_el(el, "2024-03-05")
          pointer(from_el, "pointerdown", from_el)
          pointer(from_el, "pointermove", day_el(el, "2024-03-12"))
          await paint()
          expect(day_el(el, "2024-03-07").classList.contains("bk-in-range")).to.be.true
          expect(day_el(el, "2024-03-09").classList.contains("bk-in-range")).to.be.false
          // releasing beyond the reach ends the range at the farthest day it can reach
          pointer(from_el, "pointerup", day_el(el, "2024-03-12"))
          await paint()
          expect(selections).to.be.equal([["2024-03-05", "2024-03-07"]])
        } finally {
          dispose()
        }
      })

      it("and cancels dragging with Escape", async () => {
        const {el, dispose, selections} = await mount_range()
        try {
          const from_el = day_el(el, "2024-03-05")
          pointer(from_el, "pointerdown", from_el)
          pointer(from_el, "pointermove", day_el(el, "2024-03-12"))
          document.dispatchEvent(new KeyboardEvent("keydown", {key: "Escape"}))
          pointer(from_el, "pointerup", day_el(el, "2024-03-12"))
          await paint()
          expect(selections).to.be.equal([])
          expect(el.querySelectorAll(".bk-in-range").length).to.be.equal(0)
        } finally {
          dispose()
        }
      })

      it("dragging only in range mode", async () => {
        const {el, dispose} = await mount(CalendarControl, props({mode: "single"}))
        try {
          expect(el.querySelector(".bk-days")?.classList.contains("bk-draggable")).to.be.false
        } finally {
          dispose()
        }
      })
    })

    it("which doesn't allow any interaction when disabled", async () => {
      const selections: string[][] = []
      const {el, dispose} = await mount(CalendarControl, props({mode: "range", on_select: (s) => selections.push(s.map(cal.to_iso)), disabled: true}))
      try {
        const [prev, next] = el.querySelectorAll<HTMLButtonElement>(".bk-nav")
        expect(prev.disabled).to.be.true
        expect(next.disabled).to.be.true
        next.click()
        await paint()
        expect(shown_month(el)).to.be.equal("March 2024")

        expect(days(el).every((day) => day.disabled)).to.be.true
        const day = day_el(el, "2024-03-05")
        day.click()
        const pointer = (type: string, at: HTMLElement) => {
          const {left, top, width, height} = at.getBoundingClientRect()
          const buttons = type == "pointerup" ? 0 : MouseButton.Left
          const init = {clientX: left + width/2, clientY: top + height/2, isPrimary: true, pointerType: "mouse", pointerId: 1, buttons, bubbles: true, composed: true}
          day.dispatchEvent(new PointerEvent(type, init))
        }
        pointer("pointerdown", day)
        pointer("pointerup", day)
        pointer("pointerdown", day)
        pointer("pointermove", day_el(el, "2024-03-09"))
        pointer("pointerup", day_el(el, "2024-03-09"))
        await paint()
        expect(el.querySelectorAll(".bk-in-range").length).to.be.equal(0)

        const grid = el.querySelector(".bk-days")!
        grid.dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowDown", bubbles: true}))
        grid.dispatchEvent(new KeyboardEvent("keydown", {key: "Enter", bubbles: true}))
        await paint()
        expect(el.querySelector<HTMLElement>("[tabindex='0']")?.dataset.date).to.be.equal("2024-03-13")
        expect(selections).to.be.equal([])
      } finally {
        dispose()
      }
    })

    it("which supports keyboard navigation and selection", async () => {
      const selections: string[][] = []
      const {el, dispose} = await mount(CalendarControl, props({on_select: (s) => selections.push(s.map(cal.to_iso))}))
      try {
        const grid = el.querySelector(".bk-days")!
        const key = async (key: string, shift = false) => {
          grid.dispatchEvent(new KeyboardEvent("keydown", {key, shiftKey: shift, bubbles: true}))
          await paint()
        }
        await key("ArrowDown")
        await key("ArrowDown")
        await key("ArrowDown")
        expect(shown_month(el)).to.be.equal("April 2024")
        expect(el.querySelector<HTMLElement>("[tabindex='0']")?.dataset.date).to.be.equal("2024-04-03")
        await key("Enter")
        expect(selections).to.be.equal([["2024-04-03"]])
      } finally {
        dispose()
      }
    })
  })
})
