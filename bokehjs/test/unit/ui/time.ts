import {expect} from "#framework/assertions"

import {TimeControl} from "@bokehjs/ui/time"
import type {TimeControlProps} from "@bokehjs/ui/time"
import * as cal from "@bokehjs/core/util/calendar"
import type {Time} from "@bokehjs/core/util/calendar"
import {div} from "@bokehjs/core/dom"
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

function press(button: HTMLButtonElement): void {
  button.dispatchEvent(new MouseEvent("mousedown", {bubbles: true}))
  button.dispatchEvent(new MouseEvent("mouseup", {bubbles: true}))
}

describe("ui/time module", () => {
  describe("should support TimeControl", () => {
    function inputs(el: HTMLElement): HTMLInputElement[] {
      return [...el.querySelectorAll<HTMLInputElement>("input.bk-number-input")]
    }

    async function mount_time(overrides: Partial<TimeControlProps> = {}) {
      const changes: string[] = []
      const props: TimeControlProps = {value: cal.time(9, 30), on_change: (t: Time) => changes.push(cal.to_iso_time(t)), ...overrides}
      const mounted = await mount(TimeControl, props)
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
