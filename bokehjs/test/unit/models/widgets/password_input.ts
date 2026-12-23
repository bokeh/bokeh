import {expect, expect_not_null} from "#framework/assertions"
import {display} from "#framework/layouts"
import {mouse_click} from "#framework/interactive"

import {PasswordInput, TextInput} from "@bokehjs/models/widgets"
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

  it("should have a toggle button that's easy to hit and doesn't affect the height of the input", async () => {
    const {view: text_view} = await display(TextInput.create({value: "foo"}), null)
    const {view} = await display(PasswordInput.create({value: "foo"}), null)

    const text_el = text_view.shadow_el.querySelector(".bk-outer")
    const outer_el = view.shadow_el.querySelector(".bk-outer")
    const button_el = view.shadow_el.querySelector("button")
    expect_not_null(text_el)
    expect_not_null(outer_el)
    expect_not_null(button_el)
    expect(outer_el.getBoundingClientRect().height).to.be.equal(text_el.getBoundingClientRect().height)

    // WCAG 2.2, 2.5.8 Target Size (Minimum)
    const {width, height} = button_el.getBoundingClientRect()
    expect(width).to.not.be.below(24)
    expect(height).to.not.be.below(24)
  })

  it("should have a toggle button that doesn't grow with the height of the input", async () => {
    const {view} = await display(PasswordInput.create({value: "foo", height: 300}), null)

    const outer_el = view.shadow_el.querySelector(".bk-outer")
    const button_el = view.shadow_el.querySelector("button")
    expect_not_null(outer_el)
    expect_not_null(button_el)
    const outer = outer_el.getBoundingClientRect()
    const button = button_el.getBoundingClientRect()
    expect(outer.height).to.be.above(200)
    expect(button.height).to.be.equal(24)
    expect(button.y + button.height/2).to.be.similar(outer.y + outer.height/2, 0.5)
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

  it("should allow to reach the toggle button with arrow keys", async () => {
    const {view} = await display(PasswordInput.create({value: "foo"}), null)

    const input_el = view.shadow_el.querySelector("input")
    const button_el = view.shadow_el.querySelector("button")
    expect_not_null(input_el)
    expect_not_null(button_el)

    const toolbar_el = button_el.parentElement
    expect_not_null(toolbar_el)
    expect(toolbar_el.getAttribute("role")).to.be.equal("toolbar")
    expect(toolbar_el.getAttribute("aria-label")).to.be.equal("Password options")

    input_el.focus()
    input_el.setSelectionRange(3, 3)
    input_el.dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowRight", bubbles: true, cancelable: true}))
    expect(view.shadow_el.activeElement).to.be.equal(button_el)
    button_el.dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowLeft", bubbles: true, cancelable: true}))
    expect(view.shadow_el.activeElement).to.be.equal(input_el)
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
