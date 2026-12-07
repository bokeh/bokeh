import {expect} from "#framework/assertions"
import {display} from "#framework/layouts"

import {Select} from "@bokehjs/models/widgets/select"

describe("Select", () => {

  it("uses the themed foreground for both the label and the caret", async () => {
    const s = Select.create({title: "Sites", value: "North", options: ["North", "South"]})
    const {view} = await display(s, null)
    view.el.style.colorScheme = "dark"
    view.el.style.setProperty("--bk-theme-text", "#e4b7dc")

    const select = view.shadow_el.querySelector("select")!
    const label = view.shadow_el.querySelector("label")!
    const caret_container = view.shadow_el.querySelector(".bk-inner")!
    expect(getComputedStyle(select).color).to.be.equal("rgb(228, 183, 220)")
    expect(getComputedStyle(label).color).to.be.equal("rgb(228, 183, 220)")
    expect(getComputedStyle(caret_container, "::after").backgroundColor).to.be.equal("rgb(228, 183, 220)")
  })

  it("should update value when the user changes selection", async () => {
    const s = Select.create({
      value: "foo",
      options: [["foo", "Foo"], ["bar", "BAR"], ["baz", "bAz"]],
    })
    const {view: sv} = await display(s, null)

    const select_el = sv.shadow_el.querySelector("select")!
    select_el.value = "bAz" // options are identified by their labels
    select_el.dispatchEvent(new Event("change"))
    expect(s.value).to.be.equal("baz")
  })

  it("should support non-string values when the user changes selection", async () => {
    const s = Select.create({
      value: 1,
      options: [[1, "One"], [2, "Two"]],
    })
    const {view: sv} = await display(s, null)

    const select_el = sv.shadow_el.querySelector("select")!
    select_el.selectedIndex = 1
    select_el.dispatchEvent(new Event("change"))
    expect(s.value).to.be.equal(2)
  })

  it("should not select any option when value isn't one of options", async () => {
    const s = Select.create({value: "4", options: ["1", "2", "3"]})
    const {view: sv} = await display(s, null)

    const select_el = sv.shadow_el.querySelector("select")!
    expect(select_el.selectedIndex).to.be.equal(-1)

    s.value = "3"
    await sv.ready
    expect(select_el.selectedIndex).to.be.equal(2)

    s.options = ["1", "2"]
    await sv.ready
    expect(s.value).to.be.equal("3")
    expect(select_el.selectedIndex).to.be.equal(-1)

    s.value = "2"
    await sv.ready
    expect(select_el.selectedIndex).to.be.equal(1)
  })

  it("should not select any option when value isn't one of options and an option's label is empty", async () => {
    const s = Select.create({value: "x", options: [["a", ""], ["b", " "], ["c", "C"]]})
    const {view: sv} = await display(s, null)

    const select_el = sv.shadow_el.querySelector("select")!
    expect(select_el.selectedIndex).to.be.equal(-1)
  })
})
