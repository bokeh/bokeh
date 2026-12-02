import {expect} from "#framework/assertions"
import {display} from "#framework/layouts"

import {Select} from "@bokehjs/models/widgets/select"

describe("Select", () => {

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
