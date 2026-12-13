import {expect, expect_not_null} from "#framework/assertions"
import {display} from "#framework/layouts"
import {mouse_click} from "#framework/interactive"

import {PasswordInput} from "@bokehjs/models/widgets"

describe("PasswordInput", () => {
  it("should expose the state of its toggle button", async () => {
    const obj = PasswordInput.create({value: "foo"})
    const {view} = await display(obj, null)

    const input_el = view.shadow_el.querySelector("input")
    const button_el = view.shadow_el.querySelector("button")
    expect_not_null(input_el)
    expect_not_null(button_el)
    expect(button_el.getAttribute("aria-label")).to.be.equal("Show password")
    expect(button_el.getAttribute("aria-pressed")).to.be.equal("false")
    expect(input_el.type).to.be.equal("password")

    await mouse_click(button_el)
    await view.ready
    expect(button_el.getAttribute("aria-pressed")).to.be.equal("true")
    expect(input_el.type).to.be.equal("text")
  })

  it("should toggle the password with left Alt+S, but not with AltGr", async () => {
    const obj = PasswordInput.create({value: "foo"})
    const {view} = await display(obj, null)

    const input_el = view.shadow_el.querySelector("input")
    const button_el = view.shadow_el.querySelector("button")
    expect_not_null(input_el)
    expect_not_null(button_el)
    expect(button_el.getAttribute("title")).to.be.equal("Show password (Alt+S)")
    expect(button_el.getAttribute("aria-keyshortcuts")).to.be.equal("Alt+S")
    expect(button_el.getAttribute("tabindex")).to.be.equal("-1")

    const keydown = async (init: KeyboardEventInit) => {
      const event = new KeyboardEvent("keydown", {code: "KeyS", bubbles: true, cancelable: true, ...init})
      input_el.dispatchEvent(event)
      await view.ready
      return event
    }

    expect((await keydown({key: "s", altKey: true})).defaultPrevented).to.be.true
    expect(input_el.type).to.be.equal("text")
    expect(button_el.getAttribute("aria-pressed")).to.be.equal("true")
    expect((await keydown({key: "s", altKey: true})).defaultPrevented).to.be.true
    expect(input_el.type).to.be.equal("password")

    expect((await keydown({key: "s", altKey: true, ctrlKey: true, modifierAltGraph: true})).defaultPrevented).to.be.false
    expect((await keydown({key: "S", altKey: true, shiftKey: true})).defaultPrevented).to.be.false
    expect(input_el.type).to.be.equal("password")
  })
})
