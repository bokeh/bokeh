import {Spinner} from "@bokehjs/models/widgets"
import {display} from "#framework/layouts"
import {expect} from "#framework/assertions"
import {delay} from "@bokehjs/core/util/defer"
import {ModelChangedEvent} from "@bokehjs/document"

async function mousedown_mouseup(element: Element): Promise<void> {
  const ev = new MouseEvent("mousedown")
  const ev2 = new MouseEvent("mouseup")
  element.dispatchEvent(ev)
  await delay(10)
  element.dispatchEvent(ev2)
}

describe("Spinner incrementing and decrementing", () => {

  it("should allow Spinner display with initial value", async () => {
    const obj = Spinner.create({value: 1.36, step: 1, mode: "float", format: "0.00"})
    const {view}=await display(obj, [500, 400])
    const init_value=view.shadow_el.querySelector(".bk-input") as HTMLInputElement

    expect(init_value.value).to.be.equal("1.36")
  })

  it("should start at the appropriate bound after clearing the input", async () => {
    const obj = Spinner.create({low: -2.5, high: 4.5, value: 1, step: 0.5})
    const {view} = await display(obj, null)
    const input = view.shadow_el.querySelector<HTMLInputElement>(".bk-input")!

    for (const [key, expected] of [["ArrowUp", -2.5], ["ArrowDown", 4.5]] as const) {
      input.value = ""
      input.dispatchEvent(new Event("change"))
      await view.ready
      expect(obj.value).to.be.equal(null)

      input.dispatchEvent(new KeyboardEvent("keydown", {key}))
      input.dispatchEvent(new KeyboardEvent("keyup", {key}))
      await view.ready
      expect(obj.value).to.be.equal(expected)
      expect(input.value).to.be.equal(String(expected))
    }
  })

  it("value should be correct after incrementing with step", async () => {
    const obj = Spinner.create({value: 1.36, step: 1, mode: "float", format: "0.00"})
    const {view} = await display(obj, [500, 400])
    const button = view.shadow_el.querySelector(".bk-spin-btn-up")!
    const input = view.shadow_el.querySelector(".bk-input") as HTMLInputElement

    expect(input.value).to.be.equal("1.36")

    await mousedown_mouseup(button)
    expect(input.value).to.be.equal("2.36")
  })

  it("should defer a committed callback during button interaction", async () => {
    const _subscribed_changes = new Map([["value", [["committed", null] as ["committed", null]]]])
    const updates: string[] = []
    const obj = Spinner.create({
      value: 1, step: 1, _subscribed_changes,
    })
    const {view} = await display(obj, [500, 400])
    const document = obj.document!
    document.on_change((event) => {
      if (event instanceof ModelChangedEvent) {
        const state = document.is_sync_deferred(obj, event.attr) ? "deferred" : "immediate"
        updates.push(`${state}:${event.attr}`)
      }
    })
    document.sync_flush.connect(({attr, policy}) => updates.push(`flush:${attr}:${policy}`))
    const button = view.shadow_el.querySelector(".bk-spin-btn-up")!

    await mousedown_mouseup(button)

    expect(updates).to.be.equal(["deferred:value", "flush:value:committed"])
  })

  it("should finish committed delivery when losing focus while holding a key", async () => {
    const _subscribed_changes = new Map([["value", [["committed", null] as ["committed", null]]]])
    const obj = Spinner.create({value: 1, step: 1, _subscribed_changes})
    const {view} = await display(obj, [500, 400])
    const document = obj.document!
    const flushes: string[] = []
    document.sync_flush.connect(({attr, policy}) => flushes.push(`${attr}:${policy}`))
    const input = view.shadow_el.querySelector(".bk-input") as HTMLInputElement

    input.focus()
    input.dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowUp"}))
    await view.ready
    expect(document.is_sync_deferred(obj, "value")).to.be.true
    expect(flushes).to.be.equal([])

    input.blur()
    await view.ready
    expect(document.is_sync_deferred(obj, "value")).to.be.false
    expect(flushes).to.be.equal(["value:committed"])
  })

  it("value should be correct after decrementing with step", async () => {
    const obj = Spinner.create({value: 1.36, step: 1, mode: "float", format: "0.00"})
    const {view} = await display(obj, [500, 400])
    const button = view.shadow_el.querySelector(".bk-spin-btn-down")!
    const input = view.shadow_el.querySelector(".bk-input") as HTMLInputElement

    expect(input.value).to.be.equal("1.36")

    await mousedown_mouseup(button)
    expect(input.value).to.be.equal("0.36")
  })

  it("value should be correct after incrementing and decrementing with step", async () => {
    const obj = Spinner.create({value: 1.36, step: 1, mode: "float", format: "0.00"})
    const {view} = await display(obj, [500, 400])

    const increment_button = view.shadow_el.querySelector(".bk-spin-btn-up")!
    const decrement_button = view.shadow_el.querySelector(".bk-spin-btn-down")!
    const input = view.shadow_el.querySelector(".bk-input") as HTMLInputElement

    expect(input.value).to.be.equal("1.36")

    await mousedown_mouseup(increment_button)
    expect(input.value).to.be.equal("2.36")

    await mousedown_mouseup(decrement_button)
    expect(input.value).to.be.equal("1.36")
  })

  it("values should be correct when step precision is higher than value's precision", async () => {
    const obj = Spinner.create({value: 2.36, step: 1.364, mode: "float", format: "0.000"})
    const {view} = await display(obj, [500, 400])

    const increment_button = view.shadow_el.querySelector(".bk-spin-btn-up")!
    const decrement_button = view.shadow_el.querySelector(".bk-spin-btn-down")!
    const input = view.shadow_el.querySelector(".bk-input") as HTMLInputElement

    expect(input.value).to.be.equal("2.360")

    await mousedown_mouseup(increment_button)
    expect(input.value).to.be.equal("3.724")

    await mousedown_mouseup(increment_button)
    expect(input.value).to.be.equal("5.088")

    await mousedown_mouseup(decrement_button)
    expect(input.value).to.be.equal("3.724")
  })

  it("values should not exceed high and low values", async () => {
    const obj = Spinner.create({value: 2.36, step: 1, high: 5, low: 0.5, mode: "float", format: "0.00"})
    const {view} = await display(obj, [500, 400])

    const increment_button = view.shadow_el.querySelector(".bk-spin-btn-up")!
    const decrement_button = view.shadow_el.querySelector(".bk-spin-btn-down")!
    const input = view.shadow_el.querySelector(".bk-input") as HTMLInputElement

    expect(input.value).to.be.equal("2.36")

    await mousedown_mouseup(increment_button)
    expect(input.value).to.be.equal("3.36")

    await mousedown_mouseup(increment_button)
    expect(input.value).to.be.equal("4.36")

    await mousedown_mouseup(increment_button)
    expect(input.value).to.be.equal("4.36")

    await mousedown_mouseup(increment_button)
    expect(input.value).to.be.equal("4.36")

    await mousedown_mouseup(decrement_button)
    expect(input.value).to.be.equal("3.36")

    await mousedown_mouseup(decrement_button)
    expect(input.value).to.be.equal("2.36")

    await mousedown_mouseup(decrement_button)
    expect(input.value).to.be.equal("1.36")

    await mousedown_mouseup(decrement_button)
    expect(input.value).to.be.equal("1.36")
  })
})

describe("NumericInput's input filtering", () => {

  it("should restore the last valid text when an invalid character is entered", async () => {
    const obj = Spinner.create({value: 1, mode: "int"})
    const {view} = await display(obj, [500, 400])
    const input = view.shadow_el.querySelector(".bk-input") as HTMLInputElement

    input.value = "12"
    input.dispatchEvent(new Event("input"))
    expect(input.value).to.be.equal("12")

    input.value = "12a"
    input.dispatchEvent(new Event("input"))
    expect(input.value).to.be.equal("12")
  })

  it("should restore the current value after it was changed externally", async () => {
    const obj = Spinner.create({value: 1, mode: "int"})
    const {view} = await display(obj, [500, 400])
    const input = view.shadow_el.querySelector(".bk-input") as HTMLInputElement

    obj.value = 5
    await view.ready
    expect(input.value).to.be.equal("5")

    input.value = "5a"
    input.dispatchEvent(new Event("input"))
    expect(input.value).to.be.equal("5")
  })

  it("should label its buttons and keep them out of the tab order", async () => {
    const obj = Spinner.create({value: 1})
    const {view} = await display(obj, null)
    const buttons = [...view.shadow_el.querySelectorAll("button")]
    expect(buttons.map((el) => el.getAttribute("aria-label"))).to.be.equal(["Increment", "Decrement"])
    expect(buttons.map((el) => el.tabIndex)).to.be.equal([-1, -1])
  })
})
