import {expect} from "#framework/assertions"
import {display, fig} from "#framework/layouts"

import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import {BoxEditTool} from "@bokehjs/models/tools/edit/box_edit_tool"
import {FreehandDrawTool} from "@bokehjs/models/tools/edit/freehand_draw_tool"
import {PointDrawTool} from "@bokehjs/models/tools/edit/point_draw_tool"
import {PolyDrawTool} from "@bokehjs/models/tools/edit/poly_draw_tool"
import type {Tool} from "@bokehjs/models/tools/tool"
import type {Figure} from "@bokehjs/api/figure"
import type {GlyphRenderer} from "@bokehjs/models/renderers/glyph_renderer"
import {gridplot} from "@bokehjs/api/gridplot"

import {make_key_event, make_move_event, make_pan_event, make_tap_event} from "./_util"

describe("EditTool", () => {

  describe("shared between plots (issue #11275)", () => {

    async function make_grid(data: {[key: string]: unknown[]}, glyph: (p: Figure, source: ColumnDataSource) => GlyphRenderer,
        make_tool: (renderers: any[]) => Tool) {
      const source = ColumnDataSource.create({data})
      const plots = [0, 1].map(() => fig([200, 200], {x_range: [0, 10], y_range: [0, 10]}))
      const tool = make_tool(plots.map((p) => glyph(p, source)))
      for (const p of plots) {
        p.add_tools(tool)
      }
      const {view} = await display(gridplot([plots], {merge_tools: true}))
      tool.active = true
      const tool_views = plots.map((p) => view.owner.get_one(p).tool_views.get(tool) as any)
      return {source, tool_views}
    }

    const multi_line = (p: Figure, source: ColumnDataSource) => p.multi_line({field: "xs"}, {field: "ys"}, {source})

    for (const i of [0, 1]) {
      it(`should allow PolyDrawTool to draw in plot #${i}`, async () => {
        const {source, tool_views} = await make_grid({xs: [], ys: []}, multi_line, (renderers) => PolyDrawTool.create({renderers}))
        tool_views[i]._press(make_tap_event(100, 100))
        tool_views[i]._move(make_move_event(120, 120))
        expect(source.get_array<number[]>("xs").map((xs) => xs.length)).to.be.equal([2])
        tool_views[i]._keyup(make_key_event("Escape"))
        expect(source.get_array<number[]>("xs").map((xs) => xs.length)).to.be.equal([1])
      })

      it(`should allow FreehandDrawTool to draw in plot #${i}`, async () => {
        const {source, tool_views} = await make_grid({xs: [], ys: []}, multi_line, (renderers) => FreehandDrawTool.create({renderers}))
        tool_views[i]._pan_start(make_pan_event(100, 100))
        tool_views[i]._pan(make_pan_event(120, 120))
        expect(source.get_array<number[]>("xs").map((xs) => xs.length)).to.be.equal([2])
      })

      it(`should allow PointDrawTool to draw in plot #${i}`, async () => {
        const {source, tool_views} = await make_grid({x: [], y: []},
          (p, source) => p.scatter({field: "x"}, {field: "y"}, {source}), (renderers) => PointDrawTool.create({renderers}))
        tool_views[i]._tap(make_tap_event(100, 100))
        expect(source.get_array("x").length).to.be.equal(1)
      })

      it(`should allow BoxEditTool to draw in plot #${i}`, async () => {
        const {source, tool_views} = await make_grid({x: [], y: [], w: [], h: []},
          (p, source) => p.rect({field: "x"}, {field: "y"}, {field: "w"}, {field: "h"}, {source}), (renderers) => BoxEditTool.create({renderers}))
        tool_views[i]._press(make_tap_event(100, 100))
        tool_views[i]._move(make_move_event(120, 120))
        expect(source.get_array("x").length).to.be.equal(1)
      })
    }
  })
})
