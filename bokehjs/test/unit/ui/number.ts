import {expect, expect_not_null} from "#framework/assertions"

import {NumberControl} from "@bokehjs/ui/number"
import type {NumberControlProps} from "@bokehjs/ui/number"
import {div} from "@bokehjs/core/dom"
import {paint} from "@bokehjs/core/util/defer"

import {h, render} from "preact"

type Log = {changes: (number | null)[], events: string[]}

async function mount(props: Partial<NumberControlProps> = {}) {
  const el = div()
  document.body.append(el)
  const log: Log = {changes: [], events: []}
  let current: NumberControlProps = {value: null, on_change: () => {}}
  const update = async (overrides: Partial<NumberControlProps> = {}) => {
    current = {
      ...current,
      on_change: (value) => {
        log.changes.push(value)
        void update({value}) // like a view re-rendering with the new value
      },
      on_begin: () => log.events.push("begin"),
      on_commit: () => log.events.push("commit"),
      ...overrides,
    }
    render(h(NumberControl, current), el)
    await paint()
  }
  await update(props)
  const input = el.querySelector("input")
  expect_not_null(input)
  const buttons = [...el.querySelectorAll<HTMLButtonElement>("button")]
  return {el, input, buttons, log, update, dispose: () => { render(null, el); el.remove() }}
}

function key(input: HTMLInputElement, type: "keydown" | "keyup", key: string): void {
  input.dispatchEvent(new KeyboardEvent(type, {key, bubbles: true}))
}

function type_in(input: HTMLInputElement, text: string): void {
  input.value = text
  input.dispatchEvent(new Event("input", {bubbles: true}))
  input.dispatchEvent(new Event("change", {bubbles: true}))
}

describe("ui/number module", () => {
  describe("should support NumberControl", () => {
    it("which shows a formatted value", async () => {
      const {input, buttons, update, dispose} = await mount({value: 1.5, format: (value) => value.toFixed(2)})
      try {
        expect(input.value).to.be.equal("1.50")
        expect(buttons.length).to.be.equal(0)
        await update({value: null})
        expect(input.value).to.be.equal("")
      } finally {
        dispose()
      }
    })

    it("which steps the value with keys", async () => {
      const {input, log, dispose} = await mount({value: 5, step: 2, page_step: 20})
      try {
        key(input, "keydown", "ArrowUp")
        await paint()
        key(input, "keydown", "ArrowDown")
        await paint()
        key(input, "keydown", "PageUp")
        await paint()
        key(input, "keydown", "PageDown")
        await paint()
        key(input, "keyup", "PageDown")
        expect(log.changes).to.be.equal([7, 5, 25, 5])
        expect(input.value).to.be.equal("5")
        expect(log.events).to.be.equal(["begin", "begin", "begin", "begin", "commit"])
      } finally {
        dispose()
      }
    })

    it("which steps the value with buttons", async () => {
      const {buttons, log, dispose} = await mount({value: 1, step: 1})
      try {
        const [up, down] = buttons
        expect(up.getAttribute("aria-label")).to.be.equal("Increment")
        up.dispatchEvent(new MouseEvent("mousedown", {bubbles: true}))
        up.dispatchEvent(new MouseEvent("mouseup", {bubbles: true}))
        await paint()
        down.dispatchEvent(new MouseEvent("mousedown", {bubbles: true}))
        down.dispatchEvent(new MouseEvent("mouseleave", {bubbles: true}))
        expect(log.changes).to.be.equal([2, 1])
        expect(log.events).to.be.equal(["begin", "commit", "begin", "commit"])
      } finally {
        dispose()
      }
    })

    it("which doesn't step with buttons that can't", async () => {
      const {buttons, log, dispose} = await mount({value: 1, step: 1, can_increment: false})
      try {
        const [up, down] = buttons
        expect(buttons.map((button) => button.getAttribute("aria-disabled"))).to.be.equal(["true", null])
        for (const button of [up, down]) {
          button.dispatchEvent(new MouseEvent("mousedown", {bubbles: true}))
          button.dispatchEvent(new MouseEvent("mouseup", {bubbles: true}))
          await paint()
        }
        expect(log.changes).to.be.equal([0])
      } finally {
        dispose()
      }
    })

    it("which starts stepping at bounds when there's no value", async () => {
      const {input, log, update, dispose} = await mount({value: null, step: 1, low: 3})
      try {
        key(input, "keydown", "ArrowUp")
        await update({value: null, low: null, high: -5})
        key(input, "keydown", "ArrowUp")
        await update({value: null, high: null})
        key(input, "keydown", "ArrowDown")
        expect(log.changes).to.be.equal([3, -5, 0])
      } finally {
        dispose()
      }
    })

    it("which clamps or rejects values out of bounds", async () => {
      const {input, log, update, dispose} = await mount({value: 5, low: 0, high: 10})
      try {
        type_in(input, "15")
        await paint()
        expect(log.changes).to.be.equal([10])
        await update({bounds: "reject", step: 3})
        type_in(input, "-1")
        key(input, "keydown", "ArrowUp")
        expect(log.changes).to.be.equal([10])
      } finally {
        dispose()
      }
    })

    it("which allows custom stepping", async () => {
      const steps: number[] = []
      const {input, log, dispose} = await mount({value: 59, step: 1, page_step: 5, on_step: (delta) => steps.push(delta)})
      try {
        key(input, "keydown", "ArrowUp")
        key(input, "keydown", "PageDown")
        expect(steps).to.be.equal([1, -5])
        expect(log.changes).to.be.equal([])
      } finally {
        dispose()
      }
    })

    it("which steps the value with the mouse wheel", async () => {
      const {el, input, log, update, dispose} = await mount({value: 5, step: 1})
      try {
        const wheel = (target: HTMLElement, deltaY: number) => {
          target.dispatchEvent(new WheelEvent("wheel", {deltaY, bubbles: true, cancelable: true}))
        }
        wheel(input, -100) // not focused
        input.focus()
        wheel(input, -100)
        wheel(input, 100)
        expect(log.changes).to.be.equal([6, 5])
        input.blur()

        await update({framed: true, wheel: "hover"})
        const [down] = [...el.querySelectorAll<HTMLButtonElement>("button")].slice(1)
        wheel(input, -100)
        wheel(down, 100) // the whole frame handles the wheel
        expect(log.changes).to.be.equal([6, 5, 6, 5])

        await update({wheel: "none"})
        wheel(input, -100)
        await update({wheel: "hover", disabled: true})
        wheel(input, -100)
        expect(log.changes).to.be.equal([6, 5, 6, 5])
      } finally {
        dispose()
      }
    })

    it("which rejects invalid characters", async () => {
      const {input, dispose} = await mount({value: 12, mode: "int"})
      try {
        input.value = "12a"
        input.dispatchEvent(new Event("input", {bubbles: true}))
        expect(input.value).to.be.equal("12")
        input.value = "12.5"
        input.dispatchEvent(new Event("input", {bubbles: true}))
        expect(input.value).to.be.equal("12")
      } finally {
        dispose()
      }
    })

    it("which keeps typed text when re-rendered", async () => {
      const {input, update, dispose} = await mount({value: 12})
      try {
        input.value = "34"
        await update({disabled: true})
        expect(input.value).to.be.equal("34")
        input.dispatchEvent(new FocusEvent("focusout", {bubbles: true}))
        expect(input.value).to.be.equal("12")
      } finally {
        dispose()
      }
    })

    it("which can be disabled", async () => {
      const {input, buttons, dispose} = await mount({value: 1, step: 1, disabled: true})
      try {
        expect(input.disabled).to.be.true
        expect(buttons.every((button) => button.disabled)).to.be.true
      } finally {
        dispose()
      }
    })
  })
})
