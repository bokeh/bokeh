import {display} from "#framework/layouts"
import {expect, expect_not_null} from "#framework/assertions"

import type {ColorPickerView} from "@bokehjs/models/widgets/color_picker"
import {ColorPicker} from "@bokehjs/models/widgets"
import type {CallbackPolicy} from "@bokehjs/model"
import {ModelChangedEvent} from "@bokehjs/document"

function input_el(view: ColorPickerView): HTMLInputElement {
  const el = view.shadow_el.querySelector<HTMLInputElement>("input[type=color]")
  expect_not_null(el)
  return el
}

function pick(el: HTMLInputElement, color: string): void {
  el.value = color
  el.dispatchEvent(new Event("input", {bubbles: true}))
}

function close(el: HTMLInputElement): void {
  el.dispatchEvent(new Event("change", {bubbles: true}))
}

function committed() {
  return new Map([["color", [["committed", null] as CallbackPolicy]]])
}

describe("ColorPicker", () => {
  it("should update color while it's being picked", async () => {
    const picker = ColorPicker.create({color: "red"})
    const {view} = await display(picker, null)
    const el = input_el(view)

    const colors: unknown[] = []
    picker.on_change(picker.properties.color, () => colors.push(picker.color))

    pick(el, "#00ff00")
    pick(el, "#0000ff")
    expect(colors).to.be.equal(["#00ff00", "#0000ff"])

    close(el)
    await view.ready
    expect(colors).to.be.equal(["#00ff00", "#0000ff"])
    expect(el.value).to.be.equal("#0000ff")
  })

  it("should defer committed callbacks until the color was picked", async () => {
    const picker = ColorPicker.create({color: "red", _subscribed_changes: committed()})
    const {view} = await display(picker, null)
    const document = picker.document!
    const el = input_el(view)

    const updates: string[] = []
    document.on_change((event) => {
      if (event instanceof ModelChangedEvent) {
        const state = document.is_sync_deferred(picker, event.attr) ? "deferred" : "immediate"
        updates.push(`${state}:${event.attr}`)
      }
    })
    document.sync_flush.connect(({attr, policy}) => updates.push(`flush:${attr}:${policy}`))

    pick(el, "#00ff00")
    pick(el, "#0000ff")
    expect(updates).to.be.equal(["deferred:color", "deferred:color"])

    close(el)
    expect(updates).to.be.equal(["deferred:color", "deferred:color", "flush:color:committed"])
  })

  it("should finish committed delivery when losing focus", async () => {
    const picker = ColorPicker.create({color: "red", _subscribed_changes: committed()})
    const {view} = await display(picker, null)
    const document = picker.document!
    const el = input_el(view)

    el.focus()
    pick(el, "#00ff00")
    expect(document.is_sync_deferred(picker, "color")).to.be.true

    el.blur()
    expect(document.is_sync_deferred(picker, "color")).to.be.false
  })
})
