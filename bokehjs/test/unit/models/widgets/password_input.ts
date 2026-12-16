import {expect, expect_not_null} from "#framework/assertions"
import {display} from "#framework/layouts"
import {mouse_click} from "#framework/interactive"

import {PasswordInput} from "@bokehjs/models/widgets"
import {InputButton} from "@bokehjs/ui/input_button"

describe("PasswordInput", () => {
  // Shortcuts differ on macOS, which is tested explicitly.
  const {mac} = InputButton
  before_each(() => {
    InputButton.mac = false
  })
  after_each(() => {
    InputButton.mac = mac
  })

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

  it("should toggle the password with ⌥⌘S on macOS, but not with Option alone", async () => {
    const {mac} = InputButton
    InputButton.mac = true
    try {
      const obj = PasswordInput.create({value: "foo"})
      const {view} = await display(obj, null)

      const input_el = view.shadow_el.querySelector("input")
      const button_el = view.shadow_el.querySelector("button")
      expect_not_null(input_el)
      expect_not_null(button_el)
      expect(button_el.getAttribute("title")).to.be.equal("Show password (⌥⌘S)")
      expect(button_el.getAttribute("aria-keyshortcuts")).to.be.equal("Alt+Meta+S")

      const keydown = async (init: KeyboardEventInit) => {
        const event = new KeyboardEvent("keydown", {code: "KeyS", bubbles: true, cancelable: true, ...init})
        input_el.dispatchEvent(event)
        await view.ready
        return event
      }

      // Option alone types characters, e.g. "ś" in Polish Pro or "ß" in US.
      expect((await keydown({key: "ś", altKey: true})).defaultPrevented).to.be.false
      expect(input_el.type).to.be.equal("password")
      expect((await keydown({key: "s", altKey: true, metaKey: true})).defaultPrevented).to.be.true
      expect(input_el.type).to.be.equal("text")
    } finally {
      InputButton.mac = mac
    }
  })
})
