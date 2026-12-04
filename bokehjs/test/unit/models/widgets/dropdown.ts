import {expect, expect_instanceof, expect_not_null} from "#framework/assertions"
import {display} from "#framework/layouts"

import {Dropdown} from "@bokehjs/models/widgets"
import {MenuView} from "@bokehjs/models/ui/menus/menu"
import {build_view} from "@bokehjs/core/build_views"

describe("DropdownView", () => {
  it("uses the themed button foreground for the split dropdown caret", async () => {
    const dropdown = Dropdown.create({label: "Export", menu: ["CSV", "JSON"], button_type: "primary", split: true})
    const {view} = await display(dropdown, null)
    view.el.style.setProperty("--bk-theme-accent-text", "#301a2c")

    const caret = view.shadow_el.querySelector(".bk-caret")
    expect_not_null(caret)
    const toggle = caret.closest("button")
    expect_not_null(toggle)
    expect(getComputedStyle(view.el).backgroundColor).to.be.equal("rgba(0, 0, 0, 0)")
    expect(getComputedStyle(toggle).color).to.be.equal("rgb(48, 26, 44)")
    expect(getComputedStyle(caret).backgroundColor).to.be.equal("rgb(48, 26, 44)")
  })

  it("should remove the previous menu view when 'menu' changes", async () => {
    const dropdown = Dropdown.create({label: "Dropdown", menu: ["A", "B"]})
    const {view} = await display(dropdown, [200, 100])

    const menu_view = view.children_views().find((child) => child instanceof MenuView)
    expect_instanceof(menu_view, MenuView)

    dropdown.menu = ["C", "D"]
    await view.ready

    expect(menu_view.is_destroyed).to.be.true
  })

  it("should remove its menu view when removed", async () => {
    const dropdown = Dropdown.create({label: "Dropdown", menu: ["A", "B"]})
    const view = await build_view(dropdown)

    const menu_view = view.children_views().find((child) => child instanceof MenuView)
    expect_instanceof(menu_view, MenuView)

    view.remove()
    expect(menu_view.is_destroyed).to.be.true
  })
})
