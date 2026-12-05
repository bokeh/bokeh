import {expect, expect_not_null} from "#framework/assertions"

import {Calendar, TimeEditor} from "@bokehjs/core/util/calendar_view"
import type {CalendarProps, TimeProps} from "@bokehjs/core/util/calendar_view"
import * as cal from "@bokehjs/core/util/calendar"
import type {Day, Time} from "@bokehjs/core/util/calendar"
import {div, MouseButton} from "@bokehjs/core/dom"
import {paint} from "@bokehjs/core/util/defer"

import {h, render} from "preact"

async function mount<P>(component: (props: P) => preact.VNode, props: P): Promise<{el: HTMLElement, update: (props: P) => Promise<void>, dispose: () => void}> {
  const el = div()
  document.body.append(el)
  const update = async (props: P) => {
    render(h(component as preact.FunctionComponent<P>, props as P & {}), el)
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

function press(button: HTMLButtonElement): void {
  button.dispatchEvent(new MouseEvent("mousedown", {bubbles: true}))
  button.dispatchEvent(new MouseEvent("mouseup", {bubbles: true}))
}

describe("core/util/calendar_view module", () => {
  describe("should support Calendar", () => {
    function days(el: HTMLElement): HTMLButtonElement[] {
      return [...el.querySelectorAll<HTMLButtonElement>("button.bk-day")]
    }
    function day_el(el: HTMLElement, iso: string): HTMLButtonElement {
      const button = el.querySelector<HTMLButtonElement>(`button.bk-day[data-date="${iso}"]`)
      expect_not_null(button)
      return button
    }
    function props(overrides: Partial<CalendarProps> = {}): CalendarProps {
      return {mode: "single", selection: [d("2024-03-13")], on_select: () => {}, ...overrides}
    }

    it("which shows the month of the selected day", async () => {
      const {el, dispose} = await mount(Calendar, props())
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
      const {el, dispose} = await mount(Calendar, props({markers}))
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
      const {el, update, dispose} = await mount(Calendar, props({selection: [d("2024-12-11")], week_numbers: true, first_weekday: 1}))
      try {
        expect(el.querySelector(".bk-weekdays")?.firstElementChild?.textContent).to.be.equal("Wk")
        // December 2024 starts on Sunday, the last day of week 48
        expect(week_numbers(el)).to.be.equal(["48", "49", "50", "51", "52", "1"])
        // weeks starting on Sunday are numbered by their Thursdays
        await update(props({selection: [d("2024-12-11")], week_numbers: true, first_weekday: 0}))
        expect(week_numbers(el)).to.be.equal(["49", "50", "51", "52", "1", "2"])
        await update(props({selection: [d("2024-12-11")]}))
        expect(el.querySelector(".bk-week-number")).to.be.null
      } finally {
        dispose()
      }
    })

    it("which picks a month and a year in its header", async () => {
      const {el, dispose} = await mount(Calendar, props())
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
      const {el, dispose} = await mount(Calendar, props({first_weekday: 1}))
      try {
        expect(days(el)[0].dataset.date).to.be.equal("2024-02-26")
        expect(el.querySelector(".bk-weekday")?.textContent).to.be.equal("Mon")
      } finally {
        dispose()
      }
    })

    it("which navigates between months", async () => {
      const {el, dispose} = await mount(Calendar, props())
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

    it("which selects days, except those that aren't selectable", async () => {
      const selections: string[][] = []
      const is_selectable = cal.selectable({max_date: "2024-03-20"})
      const {el, dispose} = await mount(Calendar, props({on_select: (s) => selections.push(s.map(cal.to_iso)), is_selectable}))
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
      const {el, dispose} = await mount(Calendar, props({mode: "range", selection: [d("2024-03-10"), d("2024-03-13")]}))
      try {
        expect(day_el(el, "2024-03-10").classList.contains("bk-range-start")).to.be.true
        expect(day_el(el, "2024-03-11").classList.contains("bk-in-range")).to.be.true
        expect(day_el(el, "2024-03-13").classList.contains("bk-range-end")).to.be.true
        expect(day_el(el, "2024-03-14").getAttribute("aria-selected")).to.be.equal("false")
      } finally {
        dispose()
      }
    })

    it("which follows selection changed from outside", async () => {
      const {el, update, dispose} = await mount(Calendar, props())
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

      async function mount_range(overrides: Partial<CalendarProps> = {}) {
        const selections: string[][] = []
        const mounted = await mount(Calendar, props({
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
        const {el, dispose, selections} = await mount_range({is_selectable: cal.selectable({max_date: "2024-03-10"})})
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
        const {el, dispose} = await mount(Calendar, props({mode: "single"}))
        try {
          expect(el.querySelector(".bk-days")?.classList.contains("bk-draggable")).to.be.false
        } finally {
          dispose()
        }
      })
    })

    it("which doesn't allow any interaction when disabled", async () => {
      const selections: string[][] = []
      const {el, dispose} = await mount(Calendar, props({mode: "range", on_select: (s) => selections.push(s.map(cal.to_iso)), disabled: true}))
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
      const {el, dispose} = await mount(Calendar, props({on_select: (s) => selections.push(s.map(cal.to_iso))}))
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

  describe("should support TimeEditor", () => {
    function inputs(el: HTMLElement): HTMLInputElement[] {
      return [...el.querySelectorAll<HTMLInputElement>("input.bk-number-input")]
    }

    async function mount_time(overrides: Partial<TimeProps> = {}) {
      const changes: string[] = []
      const props: TimeProps = {value: cal.time(9, 30), on_change: (t: Time) => changes.push(cal.to_iso_time(t)), ...overrides}
      const mounted = await mount(TimeEditor, props)
      return {...mounted, changes}
    }

    it("which shows hours and minutes on a 24-hour clock", async () => {
      const {el, dispose} = await mount_time()
      try {
        expect(inputs(el).map((i) => i.value)).to.be.equal(["09", "30"])
        expect(el.querySelector(".bk-meridiem")).to.be.null
      } finally {
        dispose()
      }
    })

    it("which shows seconds and AM/PM on a 12-hour clock", async () => {
      const {el, dispose} = await mount_time({value: cal.time(13, 5, 7), seconds: true, clock: "12h"})
      try {
        expect(inputs(el).map((i) => i.value)).to.be.equal(["01", "05", "07"])
        expect(el.querySelector(".bk-meridiem")?.textContent).to.be.equal("PM")
      } finally {
        dispose()
      }
    })

    it("which steps time by increments within bounds", async () => {
      const {el, dispose, changes} = await mount_time({minute_increment: 15, max_time: cal.time(9, 40)})
      try {
        const [, minute_up] = [...el.querySelectorAll<HTMLButtonElement>("button.bk-up")]
        const [hour_down] = [...el.querySelectorAll<HTMLButtonElement>("button.bk-down")]
        press(minute_up)
        press(hour_down)
        expect(changes).to.be.equal(["09:40:00", "08:30:00"])
      } finally {
        dispose()
      }
    })

    it("which doesn't allow any interaction when disabled", async () => {
      const {el, dispose, changes} = await mount_time({clock: "12h", disabled: true})
      try {
        expect(inputs(el).every((input) => input.disabled)).to.be.true
        const buttons = [...el.querySelectorAll<HTMLButtonElement>("button")]
        expect(buttons.length).to.be.equal(5)
        expect(buttons.every((button) => button.disabled)).to.be.true
        for (const button of buttons) {
          press(button)
          button.click()
        }
        const [hour] = inputs(el)
        hour.dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowUp", bubbles: true}))
        hour.value = "3"
        hour.dispatchEvent(new Event("change", {bubbles: true}))
        expect(changes).to.be.equal([])
      } finally {
        dispose()
      }
    })

    it("which accepts typed values and arrow keys", async () => {
      const {el, dispose, changes} = await mount_time({clock: "12h", value: cal.time(14, 0)})
      try {
        const [hour, minute] = inputs(el)
        hour.value = "3"
        hour.dispatchEvent(new Event("change"))
        minute.value = "75"
        minute.dispatchEvent(new Event("change"))
        minute.dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowUp"}))
        el.querySelector<HTMLButtonElement>(".bk-meridiem")!.click()
        expect(changes).to.be.equal(["15:00:00", "14:01:00", "02:00:00"])
      } finally {
        dispose()
      }
    })
  })
})
