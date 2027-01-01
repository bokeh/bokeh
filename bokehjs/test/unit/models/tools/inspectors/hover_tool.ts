import {expect, expect_not_null} from "#framework/assertions"
import {display, fig} from "#framework/layouts"
import {actions, xy} from "#framework/interactive"

import type {ScatterView} from "@bokehjs/models/glyphs/scatter"
import {Scatter} from "@bokehjs/models/glyphs/scatter"
import {XYPlot} from "@bokehjs/models/plots/xy_plot"
import {Line} from "@bokehjs/models/glyphs/line"
import {Bezier} from "@bokehjs/models/glyphs/bezier"
import {Range1d} from "@bokehjs/models/ranges/range1d"
import {GlyphRenderer} from "@bokehjs/models/renderers/glyph_renderer"
import type {GlyphRendererView} from "@bokehjs/models/renderers/glyph_renderer"
import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import type {HoverToolView, TooltipVars} from "@bokehjs/models/tools/inspectors/hover_tool"
import {HoverTool} from "@bokehjs/models/tools/inspectors/hover_tool"
import {ValidationError} from "@bokehjs/core/properties"
import {CustomJS} from "@bokehjs/models/callbacks/customjs"
import {isNumber} from "@bokehjs/core/util/types"
import type {VNode} from "@bokehjs/core/vdom"
import {assert} from "@bokehjs/core/util/assert"
import {Float64NDArray} from "@bokehjs/core/util/ndarray"
import {CustomJSHover} from "@bokehjs/models/tools/inspectors/customjs_hover"
import {Template} from "@bokehjs/models/dom/template"
import {ValueRef} from "@bokehjs/models/dom/value_ref"

import {render} from "preact"

function outer_html(el: Element | VNode): string {
  if (el instanceof Element) {
    return el.outerHTML
  } else {
    const parent = document.createElement("div")
    render(el, parent)
    return parent.innerHTML
  }
}

function outer_dom(el: Element | VNode): Element {
  if (el instanceof Element) {
    return el
  } else {
    const parent = document.createElement("div")
    render(el, parent)
    assert(parent.childElementCount == 1)
    return parent.children[0]
  }
}

async function make_testcase(): Promise<{hover_view: HoverToolView, data_source: ColumnDataSource, glyph_view: ScatterView}> {
  const data = {x: [0, 0.5, 1], y: [0, 0.5, 1]}
  const data_source = ColumnDataSource.create({data})

  const glyph = Scatter.create({x: {field: "x"}, y: {field: "y"}})
  const glyph_renderer = GlyphRenderer.create({glyph, data_source})

  const plot = XYPlot.create({
    x_range: Range1d.create({start: -1, end: 1}),
    y_range: Range1d.create({start: -1, end: 1}),
    renderers: [glyph_renderer],
  })

  const hover_tool = HoverTool.create({active: true, renderers: [glyph_renderer]})
  plot.add_tools(hover_tool)

  const {view: plot_view} = await display(plot)

  const hover_view = plot_view.owner.get_one(hover_tool)
  const glyph_view = plot_view.owner.get_one(glyph_renderer.glyph)

  return {hover_view, data_source, glyph_view}
}

describe("HoverTool", () => {

  describe("View", () => {

    it("shows a tooltip on a curved Bezier", async () => {
      const data = {
        x0: [1], y0: [3], cx0: [2], cy0: [8], cx1: [8], cy1: [2], x1: [9], y1: [7],
      }
      const data_source = ColumnDataSource.create({data})
      const glyph = Bezier.create({line_width: 1})
      const renderer = GlyphRenderer.create({glyph, data_source})
      const hover = HoverTool.create({renderers: [renderer], active: true, tooltips: [["glyph", "Bezier"]]})
      const plot = XYPlot.create({
        x_range: Range1d.create({start: 0, end: 10}),
        y_range: Range1d.create({start: 0, end: 10}),
        width: 345, height: 245, renderers: [renderer],
      })
      plot.add_tools(hover)
      const {view} = await display(plot)
      const hv = view.owner.get_one(hover)
      await actions(view).hover(xy(5, 5))
      expect(renderer.get_selection_manager().inspectors.get(renderer)?.indices).to.be.equal([0])
      expect(hv._current_entries.length).to.be.equal(1)
    })

    it("clears tooltip when a finger moves onto a marker and then lifts", async () => {
      const data_source = ColumnDataSource.create({data: {x: [5], y: [5]}})
      const glyph = Scatter.create({x: {field: "x"}, y: {field: "y"}, size: 20})
      const renderer = GlyphRenderer.create({glyph, data_source})
      const hover = HoverTool.create({renderers: [renderer], active: true, tooltips: [["x", "@x"]]})
      const plot = XYPlot.create({
        x_range: Range1d.create({start: 0, end: 10}),
        y_range: Range1d.create({start: 0, end: 10}),
        width: 300,
        height: 300,
        toolbar_location: null,
        min_border: 0,
        renderers: [renderer],
      })
      plot.add_tools(hover)

      const {view} = await display(plot)
      const hv = view.owner.get_one(hover)
      const tooltip = hv.ttmodels.get(renderer)
      expect_not_null(tooltip)

      const {events_el} = view.canvas_view
      const {left, top, width, height} = events_el.getBoundingClientRect()
      const sx0 = left + width*0.1
      const sy0 = top + height*0.9
      const sx1 = left + width*0.5
      const sy1 = top + height*0.5
      const touch = (type: string, clientX: number, clientY: number, buttons: number) => {
        return new PointerEvent(type, {
          bubbles: true,
          composed: true,
          cancelable: true,
          isPrimary: true,
          pointerType: "touch",
          pointerId: 1,
          buttons,
          clientX,
          clientY,
        })
      }

      events_el.dispatchEvent(touch("pointerover", sx0, sy0, 1))
      events_el.dispatchEvent(touch("pointerdown", sx0, sy0, 1))
      events_el.dispatchEvent(touch("pointermove", sx1, sy1, 1))

      expect(renderer.get_selection_manager().inspectors.get(renderer)?.indices).to.be.equal([0])
      expect(hv._current_entries.length).to.be.equal(1)
      expect(tooltip.position).to.not.be.null

      events_el.dispatchEvent(touch("pointerup", sx1, sy1, 0))
      events_el.dispatchEvent(touch("pointerout", sx1, sy1, 0))

      expect(renderer.get_selection_manager().inspectors.get(renderer)?.indices).to.be.equal([])
      expect(hv._current_entries.length).to.be.equal(0)
      expect(tooltip.position).to.be.null
    })

    it("can dilate a line while keeping circle marker hits tight", async () => {
      const source = ColumnDataSource.create({data: {x: [-0.5, 0.5], y: [0, 0]}})
      const glyph = Line.create({x: {field: "x"}, y: {field: "y"}, line_width: 1})
      const renderer = GlyphRenderer.create({glyph, data_source: source})
      const marker = Scatter.create({size: 4})
      const marker_source = ColumnDataSource.create({data: {x: [0], y: [0]}})
      const marker_renderer = GlyphRenderer.create({glyph: marker, data_source: marker_source})
      const hover = HoverTool.create({renderers: [renderer, marker_renderer], active: true})
      const plot = XYPlot.create({
        x_range: Range1d.create({start: -1, end: 1}),
        y_range: Range1d.create({start: -1, end: 1}),
        width: 200, height: 200, min_border: 0, title: null, toolbar_location: null,
        renderers: [renderer, marker_renderer],
      })
      plot.add_tools(hover)
      const {view} = await display(plot)
      const hv = view.owner.get_one(hover)
      const glyph_view = view.owner.get_one(glyph)
      const sx = (glyph_view.sx[0] + glyph_view.sx[1])/2
      const sy = glyph_view.sy[0] + 3
      const move = () => hv._move({
        type: "move", sx, sy,
        modifiers: {shift: false, ctrl: false, alt: false},
        native: new PointerEvent("pointermove"),
      })
      move()
      expect(renderer.get_selection_manager().inspectors.get(renderer)?.line_indices).to.be.equal([0])
      expect(marker_renderer.get_selection_manager().inspectors.get(marker_renderer)?.indices).to.be.equal([])
      marker.hit_dilation = 2
      move()
      expect(marker_renderer.get_selection_manager().inspectors.get(marker_renderer)?.indices).to.be.equal([0])
    })

    it("should preview large arrays while preserving full filter and formatter values", async () => {
      const values = new Float64NDArray(Array.from({length: 2000}, (_, i) => i), [2, 1000])
      const source = ColumnDataSource.create({data: {x: [0, 1], y: [0, 1], values}})
      const hover = HoverTool.create({
        tooltips: [["values", "@values"]],
        filters: {
          "@values": (_, {value, row}) => {
            expect((value as number[]).length).to.be.equal(1000)
            expect((row.values as number[])[999]).to.be.equal(1999)
            return true
          },
        },
      })
      const p = fig([200, 200], {tools: [hover]})
      p.scatter({x: {field: "x"}, y: {field: "y"}, source})
      const {view} = await display(p)
      const hv = view.owner.get_one(hover)
      await actions(view).hover(xy(1, 1))
      expect(hv._current_entries.map(({vars}) => vars.index)).to.be.equal([1])
      const vars = hv._current_entries[0].vars
      const text = () => {
        const el = hv._render_tooltips(source, vars)
        expect_not_null(el)
        return outer_dom(el).textContent.trim()
      }
      const preview = "[1000,1001,1002,1003,1004,1005,1006,1007,1008,1009,…] (length 1000)"
      expect(text()).to.be.equal(`values: ${preview}`)

      hover.tooltips = "<div>@values</div>"
      await hv.ready
      expect(text()).to.be.equal(preview)

      const formatter = CustomJSHover.create({code: "return value.length + ':' + value[value.length - 1]"})
      hover.setv({tooltips: [["full", "@values{custom}"]], formatters: {"@values": formatter}})
      await hv.ready
      expect(text()).to.be.equal("full: 1000:1999")

      expect(Array.from(values)).to.be.equal(Array.from({length: 2000}, (_, i) => i))
    })

    it("should preserve nested previews and complete values at each point index", async () => {
      const values = new Float64NDArray(Array.from({length: 36}, (_, i) => i), [2, 3, 6])
      const source = ColumnDataSource.create({data: {x: [0, 1], y: [0, 1], values}})
      const formatter = CustomJSHover.create({code: "return value.length + 'x' + value[0].length + ':' + value[2][5]"})
      const hover = HoverTool.create({
        tooltips: [["preview", "@values"], ["full", "@values{custom}"]],
        formatters: {"@values": formatter},
        filters: {
          "@values": (_, {value, row, vars}) => {
            const expected = Array.from({length: 3}, (_, i) => Array.from({length: 6}, (_, j) => Number(vars.index)*18 + i*6 + j))
            expect(value).to.be.equal(expected)
            expect(row.values).to.be.equal(expected)
            return true
          },
        },
      })
      const p = fig([200, 200], {tools: [hover]})
      p.scatter({x: {field: "x"}, y: {field: "y"}, source})
      const {view} = await display(p)
      const hv = view.owner.get_one(hover)
      const hover_actions = actions(view)
      const previews = [
        "[[0,1,2,3,4,5],[6,7,…],…] (length 3)",
        "[[18,19,20,21,22,23],[24,25,…],…] (length 3)",
      ]
      for (const index of [0, 1]) {
        await hover_actions.hover(xy(index, index))
        expect(hv._current_entries.map(({vars}) => vars.index)).to.be.equal([index])
        const el = hv._render_tooltips(source, hv._current_entries[0].vars)
        expect_not_null(el)
        const text = Array.from(outer_dom(el).querySelectorAll(".bk-tooltip-row-value"), (cell) => cell.textContent.trim())
        expect(text).to.be.equal([previews[index], `3x6:${index*18 + 17}`])
      }
      expect(Array.from(values)).to.be.equal(Array.from({length: 36}, (_, i) => i))
    })

    it("should preview arrays in DOM hover templates without truncating formatter inputs", async () => {
      const source = ColumnDataSource.create({data: {x: [0], y: [0], values: [Array.from({length: 1000}, (_, i) => i)]}})
      const ref = ValueRef.create({
        field: "values",
        filter: (_, {value}) => {
          expect((value as number[]).length).to.be.equal(1000)
          return true
        },
      })
      const hover = HoverTool.create({tooltips: Template.create({children: [ref]})})
      const p = fig([200, 200], {tools: [hover]})
      p.scatter({x: {field: "x"}, y: {field: "y"}, source})
      const {view} = await display(p)
      const hv = view.owner.get_one(hover)
      await actions(view).hover(xy(0, 0))
      expect(hv._current_entries.map(({vars}) => vars.index)).to.be.equal([0])
      const text = () => {
        const el = hv._render_tooltips(source, hv._current_entries[0].vars)
        expect_not_null(el)
        return outer_dom(el).textContent.trim()
      }
      expect(text()).to.be.equal("[0,1,2,3,4,5,6,7,8,9,…] (length 1000)")
      const formatter = CustomJSHover.create({code: "return value.length + ':' + value[value.length - 1]"})
      ref.setv({format: "custom", formatter})
      await hv.ready
      expect(text()).to.be.equal("1000:999")
    })

    it("should render a complete shaped column row in a hover tooltip", async () => {
      const hover = HoverTool.create({tooltips: [["row", "@values"]]})
      const p = fig([200, 200], {tools: [hover]})
      const values = new Float64NDArray([0, 1, 2, 0, 2, 3], [2, 3])
      const source = ColumnDataSource.create({data: {x: [0, 1], y: [0, 1], values}})
      p.scatter({x: {field: "x"}, y: {field: "y"}, size: 20, source})
      const {view} = await display(p)
      const hv = view.owner.get_one(hover)
      const hover_actions = actions(view)
      await hover_actions.hover(xy(1, 1))
      expect(hv._current_entries.map(({vars}) => vars.index)).to.be.equal([1])
      const el = hv._render_tooltips(source, hv._current_entries[0].vars)
      expect_not_null(el)
      expect(outer_dom(el).querySelector(".bk-tooltip-row-value")?.textContent.trim()).to.be.equal("0,2,3")
      expect(Array.from(values)).to.be.equal([0, 1, 2, 0, 2, 3])

      hover.filters = {
        "@values": (_, {value, row}) => {
          expect(value).to.be.equal([0, 2, 3])
          expect(row.values).to.be.equal(value)
          return true
        },
      }
      await hv.ready
      hv._move_exit()
      await hover_actions.hover(xy(1, 1))
      expect(hv._current_entries.map(({vars}) => vars.index)).to.be.equal([1])

      hover.filters = {
        "@values": CustomJS.create({
          code: `
        export default (args, tool, {value, row}) =>
          Array.isArray(row.values) && JSON.stringify(row.values) == JSON.stringify(value)
      `,
        }),
      }
      await hv.ready
      hv._move_exit()
      await hover_actions.hover(xy(1, 1))
      expect(hv._current_entries.map(({vars}) => vars.index)).to.be.equal([1])
    })

    it("should invalidate tooltips' template when changing the tooltips property", async () => {
      const {hover_view, data_source, glyph_view} = await make_testcase()

      const vars: TooltipVars = {
        glyph_view,
        type: glyph_view.model.type,
        index: 0,
        x: 123,
        y: 456,
        sx: 0,
        sy: 0,
        snap_x: 1123,
        snap_y: 1456,
        snap_sx: 1000,
        snap_sy: 1000,
        name: "foo",
      }

      const el0 = hover_view._render_tooltips(data_source, vars)
      expect_not_null(el0)
      expect(outer_dom(el0).childElementCount).to.be.equal(3)

      hover_view.model.tooltips = [["foo", "$x"]]
      await hover_view.ready

      const el1 = hover_view._render_tooltips(data_source, vars)
      expect_not_null(el1)
      expect(outer_dom(el1).childElementCount).to.be.equal(1)

      hover_view.model.tooltips = "<b>foo</b> is <i>$x</i>"
      await hover_view.ready

      const el2 = hover_view._render_tooltips(data_source, vars)
      expect_not_null(el2)
      expect(outer_dom(el2).childElementCount).to.be.equal(2)
    })
  })

  it("should allow to render various combinations of color[hex] and swatch", async () => {
    const tooltips: [string, string][] = [
      ["type", "$type"],
      ["index", "$index"],
      ["(x,y)", "($x, $y)"],
      ["radius", "@radius"],
      ["hex & swatch (known)", "$color[hex, swatch]:fill_color"],
      ["swatch & hex (known)", "$color[swatch, hex]:fill_color"],
      ["hex, swatch (known)", "$color[hex]:fill_color $swatch:fill_color"],
      ["swatch, hex (known)", "$swatch:fill_color $color[hex]:fill_color"],
      ["hex (known)", "$color[hex]:fill_color"],
      ["swatch (known)", "$swatch:fill_color"],
      ["hex & swatch (unknown)", "$color[hex, swatch]:__colors"],
      ["swatch & hex (unknown)", "$color[swatch, hex]:__colors"],
      ["hex, swatch (unknown)", "$color[hex]:__colors $swatch:__colors"],
      ["swatch, hex (unknown)", "$swatch:__colors $color[hex]:__colors"],
      ["hex (unknown)", "$color[hex]:__colors"],
      ["swatch (unknown)", "$swatch:__colors"],
      ["foo", "@foo"],
      ["bar", "@bar"],
    ]

    const hover = HoverTool.create({tooltips})
    const p = fig([200, 200], {tools: [hover]})
    const r = p.circle({
      x: [1, 2, 3],
      y: [4, 5, 6],
      radius: [0.2, 0.4, 0.6],
      fill_color: ["red", "green", "blue"],
      source: {
        foo: ["abcd", "bacd", "bcad"],
        bar: [-1, -2, -3],
      },
    })

    const {view} = await display(p)

    const hover_view = view.owner.get_one(hover)
    const glyph_view = view.owner.get_one(r.glyph)

    const vars: TooltipVars = {
      glyph_view,
      type: glyph_view.model.type,
      index: 0,
      x: 10,
      y: 20,
      sx: 0,
      sy: 0,
      snap_x: 1123,
      snap_y: 1456,
      snap_sx: 1000,
      snap_sy: 1000,
      name: "foo",
    }

    const el = hover_view._render_tooltips(r.data_source, vars)
    expect_not_null(el)

    const html = `\
<div class="bk-tooltip-entry">
  <div class="bk-tooltip-row">
    <div class="bk-tooltip-row-label">type: </div>
    <div class="bk-tooltip-row-value">
      <span>Circle</span>
    </div>
  </div>
  <div class="bk-tooltip-row">
    <div class="bk-tooltip-row-label">index: </div>
    <div class="bk-tooltip-row-value">
      <span>0</span>
    </div>
  </div>
  <div class="bk-tooltip-row">
    <div class="bk-tooltip-row-label">(x,y): </div>
    <div class="bk-tooltip-row-value">
      <span>(10, 20)</span>
    </div>
  </div>
  <div class="bk-tooltip-row">
    <div class="bk-tooltip-row-label">radius: </div>
    <div class="bk-tooltip-row-value">
      <span>0.200</span>
    </div>
  </div>
  <div class="bk-tooltip-row">
    <div class="bk-tooltip-row-label">hex &amp; swatch (known): </div>
    <div class="bk-tooltip-row-value">
      <span><pre>#ff0000</pre></span>
      <span class="bk-tooltip-color-block" style="background-color: red;"></span>
    </div>
  </div>
  <div class="bk-tooltip-row">
    <div class="bk-tooltip-row-label">swatch &amp; hex (known): </div>
    <div class="bk-tooltip-row-value">
      <span><pre>#ff0000</pre></span>
      <span class="bk-tooltip-color-block" style="background-color: red;"></span>
    </div>
  </div>
  <div class="bk-tooltip-row">
    <div class="bk-tooltip-row-label">hex, swatch (known): </div>
    <div class="bk-tooltip-row-value">
      <span class="bk-tooltip-color-block" style="background-color: red;"></span>
    </div>
  </div>
  <div class="bk-tooltip-row">
    <div class="bk-tooltip-row-label">swatch, hex (known): </div>
    <div class="bk-tooltip-row-value">
      <span class="bk-tooltip-color-block" style="background-color: red;"></span>
    </div>
  </div>
  <div class="bk-tooltip-row">
    <div class="bk-tooltip-row-label">hex (known): </div>
    <div class="bk-tooltip-row-value">
      <span><pre>#ff0000</pre></span>
    </div>
  </div>
  <div class="bk-tooltip-row">
    <div class="bk-tooltip-row-label">swatch (known): </div>
    <div class="bk-tooltip-row-value">
      <span class="bk-tooltip-color-block" style="background-color: red;"></span>
    </div>
  </div>
  <div class="bk-tooltip-row">
    <div class="bk-tooltip-row-label">hex &amp; swatch (unknown): </div>
    <div class="bk-tooltip-row-value">
      <span>__colors unknown</span>
    </div>
  </div>
  <div class="bk-tooltip-row">
    <div class="bk-tooltip-row-label">swatch &amp; hex (unknown): </div>
    <div class="bk-tooltip-row-value">
      <span>__colors unknown</span>
    </div>
  </div>
  <div class="bk-tooltip-row">
    <div class="bk-tooltip-row-label">hex, swatch (unknown): </div>
    <div class="bk-tooltip-row-value">
      <span>__colors unknown</span>
    </div>
  </div>
  <div class="bk-tooltip-row">
    <div class="bk-tooltip-row-label">swatch, hex (unknown): </div>
    <div class="bk-tooltip-row-value">
      <span>__colors unknown</span>
    </div>
  </div>
  <div class="bk-tooltip-row">
    <div class="bk-tooltip-row-label">hex (unknown): </div>
    <div class="bk-tooltip-row-value">
      <span>__colors unknown</span>
    </div>
  </div>
  <div class="bk-tooltip-row">
    <div class="bk-tooltip-row-label">swatch (unknown): </div>
    <div class="bk-tooltip-row-value">
      <span>__colors unknown</span>
    </div>
  </div>
  <div class="bk-tooltip-row">
    <div class="bk-tooltip-row-label">foo: </div>
    <div class="bk-tooltip-row-value">
      <span>abcd</span>
    </div>
  </div>
  <div class="bk-tooltip-row">
    <div class="bk-tooltip-row-label">bar: </div>
    <div class="bk-tooltip-row-value">
      <span>-1</span>
    </div>
  </div>
</div>
`
    expect(outer_html(el)).to.be.equal(html.trim().split("\n").map((s) => s.trim()).join(""))
  })

  const test_case = async () => {
    const hover = HoverTool.create()
    const p = fig([200, 200], {tools: [hover]})
    const r = p.circle({
      x: [1, 1, 1, 1, 1, 1],
      y: [2, 2, 2, 2, 2, 2],
      radius: [0.6, 0.5, 0.4, 0.3, 0.2, 0.1],
      fill_color: ["red", "green", "blue", "yellow", "pink", "purple"],
      source: {
        foo: [1, 1, 1, 2, 2, 2],
        bar: [3, 2, 1, 3, 2, 1],
      },
    })

    const {view} = await display(p)

    const hv = view.owner.get_one(hover)
    const gv = view.owner.get_one(r)

    const hover_at = (hv: HoverToolView, gv: GlyphRendererView, x: number = NaN, y: number = NaN) => {
      if (isFinite(x + y)) {
        const sx = gv.coordinates.x_scale.compute(x)
        const sy = gv.coordinates.y_scale.compute(y)
        hv._move({type: "move", sx, sy, modifiers: {shift: false, ctrl: false, alt: false}, native: new PointerEvent("pointermove")})
      } else {
        hv._move_exit()
      }
    }

    const indices = (hv: HoverToolView) => hv._current_entries.map(({vars}) => vars.index)

    const expect_indices = (expected_indices: number[]) => {
      hover_at(hv, gv, 1, 2)
      expect(indices(hv)).to.be.equal(expected_indices)
      hover_at(hv, gv)
      expect(indices(hv)).to.be.equal([])
    }

    return {hover, hover_view: hv, expect_indices}
  }

  it("should support limiting the number of entries", async () => {
    const {hover, expect_indices} = await test_case()

    hover.limit = null
    expect_indices([0, 1, 2, 3, 4, 5])

    hover.limit = 3
    expect_indices([0, 1, 2])

    hover.limit = 1
    expect_indices([0])

    hover.limit = 4
    expect_indices([0, 1, 2, 3])

    hover.limit = null
    expect_indices([0, 1, 2, 3, 4, 5])

    expect(() => hover.limit = 0).to.throw(ValidationError)
  })

  it("should support sorting entries", async () => {
    const {hover, expect_indices} = await test_case()

    hover.sort_by = null
    expect_indices([0, 1, 2, 3, 4, 5])

    hover.sort_by = "radius"
    expect_indices([5, 4, 3, 2, 1, 0])

    hover.sort_by = ["foo"]
    expect_indices([0, 1, 2, 3, 4, 5])

    hover.sort_by = [["foo", "ascending"]]
    expect_indices([0, 1, 2, 3, 4, 5])

    hover.sort_by = [["foo", 1]]
    expect_indices([0, 1, 2, 3, 4, 5])

    hover.sort_by = [["foo", "descending"]]
    expect_indices([3, 4, 5, 0, 1, 2])

    hover.sort_by = [["foo", -1]]
    expect_indices([3, 4, 5, 0, 1, 2])

    hover.sort_by = ["foo", "bar"]
    expect_indices([2, 1, 0, 5, 4, 3])

    hover.sort_by = [["foo", "descending"], "bar"]
    expect_indices([5, 4, 3, 2, 1, 0])

    hover.sort_by = [["foo", -1], "bar"]
    expect_indices([5, 4, 3, 2, 1, 0])

    hover.sort_by = [["foo", "descending"], ["bar", "descending"]]
    expect_indices([3, 4, 5, 0, 1, 2])

    hover.sort_by = [["foo", -1], ["bar", -1]]
    expect_indices([3, 4, 5, 0, 1, 2])

    hover.sort_by = null
    expect_indices([0, 1, 2, 3, 4, 5])
  })

  it("should support filtering entries", async () => {
    const {hover, hover_view, expect_indices} = await test_case()

    hover.filters = {}
    await hover_view.ready
    expect_indices([0, 1, 2, 3, 4, 5])

    hover.filters = {"@radius": CustomJS.create({code: "export default (args, tool, {value}) => value >= 0.4"})}
    await hover_view.ready
    expect_indices([0, 1, 2])

    hover.filters = {"@radius": (_, {value}) => isNumber(value) && value >= 0.4}
    await hover_view.ready
    expect_indices([0, 1, 2])

    hover.filters = {"@radius": CustomJS.create({code: "export default (args, tool, {value}) => value < 0.4"})}
    await hover_view.ready
    expect_indices([3, 4, 5])

    hover.filters = {"@radius": (_, {value}) => isNumber(value) && value < 0.4}
    await hover_view.ready
    expect_indices([3, 4, 5])

    hover.filters = {
      "@foo": CustomJS.create({code: "export default (args, tool, {value: foo}) => foo == 2"}),
      "@bar": CustomJS.create({code: "export default (args, tool, {value: bar}) => bar % 2 == 1"}),
    }
    await hover_view.ready
    expect_indices([3, 5])

    hover.filters = {
      "@foo": (_, {value: foo}) => isNumber(foo) && foo == 2,
      "@bar": (_, {value: bar}) => isNumber(bar) && bar % 2 == 1,
    }
    await hover_view.ready
    expect_indices([3, 5])

    hover.filters = {"@foo": (_, {row: {foo, bar}}) => isNumber(foo) && foo == 1 && isNumber(bar) && bar % 2 == 1}
    await hover_view.ready
    expect_indices([0, 2])

    hover.filters = {}
    await hover_view.ready
    expect_indices([0, 1, 2, 3, 4, 5])
  })

  it("should allow filtering, sorting and limits simultaneously", async () => {
    const {hover, hover_view, expect_indices} = await test_case()

    hover.filters = {}
    hover.sort_by = null
    hover.limit = null
    await hover_view.ready
    expect_indices([0, 1, 2, 3, 4, 5])

    hover.filters = {"@bar": (_, {value: bar}) => isNumber(bar) && bar % 2 == 1}
    hover.sort_by = "fill_color"
    hover.limit = 3
    await hover_view.ready
    expect_indices([2, 5, 0])

    hover.filters = {}
    hover.sort_by = null
    hover.limit = null
    await hover_view.ready
    expect_indices([0, 1, 2, 3, 4, 5])
  })
})
