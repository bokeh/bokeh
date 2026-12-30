import {expect, expect_instanceof, expect_not_null} from "#framework/assertions"
import {display} from "#framework/layouts"

import {HelpTool, HelpToolView} from "@bokehjs/models/tools/actions/help_tool"
import {KeyboardShortcutsView} from "@bokehjs/models/ui/keyboard_shortcuts"
import {TabsView} from "@bokehjs/models/layouts/tabs"
import {DialogView} from "@bokehjs/models/ui/dialog"
import * as dialogs from "@bokehjs/styles/dialogs.css"
import {KeyBinding} from "@bokehjs/models/ui/key_binding"
import {Range1d} from "@bokehjs/models/ranges/range1d"
import {XYPlot} from "@bokehjs/models/plots/xy_plot"
import type {View} from "@bokehjs/core/view"

function* descendants(view: View): Iterable<View> {
  for (const child of view.children_views()) {
    yield child
    yield* descendants(child)
  }
}

describe("HelpTool", () => {
  describe("View", () => {
    it("should open a dialog listing key bindings", async () => {
      const help_tool = HelpTool.create()
      const plot = XYPlot.create({
        x_range: Range1d.create({start: 0, end: 10}),
        y_range: Range1d.create({start: 0, end: 10}),
        key_bindings: [KeyBinding.create({keys: "Ctrl+b", description: "Do something", action: () => {}})],
      })
      plot.add_tools(help_tool)
      const {view} = await display(plot)

      const help_tool_view = view.owner.get_one(help_tool)
      expect_instanceof(help_tool_view, HelpToolView)

      help_tool_view.doit()
      await view.ready
      expect(help_tool.active).to.be.true

      // tabs are materialized lazily, so switch to the "Keyboard Shortcuts" tab
      const tabs_view = [...descendants(help_tool_view)].find((v) => v instanceof TabsView)
      expect_instanceof(tabs_view, TabsView)
      tabs_view.model.active = tabs_view.model.tabs.findIndex((tab) => tab.title == "Keyboard Shortcuts")
      await view.ready

      const shortcuts_view = [...descendants(help_tool_view)].find((v) => v instanceof KeyboardShortcutsView)
      expect_instanceof(shortcuts_view, KeyboardShortcutsView)
      const table_el = shortcuts_view.shadow_el.querySelector("table")
      expect_not_null(table_el)
      expect(table_el.textContent.includes("Do something")).to.be.true

      help_tool_view.doit()
      await view.ready
      expect(help_tool.active).to.be.false
    })
    it("should scroll the list of key bindings instead of the whole dialog", async () => {
      const help_tool = HelpTool.create()
      const key_bindings = []
      for (let i = 0; i < 100; i++) {
        key_bindings.push(KeyBinding.create({keys: "Ctrl+b", description: `Binding ${i}`, action: () => {}}))
      }
      const plot = XYPlot.create({
        x_range: Range1d.create({start: 0, end: 10}),
        y_range: Range1d.create({start: 0, end: 10}),
        key_bindings,
      })
      plot.add_tools(help_tool)
      const {view} = await display(plot)

      const help_tool_view = view.owner.get_one(help_tool)
      expect_instanceof(help_tool_view, HelpToolView)
      help_tool_view.doit()
      await view.ready

      const tabs_view = [...descendants(help_tool_view)].find((v) => v instanceof TabsView)
      expect_instanceof(tabs_view, TabsView)
      tabs_view.model.active = tabs_view.model.tabs.findIndex((tab) => tab.title == "Keyboard Shortcuts")
      await view.ready

      const dialog_view = [...descendants(help_tool_view)].find((v) => v instanceof DialogView)
      expect_instanceof(dialog_view, DialogView)
      const content_el = dialog_view.shadow_el.querySelector(`.${dialogs.content}`)
      expect_not_null(content_el)

      const shortcuts_view = [...descendants(help_tool_view)].find((v) => v instanceof KeyboardShortcutsView)
      expect_instanceof(shortcuts_view, KeyboardShortcutsView)

      // the dialog's content doesn't scroll, but the list of key bindings does
      expect(content_el.scrollHeight).to.be.equal(content_el.clientHeight)
      expect(shortcuts_view.el.scrollHeight).to.be.above(shortcuts_view.el.clientHeight)
      // the list of key bindings fills the whole tab
      expect(shortcuts_view.el.offsetWidth).to.be.equal(tabs_view.el.clientWidth)
    })
  })
})
