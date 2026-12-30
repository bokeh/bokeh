import {display, fig} from "#framework/layouts"
import {press} from "#framework/interactive"
import {expect} from "#framework/assertions"

import * as all from "@bokehjs/models/tools"
import {Toolbar} from "@bokehjs/models"

const {max} = Math

describe("Tools", () => {
  const tools = [
    all.BoxEditTool.create(),
    all.BoxSelectTool.create(),
    all.BoxZoomTool.create(),
    all.CopyTool.create(),
    all.CrosshairTool.create(),
    all.CustomAction.create(),
    all.FreehandDrawTool.create(),
    all.HelpTool.create(),
    all.HoverTool.create(),
    all.LassoSelectTool.create(),
    all.LineEditTool.create(),
    all.LoupeTool.create(),
    all.PanTool.create(),
    all.PointDrawTool.create(),
    all.PolyDrawTool.create(),
    all.PolyEditTool.create(),
    all.PolySelectTool.create(),
    all.RangeTool.create(),
    all.RedoTool.create(),
    all.ResetTool.create(),
    all.SaveTool.create(),
    all.TapTool.create(),
    all.UndoTool.create(),
    all.WheelPanTool.create(),
    all.WheelZoomTool.create(),
    all.ZoomInTool.create(),
    all.ZoomOutTool.create(),
  ]

  for (const tool of tools) {
    const items = tool.menu
    if (items == null) {
      continue
    }

    it(`should support ${tool.type}'s setup menu`, async () => {
      const tool_button = tool.tool_button()
      const toolbar = Toolbar.create({buttons: [tool_button], tools: [tool]})
      // Allow one standard 30px button for each menu item and one for the tool.
      const width = max(300, 30*(items.length + 1))
      const p = fig([width, 100], {toolbar_location: "right", toolbar})
      p.scatter([1, 2, 3], [1, 2, 3])
      const {view} = await display(p)
      const tool_button_view = view.owner.get_one(tool_button)
      await press(tool_button_view.el)
      const {menu} = tool_button_view
      expect(menu.is_open).to.be.true
      expect(menu.el.isConnected).to.be.true
    })
  }
})
