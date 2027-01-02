import {expect, expect_not_null} from "#framework/assertions"
import {display, fig} from "#framework/layouts"

import {Column} from "@bokehjs/models/layouts/column"
import {Row} from "@bokehjs/models/layouts/row"
import {GroupBox} from "@bokehjs/models/layouts/group_box"
import {GridPlot} from "@bokehjs/models/plots/grid_plot"
import {Button, ButtonView} from "@bokehjs/models/widgets/button"
import {Dropdown} from "@bokehjs/models/widgets/dropdown"

describe("LayoutDOMView", () => {
  describe("should support is_disabled", () => {
    it("which follows own disabled property and all ancestors", async () => {
      const button = Button.create({label: "Button"})
      const row = Row.create({children: [button]})
      const group_box = GroupBox.create({child: Column.create({children: [row]}), checkable: true})
      const {view} = await display(group_box, [300, 200])

      const row_view = view.owner.get_one(row)
      const button_view = view.owner.get_one(button)
      expect(button_view.is_disabled.value).to.be.false
      expect(button_view.button_el.disabled).to.be.false

      group_box.disabled = true
      expect(row_view.is_disabled.value).to.be.true
      expect(button_view.is_disabled.value).to.be.true
      expect(button_view.button_el.disabled).to.be.true

      // own disabled state doesn't override ancestors' state
      row.disabled = false
      expect(button_view.is_disabled.value).to.be.true

      group_box.disabled = false
      expect(button_view.is_disabled.value).to.be.false
      expect(button_view.button_el.disabled).to.be.false

      button.disabled = true
      expect(button_view.is_disabled.value).to.be.true
      expect(row_view.is_disabled.value).to.be.false
    })

    it("which is initially true when an ancestor is disabled", async () => {
      const button = Button.create({label: "Button"})
      const column = Column.create({children: [Row.create({children: [button]})], disabled: true})
      const {view} = await display(column, [300, 200])

      const button_view = view.owner.get_one(button)
      expect(button_view.is_disabled.value).to.be.true
      expect(button_view.button_el.disabled).to.be.true
    })

    it("which disables split Dropdown's toggle", async () => {
      const dropdown = Dropdown.create({label: "Dropdown", split: true, menu: ["a", "b"]})
      const column = Column.create({children: [dropdown]})
      const {view} = await display(column, [300, 200])

      const dropdown_view = view.owner.get_one(dropdown)
      const toggle_el = dropdown_view.shadow_el.querySelector<HTMLButtonElement>(".bk-dropdown-toggle")
      expect_not_null(toggle_el)
      expect(toggle_el.disabled).to.be.false

      column.disabled = true
      expect(toggle_el.disabled).to.be.true
    })

    it("which disables nested GroupBox's checkbox", async () => {
      const inner = GroupBox.create({child: Button.create({label: "Button"}), checkable: true})
      const outer = GroupBox.create({child: inner, checkable: true})
      const {view} = await display(outer, [300, 200])

      const inner_view = view.owner.get_one(inner)
      expect(inner_view.checkbox_el.disabled).to.be.false
      expect(view.checkbox_el.disabled).to.be.false

      outer.disabled = true
      expect(inner_view.checkbox_el.disabled).to.be.true
      expect(view.checkbox_el.disabled).to.be.false // re-enabling is still possible

      // a group box disabled by itself can be re-enabled
      outer.disabled = false
      inner.disabled = true
      expect(inner_view.checkbox_el.disabled).to.be.false
    })

    it("which isn't queried before views are rendered", async () => {
      class CustomButtonView extends ButtonView {
        declare model: CustomButton
        queried_unrendered: boolean = false

        protected override *disabled_controls(): Iterable<HTMLButtonElement | undefined> {
          if (!this.is_rendered) {
            this.queried_unrendered = true
          }
          yield* super.disabled_controls()
        }

        get is_rendered(): boolean {
          // `button_el` isn't defined before the first render
          return (this as {button_el?: HTMLButtonElement}).button_el != null
        }
      }
      class CustomButton extends Button {
        declare __view_type__: CustomButtonView
        static {
          this.prototype.default_view = CustomButtonView
        }
      }

      const button = CustomButton.create({label: "Button"})
      const {view} = await display(Column.create({children: [button]}), [300, 200])
      const button_view = view.owner.get_one(button)
      expect(button_view.queried_unrendered).to.be.false
      expect(button_view.button_el.disabled).to.be.false
    })
  })

  it("should recompute layout when a managed child plot resizes independently (issue #14214)", async () => {
    const plot1 = fig([200, 200])
    const plot2 = fig([200, 200])
    const plot3 = fig([200, 200])
    const plot4 = fig([200, 200])
    const grid = GridPlot.create({
      children: [
        [plot1, 0, 0],
        [plot2, 0, 1],
        [plot3, 1, 0],
        [plot4, 1, 1],
      ],
    })
    const {view} = await display(grid, [500, 500])

    const plot1_view = view.owner.get_one(plot1)
    expect(plot1_view.bbox.width).to.be.equal(200)
    expect(plot1_view.canvas_view.bbox.width).to.be.equal(200)

    // Simulate top-layer fullscreen sizing on a single subplot while the parent GridPlot keeps its size
    plot1_view.el.style.setProperty("position", "fixed", "important")
    plot1_view.el.style.setProperty("inset", "0px", "important")
    plot1_view.el.style.setProperty("width", "450px", "important")
    plot1_view.el.style.setProperty("height", "400px", "important")
    await plot1_view.resized

    expect(plot1_view.bbox.width).to.be.equal(450)
    expect(plot1_view.canvas_view.bbox.width).to.be.equal(450)
    expect(plot1_view.canvas_view.bbox.height).to.be.equal(400)

    plot1_view.el.style.removeProperty("position")
    plot1_view.el.style.removeProperty("inset")
    plot1_view.el.style.removeProperty("width")
    plot1_view.el.style.removeProperty("height")
    await plot1_view.resized

    expect(plot1_view.bbox.width).to.be.equal(200)
    expect(plot1_view.canvas_view.bbox.width).to.be.equal(200)
    expect(plot1_view.canvas_view.bbox.height).to.be.equal(200)
  })
})
