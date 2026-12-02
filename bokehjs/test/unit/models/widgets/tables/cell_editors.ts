import {expect} from "#framework/assertions"

import {div} from "@bokehjs/core/dom"
import {StringEditor, StringEditorView} from "@bokehjs/models/widgets/tables/cell_editors"

describe("StringEditor", () => {
  it("shows local completions after construction", () => {
    const model = StringEditor.create({completions: ["Boston", "Berlin"]})
    const view = new StringEditorView({column: {model, parent: null}, container: div()})
    const options = view.shadow_el.querySelectorAll<HTMLOptionElement>("datalist option")
    expect([...options].map((option) => option.value)).to.be.equal(["Boston", "Berlin"])
    view.remove()
  })

  it("updates completions from an endpoint", async () => {
    const original_fetch = globalThis.fetch
    try {
      globalThis.fetch = async () => Response.json(["Seattle"])
      const model = StringEditor.create({completions_url: "/complete"})
      const view = new StringEditorView({column: {model, parent: null}, container: div()})
      view.inputEl.value = "se"
      view.inputEl.dispatchEvent(new Event("input"))
      await new Promise((resolve) => setTimeout(resolve, 50))
      const options = view.shadow_el.querySelectorAll<HTMLOptionElement>("datalist option")
      expect([...options].map((option) => option.value)).to.be.equal(["Seattle"])
      view.remove()
    } finally {
      globalThis.fetch = original_fetch
    }
  })
})
