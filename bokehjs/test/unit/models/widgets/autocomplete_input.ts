import {expect, expect_not_null} from "#framework/assertions"
import {display} from "#framework/layouts"

import {AutocompleteInput} from "@bokehjs/models/widgets"
import {ValueSubmit} from "@bokehjs/core/bokeh_events"

describe("AutocompleteInput", () => {
  it("updates local completions before arrow navigation", async () => {
    const obj = AutocompleteInput.create({completions: ["aaa", "aab", "aac"], min_characters: 0})
    const {view} = await display(obj, [500, 300])
    const input_el = view.shadow_el.querySelector<HTMLInputElement>("input")
    expect_not_null(input_el)
    input_el.dispatchEvent(new FocusEvent("focusin"))
    input_el.dispatchEvent(new KeyboardEvent("keyup", {key: "ArrowDown"}))
    input_el.dispatchEvent(new KeyboardEvent("keyup", {key: "ArrowDown"}))
    await view.ready
    expect(view.shadow_el.querySelector(".bk-menu > .bk-active")?.textContent).to.be.equal("aac")
  })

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

  it("should expose itself as a combobox controlling a listbox of completions", async () => {
    const completions = ["apple", "apricot", "avocado"]
    const obj = AutocompleteInput.create({completions, min_characters: 1})
    const {view} = await display(obj, [500, 300])

    const input_el = view.shadow_el.querySelector<HTMLInputElement>("input")
    expect_not_null(input_el)
    expect(input_el.getAttribute("role")).to.be.equal("combobox")
    expect(input_el.getAttribute("aria-expanded")).to.be.equal("false")
    expect(input_el.getAttribute("aria-activedescendant")).to.be.null

    async function type(value: string, key: string) {
      expect_not_null(input_el)
      input_el.value = value
      input_el.dispatchEvent(new KeyboardEvent("keyup", {key, bubbles: true}))
      await view.ready
    }

    await type("a", "a")
    expect(input_el.getAttribute("aria-expanded")).to.be.equal("true")
    const menu_el = view.shadow_el.getElementById(input_el.getAttribute("aria-controls") ?? "")
    expect_not_null(menu_el)
    expect(menu_el.getAttribute("role")).to.be.equal("listbox")
    const option_els = () => [...menu_el.querySelectorAll("[role=option]")]
    expect(option_els().length).to.be.equal(3)
    expect(input_el.getAttribute("aria-activedescendant")).to.be.equal(option_els()[0].id)

    await type("a", "ArrowDown")
    expect(input_el.getAttribute("aria-activedescendant")).to.be.equal(option_els()[1].id)
    expect(option_els().map((el) => el.getAttribute("aria-selected"))).to.be.equal(["false", "true", "false"])

    await type("a", "Escape")
    expect(input_el.getAttribute("aria-expanded")).to.be.equal("false")
    expect(input_el.getAttribute("aria-activedescendant")).to.be.null
  })

  it("shows completions returned by an endpoint", async () => {
    const original_fetch = globalThis.fetch
    try {
      let requests = 0
      globalThis.fetch = async () => {
        requests += 1
        return Response.json(["remote result"])
      }
      const obj = AutocompleteInput.create({completions_url: "/complete", min_characters: 1})
      const {view} = await display(obj, [500, 300])
      const input_el = view.shadow_el.querySelector<HTMLInputElement>("input")
      expect_not_null(input_el)
      input_el.focus()
      input_el.value = "r"
      input_el.dispatchEvent(new Event("input", {bubbles: true}))
      await new Promise((resolve) => setTimeout(resolve, 50))
      await view.ready
      expect(requests).to.be.equal(1)
      expect(view.shadow_el.textContent.includes("remote result")).to.be.true
      const item = view.shadow_el.querySelector<HTMLElement>("[role=option]")!
      item.dispatchEvent(new PointerEvent("pointerdown", {bubbles: true}))
      item.click()
      await new Promise((resolve) => setTimeout(resolve, 50))
      expect(obj.value).to.be.equal("remote result")
      expect(requests).to.be.equal(1)
    } finally {
      globalThis.fetch = original_fetch
    }
  })
})
