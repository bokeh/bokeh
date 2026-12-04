import {expect, expect_not_null} from "#framework/assertions"
import {display} from "#framework/layouts"

import {Column} from "@bokehjs/models/layouts/column"
import {Checkbox, CheckboxGroup, RadioGroup, Switch} from "@bokehjs/models/widgets"

describe("Toggle input backgrounds", () => {
  it("keeps the label area transparent with a themed surface", async () => {
    const checkbox = Checkbox.create({label: "Include weekends"})
    const checkbox_group = CheckboxGroup.create({labels: ["North", "South"]})
    const radio_group = RadioGroup.create({labels: ["Daily", "Weekly"]})
    const toggle = Switch.create({label: "Show grid", active: true})
    const children = [checkbox, checkbox_group, radio_group, toggle]
    const {view} = await display(Column.create({children}), null)
    view.el.style.setProperty("--bokeh-color-scheme", "dark")
    view.el.style.setProperty("--bk-theme-surface", "#29232c")

    const transparent = "rgba(0, 0, 0, 0)"
    for (const child of children) {
      const child_view = view.owner.get_one(child)
      expect(getComputedStyle(child_view.el).backgroundColor).to.be.equal(transparent)
    }
    for (const group of [checkbox_group, radio_group]) {
      const container = view.owner.get_one(group).shadow_el.querySelector(".bk-input-group")
      expect_not_null(container)
      expect(getComputedStyle(container).backgroundColor).to.be.equal(transparent)
    }
    const bar = view.owner.get_one(toggle).shadow_el.querySelector(".bk-bar")
    expect_not_null(bar)
    expect(getComputedStyle(bar).backgroundColor).to.be.equal("rgb(41, 35, 44)")
  })
})
