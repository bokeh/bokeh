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
})
