import {expect, expect_not_null} from "#framework/assertions"
import {display} from "#framework/layouts"

import {AutocompleteInput} from "@bokehjs/models/widgets"
import {CustomJS} from "@bokehjs/models/callbacks"
import {CompletionsProvider, DataSourceCompletions} from "@bokehjs/models/widgets"
import type {ProvidedCompletions} from "@bokehjs/models/widgets/completions"
import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import {delay} from "@bokehjs/core/util/defer"
import {ValueSubmit} from "@bokehjs/core/bokeh_events"
import {InputButton} from "@bokehjs/ui/input_button"

describe("AutocompleteInput", () => {
  // Shortcuts differ on macOS, which is tested explicitly.
  const {mac} = InputButton
  before_each(() => {
    InputButton.mac = false
  })
  after_each(() => {
    InputButton.mac = mac
  })

  // Typing changes the text (`input`), while other keys are pressed (`keydown` and `keyup`).
  function typing(view: {shadow_el: ShadowRoot, ready: Promise<void>}) {
    const input_el = view.shadow_el.querySelector<HTMLInputElement>("input")
    expect_not_null(input_el)
    const type = async (value: string) => {
      input_el.value = value
      input_el.dispatchEvent(new Event("input", {bubbles: true}))
      await view.ready
    }
    const press = async (key: string) => {
      const event = new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true})
      input_el.dispatchEvent(event)
      input_el.dispatchEvent(new KeyboardEvent("keyup", {key, bubbles: true}))
      await view.ready
      return event
    }
    return {input_el, type, press}
  }

  function offered(view: {shadow_el: ShadowRoot}): string[] {
    return [...view.shadow_el.querySelectorAll("[role=option]")].map((el) => el.textContent)
  }

  it("should support search_strategy='starts_with'", async () => {
    const completions = ["123", "1123", "231", "1324", "3211"]
    const obj = AutocompleteInput.create({completions, search_strategy: "starts_with"})
    const {view} = await display(obj, [500, 300])
    const {type} = typing(view)

    await type("23")
    expect(offered(view)).to.be.equal(["231"])
    await type("32")
    expect(offered(view)).to.be.equal(["3211"])
  })

  it("should support search_strategy='includes'", async () => {
    const completions = ["123", "1123", "231", "1324", "3211"]
    const obj = AutocompleteInput.create({completions, search_strategy: "includes"})
    const {view} = await display(obj, [500, 300])
    const {type} = typing(view)

    await type("23")
    expect(offered(view)).to.be.equal(["123", "1123", "231"])
    await type("32")
    expect(offered(view)).to.be.equal(["1324", "3211"])
  })

  it("should select the first completion after completions changed", async () => {
    const completions = ["apple", "apricot", "avocado"]
    const obj = AutocompleteInput.create({completions, min_characters: 1})
    const {view} = await display(obj, [500, 300])
    const {type, press} = typing(view)

    await type("a")
    await press("ArrowDown")
    await press("ArrowDown") // hovers "avocado"
    await type("ap") // "avocado" is gone
    await press("Enter")
    expect(obj.value).to.be.equal("apple")
  })

  it("should update value_input when a completion is chosen", async () => {
    const completions = ["apple", "apricot", "avocado"]
    const obj = AutocompleteInput.create({completions, min_characters: 1})
    const {view} = await display(obj, [500, 300])
    const {type, press, input_el} = typing(view)

    await type("ap")
    expect(obj.value_input).to.be.equal("ap")
    await press("Enter")
    expect(obj.value).to.be.equal("apple")
    expect(obj.value_input).to.be.equal("apple")
    expect(input_el.value).to.be.equal("apple")
  })

  it("should support restrict=true", async () => {
    const completions = ["apple", "apricot", "avocado"]
    const obj = AutocompleteInput.create({completions, min_characters: 1, restrict: true})
    const {view} = await display(obj, [500, 300])
    const {input_el, type, press} = typing(view)

    await type("ap")
    await press("Enter")
    expect(obj.value).to.be.equal("apple")

    await type("banana")
    await press("Enter")
    expect(obj.value).to.be.equal("apple")

    // Clearing the input clears the value.
    await type("")
    await press("Enter")
    expect(obj.value).to.be.equal("")

    // Also when the input loses focus.
    await type("ap")
    await press("Enter")
    expect(obj.value).to.be.equal("apple")
    await type("")
    input_el.blur()
    await view.ready
    expect(obj.value).to.be.equal("")
  })

  it("should support restrict=false", async () => {
    const completions = ["apple", "apricot", "avocado"]
    const obj = AutocompleteInput.create({completions, min_characters: 1, restrict: false})
    const {view} = await display(obj, [500, 300])
    const {type, press} = typing(view)

    await type("banana")
    await press("Enter")
    expect(obj.value).to.be.equal("banana")

    await type("")
    await press("Enter")
    expect(obj.value).to.be.equal("")
  })

  it("should keep the typed text with restrict=false, unless a completion was picked", async () => {
    const obj = AutocompleteInput.create({completions: ["Pineapple", "Apple"], min_characters: 1, restrict: false})
    const {view} = await display(obj, [500, 300])
    const {input_el, type, press} = typing(view)
    const option_els = () => [...view.shadow_el.querySelectorAll<HTMLElement>("[role=option]")]
    const expanded = () => input_el.getAttribute("aria-expanded")

    await type("app")
    expect(offered(view)).to.be.equal(["Pineapple", "Apple"])
    expect(input_el.getAttribute("aria-activedescendant")).to.be.null
    expect(option_els().map((el) => el.getAttribute("aria-selected"))).to.be.equal(["false", "false"])
    await press("Enter")
    expect(obj.value).to.be.equal("app")
    expect(input_el.value).to.be.equal("app")
    expect(expanded()).to.be.equal("false")

    // Picked with arrows.
    await type("ap")
    await press("ArrowDown")
    await press("ArrowDown")
    await press("Enter")
    expect(obj.value).to.be.equal("Apple")

    // Back to the text, or typed more.
    await type("ap")
    await press("ArrowDown")
    await press("ArrowUp")
    await press("Enter")
    expect(obj.value).to.be.equal("ap")
    await type("app")
    await press("ArrowDown")
    await type("appl")
    await press("Enter")
    expect(obj.value).to.be.equal("appl")

    // Pointing at a completion isn't picking it, but clicking is.
    input_el.focus()
    await type("app")
    option_els()[1].dispatchEvent(new MouseEvent("mouseover", {bubbles: true}))
    await view.ready
    input_el.blur()
    await view.ready
    expect(obj.value).to.be.equal("app")
    input_el.focus()
    await type("ap")
    option_els()[1].click()
    await view.ready
    expect(obj.value).to.be.equal("Apple")

    // A completion picked with arrows is also used when leaving the input.
    await type("ap")
    await press("ArrowDown")
    input_el.blur()
    await view.ready
    expect(obj.value).to.be.equal("Pineapple")
  })

  it("should commit the text relative to the one committed with Enter", async () => {
    for (const restrict of [false, true]) {
      const obj = AutocompleteInput.create({completions: ["apple", "hello"], min_characters: 1, restrict})
      const {view} = await display(obj, [500, 300])
      const {input_el, type, press} = typing(view)

      input_el.focus()
      await type("hello")
      await press("Enter")
      expect(obj.value).to.be.equal("hello")
      await type("")
      input_el.blur()
      await view.ready
      expect(obj.value).to.be.equal("")
      expect(obj.value_input).to.be.equal("")
    }
  })

  it("should clear the value with min_characters=0, unless a completion was highlighted", async () => {
    const obj = AutocompleteInput.create({completions: ["apple", "apricot"], min_characters: 0, value: "apple"})
    const {view} = await display(obj, [500, 300])
    const {input_el, type, press} = typing(view)
    const active = () => input_el.getAttribute("aria-activedescendant")

    input_el.focus()
    await type("")
    expect(offered(view)).to.be.equal(["apple", "apricot"])
    expect(active()).to.be.null
    await press("Enter")
    expect(obj.value).to.be.equal("")
    expect(input_el.getAttribute("aria-expanded")).to.be.equal("false")

    await type("ap")
    expect(active()).to.be.equal("menu-option-0")
    await press("Enter")
    expect(obj.value).to.be.equal("apple")

    await type("")
    input_el.blur()
    await view.ready
    expect(obj.value).to.be.equal("")

    // The same completions are offered for both texts.
    input_el.focus()
    await type("a")
    await type("")
    expect(active()).to.be.null
    await type("a")
    expect(active()).to.be.equal("menu-option-0")

    await type("")
    await press("ArrowDown")
    expect(active()).to.be.equal("menu-option-0")
    await press("Enter")
    expect(obj.value).to.be.equal("apple")
  })

  it("should commit the highlighted completion when clicking away", async () => {
    for (const restrict of [false, true]) {
      const obj = AutocompleteInput.create({completions: ["apricot", "apple"], min_characters: 1, restrict})
      const {view} = await display(obj, [500, 300])
      const {input_el, type, press} = typing(view)

      input_el.focus()
      await type("ap")
      await press("ArrowDown")
      if (!restrict) {
        await press("ArrowDown") // no completion is highlighted at first
      }
      document.body.dispatchEvent(new MouseEvent("mousedown", {bubbles: true}))
      await view.ready
      expect(input_el.getAttribute("aria-expanded")).to.be.equal("false")
      input_el.blur()
      await view.ready
      expect(obj.value).to.be.equal("apple")
      expect(input_el.value).to.be.equal("apple")
    }
  })

  it("should not commit a dismissed completion, if the input keeps focus and its text changes", async () => {
    const obj = AutocompleteInput.create({completions: ["apple"], min_characters: 1, restrict: false})
    const {view} = await display(obj, [500, 300])
    const {input_el, type, press} = typing(view)

    input_el.focus()
    await type("ap")
    await press("ArrowDown")
    document.body.dispatchEvent(new MouseEvent("mousedown", {bubbles: true}))
    await type("banana")
    input_el.blur()
    await view.ready
    expect(obj.value).to.be.equal("banana")
  })

  it("should leave keys to input method editors", async () => {
    const obj = AutocompleteInput.create({completions: ["apple", "apricot"], min_characters: 1})
    const values: string[] = []
    obj.on_event(ValueSubmit, (event) => values.push(event.value))
    const {view} = await display(obj, [500, 300])
    const {input_el, type, press} = typing(view)

    await type("ap")
    for (const init of [{isComposing: true}, {keyCode: 229}]) {
      for (const key of ["ArrowDown", "Escape", "Enter"]) {
        const event = new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true, ...init})
        input_el.dispatchEvent(event)
        // The composition ends before `keyup`.
        input_el.dispatchEvent(new KeyboardEvent("keyup", {key, bubbles: true}))
        await view.ready
        expect(event.defaultPrevented).to.be.false
      }
    }
    expect(obj.value).to.be.equal("")
    expect(values).to.be.equal([])
    expect(input_el.value).to.be.equal("ap")
    expect(input_el.getAttribute("aria-activedescendant")).to.be.equal("menu-option-0")

    await press("Enter")
    expect(obj.value).to.be.equal("apple")
    expect(values).to.be.equal(["apple"])
  })

  it("should update offered completions when they're replaced", async () => {
    const obj = AutocompleteInput.create({completions: ["apple"], min_characters: 1})
    const {view} = await display(obj, [500, 300])
    const {input_el, type} = typing(view)

    await type("ap")
    obj.completions = ["apricot", "banana"]
    await view.ready
    expect(offered(view)).to.be.equal(["apricot"])
    expect(input_el.getAttribute("aria-expanded")).to.be.equal("true")
  })

  it("should not replace a value set programmatically when losing focus", async () => {
    const obj = AutocompleteInput.create({completions: ["apple", "banana"], min_characters: 1})
    const {view} = await display(obj, [500, 300])
    const {input_el, type} = typing(view)

    for (const value of ["banana", "ap"]) { // also the same as the typed text
      input_el.focus()
      await type("ap")
      expect(input_el.getAttribute("aria-expanded")).to.be.equal("true")
      obj.value = value
      await view.ready
      expect(input_el.value).to.be.equal(value)
      expect(input_el.getAttribute("aria-expanded")).to.be.equal("false")
      input_el.blur()
      await view.ready
      expect(obj.value).to.be.equal(value)
    }

    // Later changes by the user are committed.
    obj.value = ""
    await view.ready
    input_el.focus()
    await type("ap")
    obj.value = "banana"
    await view.ready
    await type("")
    input_el.blur()
    await view.ready
    expect(obj.value).to.be.equal("")
  })

  it("should show the selected completion when it's the same as the current value", async () => {
    const obj = AutocompleteInput.create({completions: ["apple"], min_characters: 1, value: "apple"})
    const {view} = await display(obj, [500, 300])
    const {input_el, type} = typing(view)

    for (const click of [false, true]) {
      input_el.focus()
      await type("ap")
      if (click) {
        document.body.dispatchEvent(new MouseEvent("mousedown", {bubbles: true}))
      }
      input_el.blur()
      await view.ready
      expect(obj.value).to.be.equal("apple")
      expect(obj.value_input).to.be.equal("apple")
      expect(input_el.value).to.be.equal("apple")
    }
  })

  it("should commit a completion picked with arrow keys without typing when losing focus", async () => {
    for (const restrict of [false, true]) {
      for (const click of [false, true]) {
        const obj = AutocompleteInput.create({completions: ["apple", "banana"], min_characters: 0, restrict})
        const {view} = await display(obj, [500, 300])
        const {input_el, press} = typing(view)
        const leave = async () => {
          if (click) {
            document.body.dispatchEvent(new MouseEvent("mousedown", {bubbles: true}))
          }
          input_el.blur()
          await view.ready
        }

        // Completions highlighted by default or with the mouse aren't picked.
        input_el.focus()
        await view.ready
        expect(offered(view)).to.be.equal(["apple", "banana"])
        view.shadow_el.querySelectorAll("[role=option]")[1].dispatchEvent(new MouseEvent("mouseover", {bubbles: true}))
        await leave()
        expect(obj.value).to.be.equal("")

        // Neither are these picked, but then dismissed.
        input_el.focus()
        await press("ArrowDown")
        await press("Escape")
        await leave()
        expect(obj.value).to.be.equal("")

        input_el.focus()
        await press("ArrowDown")
        await press("ArrowDown")
        await leave()
        expect(obj.value).to.be.equal("banana")
        expect(input_el.value).to.be.equal("banana")
      }
    }
  })

  it("should commit the text after the window lost focus and got it back", async () => {
    for (const restrict of [false, true]) {
      const obj = AutocompleteInput.create({completions: ["apple", "banana"], min_characters: 1, restrict, value: "banana"})
      const {view} = await display(obj, [500, 300])
      const {input_el, type} = typing(view)
      // The input remains the active element, when it's the window that loses focus.
      const switch_windows = async () => {
        input_el.dispatchEvent(new FocusEvent("blur"))
        await view.ready
        expect(view.shadow_el.activeElement).to.be.equal(input_el)
        input_el.dispatchEvent(new FocusEvent("focusin", {bubbles: true}))
        await view.ready
      }

      input_el.focus()
      await type("ap")
      await switch_windows()
      expect(obj.value).to.be.equal("banana")
      input_el.blur()
      await view.ready
      expect(obj.value).to.be.equal(restrict ? "apple" : "ap")

      input_el.focus()
      await type("")
      await switch_windows()
      input_el.blur()
      await view.ready
      expect(obj.value).to.be.equal("")
    }
  })

  it("should highlight the completion equal to the text instead of the first one", async () => {
    const obj = AutocompleteInput.create({completions: ["New York", "York", "Yorkshire"], min_characters: 1})
    const {view} = await display(obj, [500, 300])
    const {input_el, type, press} = typing(view)

    await type("york") // also if its case differs
    await press("Enter")
    expect(obj.value).to.be.equal("York")

    // The same completions are offered for both texts.
    await type("yor")
    expect(input_el.getAttribute("aria-activedescendant")).to.be.equal("menu-option-0")
    await type("york")
    expect(input_el.getAttribute("aria-activedescendant")).to.be.equal("menu-option-1")
    await press("ArrowUp")
    await press("Enter")
    expect(obj.value).to.be.equal("New York")

    // Without typing.
    obj.value = "York"
    await view.ready
    input_el.blur()
    input_el.focus()
    await view.ready
    expect(input_el.getAttribute("aria-expanded")).to.be.equal("true")
    await press("Enter")
    expect(obj.value).to.be.equal("York")
  })

  it("should prefer the completion the same as the text to ones differing in case or diacritics", async () => {
    const obj = AutocompleteInput.create({completions: ["LODZ", "Łódź", "Lodz"], min_characters: 1})
    const {view} = await display(obj, [500, 300])
    const {type, press} = typing(view)

    await type("Lodz")
    await press("Enter")
    expect(obj.value).to.be.equal("Lodz")
  })

  it("should not change the value when removed while having focus", async () => {
    for (const restrict of [false, true]) {
      const obj = AutocompleteInput.create({completions: ["apple", "banana"], min_characters: 1, restrict, value: "banana"})
      const {view} = await display(obj, [500, 300])
      const {input_el, type} = typing(view)

      input_el.focus()
      await type("ap")
      view.remove()
      expect(obj.value).to.be.equal("banana")
    }
  })

  it("should support changing restrict while offering completions", async () => {
    for (const how of ["enter", "blur", "click"]) {
      const obj = AutocompleteInput.create({completions: ["apple", "apricot"], min_characters: 1, restrict: true})
      const {view} = await display(obj, [500, 300])
      const {input_el, type, press} = typing(view)
      const active = () => input_el.getAttribute("aria-activedescendant")

      input_el.focus()
      await type("ap")
      expect(active()).to.be.equal("menu-option-0")
      if (how == "click") {
        document.body.dispatchEvent(new MouseEvent("mousedown", {bubbles: true}))
      }
      obj.restrict = false
      await view.ready
      expect(active()).to.be.null
      if (how == "enter") {
        await press("Enter")
      } else {
        input_el.blur()
        await view.ready
      }
      expect(obj.value).to.be.equal("ap")
      expect(input_el.value).to.be.equal("ap")
    }

    const obj = AutocompleteInput.create({completions: ["apple", "apricot"], min_characters: 1, restrict: true})
    const {view} = await display(obj, [500, 300])
    const {type, press, input_el} = typing(view)

    // A completion picked with arrow keys stays highlighted.
    await type("ap")
    await press("ArrowDown")
    obj.restrict = false
    await view.ready
    await press("Enter")
    expect(obj.value).to.be.equal("apricot")

    await type("ap")
    expect(input_el.getAttribute("aria-activedescendant")).to.be.null
    obj.restrict = true
    await view.ready
    expect(input_el.getAttribute("aria-activedescendant")).to.be.equal("menu-option-0")
  })

  it("should update offered completions when max_completions changes, but not offer them otherwise", async () => {
    const obj = AutocompleteInput.create({completions: ["apple", "apricot", "grape"], min_characters: 1})
    const {view} = await display(obj, [500, 300])
    const {input_el, type, press} = typing(view)

    input_el.focus()
    await type("ap")
    expect(offered(view)).to.be.equal(["apple", "apricot", "grape"])
    obj.max_completions = 1
    await view.ready
    expect(offered(view)).to.be.equal(["apple"])
    obj.max_completions = 2
    await view.ready
    expect(offered(view)).to.be.equal(["apple", "apricot"])

    await press("Enter")
    obj.max_completions = null
    await view.ready
    expect(input_el.getAttribute("aria-expanded")).to.be.equal("false")
  })

  it("should not commit outdated completions before rendering changes", async () => {
    for (const click of [false, true]) {
      const obj = AutocompleteInput.create({completions: ["apple", "banana"], min_characters: 1})
      const {view} = await display(obj, [500, 300])
      const {input_el, type} = typing(view)
      const leave = () => {
        if (click) {
          document.body.dispatchEvent(new MouseEvent("mousedown", {bubbles: true}))
        }
        input_el.blur()
      }

      input_el.focus()
      await type("ap")
      obj.value = "banana"
      leave() // without waiting for `view.ready`
      expect(obj.value).to.be.equal("banana")
      await view.ready
      expect(input_el.value).to.be.equal("banana")

      input_el.focus()
      await type("ap")
      obj.completions = ["apricot"]
      leave()
      await view.ready
      expect(obj.value).to.be.equal("banana")
    }
  })

  it("should show the value set by a listener when a completion is selected", async () => {
    for (const enter of [false, true]) {
      const obj = AutocompleteInput.create({completions: ["apple", "banana"], min_characters: 1})
      obj.properties.value.change.connect(() => {
        if (obj.value == "apple") {
          obj.value = "banana"
        }
      })
      const {view} = await display(obj, [500, 300])
      const {input_el, type, press} = typing(view)

      input_el.focus()
      await type("ap")
      if (enter) {
        await press("Enter")
      }
      input_el.blur()
      await view.ready
      expect(obj.value).to.be.equal("banana")
      expect(input_el.value).to.be.equal("banana")
    }
  })

  it("should submit the chosen completion", async () => {
    const completions = ["apple", "apricot", "avocado"]
    const obj = AutocompleteInput.create({completions, min_characters: 1})
    const values: string[] = []
    obj.on_event(ValueSubmit, (event) => values.push(event.value))
    const {view} = await display(obj, [500, 300])
    const {type, press} = typing(view)

    await type("a")
    await press("ArrowDown")
    await press("Enter")
    expect(obj.value).to.be.equal("apricot")
    expect(values).to.be.equal(["apricot"])
  })

  it("should expose itself as a combobox controlling a listbox of completions", async () => {
    const completions = ["apple", "apricot", "avocado"]
    const obj = AutocompleteInput.create({completions, min_characters: 1})
    const {view} = await display(obj, [500, 300])
    const {input_el, type, press} = typing(view)

    expect(input_el.getAttribute("role")).to.be.equal("combobox")
    expect(input_el.getAttribute("aria-expanded")).to.be.equal("false")
    expect(input_el.getAttribute("aria-activedescendant")).to.be.null

    await type("a")
    expect(input_el.getAttribute("aria-expanded")).to.be.equal("true")
    const menu_el = view.shadow_el.getElementById(input_el.getAttribute("aria-controls") ?? "")
    expect_not_null(menu_el)
    expect(menu_el.getAttribute("role")).to.be.equal("listbox")
    const option_els = () => [...menu_el.querySelectorAll("[role=option]")]
    expect(option_els().length).to.be.equal(3)
    expect(input_el.getAttribute("aria-activedescendant")).to.be.equal(option_els()[0].id)

    expect((await press("ArrowDown")).defaultPrevented).to.be.true
    expect(input_el.getAttribute("aria-activedescendant")).to.be.equal(option_els()[1].id)
    expect(option_els().map((el) => el.getAttribute("aria-selected"))).to.be.equal(["false", "true", "false"])

    await press("Escape")
    expect(input_el.getAttribute("aria-expanded")).to.be.equal("false")
    expect(input_el.getAttribute("aria-activedescendant")).to.be.null
  })

  it("should not offer completions before min_characters were typed, unless asked to", async () => {
    const completions = ["apple", "apricot", "avocado"]
    const obj = AutocompleteInput.create({completions, min_characters: 2})
    const {view} = await display(obj, [500, 300])
    const {input_el, type, press} = typing(view)

    await type("a")
    expect(input_el.getAttribute("aria-expanded")).to.be.equal("false")
    await press("ArrowDown")
    expect(input_el.getAttribute("aria-expanded")).to.be.equal("true")
  })

  it("should mark the typed text in completions", async () => {
    const completions = ["apple", "pineapple", "grape"]
    const obj = AutocompleteInput.create({completions, min_characters: 1, search_strategy: "includes"})
    const {view} = await display(obj, [500, 300])
    const {type} = typing(view)

    await type("ap")
    const options = [...view.shadow_el.querySelectorAll("[role=option]")]
    expect(options.map((el) => el.textContent)).to.be.equal(["apple", "pineapple", "grape"])
    expect(options.map((el) => el.querySelector("mark")?.textContent)).to.be.equal(["ap", "ap", "ap"])
    expect(options.map((el) => el.querySelector("mark")?.previousSibling?.textContent ?? "")).to.be.equal(["", "pine", "gr"])
  })

  it("should support dropdown_button", async () => {
    const completions = ["apple", "apricot", "avocado"]
    const obj = AutocompleteInput.create({completions})
    const {view} = await display(obj, [500, 300])
    const {input_el} = typing(view)

    const toggle_button = () => view.shadow_el.querySelector<HTMLButtonElement>("button[aria-label='Show completions']")
    expect(toggle_button()).to.be.null
    obj.dropdown_button = true
    await view.ready
    const button_el = toggle_button()
    expect_not_null(button_el)
    button_el.click()
    await view.ready
    expect(input_el.getAttribute("aria-expanded")).to.be.equal("true")
    expect([...view.shadow_el.querySelectorAll("[role=option]")].length).to.be.equal(3)
    button_el.click()
    await view.ready
    expect(input_el.getAttribute("aria-expanded")).to.be.equal("false")
  })

  it("should support search_buttons", async () => {
    const completions = ["Apple", "apricot", "grape"]
    const obj = AutocompleteInput.create({completions, min_characters: 1, case_sensitive: true})
    const {view} = await display(obj, [500, 300])
    const {type} = typing(view)

    const case_button = () => view.shadow_el.querySelector<HTMLButtonElement>("button[aria-label='Match case']")
    const strategy_button = () => view.shadow_el.querySelector<HTMLButtonElement>("button[data-strategy]")
    expect_not_null(case_button())
    expect_not_null(strategy_button())

    obj.search_buttons = []
    await view.ready
    expect(case_button()).to.be.null
    expect(strategy_button()).to.be.null

    obj.search_buttons = ["case_sensitive", "search_strategy"]
    await view.ready
    const case_el = case_button()
    const strategy_el = strategy_button()
    expect_not_null(case_el)
    expect_not_null(strategy_el)
    expect(case_el.getAttribute("aria-pressed")).to.be.equal("true")
    expect(strategy_el.getAttribute("aria-label")).to.be.equal("Includes pattern")

    await type("ap")
    expect(offered(view)).to.be.equal(["apricot", "grape"])

    case_el.click()
    await view.ready
    expect(obj.case_sensitive).to.be.false
    expect(case_el.getAttribute("aria-pressed")).to.be.equal("false")
    expect(offered(view)).to.be.equal(["Apple", "apricot", "grape"])

    strategy_el.click()
    await view.ready
    expect(obj.search_strategy).to.be.equal("starts_with")
    expect(strategy_el.getAttribute("aria-label")).to.be.equal("Starts with pattern")
    expect(offered(view)).to.be.equal(["Apple", "apricot"])

    const strategies = []
    for (let i = 0; i < 4; i++) {
      strategy_el.click()
      await view.ready
      strategies.push(obj.search_strategy)
    }
    expect(strategies).to.be.equal(["ends_with", "regex", "fuzzy", "includes"])

    // Shift+click cycles backwards.
    strategy_el.dispatchEvent(new MouseEvent("click", {shiftKey: true, bubbles: true}))
    await view.ready
    expect(obj.search_strategy).to.be.equal("fuzzy")
  })

  it("should support search_buttons with ignore_diacritics, in the given order", async () => {
    const completions = ["Łódź", "Lodz", "Kraków"]
    const obj = AutocompleteInput.create({completions, min_characters: 1, case_sensitive: false})
    const {view} = await display(obj, [500, 300])
    const {type} = typing(view)

    const labels = () => {
      const buttons = view.shadow_el.querySelectorAll("button[aria-pressed], button[data-strategy]")
      return [...buttons].map((el) => el.getAttribute("aria-label"))
    }

    obj.search_buttons = ["search_strategy", "ignore_diacritics", "case_sensitive"]
    await view.ready
    expect(labels()).to.be.equal(["Includes pattern", "Ignore diacritics", "Match case"])

    obj.search_buttons = ["ignore_diacritics"]
    await view.ready
    expect(labels()).to.be.equal(["Ignore diacritics"])

    const diacritics_el = view.shadow_el.querySelector<HTMLButtonElement>("button[aria-label='Ignore diacritics']")
    expect_not_null(diacritics_el)
    expect(diacritics_el.getAttribute("aria-pressed")).to.be.equal("true")
    expect(diacritics_el.getAttribute("aria-keyshortcuts")).to.be.equal("Alt+D")
    expect(diacritics_el.getAttribute("title")).to.be.equal("Ignore diacritics (Alt+D)")
    expect(diacritics_el.getAttribute("tabindex")).to.be.equal("-1")

    await type("lodz")
    expect(offered(view)).to.be.equal(["Łódź", "Lodz"])

    diacritics_el.click()
    await view.ready
    expect(obj.ignore_diacritics).to.be.false
    expect(diacritics_el.getAttribute("aria-pressed")).to.be.equal("false")
    expect(offered(view)).to.be.equal(["Lodz"])
  })

  it("should offer completions again when search options change after none matched", async () => {
    const completions = ["Paris", "Tokyo", "Lisbon"]
    const obj = AutocompleteInput.create({completions, min_characters: 1, search_strategy: "includes"})
    const {view} = await display(obj, [500, 300])
    const {input_el, type} = typing(view)

    input_el.focus()
    await type("o")
    expect(offered(view)).to.be.equal(["Tokyo", "Lisbon"])

    obj.search_strategy = "starts_with"
    await view.ready
    expect(input_el.getAttribute("aria-expanded")).to.be.equal("false")

    obj.search_strategy = "ends_with"
    await view.ready
    expect(input_el.getAttribute("aria-expanded")).to.be.equal("true")
    expect(offered(view)).to.be.equal(["Tokyo"])

    // Not when the input doesn't have focus.
    input_el.blur()
    await view.ready
    obj.search_strategy = "includes"
    await view.ready
    expect(input_el.getAttribute("aria-expanded")).to.be.equal("false")
  })

  describe("with buttons used with the keyboard", () => {
    async function setup(attrs: Partial<AutocompleteInput.Attrs> = {}) {
      const obj = AutocompleteInput.create({
        completions: ["Pineapple", "Apple", "Grape"],
        min_characters: 1,
        search_buttons: ["case_sensitive", "search_strategy"],
        dropdown_button: true,
        ...attrs,
      })
      const {view} = await display(obj, [500, 300])
      const {input_el, type} = typing(view)
      const buttons = () => [...view.shadow_el.querySelectorAll<HTMLButtonElement>(".bk-input-button")]
      const focused = () => view.shadow_el.activeElement
      // Presses a key in the focused element.
      const press = async (key: string, init: KeyboardEventInit = {}) => {
        const event = new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true, ...init})
        focused()?.dispatchEvent(event)
        await view.ready
        return event
      }
      const focus = async (el: HTMLElement) => {
        el.focus()
        await view.ready
      }
      return {obj, view, input_el, type, buttons, focused, press, focus}
    }

    it("should move between the text and buttons with arrow keys, but not with Tab", async () => {
      const {input_el, type, buttons, focused, press, focus} = await setup()
      const [case_el, strategy_el, toggle_el] = buttons()
      expect(buttons().map((el) => el.tabIndex)).to.be.equal([-1, -1, -1])

      await focus(input_el)
      await type("ap")

      // Only from the end of the text.
      input_el.setSelectionRange(1, 1)
      expect((await press("ArrowRight")).defaultPrevented).to.be.false
      input_el.setSelectionRange(0, 2)
      expect((await press("ArrowRight")).defaultPrevented).to.be.false
      input_el.setSelectionRange(2, 2)
      expect((await press("ArrowRight", {shiftKey: true})).defaultPrevented).to.be.false
      expect((await press("ArrowRight", {repeat: true})).defaultPrevented).to.be.false
      expect(focused()).to.be.equal(input_el)

      expect((await press("ArrowRight")).defaultPrevented).to.be.true
      expect(focused()).to.be.equal(case_el)
      await press("ArrowRight")
      expect(focused()).to.be.equal(strategy_el)
      await press("ArrowRight")
      expect(focused()).to.be.equal(toggle_el)
      await press("ArrowRight")
      expect(focused()).to.be.equal(toggle_el)
      await press("Home")
      expect(focused()).to.be.equal(case_el)
      await press("End")
      expect(focused()).to.be.equal(toggle_el)
      await press("ArrowLeft")
      expect(focused()).to.be.equal(strategy_el)
      await press("ArrowLeft")
      expect(focused()).to.be.equal(case_el)

      // Back to the end of the text.
      input_el.setSelectionRange(0, 0)
      await press("ArrowLeft")
      expect(focused()).to.be.equal(input_el)
      expect([input_el.selectionStart, input_el.selectionEnd]).to.be.equal([2, 2])
    })

    it("should expose buttons as a toolbar", async () => {
      const {view, buttons} = await setup()
      const toolbar_el = view.shadow_el.querySelector("[role=toolbar]")
      expect_not_null(toolbar_el)
      expect(toolbar_el.getAttribute("aria-label")).to.be.equal("Search options")
      expect([...toolbar_el.children]).to.be.equal(buttons())
    })

    it("should allow to reach the toggle alone", async () => {
      const {input_el, buttons, focused, press, focus} = await setup({search_buttons: []})
      await focus(input_el)
      await press("ArrowRight")
      expect(focused()).to.be.equal(buttons()[0])
    })

    it("should not use arrow keys without buttons", async () => {
      const {input_el, focused, press, focus} = await setup({search_buttons: [], dropdown_button: false})
      await focus(input_el)
      expect((await press("ArrowRight")).defaultPrevented).to.be.false
      expect(focused()).to.be.equal(input_el)
    })

    it("should commit the text only after focus leaves both the input and its buttons", async () => {
      const {obj, view, input_el, type, buttons, focus} = await setup()
      const [, strategy_el] = buttons()

      await focus(input_el)
      await type("ap")
      expect(offered(view)).to.be.equal(["Pineapple", "Apple", "Grape"])

      await focus(strategy_el)
      expect(input_el.getAttribute("aria-expanded")).to.be.equal("true")
      expect(obj.value).to.be.equal("")

      strategy_el.click()
      await view.ready
      expect(obj.search_strategy).to.be.equal("starts_with")
      expect(view.shadow_el.activeElement).to.be.equal(strategy_el)
      expect(offered(view)).to.be.equal(["Apple"])
      expect(obj.value).to.be.equal("")

      strategy_el.blur()
      await view.ready
      expect(input_el.getAttribute("aria-expanded")).to.be.equal("false")
      expect(obj.value).to.be.equal("Apple")
      expect(input_el.value).to.be.equal("Apple")
      expect(view.shadow_el.activeElement).to.be.null
    })

    it("should control the list of completions from buttons", async () => {
      const {view, input_el, type, buttons, focused, press, focus} = await setup()
      const [case_el,, toggle_el] = buttons()

      await focus(input_el)
      await type("ap")
      await focus(case_el)
      expect((await press("Escape")).defaultPrevented).to.be.true
      expect(input_el.getAttribute("aria-expanded")).to.be.equal("false")
      expect(focused()).to.be.equal(case_el)
      expect((await press("Escape")).defaultPrevented).to.be.false

      await focus(toggle_el)
      toggle_el.click()
      await view.ready
      expect(input_el.getAttribute("aria-expanded")).to.be.equal("true")
      expect(focused()).to.be.equal(toggle_el)

      expect((await press("ArrowDown")).defaultPrevented).to.be.true
      expect(focused()).to.be.equal(input_el)
      expect(input_el.getAttribute("aria-activedescendant")).to.be.equal("menu-option-1")
    })
  })

  it("should switch search options with left Alt+C, Alt+D, Alt+S and Shift+Alt+S, but not with AltGr", async () => {
    const completions = ["apple", "apricot"]
    const obj = AutocompleteInput.create({completions, case_sensitive: true, search_buttons: []})
    const {view} = await display(obj, [500, 300])
    const {input_el} = typing(view)

    const keydown = async (code: string, init: KeyboardEventInit) => {
      const event = new KeyboardEvent("keydown", {code, bubbles: true, cancelable: true, ...init})
      input_el.dispatchEvent(event)
      await view.ready
      return event
    }

    // Not without search buttons.
    expect((await keydown("KeyC", {key: "c", altKey: true})).defaultPrevented).to.be.false
    expect(obj.case_sensitive).to.be.true

    // Also for options without a button.
    obj.search_buttons = ["case_sensitive", "search_strategy"]
    await view.ready

    expect((await keydown("KeyC", {key: "c", altKey: true})).defaultPrevented).to.be.true
    expect(obj.case_sensitive).to.be.false
    expect((await keydown("KeyS", {key: "s", altKey: true})).defaultPrevented).to.be.true
    expect(obj.search_strategy).to.be.equal("starts_with")
    expect((await keydown("KeyS", {key: "S", altKey: true, shiftKey: true})).defaultPrevented).to.be.true
    expect(obj.search_strategy).to.be.equal("includes")
    expect((await keydown("KeyS", {key: "S", altKey: true, shiftKey: true})).defaultPrevented).to.be.true
    expect(obj.search_strategy).to.be.equal("fuzzy")
    expect((await keydown("KeyS", {key: "s", altKey: true})).defaultPrevented).to.be.true
    expect(obj.search_strategy).to.be.equal("includes")
    expect((await keydown("KeyS", {key: "s", altKey: true})).defaultPrevented).to.be.true
    expect(obj.search_strategy).to.be.equal("starts_with")

    // Shift+Alt+C isn't a shortcut.
    expect((await keydown("KeyC", {key: "C", altKey: true, shiftKey: true})).defaultPrevented).to.be.false
    expect(obj.case_sensitive).to.be.false

    expect(obj.ignore_diacritics).to.be.true
    expect((await keydown("KeyD", {key: "d", altKey: true})).defaultPrevented).to.be.true
    expect(obj.ignore_diacritics).to.be.false
    expect((await keydown("KeyD", {key: "d", altKey: true})).defaultPrevented).to.be.true
    expect(obj.ignore_diacritics).to.be.true

    // AltGr, as reported on Linux and on Windows (also as Ctrl+Alt), types characters.
    expect((await keydown("KeyC", {key: "ć", modifierAltGraph: true})).defaultPrevented).to.be.false
    expect((await keydown("KeyC", {key: "ć", altKey: true, ctrlKey: true, modifierAltGraph: true})).defaultPrevented).to.be.false
    expect((await keydown("KeyC", {key: "c", altKey: true, ctrlKey: true})).defaultPrevented).to.be.false
    expect(obj.case_sensitive).to.be.false
    expect(obj.search_strategy).to.be.equal("starts_with")

    const case_el = view.shadow_el.querySelector("button[aria-label='Match case']")
    expect_not_null(case_el)
    expect(case_el.getAttribute("aria-keyshortcuts")).to.be.equal("Alt+C")
    expect(case_el.getAttribute("title")).to.be.equal("Match case (Alt+C)")
    const strategy_el = view.shadow_el.querySelector("button[data-strategy]")
    expect_not_null(strategy_el)
    expect(strategy_el.getAttribute("aria-keyshortcuts")).to.be.equal("Alt+S Shift+Alt+S")
    expect(strategy_el.getAttribute("title")).to.be.equal("Starts with pattern (Alt+S)")
  })

  it("should switch search options with ⌥⌘C, ⌥⌘A, ⌥⌘S and ⌥⇧⌘S on macOS, but not with Option alone", async () => {
    const {mac} = InputButton
    InputButton.mac = true
    try {
      const obj = AutocompleteInput.create({completions: ["apple"], case_sensitive: true, search_buttons: ["case_sensitive", "ignore_diacritics", "search_strategy"]})
      const {view} = await display(obj, [500, 300])
      const {input_el} = typing(view)

      const keydown = async (code: string, init: KeyboardEventInit) => {
        const event = new KeyboardEvent("keydown", {code, bubbles: true, cancelable: true, ...init})
        input_el.dispatchEvent(event)
        await view.ready
        return event
      }

      // Option alone types characters, e.g. "ć" and "ś" in Polish Pro.
      expect((await keydown("KeyC", {key: "ć", altKey: true})).defaultPrevented).to.be.false
      expect((await keydown("KeyS", {key: "ś", altKey: true})).defaultPrevented).to.be.false
      expect(obj.case_sensitive).to.be.true
      expect(obj.search_strategy).to.be.equal("includes")

      expect((await keydown("KeyC", {key: "c", altKey: true, metaKey: true})).defaultPrevented).to.be.true
      expect(obj.case_sensitive).to.be.false
      expect((await keydown("KeyS", {key: "s", altKey: true, metaKey: true})).defaultPrevented).to.be.true
      expect(obj.search_strategy).to.be.equal("starts_with")
      expect((await keydown("KeyS", {key: "s", altKey: true, metaKey: true, shiftKey: true})).defaultPrevented).to.be.true
      expect(obj.search_strategy).to.be.equal("includes")

      // ⌥⌘D shows and hides the Dock, so ⌥⌘A is used instead.
      expect((await keydown("KeyD", {key: "d", altKey: true, metaKey: true})).defaultPrevented).to.be.false
      expect(obj.ignore_diacritics).to.be.true
      expect((await keydown("KeyA", {key: "a", altKey: true, metaKey: true})).defaultPrevented).to.be.true
      expect(obj.ignore_diacritics).to.be.false

      const button = (selector: string) => {
        const el = view.shadow_el.querySelector(selector)
        expect_not_null(el)
        return {title: el.getAttribute("title"), shortcuts: el.getAttribute("aria-keyshortcuts")}
      }
      expect(button("button[aria-label='Match case']")).to.be.equal({title: "Match case (⌥⌘C)", shortcuts: "Alt+Meta+C"})
      expect(button("button[aria-label='Ignore diacritics']")).to.be.equal({title: "Ignore diacritics (⌥⌘A)", shortcuts: "Alt+Meta+A"})
      expect(button("button[data-strategy]")).to.be.equal({title: "Includes pattern (⌥⌘S)", shortcuts: "Alt+Meta+S Shift+Alt+Meta+S"})
    } finally {
      InputButton.mac = mac
    }
  })

  describe("with completions provided by CustomJS", () => {
    type Call = {term: string, options: unknown, signal: AbortSignal, resolve: (completions: unknown) => void}

    // Calls are resolved by tests, to control the order of responses.
    function provider() {
      const calls: Call[] = []
      const completions = CustomJS.create({
        args: {calls},
        code: `
          const {term, options, signal} = cb_data
          return new Promise((resolve) => calls.push({term, options, signal, resolve, obj: cb_obj}))
        `,
      })
      return {calls, completions}
    }

    async function settled(view: {ready: Promise<void>}): Promise<void> {
      await new Promise((resolve) => setTimeout(resolve))
      await view.ready
    }

    it("should support synchronous callbacks", async () => {
      const completions = CustomJS.create({code: "return ['apple', 'apricot', 'avocado', cb_data.term + '!']"})
      const obj = AutocompleteInput.create({completions, min_characters: 1})
      const {view} = await display(obj, [500, 300])
      const {type} = typing(view)

      await type("ap")
      await settled(view)
      expect(offered(view)).to.be.equal(["apple", "apricot", "ap!"])
    })

    it("should filter provided completions and ignore stale ones", async () => {
      const {calls, completions} = provider()
      const obj = AutocompleteInput.create({completions, min_characters: 1, case_sensitive: true})
      const {view} = await display(obj, [500, 300])
      const {type} = typing(view)

      await type("a")
      await type("ap")
      expect(calls.map(({term}) => term)).to.be.equal(["a", "ap"])
      const [first, second] = calls
      expect(first.signal.aborted).to.be.true
      expect(second.signal.aborted).to.be.false
      expect((second as Call & {obj: unknown}).obj).to.be.equal(obj)

      second.resolve(["apple", "Apricot", "banana"])
      await settled(view)
      expect(offered(view)).to.be.equal(["apple"])

      // A response to an earlier call doesn't replace current completions.
      first.resolve(["avocado"])
      await settled(view)
      expect(offered(view)).to.be.equal(["apple"])

      // Search options apply to provided completions.
      obj.case_sensitive = false
      await settled(view)
      expect(calls.map(({term}) => term)).to.be.equal(["a", "ap", "ap"])
      calls[2].resolve(["apple", "Apricot", "banana"])
      await settled(view)
      expect(offered(view)).to.be.equal(["apple", "Apricot"])
    })

    it("should pass search options and limit completions to max_completions", async () => {
      const {calls, completions} = provider()
      const obj = AutocompleteInput.create({completions, min_characters: 1, max_completions: 2, case_sensitive: false})
      const {view} = await display(obj, [500, 300])
      const {type} = typing(view)

      await type("ap")
      await settled(view)
      expect(calls[0].options).to.be.equal({
        case_sensitive: false,
        ignore_diacritics: true,
        search_strategy: "includes",
        max_completions: 2,
      })
      // The provider doesn't respect max_completions.
      calls[0].resolve(["apple", "apricot", "grape", "papaya"])
      await settled(view)
      expect(offered(view)).to.be.equal(["apple", "apricot"])
    })

    it("should offer filtered completions as they are", async () => {
      const {calls, completions} = provider()
      const obj = AutocompleteInput.create({completions, min_characters: 1, max_completions: 3, case_sensitive: true})
      const {view} = await display(obj, [500, 300])
      const {type} = typing(view)

      await type("ap")
      await settled(view)
      // E.g. a server matching synonyms and ranking the results itself.
      calls[0].resolve({completions: ["grape", "Apple", "apricot", "papaya"], filtered: true})
      await settled(view)
      expect(offered(view)).to.be.equal(["grape", "Apple", "apricot"])
      // Matching parts are still highlighted, if any (not in "Apple", because of case_sensitive).
      const marks = [...view.shadow_el.querySelectorAll("[role=option]")].map((el) => el.querySelector("mark")?.textContent ?? null)
      expect(marks).to.be.equal(["ap", null, "ap"])

      await type("app")
      await settled(view)
      calls[1].resolve({completions: ["grape", "Apple", "apricot"], filtered: false})
      await settled(view)
      expect(offered(view)).to.be.equal([])
    })

    // An indeterminate progress line along the bottom of the input box.
    function searching_bar(view: {shadow_el: ShadowRoot}) {
      const bar_el = view.shadow_el.querySelector(".bk-searching-bar")
      return {
        exists: bar_el != null,
        active: bar_el?.classList.contains("bk-active") ?? false,
        status: view.shadow_el.querySelector("[role=status]")?.textContent,
        busy: view.shadow_el.querySelector("[role=listbox]")?.getAttribute("aria-busy"),
      }
    }

    it("should show that completions are being searched for, if it takes a while", async () => {
      const {calls, completions} = provider()
      const obj = AutocompleteInput.create({completions, min_characters: 1})
      const {view} = await display(obj, [500, 300])
      const {type} = typing(view)

      await type("ap")
      await settled(view)
      expect(searching_bar(view)).to.be.equal({exists: true, active: false, status: "", busy: "false"})

      await delay(250)
      await view.ready
      expect(searching_bar(view)).to.be.equal({exists: true, active: true, status: "Searching…", busy: "true"})
      // The list isn't shown just for searching.
      expect(view.shadow_el.querySelector("input")?.getAttribute("aria-expanded")).to.be.equal("false")

      calls[0].resolve(["apple", "apricot"])
      await settled(view)
      expect(searching_bar(view)).to.be.equal({exists: true, active: false, status: "", busy: "false"})
      expect(offered(view)).to.be.equal(["apple", "apricot"])

      // Offered completions are kept while searching.
      await type("apr")
      await delay(250)
      await view.ready
      expect(searching_bar(view).active).to.be.true
      expect(offered(view)).to.be.equal(["apple", "apricot"])

      calls[1].resolve(["apricot"])
      await settled(view)
      expect(searching_bar(view).active).to.be.false
      expect(offered(view)).to.be.equal(["apricot"])
    })

    it("should not show searching, if completions are provided quickly", async () => {
      const {calls, completions} = provider()
      const obj = AutocompleteInput.create({completions, min_characters: 1})
      const {view} = await display(obj, [500, 300])
      const {type} = typing(view)

      await type("ap")
      await settled(view)
      calls[0].resolve(["apple"])
      await settled(view)
      expect(offered(view)).to.be.equal(["apple"])

      await delay(250)
      await view.ready
      expect(searching_bar(view).active).to.be.false
      expect(offered(view)).to.be.equal(["apple"])
    })

    it("should stop showing searching with Escape", async () => {
      const {completions} = provider()
      const obj = AutocompleteInput.create({completions, min_characters: 1})
      const {view} = await display(obj, [500, 300])
      const {type, press} = typing(view)

      await type("ap")
      await delay(250)
      await view.ready
      expect(searching_bar(view).active).to.be.true

      await press("Escape")
      expect(searching_bar(view).active).to.be.false
    })

    it("should show the searching bar only for providers", async () => {
      const obj = AutocompleteInput.create({completions: ["apple"]})
      const {view} = await display(obj, [500, 300])
      expect(searching_bar(view).exists).to.be.false
    })

    it("should cancel calls with Escape and when losing focus", async () => {
      const {calls, completions} = provider()
      const obj = AutocompleteInput.create({completions, min_characters: 1})
      const {view} = await display(obj, [500, 300])
      const {input_el, type, press} = typing(view)

      await type("ap")
      await press("Escape")
      expect(calls[0].signal.aborted).to.be.true
      calls[0].resolve(["apple"])
      await settled(view)
      expect(offered(view)).to.be.equal([])

      await type("app")
      input_el.dispatchEvent(new FocusEvent("blur"))
      expect(calls[1].signal.aborted).to.be.true
    })

    it("should cancel calls when a completion is chosen", async () => {
      const {calls, completions} = provider()
      const obj = AutocompleteInput.create({completions, min_characters: 1})
      const {view} = await display(obj, [500, 300])
      const {input_el, type, press} = typing(view)

      await type("app")
      await settled(view)
      calls[0].resolve(["apple"])
      await settled(view)
      expect(offered(view)).to.be.equal(["apple"])

      // Completions of the previous text are offered until there are new ones.
      await type("apple")
      await press("Enter")
      expect(obj.value).to.be.equal("apple")
      expect(calls[1].signal.aborted).to.be.true

      await delay(250)
      await view.ready
      expect(searching_bar(view).active).to.be.false

      calls[1].resolve(["apple", "apple pie"])
      await settled(view)
      expect(input_el.getAttribute("aria-expanded")).to.be.equal("false")
    })

    it("should not commit completions of the previous text not matching the current one", async () => {
      const {calls, completions} = provider()
      const obj = AutocompleteInput.create({completions, min_characters: 1})
      const {view} = await display(obj, [500, 300])
      const {input_el, type, press} = typing(view)

      input_el.focus()
      await type("ap")
      await settled(view)
      calls[0].resolve(["apple", "apricot"])
      await settled(view)

      await type("apr")
      expect(offered(view)).to.be.equal(["apple", "apricot"])
      await press("Enter")
      expect(obj.value).to.be.equal("")
      expect(calls[1].signal.aborted).to.be.false

      calls[1].resolve(["apricot"])
      await settled(view)
      await press("Enter")
      expect(obj.value).to.be.equal("apricot")

      // The same when leaving the input.
      await type("ap")
      await settled(view)
      calls[2].resolve(["apple", "apricot"])
      await settled(view)
      await type("apx")
      input_el.blur()
      await settled(view)
      expect(obj.value).to.be.equal("apricot")

      // Unless highlighted since.
      input_el.focus()
      await type("ap")
      await settled(view)
      calls[calls.length - 1].resolve(["avocado", "apple", "apricot"])
      await settled(view)
      await type("apr")
      await press("ArrowUp")
      await press("Enter")
      expect(obj.value).to.be.equal("apple")
    })

    it("should cancel calls when dismissed, but still commit the highlighted completion", async () => {
      const {calls, completions} = provider()
      const obj = AutocompleteInput.create({completions, min_characters: 1})
      const {view} = await display(obj, [500, 300])
      const {input_el, type} = typing(view)

      input_el.focus()
      await type("ap")
      await settled(view)
      calls[0].resolve(["apple"])
      await settled(view)
      await type("app")
      await settled(view)

      // The input keeps focus.
      document.body.dispatchEvent(new MouseEvent("mousedown", {bubbles: true}))
      await view.ready
      expect(calls[1].signal.aborted).to.be.true
      calls[1].resolve(["apple"])
      await settled(view)
      expect(input_el.getAttribute("aria-expanded")).to.be.equal("false")

      input_el.blur()
      await view.ready
      expect(obj.value).to.be.equal("apple")
    })

    it("should call the provider again when max_completions changes", async () => {
      const {calls, completions} = provider()
      const obj = AutocompleteInput.create({completions, min_characters: 1})
      const {view} = await display(obj, [500, 300])
      const {type} = typing(view)

      await type("ap")
      await settled(view)
      obj.max_completions = 1
      await settled(view)
      expect(calls.length).to.be.equal(2)
      expect(calls[0].signal.aborted).to.be.true
      calls[1].resolve(["apple", "apricot"])
      await settled(view)
      expect(offered(view)).to.be.equal(["apple"])
    })

    it("should highlight the completion equal to the text among ones of the previous text", async () => {
      const {calls, completions} = provider()
      const obj = AutocompleteInput.create({completions, min_characters: 1})
      const {view} = await display(obj, [500, 300])
      const {type, press} = typing(view)

      await type("yor")
      await settled(view)
      calls[0].resolve(["New York", "York"])
      await settled(view)
      await type("york")
      await press("Enter") // before the provider responds
      expect(obj.value).to.be.equal("York")
    })

    it("should ignore pending calls of a replaced provider", async () => {
      const old = provider()
      const obj = AutocompleteInput.create({completions: old.completions, min_characters: 1})
      const {view} = await display(obj, [500, 300])
      const {type} = typing(view)

      await type("ap")
      await settled(view)
      const next = provider()
      obj.completions = next.completions
      await settled(view)
      expect(old.calls[0].signal.aborted).to.be.true
      expect(next.calls.map(({term}) => term)).to.be.equal(["ap"])

      old.calls[0].resolve(["apple"])
      await settled(view)
      expect(offered(view)).to.be.equal([])
      next.calls[0].resolve(["apricot"])
      await settled(view)
      expect(offered(view)).to.be.equal(["apricot"])
    })

    it("should not commit completions of a replaced provider", async () => {
      const old = provider()
      const obj = AutocompleteInput.create({completions: old.completions, min_characters: 1})
      const {view} = await display(obj, [500, 300])
      const {input_el, type, press} = typing(view)

      input_el.focus()
      await type("ap")
      await settled(view)
      old.calls[0].resolve(["apple"])
      await settled(view)
      expect(input_el.getAttribute("aria-expanded")).to.be.equal("true")

      const next = provider()
      obj.completions = next.completions
      await settled(view)
      expect(input_el.getAttribute("aria-expanded")).to.be.equal("false")
      await press("Enter")
      expect(obj.value).to.be.equal("")
      expect(next.calls.length).to.be.equal(1)
      expect(next.calls[0].signal.aborted).to.be.false

      next.calls[0].resolve(["apricot"])
      await settled(view)
      expect(offered(view)).to.be.equal(["apricot"])
      await press("Enter")
      expect(obj.value).to.be.equal("apricot")
    })

    it("should cancel calls when the typed text is committed with restrict=false", async () => {
      const {calls, completions} = provider()
      const obj = AutocompleteInput.create({completions, min_characters: 1, restrict: false})
      const {view} = await display(obj, [500, 300])
      const {input_el, type, press} = typing(view)

      await type("app")
      await settled(view)
      await press("Enter")
      expect(obj.value).to.be.equal("app")
      expect(calls[0].signal.aborted).to.be.true
      calls[0].resolve(["apple"])
      await settled(view)
      expect(input_el.getAttribute("aria-expanded")).to.be.equal("false")
    })

    it("should not offer completions of the previous text after a failure", async () => {
      const {calls, completions} = provider()
      const obj = AutocompleteInput.create({completions, min_characters: 1})
      const {view} = await display(obj, [500, 300])
      const {input_el, type, press} = typing(view)

      await type("ap")
      await settled(view)
      calls[0].resolve(["apple", "apricot"])
      await settled(view)
      expect(offered(view)).to.be.equal(["apple", "apricot"])

      await type("apx")
      await delay(250)
      await view.ready
      expect(searching_bar(view).active).to.be.true

      calls[1].resolve(Promise.reject(new Error("not available")))
      await settled(view)
      expect(searching_bar(view).active).to.be.false
      expect(input_el.getAttribute("aria-expanded")).to.be.equal("false")
      expect(offered(view)).to.be.equal([])
      await press("Enter")
      expect(obj.value).to.be.equal("")

      // Typing more tries again.
      await type("ap")
      await settled(view)
      calls[2].resolve(["apple", "apricot"])
      await settled(view)
      expect(offered(view)).to.be.equal(["apple", "apricot"])
    })

    it("should report invalid completions", async () => {
      const completions = CustomJS.create({code: "return [1, 2, 3]"})
      const obj = AutocompleteInput.create({completions, min_characters: 1})
      const {view} = await display(obj, [500, 300])
      const {type} = typing(view)

      await type("ap")
      await settled(view)
      expect(offered(view)).to.be.equal([])
    })
  })

  describe("with completions provided by a CompletionsProvider", () => {
    class TestCompletions extends CompletionsProvider {
      provided: ProvidedCompletions = ["apple", "apricot", "banana"]
      is_async: boolean = false
      terms: string[] = []

      provide(term: string): ProvidedCompletions | Promise<ProvidedCompletions> {
        this.terms.push(term)
        return this.is_async ? Promise.resolve(this.provided) : this.provided
      }
    }

    async function settled(view: {ready: Promise<void>}): Promise<void> {
      await new Promise((resolve) => setTimeout(resolve))
      await view.ready
    }

    it("should filter provided completions by default", async () => {
      const completions = TestCompletions.create()
      const obj = AutocompleteInput.create({completions, min_characters: 1})
      const {view} = await display(obj, [500, 300])
      const {type} = typing(view)

      await type("ap")
      expect(completions.terms).to.be.equal(["ap"])
      expect(offered(view)).to.be.equal(["apple", "apricot"])
    })

    it("should support asynchronous providers", async () => {
      const completions = TestCompletions.create()
      completions.is_async = true
      const obj = AutocompleteInput.create({completions, min_characters: 1})
      const {view} = await display(obj, [500, 300])
      const {type} = typing(view)

      await type("ap")
      await settled(view)
      expect(offered(view)).to.be.equal(["apple", "apricot"])
    })

    it("should support filtered=true", async () => {
      for (const is_async of [false, true]) {
        const completions = TestCompletions.create({filtered: true})
        completions.is_async = is_async
        const obj = AutocompleteInput.create({completions, min_characters: 1, max_completions: 2})
        const {view} = await display(obj, [500, 300])
        const {type} = typing(view)

        await type("ap")
        await settled(view)
        expect(offered(view)).to.be.equal(["apple", "apricot"])
        await type("ba")
        await settled(view)
        // taken as they are, though at most max_completions of them
        expect(offered(view)).to.be.equal(["apple", "apricot"])
        await type("an")
        await settled(view)
        expect(offered(view)).to.be.equal(["apple", "apricot"])
      }
    })

    it("should support filtered=false", async () => {
      const completions = TestCompletions.create({filtered: false})
      completions.provided = {completions: ["apple", "apricot", "banana"], filtered: true}
      const obj = AutocompleteInput.create({completions, min_characters: 1})
      const {view} = await display(obj, [500, 300])
      const {type} = typing(view)

      await type("ban")
      expect(offered(view)).to.be.equal(["banana"])
    })

    it("should respect filtered of provided completions with filtered=null", async () => {
      const completions = TestCompletions.create()
      completions.provided = {completions: ["apple", "banana"], filtered: true}
      const obj = AutocompleteInput.create({completions, min_characters: 1})
      const {view} = await display(obj, [500, 300])
      const {type} = typing(view)

      await type("ban")
      expect(offered(view)).to.be.equal(["apple", "banana"])
    })

    it("should support DataSourceCompletions", async () => {
      const source = ColumnDataSource.create({data: {city: ["Kraków", "Łódź", "Kraków", "Toruń"]}})
      const completions = DataSourceCompletions.create({source, column: "city"})
      const obj = AutocompleteInput.create({completions, min_characters: 1, case_sensitive: false})
      const {view} = await display(obj, [500, 300])
      const {type} = typing(view)

      await type("o")
      expect(offered(view)).to.be.equal(["Kraków", "Łódź", "Toruń"])
      await type("kr")
      expect(offered(view)).to.be.equal(["Kraków"])

      source.stream({city: ["Kraśnik"]})
      await type("kra")
      expect(offered(view)).to.be.equal(["Kraków", "Kraśnik"])
    })
  })
})
