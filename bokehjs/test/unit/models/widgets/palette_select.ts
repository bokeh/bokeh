import {expect, expect_not_null} from "#framework/assertions"
import {display} from "#framework/layouts"

import {PaletteSelect} from "@bokehjs/models/widgets/palette_select"

describe("PaletteSelect", () => {
  const items: [string, string[]][] = [["a", ["red", "green"]], ["b", ["blue", "yellow"]]]

  it("should close its pane and not allow selection when disabled", async () => {
    const obj = PaletteSelect.create({value: "a", items})
    const {view} = await display(obj, null)

    view.toggle()
    await view.ready
    expect(view.is_open).to.be.true

    const item_els = view.shadow_el.querySelectorAll<HTMLElement>(".bk-item")
    expect(item_els.length).to.be.equal(2)
    const item_el = item_els[1]
    expect_not_null(item_el)

    obj.disabled = true
    await view.ready
    expect(view.is_open).to.be.false

    item_el.dispatchEvent(new PointerEvent("pointerup", {bubbles: true}))
    await view.ready
    expect(obj.value).to.be.equal("a")

    view.toggle()
    await view.ready
    expect(view.is_open).to.be.false
  })

  it("should expose itself as a combobox controlling a listbox of palettes", async () => {
    const obj = PaletteSelect.create({value: "a", items, title: "Palette", description: "Some description"})
    const {view} = await display(obj, null)

    const input_el = view.input_el
    expect(input_el.getAttribute("role")).to.be.equal("combobox")
    expect(input_el.getAttribute("aria-expanded")).to.be.equal("false")
    const label_el = view.shadow_el.getElementById(input_el.getAttribute("aria-labelledby") ?? "")
    expect_not_null(label_el)
    expect(label_el.tagName).to.be.equal("LABEL")
    expect(view.shadow_el.getElementById(input_el.getAttribute("aria-describedby") ?? "")?.textContent).to.be.equal("Some description")

    const pane_el = view.shadow_el.getElementById(input_el.getAttribute("aria-controls") ?? "")
    expect_not_null(pane_el)
    expect(pane_el.getAttribute("role")).to.be.equal("listbox")
    const option_els = [...pane_el.querySelectorAll("[role=option]")]
    expect(option_els.map((el) => el.getAttribute("aria-selected"))).to.be.equal(["true", "false"])

    view.toggle()
    await view.ready
    expect(input_el.getAttribute("aria-expanded")).to.be.equal("true")

    obj.disabled = true
    await view.ready
    expect(input_el.getAttribute("aria-disabled")).to.be.equal("true")
  })
})
