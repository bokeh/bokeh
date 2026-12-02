import {expect} from "#framework/assertions"

import {div} from "@bokehjs/core/dom"
import {StringEditor, StringEditorView} from "@bokehjs/models/widgets/tables/cell_editors"

describe("StringEditor", () => {
  it("keeps a plain string editor free of completion controls", () => {
    const model = StringEditor.create()
    const container = div()
    document.body.append(container)
    const view = new StringEditorView({column: {model, parent: null}, container})
    const toggle = view.shadow_el.querySelector("button")!
    expect(toggle.hidden).to.be.true
    expect(view.inputEl.hasAttribute("role")).to.be.false
    view.inputEl.dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowDown", bubbles: true}))
    expect(view.shadow_el.querySelector("[popover]")!.matches(":popover-open")).to.be.false
    view.remove()
    container.remove()
  })

  it("shows local completions after construction", () => {
    const model = StringEditor.create({completions: ["Boston", "Berlin"]})
    const container = div()
    document.body.append(container)
    const view = new StringEditorView({column: {model, parent: null}, container})
    const options = view.shadow_el.querySelectorAll("[popover] > div")
    expect([...options].map((option) => option.textContent)).to.be.equal(["Boston", "Berlin"])
    view.shadow_el.querySelector("button")!.click()
    expect(view.shadow_el.querySelector("[popover]")!.matches(":popover-open")).to.be.true
    view.inputEl.dispatchEvent(new KeyboardEvent("keydown", {key: "Escape", bubbles: true}))
    expect(view.shadow_el.querySelector("[popover]")!.matches(":popover-open")).to.be.false
    view.shadow_el.querySelector("button")!.click()
    view.hide()
    expect(view.shadow_el.querySelector("[popover]")!.matches(":popover-open")).to.be.false
    view.show()
    expect(view.shadow_el.querySelector("[popover]")!.matches(":popover-open")).to.be.true
    view.inputEl.dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowDown", bubbles: true}))
    view.inputEl.dispatchEvent(new KeyboardEvent("keydown", {key: "Enter", bubbles: true}))
    expect(view.inputEl.value).to.be.equal("Boston")
    expect(view.shadow_el.querySelector("[popover]")!.matches(":popover-open")).to.be.false
    view.remove()
    container.remove()
  })

  it("updates completions from an endpoint", async () => {
    const original_fetch = globalThis.fetch
    try {
      const terms: string[] = []
      globalThis.fetch = async (input) => {
        const term = new URL(input.toString()).searchParams.get("term")!
        terms.push(term)
        const completions = (() => {
          switch (term) {
            case "": return ["Seattle", "Boston"]
            case "s": return ["Seattle"]
            case "a": return ["Amsterdam", "Austin"]
            default: return []
          }
        })()
        return Response.json(completions)
      }
      const model = StringEditor.create({completions_url: "/complete"})
      const container = div()
      document.body.append(container)
      const view = new StringEditorView({column: {model, parent: null}, container})
      await new Promise((resolve) => setTimeout(resolve, 50))
      const initial = view.shadow_el.querySelectorAll("[popover] > div")
      expect([...initial].map((option) => option.textContent)).to.be.equal(["Seattle", "Boston"])
      view.shadow_el.querySelector("button")!.click()
      expect(view.shadow_el.querySelector("[popover]")!.matches(":popover-open")).to.be.true
      view.inputEl.value = "s"
      view.inputEl.dispatchEvent(new Event("input"))
      await new Promise((resolve) => setTimeout(resolve, 50))
      let options = view.shadow_el.querySelectorAll("[popover] > div")
      expect([...options].map((option) => option.textContent)).to.be.equal(["Seattle"])
      view.inputEl.value = "a"
      view.inputEl.dispatchEvent(new Event("input"))
      await new Promise((resolve) => setTimeout(resolve, 50))
      options = view.shadow_el.querySelectorAll("[popover] > div")
      expect([...options].map((option) => option.textContent)).to.be.equal(["Amsterdam", "Austin"])
      expect(terms).to.be.equal(["", "s", "a"])
      expect(view.shadow_el.querySelector("[popover]")!.matches(":popover-open")).to.be.true
      options[0].dispatchEvent(new MouseEvent("click", {bubbles: true}))
      expect(view.inputEl.value).to.be.equal("Amsterdam")
      expect(view.shadow_el.querySelector("[popover]")!.matches(":popover-open")).to.be.false
      view.remove()
      container.remove()
    } finally {
      globalThis.fetch = original_fetch
    }
  })
})
