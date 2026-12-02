import {expect, expect_not_null} from "#framework/assertions"
import {display} from "#framework/layouts"

import {AutocompleteInput} from "@bokehjs/models/widgets"
import {ValueSubmit} from "@bokehjs/core/bokeh_events"

describe("AutocompleteInput", () => {
  it("should support search_strategy='starts_with'", async () => {
    const completions = ["123", "1123", "231", "1324", "3211"]
    const obj = AutocompleteInput.create({completions, search_strategy: "starts_with"})
    const {view} = await display(obj, [500, 300])

    expect(view.compute_completions("23")).to.be.equal(["231"])
    expect(view.compute_completions("32")).to.be.equal(["3211"])
  })

  it("should support search_strategy='includes'", async () => {
    const completions = ["123", "1123", "231", "1324", "3211"]
    const obj = AutocompleteInput.create({completions, search_strategy: "includes"})
    const {view} = await display(obj, [500, 300])

    expect(view.compute_completions("23")).to.be.equal(["123", "1123", "231"])
    expect(view.compute_completions("32")).to.be.equal(["1324", "3211"])
  })

  it("should select the first completion after completions changed", async () => {
    const completions = ["apple", "apricot", "avocado"]
    const obj = AutocompleteInput.create({completions, min_characters: 1})
    const {view} = await display(obj, [500, 300])

    async function type(value: string, key: string) {
      const input_el = view.shadow_el.querySelector<HTMLInputElement>("input")
      expect_not_null(input_el)
      input_el.value = value
      input_el.dispatchEvent(new KeyboardEvent("keyup", {key, bubbles: true}))
      await view.ready
    }

    await type("a", "a")
    await type("a", "ArrowDown")
    await type("a", "ArrowDown") // hovers "avocado"
    await type("ap", "p") // "avocado" is gone
    await type("ap", "Enter")
    expect(obj.value).to.be.equal("apple")
  })

  it("should submit the chosen completion", async () => {
    const completions = ["apple", "apricot", "avocado"]
    const obj = AutocompleteInput.create({completions, min_characters: 1})
    const values: string[] = []
    obj.on_event(ValueSubmit, (event) => values.push(event.value))
    const {view} = await display(obj, [500, 300])

    const input_el = view.shadow_el.querySelector<HTMLInputElement>("input")
    expect_not_null(input_el)
    for (const key of ["a", "ArrowDown", "Enter"]) {
      input_el.value = "a"
      input_el.dispatchEvent(new KeyboardEvent("keyup", {key, bubbles: true}))
      await view.ready
    }
    expect(obj.value).to.be.equal("apricot")
    expect(values).to.be.equal(["apricot"])
  })
})
