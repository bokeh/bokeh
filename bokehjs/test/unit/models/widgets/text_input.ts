import {expect, expect_not_null} from "#framework/assertions"
import {display} from "#framework/layouts"

import {TextInput, TextAreaInput, PasswordInput, AutocompleteInput, NumericInput, Spinner} from "@bokehjs/models/widgets"
import type {InputWidget} from "@bokehjs/models/widgets/input_widget"
import {ValueSubmit} from "@bokehjs/core/bokeh_events"
import {paint} from "@bokehjs/core/util/defer"

describe("TextInput", () => {
  it("should support ValueSubmit event", async () => {
    const input = TextInput.create({value: ""})
    const values: string[] = []
    input.on_event(ValueSubmit, (event) => {
      values.push(event.value)
    })
    const {view} = await display(input, [250, 50])
    const input_el = view.shadow_el.querySelector("input")!

    function enter() {
      const event = new KeyboardEvent("keyup", {key: "Enter", shiftKey: false, ctrlKey: false, altKey: false})
      input_el.dispatchEvent(event)
    }

    expect(values).to.be.equal([])
    enter()
    expect(values).to.be.equal([""])
    enter()
    expect(values).to.be.equal(["", ""])
    enter()
    expect(values).to.be.equal(["", "", ""])
    input_el.value = "abc"
    expect(values).to.be.equal(["", "", ""])
    input_el.dispatchEvent(new Event("change")) // pressing Enter commits the value first
    enter()
    expect(values).to.be.equal(["", "", "", "abc"])
    enter()
    expect(values).to.be.equal(["", "", "", "abc", "abc"])
  })

  it("should update value_input when typing and value when committing", async () => {
    const input = TextInput.create({value: "committed"})
    const {view} = await display(input, [250, 50])
    const input_el = view.shadow_el.querySelector("input")!
    expect(input_el.value).to.be.equal("committed")

    input_el.value = "draft"
    input_el.dispatchEvent(new Event("input"))
    expect(input.value_input).to.be.equal("draft")
    expect(input.value).to.be.equal("committed")

    input_el.dispatchEvent(new Event("change"))
    expect(input.value).to.be.equal("draft")

    // preact applies signal-bound props in the next animation frame
    input.value = "final"
    await paint()
    expect(input_el.value).to.be.equal("final")
  })

  it("should preserve focus and the caret when editing in the middle of TextInput", async () => {
    const input = TextInput.create({value: "abef"})
    const {view} = await display(input, [250, 50])
    const input_el = view.shadow_el.querySelector("input")!
    input_el.focus()
    input_el.setSelectionRange(2, 2)

    for (const [character, value, caret] of [["c", "abcef", 3], ["d", "abcdef", 4]] as const) {
      const {selectionStart, selectionEnd} = input_el
      expect_not_null(selectionStart)
      expect_not_null(selectionEnd)
      input_el.setRangeText(character, selectionStart, selectionEnd, "end")
      input_el.dispatchEvent(new Event("input"))
      await paint()

      expect(input.value_input).to.be.equal(value)
      expect(view.shadow_el.activeElement).to.be.identical(input_el)
      expect(input_el.selectionStart).to.be.equal(caret)
      expect(input_el.selectionEnd).to.be.equal(caret)
    }
  })

  describe("text fields of text-like inputs", () => {
    function text_el_of(view: {shadow_el: ShadowRoot}): HTMLInputElement | HTMLTextAreaElement {
      const el = view.shadow_el.querySelector<HTMLInputElement | HTMLTextAreaElement>("input, textarea")
      expect_not_null(el)
      return el
    }

    const cases: [string, () => InputWidget, string, unknown][] = [
      ["TextInput", () => TextInput.create({value: "abc"}), "abc", "xyz"],
      ["TextAreaInput", () => TextAreaInput.create({value: "abc"}), "abc", "xyz"],
      ["PasswordInput", () => PasswordInput.create({value: "abc"}), "abc", "xyz"],
      ["AutocompleteInput", () => AutocompleteInput.create({value: "abc", completions: []}), "abc", "xyz"],
      ["NumericInput", () => NumericInput.create({value: 1}), "1", 2],
      ["Spinner", () => Spinner.create({value: 1}), "1", 2],
    ]

    for (const [name, create, initial, new_value] of cases) {
      it(`should keep uncommitted text of ${name} when re-rendered`, async () => {
        const obj = create()
        const {view} = await display(obj, null)
        const text_el = text_el_of(view)
        expect(text_el.value).to.be.equal(initial)

        text_el.value = "12"
        text_el.dispatchEvent(new Event("input"))
        obj.disabled = true
        await view.ready
        obj.disabled = false
        await view.ready
        expect(text_el_of(view)).to.be.identical(text_el)
        expect(text_el.value).to.be.equal("12")

        obj.setv({value: new_value} as Partial<InputWidget.Attrs>)
        await view.ready
        expect(text_el.value).to.be.equal(String(new_value))
      })
    }

    it("should keep uncommitted text of PasswordInput when its visibility is toggled", async () => {
      const obj = PasswordInput.create({value: "abc"})
      const {view} = await display(obj, null)
      const text_el = text_el_of(view)
      text_el.value = "abcd"
      text_el.dispatchEvent(new Event("input"))
      view.unprotected.value = true
      await view.ready
      expect(text_el.type).to.be.equal("text")
      expect(text_el.value).to.be.equal("abcd")
    })
  })
})
