import * as sinon from "sinon"

import {expect} from "#framework/assertions"
import {display, fig, row} from "#framework/layouts"
import {mouse_click} from "#framework/interactive"

import {figure} from "@bokehjs/api/plotting"
import type {Location, WindowAxis} from "@bokehjs/core/enums"
import type {OverflowOrientation} from "@bokehjs/models/tools/toolbar"
import {DataRange1d, Range1d, LinearScale, LinearAxis, ColumnDataSource, Pane} from "@bokehjs/models"
import {HTML} from "@bokehjs/models/dom"
import type {Data} from "@bokehjs/core/types"

describe("Plot", () => {
  const f = (location: Location | null, options: {title?: string, inner?: boolean, stylesheets?: string[]} = {}) => {
    const {title, inner, stylesheets} = options
    const p = fig([200, 200], {
      tools: "pan,reset",
      title,
      toolbar_inner: inner,
      toolbar_location: location,
      title_location: location,
      stylesheets,
    })
    p.scatter([0, 5, 10], [0, 5, 10], {size: 10})
    return p
  }

  it("should allow no toolbar and no title", async () => {
    await display(f(null))
  })

  it("should allow toolbar placement above without title", async () => {
    await display(f("above"))
  })

  it("should allow toolbar placement below without title", async () => {
    await display(f("below"))
  })

  it("should allow toolbar placement left without title", async () => {
    await display(f("left"))
  })

  it("should allow toolbar placement right without title", async () => {
    await display(f("right"))
  })

  it("should allow toolbar placement above with title", async () => {
    await display(f("above", {title: "Plot Title"}))
  })

  it("should allow toolbar placement below with title", async () => {
    await display(f("below", {title: "Plot Title"}))
  })

  it("should allow toolbar placement left with title", async () => {
    await display(f("left", {title: "Plot Title"}))
  })

  it("should allow toolbar placement right with title", async () => {
    await display(f("right", {title: "Plot Title"}))
  })

  it("should allow toolbar placement above inside the frame", async () => {
    await display(f("above", {inner: true}))
  })

  it("should allow toolbar placement below inside the frame", async () => {
    await display(f("below", {inner: true}))
  })

  it("should allow toolbar placement left inside the frame", async () => {
    await display(f("left", {inner: true}))
  })

  it("should allow toolbar placement right inside the frame", async () => {
    await display(f("right", {inner: true}))
  })

  it("should allow toolbar placement right inside the frame with toolbuttons outline custom styling", async () => {
    const {view} = await display(f(
      "right",
      {
        stylesheets: [`
          :host {
            --outline-color: #B74CA7;
            --outline-width: 2px;
            --outline-style: solid;
            --highlight-color: var(--outline-color);
          }
        `],
      },
    ))

    const toolbar = view.toolbar_panel
    const toolbutton = toolbar?.toolbar_view.shadow_el.querySelector<HTMLElement>(".bk-OnOffButton")
    toolbutton?.focus()

    await view.ready
  })

  describe("should support toolbar's overflow menu", () => {
    const f = (toolbar_location: Location | null, overflow_orientation: OverflowOrientation = "perpendicular") => {
      const p = fig([200, 200], {tools: "pan,box_zoom,undo,redo,reset,crosshair,help", toolbar_location})
      p.toolbar.overflow_orientation = overflow_orientation
      p.scatter([0, 5, 10], [0, 5, 10], {size: 10})
      return p
    }

    const locations = [["above", "above"], ["below", "below"], ["left", "left of"], ["right", "right of"]] as const

    for (const [location, description] of locations) {
      it(`with toolbar located ${description} a plot`, async () => {
        const {view} = await display(f(location))
        const {overflow_el} = view.owner.get_one(view.model.toolbar)
        await mouse_click(overflow_el)
      })
    }

    describe("with overflow_orientation='parallel'", () => {
      for (const [location, description] of locations) {
        it(`with toolbar located ${description} a plot`, async () => {
          const {view} = await display(f(location, "parallel"))
          const {overflow_el} = view.owner.get_one(view.model.toolbar)
          await mouse_click(overflow_el)
        })
      }
    })
  })

  describe("should support windowed auto-ranging", async () => {
    function plot(window_axis: WindowAxis) {
      const r = Range1d.create({start: 0, end: 6})
      const dr = DataRange1d.create({range_padding: 0})
      const p = figure({
        sizing_mode: "fixed",
        width: 300,
        height: 300,
        window_axis,
        title: `window_axis == ${window_axis}`,
        x_range: window_axis == "x" ? r: dr,
        y_range: window_axis == "x" ? dr: r,
      })
      const s = p.scatter({x: [1, 2, 3, 4, 5], y: [1, 2, 3, 4, 5], size: 8})
      return {p, s, r, dr}
    }
    async function test_window_axis_data_change(wax: WindowAxis) {
      const nwax = (wax == "x") ? "y" : "x"
      const {p, s, dr} = plot(wax)
      const {view} = await display(p)

      // note: view.ready is not bulletproof, but calling it twice seems
      // achieve the necessary result. poll() does not seem like a suitable
      // option since sometimes the values in question *don't* change.
      // c.f. https://github.com/bokeh/bokeh/pull/14353#discussion_r1980893200

      expect(dr.start).to.be.equal(1)
      expect(dr.end).to.be.equal(5)

      // updated data in fixed range
      const data: Data = {}
      data[wax] = [1, 2, 3, 4, 5]
      data[nwax] = [1, 2, 10, 4, 5]
      s.data_source.data = data
      await view.ready
      expect(dr.start).to.be.equal(1)
      expect(dr.end).to.be.equal(10)

      // updated data not in fixed range (no change)
      const data2: Data = {}
      data2[wax] = [-1, 1, 2, 3, 4, 100]
      data2[nwax] = [-100, 1, 2, 10, 4, 100]
      s.data_source.data = data2
      await view.ready
      expect(dr.start).to.be.equal(1)
      expect(dr.end).to.be.equal(10)

      // streamed data in fixed range
      const new_data: Data = {}
      new_data[wax] = [2.5, 3.5]
      new_data[nwax] = [-90, 100]
      s.data_source.stream(new_data)
      await view.ready
      expect(dr.start).to.be.equal(-90)
      expect(dr.end).to.be.equal(100)

      // streamed data not in fixed range (no change)
      const new_data2: Data = {}
      new_data2[wax] = [-1]
      new_data2[nwax] = [200]
      s.data_source.stream(new_data2)
      await view.ready
      expect(dr.start).to.be.equal(-90)
      expect(dr.end).to.be.equal(100)

      // new negative data in fixed range
      const data3: Data = {}
      data3[wax] = [1, 2, 3, 4, 5]
      data3[nwax] = [1, 2, 10, 4, -10]
      s.data_source.data = data3
      await view.ready
      expect(dr.start).to.be.equal(-10)
      expect(dr.end).to.be.equal(10)

      await view.ready
    }
    it("with window_axis='x' when data changes", async () => {
      await test_window_axis_data_change("x")
    })
    it("with window_axis='y' when data changes", async () => {
      await test_window_axis_data_change("y")
    })
    async function test_window_axis_range_change(wax: WindowAxis) {
      const {p, r, dr} = plot(wax)
      const {view} = await display(p)

      expect(dr.start).to.be.equal(1)
      expect(dr.end).to.be.equal(5)

      r.start = -1
      await view.ready
      expect(dr.start).to.be.equal(1)
      expect(dr.end).to.be.equal(5)

      r.start = 1.5
      await view.ready
      expect(dr.start).to.be.equal(2)
      expect(dr.end).to.be.equal(5)

      r.end = 4.5
      await view.ready
      expect(dr.start).to.be.equal(2)
      expect(dr.end).to.be.equal(4)

      await view.ready
    }
    it("with window_axis='x' when range changes", async () => {
      await test_window_axis_range_change("x")
    })
    it("with window_axis='y' when range changes", async () => {
      await test_window_axis_range_change("y")
    })
  })

  it("should support match_aspect", async () => {
    function plot(match_aspect: boolean) {
      const p = figure({
        sizing_mode: "fixed",
        width: 300,
        height: 300,
        match_aspect,
        title: `match_aspect == ${match_aspect}`,
      })
      p.rect({x: 0, y: 0, width: 300, height: 300, line_color: "black"})
      p.circle({x: 0, y: 0, radius: 150, radius_units: "data", line_color: "black", fill_color: "grey"})
      return p
    }

    const pane = Pane.create({
      styles: {display: "flex", flex_direction: "row"},
      elements: [plot(true), plot(false)],
    })
    await display(pane, [650, 350])
  })

  it("should allow fixed x fixed plot", async () => {
    const p = figure({width_policy: "fixed", width: 200, height_policy: "fixed", height: 200})
    p.scatter([0, 5, 10], [0, 5, 10], {size: 10})
    await display(p, [300, 300])
  })

  it("should allow max x fixed plot", async () => {
    const p = figure({width_policy: "max", height_policy: "fixed", height: 200})
    p.scatter([0, 5, 10], [0, 5, 10], {size: 10})
    await display(p, [300, 300])
  })

  it("should allow fixed x max plot", async () => {
    const p = figure({width_policy: "fixed", width: 200, height_policy: "max"})
    p.scatter([0, 5, 10], [0, 5, 10], {size: 10})
    await display(p, [300, 300])
  })

  it("should allow max x max plot", async () => {
    const p = figure({width_policy: "max", height_policy: "max"})
    p.scatter([0, 5, 10], [0, 5, 10], {size: 10})
    await display(p, [300, 300])
  })

  it("should allow max x fixed plot, aspect 0.8", async () => {
    const p = figure({width_policy: "max", height_policy: "fixed", height: 200, aspect_ratio: 0.8})
    p.scatter([0, 5, 10], [0, 5, 10], {size: 10})
    await display(p, [300, 300])
  })

  it("should allow fixed x max plot, aspect 0.8", async () => {
    const p = figure({width_policy: "fixed", width: 200, height_policy: "max", aspect_ratio: 0.8})
    p.scatter([0, 5, 10], [0, 5, 10], {size: 10})
    await display(p, [300, 300])
  })

  it("should allow max x max plot, aspect 0.8", async () => {
    const p = figure({width_policy: "max", height_policy: "max", aspect_ratio: 0.8})
    p.scatter([0, 5, 10], [0, 5, 10], {size: 10})
    await display(p, [300, 300])
  })

  it("should allow max x fixed plot, aspect 1.0", async () => {
    const p = figure({width_policy: "max", height_policy: "fixed", height: 200, aspect_ratio: 1.0})
    p.scatter([0, 5, 10], [0, 5, 10], {size: 10})
    await display(p, [300, 300])
  })

  it("should allow fixed x max plot, aspect 1.0", async () => {
    const p = figure({width_policy: "fixed", width: 200, height_policy: "max", aspect_ratio: 1.0})
    p.scatter([0, 5, 10], [0, 5, 10], {size: 10})
    await display(p, [300, 300])
  })

  it("should allow max x max plot, aspect 1.0", async () => {
    const p = figure({width_policy: "max", height_policy: "max", aspect_ratio: 1.0})
    p.scatter([0, 5, 10], [0, 5, 10], {size: 10})
    await display(p, [300, 300])
  })

  it("should allow max x fixed plot, aspect 1.25", async () => {
    const p = figure({width_policy: "max", height_policy: "fixed", height: 200, aspect_ratio: 1.25})
    p.scatter([0, 5, 10], [0, 5, 10], {size: 10})
    await display(p, [300, 300])
  })

  it("should allow fixed x max plot, aspect 1.25", async () => {
    const p = figure({width_policy: "fixed", width: 200, height_policy: "max", aspect_ratio: 1.25})
    p.scatter([0, 5, 10], [0, 5, 10], {size: 10})
    await display(p, [300, 300])
  })

  it("should allow max x max plot, aspect 1.25", async () => {
    const p = figure({width_policy: "max", height_policy: "max", aspect_ratio: 1.25})
    p.scatter([0, 5, 10], [0, 5, 10], {size: 10})
    await display(p, [300, 300])
  })

  it("should allow fixed frame 300px x 300px", async () => {
    const fig = figure({frame_width: 300, frame_height: 300})
    fig.scatter([0, 5, 10], [0, 5, 10], {size: 10})
    await display(fig, [500, 500])
  })

  it("should allow fixed frame 200px x 200px in a layout", async () => {
    const fig0 = figure({frame_width: 200, frame_height: 200})
    fig0.scatter([0, 5, 10], [0, 5, 10], {size: 10})
    const fig1 = figure({frame_width: 200, frame_height: 200})
    fig1.scatter([0, 5, 10], [0, 5, 10], {size: 10})
    const layout = row([fig0, fig1])
    await display(layout, [600, 300])
  })

  it("should allow fixed frame 200px x 200px in a layout with a title", async () => {
    const fig0 = figure({frame_width: 200, frame_height: 200, title: "A title"})
    fig0.scatter([0, 5, 10], [0, 5, 10], {size: 10})
    const fig1 = figure({frame_width: 200, frame_height: 200})
    fig1.scatter([0, 5, 10], [0, 5, 10], {size: 10})
    const layout = row([fig0, fig1])
    await display(layout, [600, 300])
  })

  describe("with webgl backend", () => {
    function webgl_figure() {
      return figure({width: 200, height: 200, toolbar_location: null, title: null, output_backend: "webgl"})
    }

    it("should allow empty line glyphs", async () => {
      const p = webgl_figure()
      p.line([1, 2, 3], [1, 4, 9], {line_width: 3})
      p.line([], [], {line_width: 3})
      await display(p)
    })

    it("should allow empty circle glyphs", async () => {
      const p = webgl_figure()
      p.scatter([1, 2, 3], [1, 4, 9], {size: 10})
      p.scatter([], [], {size: 10})
      await display(p)
    })

    it("should allow display on log axis", async () => {
      const p = figure({width: 200, height: 200, toolbar_location: null, title: null, y_axis_type: "log", output_backend: "webgl"})
      p.scatter([1, 2, 3], [1, 40, 900], {size: 10})
      await display(p)
    })
  })

  it("should support 'block' flow mode", async () => {
    const plot = fig([50, 30], {
      flow_mode: "block",
      styles: {vertical_align: "middle"},
      x_axis_type: null, y_axis_type: null,
    })
    plot.vbar({x: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], top: [10, 3, 7, 2, 6, 9, 8, 1, 2, 7]})

    const pane = Pane.create({
      elements: [
        HTML.create({html: "This plot should", style: {display: "inline"}}),
        plot,
        HTML.create({html: "create its own block.", style: {display: "inline"}}),
      ],
    })
    await display(pane, [300, 100])
  })

  it("should support 'inline' flow mode", async () => {
    const plot = fig([50, 30], {
      flow_mode: "inline",
      styles: {vertical_align: "middle"},
      x_axis_type: null, y_axis_type: null,
    })
    plot.vbar({x: [0, 1, 2, 3, 4, 5, 6, 7, 8, 9], top: [10, 3, 7, 2, 6, 9, 8, 1, 2, 7]})

    const pane = Pane.create({
      elements: [
        HTML.create({html: "This plot should", style: {display: "inline"}}),
        plot,
        HTML.create({html: "be displayed inline.", style: {display: "inline"}}),
      ],
    })
    await display(pane, [300, 100])
  })

  it("should allow to resize itself when width changes", async () => {
    const plot = fig([200, 200])
    plot.scatter([1, 2, 3], [1, 4, 9], {size: 10})
    const {view} = await display(plot, [450, 250])
    plot.width = 400
    await view.ready
  })

  describe("in issue #7217", () => {
    it("should support axes with different scales", async () => {
      // TODO:
      // const t = Symbol("t")
      // const v = Symbol("v")

      const source = ColumnDataSource.create({
        data: {
          t: [0,  1,   2,    3,     4],
          v: [1, 10, 100, 1000, 10000],
        },
      })

      const f = fig([400, 200], {y_axis_type: "log"})

      f.yaxis.axis_label = "Log"
      f.yaxis.axis_label_text_color = "blue"

      f.extra_y_ranges = {linear: Range1d.create({start: -1000, end: 20000})}
      f.extra_y_scales = {linear: LinearScale.create()}

      const ax = LinearAxis.create({y_range_name: "linear", axis_label: "Linear", axis_label_text_color: "red"})
      f.add_layout(ax, "left")

      const t = {field: "t"}
      const v = {field: "v"}

      f.line(t, v, {line_width: 2, source, color: "blue"})
      f.scatter(t, v, {size: 5, line_width: 2, source, color: "blue"})

      f.line({x: t, y: v, line_width: 2, source, y_range_name: "linear", color: "red"})
      f.scatter({x: t, y: v, size: 5, line_width: 2, source, y_range_name: "linear", color: "red"})

      await display(f)
    })
  })

  describe("in issue #9473", () => {
    it("should support no_data_message property", async () => {
      const p0 = fig([200, 200], {title: "text", no_data_message: "No data"})
      p0.scatter([], [])

      const html = HTML.create({html: "<b>No data</b><br><i>try another query</i>"})
      const p1 = fig([200, 200], {title: "HTML, explicit ranges", no_data_message: html, x_range: [0, 10], y_range: [0, 10]})
      p1.line([], [])

      const p2 = fig([200, 200], {title: "with data", no_data_message: "No data"})
      p2.scatter([1, 2, 3], [1, 4, 9], {size: 10})

      await display(row([p0, p1, p2]))
    })
  })

  describe("in issue #12171", () => {
    it("should support hold_render property", async () => {
      const p = fig([200, 200])

      p.scatter([1, 2, 3], [1, 2, 3], {color: "red"})
      const {view} = await display(p)

      const spy = sinon.spy(view as any, "_actual_paint") // XXX: protected

      p.hold_render = true
      p.scatter([1, 2, 3], [2, 3, 4], {color: "blue"})
      p.scatter([1, 2, 3], [3, 4, 5], {color: "green"})
      await view.ready

      expect(spy.callCount).to.be.equal(0)

      p.hold_render = false
      await view.ready

      // Two _actual_paint() calls because of how layout is integrated into
      // the painting pipeline. This doesn't mean that renderers are actually
      // painted twice, because paint invalidation logic prevents this. It's
      // still quite confusing and requires a redesign. The third call is a
      // repaint requested by data ranges updated to include the new glyphs.
      expect(spy.callCount).to.be.equal(3)
    })
  })
})
