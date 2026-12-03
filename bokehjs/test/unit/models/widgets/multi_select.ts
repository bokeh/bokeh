import {expect, expect_not_null} from "#framework/assertions"
import {display} from "#framework/layouts"

import {MultiSelect} from "@bokehjs/models/widgets/multi_select"

describe("MultiSelect", () => {

  it("view should reflect the initial options", async () => {
    const s = MultiSelect.create({
      value: ["foo", "quux"],
      options: [["foo", "Foo"], ["bar", "BAR"],  ["baz", "bAz"], ["quux", "quux"]],
    })
    const {view: sv} = await display(s, null)

    const option0 = sv.shadow_el.querySelectorAll<HTMLOptionElement>('option[value="foo"]')
    expect(option0.length).to.be.equal(1)
    expect(option0[0].selected).to.be.true

    const option1 = sv.shadow_el.querySelectorAll<HTMLOptionElement>('option[value="bar"]')
    expect(option1.length).to.be.equal(1)
    expect(option1[0].selected).to.be.false

    const option2 = sv.shadow_el.querySelectorAll<HTMLOptionElement>('option[value="baz"]')
    expect(option2.length).to.be.equal(1)
    expect(option2[0].selected).to.be.false

    const option3 = sv.shadow_el.querySelectorAll<HTMLOptionElement>('option[value="quux"]')
    expect(option3.length).to.be.equal(1)
    expect(option3[0].selected).to.be.true
  })

  it("should update value when the user changes selection", async () => {
    const s = MultiSelect.create({
      value: ["foo"],
      options: [["foo", "Foo"], ["bar", "BAR"], ["baz", "bAz"]],
    })
    const {view: sv} = await display(s, null)

    const select_el = sv.shadow_el.querySelector("select")!
    for (const option of select_el.options) {
      option.selected = option.value != "foo"
    }
    select_el.dispatchEvent(new Event("change"))
    expect(s.value).to.be.equal(["bar", "baz"])
  })

  it("should reflect value when a callback reverts the user's selection", async () => {
    const obj = MultiSelect.create({value: ["a", "b"], options: ["a", "b", "c"]})
    obj.connect(obj.properties.value.change, () => {
      if (obj.value.length > 2) {
        obj.value = obj.value.slice(0, 2) // e.g. a limit on the number of selected values
      }
    })
    const {view} = await display(obj, null)

    const select_el = view.shadow_el.querySelector("select")
    expect_not_null(select_el)
    const selected = () => [...select_el.options].filter((option) => option.selected).map((option) => option.value)
    expect(selected()).to.be.equal(["a", "b"])

    select_el.options[2].selected = true
    select_el.dispatchEvent(new Event("change"))
    await view.ready
    expect(obj.value).to.be.equal(["a", "b"])
    expect(selected()).to.be.equal(["a", "b"])
  })
})
