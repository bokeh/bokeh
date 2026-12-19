import * as sinon from "sinon"

import {expect} from "#framework/assertions"
import {PlotActions, xy} from "#framework/interactive"
import {display, fig} from "#framework/layouts"
import {restorable} from "#framework/util"

import {figure} from "@bokehjs/api/plotting"
import type {ArcView} from "@bokehjs/models/glyphs/arc"
import {attachment_anchor, resolve_anchor} from "@bokehjs/models/renderers/attachment_anchor"
import {upright_angle} from "@bokehjs/models/renderers/label_layout"
import {TextBox} from "@bokehjs/core/graphics"
import {
  BoxSelectTool, ColumnDataSource, CumSum, EdgesOnly, GlyphRenderer, GraphRenderer,
  HoverTool, IndexFilter, IndexedSubset, LassoSelectTool, Line, MultiLine, Range1d,
  Scatter, StaticLayoutProvider, Step, TapTool, VBar,
} from "@bokehjs/models"

const {abs, cos, hypot, min, PI, sin} = Math

describe("Attached labels", () => {
  it("uses the plot's computed font size for relative text sizes", async () => {
    const plot = figure({width: 300, height: 200})
    const points = plot.scatter([0], [0])
    points.add_labels({value: "Relative size"}, {text_font_size: "2em"})
    const {view} = await display(plot)
    view.el.style.fontSize = "20px"
    using paint = restorable(sinon.stub(TextBox.prototype, "paint"))
    view.export("png")
    const box = paint.firstCall.thisValue as TextBox
    expect(box.base_font_size).to.be.equal(20)
    expect(box.font.includes("40px")).to.be.true
  })

  it("rejects an unsupported host before attaching", () => {
    const spans = figure().hspan([1])
    // @ts-expect-error A span has no row attachment anchors.
    expect(() => spans.add_labels("name")).to.throw(Error, /add_labels.*HSpan/)
    expect(spans.attachments).to.be.equal([])
  })

  it("rejects unsupported anchors without removing existing attachments", () => {
    const points = figure().scatter([0], [1])
    const labels = points.add_labels("name", {at: "center_center"})
    expect(() => points.add_labels("name", {at: "top_right"}))
      .to.throw(Error, /add_labels\(\) does not support at="top_right" for Scatter/)
    expect(() => points.add_labels("name", {at: {field: "fraction"}}))
      .to.throw(Error, /add_labels\(\) does not support at=field\("fraction"\) for Scatter/)
    const expr = CumSum.create({field: "fraction"})
    expect(() => points.add_labels("name", {at: {expr}}))
      .to.throw(Error, /add_labels\(\) does not support at=expr\(\.\.\.\) for Scatter/)
    expect(points.attachments).to.be.equal([labels])
  })

  it("follows source patches, filter changes and attachment updates", async () => {
    const data_source = ColumnDataSource.create({
      data: {
        x: [1, 2, 3], top: [2, 4, 5], total: ["Two", "Four", "Five"],
      },
    })
    const filter = IndexFilter.create({indices: [0, 2]})
    const bars = GlyphRenderer.create<GlyphRenderer<VBar>>({
      glyph: VBar.create({width: 0.5}), data_source, view: IndexedSubset.create({filter}),
    })
    const labels = bars.add_labels("total", {at: "end", y_offset: 6})
    bars.add_labels({value: "Peak"}, {rows: [2], at: "end"})
    const plot = fig([300, 220], {
      x_axis_type: null, y_axis_type: null, renderers: [bars],
      x_range: Range1d.create({start: 0, end: 4}), y_range: Range1d.create({start: 0, end: 8}),
    })
    using paint = restorable(sinon.stub(TextBox.prototype, "paint"))
    const {view} = await display(plot)
    const render = () => {
      paint.resetHistory()
      view.export("png")
      return paint.thisValues as TextBox[]
    }
    expect(render().map((box) => box.text)).to.be.equal(["Two", "Five", "Peak"])

    data_source.patch({top: [[2, 6]], total: [[2, "Six"]]})
    filter.indices = [2]
    labels.y_offset = 9
    await view.ready
    const updated = render()
    expect(updated.map((box) => box.text)).to.be.equal(["Six", "Peak"])
    expect(updated[0].position.sy).to.be.equal(view.frame.y_scale.compute(6) - 9)

    filter.indices = [1]
    await view.ready
    expect(render().map((box) => box.text)).to.be.equal(["Four"])
  })

  for (const method of ["scatter", "line", "step", "patch"] as const) {
    it(`applies row selection to ${method} labels with and without a glyph selection`, async () => {
      const plot = figure({width: 300, height: 200, x_axis_type: null, y_axis_type: null})
      const x = [0, 1, 2]
      const y = [0, 1, 0]
      const renderer = (() => {
        switch (method) {
          case "scatter": return plot.scatter(x, y)
          case "line": return plot.line(x, y)
          case "step": return plot.step(x, y, "before")
          case "patch": return plot.patch(x, y)
        }
      })()
      renderer.add_labels({value: "selected"}, {rows: [1]})
      using paint = restorable(sinon.stub(TextBox.prototype, "paint"))
      const {view} = await display(plot)
      const render = () => {
        paint.resetHistory()
        view.export("png")
        return paint.thisValues.map((box: TextBox) => box.text)
      }
      expect(render()).to.be.equal(["selected"])
      renderer.data_source.selected.indices = [0]
      await view.ready
      expect(render()).to.be.equal(["selected"])
      renderer.data_source.selected.indices = [1]
      await view.ready
      expect(render()).to.be.equal(["selected"])
    })
  }

  for (const vertical of [true, false]) {
    for (const reversed of [false, true]) {
      it(`places auto labels only along the value axis of ${vertical ? "vertical" : "horizontal"} bars (reversed=${reversed})`, async () => {
        const coordinate = [0.01, 0.333333, 0.99]
        const values = [2, -2, 0]
        const value_range: [number, number] = reversed ? [4, -4] : [-4, 4]
        const plot = figure({
          width: 300, height: 250, x_axis_type: null, y_axis_type: null,
          x_range: vertical ? [0, 1] : value_range, y_range: vertical ? value_range : [0, 1],
        })
        const bars = vertical
          ? plot.vbar({x: coordinate, top: values, bottom: 0, width: 0.6})
          : plot.hbar({y: coordinate, right: values, left: 0, height: 0.6})
        bars.add_labels({value: "total"})
        using paint = restorable(sinon.stub(TextBox.prototype, "paint"))
        const {view} = await display(plot)
        paint.resetHistory()
        view.export("png")
        const boxes = paint.thisValues as TextBox[]
        expect(boxes.length).to.be.equal(3)
        const glyph = view.owner.get_one(bars).glyph
        for (const [i, box] of boxes.entries()) {
          const anchor = resolve_anchor(glyph, i, "end")!
          const transverse = vertical ? box.position.sx - anchor.x : box.position.sy - anchor.y
          expect(transverse).to.be.equal(0)
          const displacement = vertical ? box.position.sy - anchor.y : box.position.sx - anchor.x
          const direction = (vertical ? -1 : 1)*(reversed ? -1 : 1)*(values[i] < 0 ? -1 : 1)
          expect(displacement*direction > 0).to.be.true
        }
      })
    }

    it(`uses unclamped endpoints of ${vertical ? "vertical" : "horizontal"} bars`, async () => {
      const plot = figure({
        width: 300, height: 250, x_axis_type: null, y_axis_type: null,
        x_range: [0, 10], y_range: [0, 10],
      })
      const bars = vertical
        ? plot.vbar({x: [5], top: [50], bottom: -50, width: 1})
        : plot.hbar({y: [5], right: [50], left: -50, height: 1})
      bars.add_labels({value: "offscreen"})
      using paint = restorable(sinon.stub(TextBox.prototype, "paint"))
      const {view} = await display(plot)
      const glyph = view.owner.get_one(bars).glyph
      const scale = vertical ? view.frame.y_scale : view.frame.x_scale
      for (const [at, value] of [["start", -50], ["end", 50]] as const) {
        const anchor = resolve_anchor(glyph, 0, at)!
        expect(vertical ? anchor.y : anchor.x).to.be.equal(scale.compute(value))
      }
      paint.resetHistory()
      view.export("png")
      expect(paint.callCount).to.be.equal(0)
    })
  }

  it("keeps named labels on zero-length segments", async () => {
    const plot = figure({width: 300, height: 200, x_axis_type: null, y_axis_type: null})
    const segments = plot.segment([0], [0], [0], [0])
    segments.add_labels({value: "point"}, {at: "middle"})
    using paint = restorable(sinon.stub(TextBox.prototype, "paint"))
    const {view} = await display(plot)
    paint.resetHistory()
    view.export("png")
    expect(paint.thisValues.map((box: TextBox) => box.text)).to.be.equal(["point"])
  })

  it("updates arc labels with the mapped radius, tangent and source-row offsets", async () => {
    const source = ColumnDataSource.create({
      data: {
        x: [0, 1], y: [0, 1], radius: [20, 40], start: [0, 0], end: [1, 2], gap: [5, 12],
      },
    })
    const filter = IndexFilter.create({indices: [1]})
    const plot = figure({width: 300, height: 300, x_range: [-2, 3], y_range: [-2, 3], x_axis_type: null, y_axis_type: null})
    const arcs = plot.arc({field: "x"}, {field: "y"}, {field: "radius", units: "screen"},
      {field: "start"}, {field: "end"}, {source, view: IndexedSubset.create({filter})})
    arcs.add_labels({value: "angle"}, {at: 0.25, orientation: "path", normal_offset: {field: "gap"}})
    using paint = restorable(sinon.stub(TextBox.prototype, "paint"))
    const {view} = await display(plot)
    const check = (row: number) => {
      paint.resetHistory()
      view.export("png")
      expect(paint.callCount).to.be.equal(1)
      const box = paint.firstCall.thisValue as TextBox
      const glyph = view.owner.get_one(arcs).glyph as ArcView
      const anchor = glyph.point_on_path(0, 0.25)!
      const gap = source.get_array<number>("gap")[row]
      expect(abs(box.position.sx - anchor.x - gap*sin(anchor.angle)) < 1e-9).to.be.true
      expect(abs(box.position.sy - anchor.y + gap*cos(anchor.angle)) < 1e-9).to.be.true
      expect(box.angle).to.be.equal(upright_angle(anchor.angle))
      expect(abs(box.angle!) <= PI/2).to.be.true
    }
    check(1)
    source.patch({radius: [[1, 60]], end: [[1, 5]], gap: [[1, 18]]})
    await view.ready
    check(1)
    filter.indices = [0]
    await view.ready
    check(0)
  })

  for (const kind of ["wedge", "annular_wedge"] as const) {
    it(`places ${kind} labels on the outer arc with path orientation`, async () => {
      const plot = figure({
        width: 300, height: 300, x_range: [-2, 2], y_range: [-2, 2],
        x_axis_type: null, y_axis_type: null,
      })
      const common = {x: 0, y: 0, start_angle: 0, end_angle: PI/2, direction: "anticlock" as const}
      const renderer = kind == "wedge"
        ? plot.wedge({...common, radius: 1})
        : plot.annular_wedge({...common, inner_radius: 0.5, outer_radius: 1})
      renderer.add_labels({value: "outer"}, {at: "middle", orientation: "path", normal_offset: 8})
      using paint = restorable(sinon.stub(TextBox.prototype, "paint"))
      const {view} = await display(plot)
      const glyph = view.owner.get_one(renderer).glyph
      expect(attachment_anchor(renderer.glyph, "middle")).to.be.equal(0.5)
      const anchor = resolve_anchor(glyph, 0, 0.5)!
      paint.resetHistory()
      view.export("png")
      expect(paint.callCount).to.be.equal(1)
      const box = paint.firstCall.thisValue as TextBox
      expect(abs(box.position.sx - anchor.x - 8*sin(anchor.angle!)) < 1e-9).to.be.true
      expect(abs(box.position.sy - anchor.y + 8*cos(anchor.angle!)) < 1e-9).to.be.true
      expect(box.angle).to.be.equal(upright_angle(anchor.angle!))
      const start = resolve_anchor(glyph, 0, "start")!
      expect(start.y).to.be.equal(view.frame.y_scale.compute(0))
      expect(start.x > view.frame.x_scale.compute(0)).to.be.true
    })
  }

  it("uses source-row placement and orientation through patches, filtering and streaming", async () => {
    const source = ColumnDataSource.create({
      data: {
        x0: [0, 0, 0], y0: [0, 1, 2], x1: [1, 1, 1], y1: [1, 2, 3],
        label: ["first", "second", "third"], fraction: [0.25, 1.25, null],
        orientation: ["path", "screen", null],
      },
    })
    const filter = IndexFilter.create({indices: [0, 1, 2]})
    const plot = figure({
      width: 300, height: 300, x_range: [-1, 2], y_range: [-1, 4],
      x_axis_type: null, y_axis_type: null,
    })
    const segments = plot.segment({field: "x0"}, {field: "y0"}, {field: "x1"}, {field: "y1"},
      {source, view: IndexedSubset.create({filter})})
    segments.add_labels("label", {at: {field: "fraction"}, orientation: {field: "orientation"}})
    using paint = restorable(sinon.stub(TextBox.prototype, "paint"))
    const {view} = await display(plot)
    const render = () => {
      paint.resetHistory()
      view.export("png")
      return paint.thisValues as TextBox[]
    }
    expect(render().map((box) => box.text)).to.be.equal(["first"])

    source.patch({fraction: [[1, 0.75], [2, 0.5]]})
    filter.indices = [1, 2]
    await view.ready
    expect(render().map((box) => box.text)).to.be.equal(["second"])
    source.patch({orientation: [[2, "path"]]})
    await view.ready
    const boxes = render()
    expect(boxes.map((box) => box.text)).to.be.equal(["second", "third"])
    const glyph = view.owner.get_one(segments).glyph
    const second = resolve_anchor(glyph, 0, 0.75)!
    expect(boxes[0].position.sx).to.be.equal(second.x)
    expect(boxes[0].position.sy).to.be.equal(second.y)
    expect(boxes[0].angle).to.be.equal(0)
    expect(boxes[1].angle).to.be.equal(upright_angle(resolve_anchor(glyph, 1, 0.5)!.angle!))

    source.stream({
      x0: [0], y0: [3], x1: [1], y1: [4], label: ["fourth"],
      fraction: [0.5], orientation: ["path"],
    })
    filter.indices = [1, 2, 3]
    await view.ready
    expect(render().map((box) => box.text)).to.be.equal(["second", "third", "fourth"])
  })

  for (const reversed of [false, true]) {
    it(`maps signed x/y data offsets at the anchor (reversed=${reversed})`, async () => {
      const range: [number, number] = reversed ? [10, 0] : [0, 10]
      const plot = figure({
        width: 360, height: 240, x_range: range, y_range: range,
        x_axis_type: null, y_axis_type: null,
      })
      const points = plot.scatter([2], [3])
      points.add_labels({value: "moved"}, {
        x_offset: {value: 1, units: "data"}, y_offset: {value: -2, units: "data"},
      })
      using paint = restorable(sinon.stub(TextBox.prototype, "paint"))
      const {view} = await display(plot)
      paint.resetHistory()
      view.export("png")
      const box = paint.firstCall.thisValue as TextBox
      expect(box.position.sx).to.be.equal(view.frame.x_scale.compute(3))
      expect(box.position.sy).to.be.equal(view.frame.y_scale.compute(1))
    })
  }

  it("maps mixed data and screen offsets on nonlinear scales", async () => {
    const plot = figure({
      width: 320, height: 260, x_range: [1, 100], y_range: [1, 100],
      x_axis_type: "log", y_axis_type: "log",
    })
    const points = plot.scatter([10], [10])
    points.add_labels({value: "mixed"}, {
      x_offset: {value: 10, units: "data"}, y_offset: -6,
    })
    points.add_labels({value: "other"}, {x_offset: 8, y_offset: {value: 5, units: "data"}})
    using paint = restorable(sinon.stub(TextBox.prototype, "paint"))
    const {view} = await display(plot)
    paint.resetHistory()
    view.export("png")
    const [mixed, other] = paint.thisValues as TextBox[]
    expect(abs(mixed.position.sx - view.frame.x_scale.compute(20)) < 1e-9).to.be.true
    expect(mixed.position.sy).to.be.equal(view.frame.y_scale.compute(10) + 6)
    expect(other.position.sx).to.be.equal(view.frame.x_scale.compute(10) + 8)
    expect(abs(other.position.sy - view.frame.y_scale.compute(15)) < 1e-9).to.be.true
  })

  for (const reversed of [false, true]) {
    it(`keeps data normal offsets perpendicular locally with unequal scales (reversed=${reversed})`, async () => {
      const plot = figure({
        width: 400, height: 220,
        x_range: reversed ? [10, 0] : [0, 10],
        y_range: reversed ? [10, 0] : [0, 10],
        x_axis_type: null, y_axis_type: null,
      })
      const segments = plot.segment([2], [3], [5], [7])
      segments.add_labels({value: "normal"}, {at: 0.5, normal_offset: {value: 0.5, units: "data"}})
      using paint = restorable(sinon.stub(TextBox.prototype, "paint"))
      const {view} = await display(plot)
      const anchor = resolve_anchor(view.owner.get_one(segments).glyph, 0, 0.5)!
      paint.resetHistory()
      view.export("png")
      const box = paint.firstCall.thisValue as TextBox
      const sx = box.position.sx - anchor.x
      const sy = box.position.sy - anchor.y
      const xscale = view.frame.x_scale
      const yscale = view.frame.y_scale
      const data_dx = xscale.invert(box.position.sx) - xscale.invert(anchor.x)
      const data_dy = yscale.invert(box.position.sy) - yscale.invert(anchor.y)
      expect(abs(hypot(data_dx, data_dy) - 0.5) < 1e-9).to.be.true
      expect(abs(sx*cos(anchor.angle!) + sy*sin(anchor.angle!)) < 1e-9).to.be.true
      expect(sx*sin(anchor.angle!) - sy*cos(anchor.angle!) > 0).to.be.true
    })
  }

  it("measures normal data offsets in data space on logarithmic scales", async () => {
    const plot = figure({
      width: 360, height: 260, x_range: [1, 100], y_range: [1, 100],
      x_axis_type: "log", y_axis_type: "log",
    })
    const segments = plot.segment([5], [10], [20], [50])
    segments.add_labels({value: "normal"}, {at: 0.5, normal_offset: {value: 2, units: "data"}})
    using paint = restorable(sinon.stub(TextBox.prototype, "paint"))
    const {view} = await display(plot)
    const anchor = resolve_anchor(view.owner.get_one(segments).glyph, 0, 0.5)!
    paint.resetHistory()
    view.export("png")
    const box = paint.firstCall.thisValue as TextBox
    const xscale = view.frame.x_scale
    const yscale = view.frame.y_scale
    const data_dx = xscale.invert(box.position.sx) - xscale.invert(anchor.x)
    const data_dy = yscale.invert(box.position.sy) - yscale.invert(anchor.y)
    expect(abs(hypot(data_dx, data_dy) - 2) < 1e-9).to.be.true
    const screen_dx = box.position.sx - anchor.x
    const screen_dy = box.position.sy - anchor.y
    expect(screen_dx*sin(anchor.angle!) - screen_dy*cos(anchor.angle!) > 0).to.be.true
  })

  it("culls distant labels before painting with default rows", async () => {
    const count = 2000
    const x = Array.from({length: count}, (_, i) => i)
    const source = ColumnDataSource.create({data: {x, y: x.map(() => 5), labels: x.map((i) => i + 1)}})
    const plot = fig([200, 200], {
      min_border: 0, x_axis_type: null, y_axis_type: null,
      x_range: Range1d.create({start: -0.25, end: 9.75}), y_range: Range1d.create({start: 0, end: 10}),
    })
    const points = plot.scatter({field: "x"}, {field: "y"}, {size: 4, source})
    points.add_labels("labels")
    const {view} = await display(plot)
    using paint = restorable(sinon.stub(TextBox.prototype, "paint"))

    view.export("png")

    expect(paint.callCount >= 10 && paint.callCount <= 12).to.be.true
    expect((paint.firstCall.thisValue as TextBox).text).to.be.equal("1")
    expect(points.view.masked?.count).to.be.equal(10)
  })

  it("reuses exact offscreen measurements beyond the former text-cache limit while panning", async () => {
    const count = 200_000
    const source = ColumnDataSource.create({
      data: {
        x: Array.from({length: count}, (_, i) => i + 1000),
        y: Array(count).fill(5), label: Array.from({length: count}, (_, i) => `Row ${i}`),
      },
    })
    const plot = figure({
      width: 200, height: 200, x_range: [0, 10], y_range: [0, 10],
      x_axis_type: null, y_axis_type: null,
    })
    plot.scatter({field: "x"}, {field: "y"}, {source}).add_labels("label")
    using measure = restorable(sinon.spy(TextBox, "text_reach"))
    const {view} = await display(plot)
    await document.fonts.ready
    view.export("png")
    expect(measure.callCount >= count).to.be.true
    measure.resetHistory()
    const range = plot.x_range as Range1d
    range.setv({start: 1, end: 11})
    await view.ready
    view.export("png")
    expect(measure.callCount).to.be.equal(0)
    measure.resetHistory()
    source.data = {...source.data, label: Array(count).fill("Repeated")}
    await view.ready
    view.export("png")
    expect(measure.callCount).to.be.equal(1)
  })

  it("invalidates row measurements for text, font, source and transform updates", async () => {
    const source = ColumnDataSource.create({data: {x: [-100], y: [5], label: ["Short"]}})
    const plot = figure({
      width: 200, height: 200, x_range: [0, 10], y_range: [0, 10],
      x_axis_type: null, y_axis_type: null,
    })
    const points = plot.scatter({field: "x"}, {field: "y"}, {source})
    const labels = points.add_labels("label")
    const {view} = await display(plot)
    using measure = restorable(sinon.spy(TextBox, "text_reach"))
    const check = async (update: () => void) => {
      measure.resetHistory()
      update()
      await view.ready
      view.export("png")
      expect(measure.callCount > 0).to.be.true
      measure.resetHistory()
      view.export("png")
      expect(measure.callCount).to.be.equal(0)
    }
    await check(() => source.patch({label: [[0, "A much longer label"]]}))
    await check(() => { labels.text_font_size = "24px" })
    const replacement = ColumnDataSource.create({data: {x: [-100], y: [5], label: ["Replacement"]}})
    await check(() => { points.data_source = replacement })
    await check(() => replacement.stream({x: [-200], y: [5], label: ["Streamed"]}))
    await check(() => { view.el.style.fontSize = "20px" })
    await check(() => labels.transformchange.emit())
    await check(() => labels.exprchange.emit())
  })

  it("retains long labels reaching the frame", async () => {
    const plot = fig([200, 200], {
      min_border: 0, x_axis_type: null, y_axis_type: null,
      x_range: Range1d.create({start: 0, end: 10}), y_range: Range1d.create({start: 0, end: 10}),
    })
    const points = plot.scatter([-4, -3, -4], [3, 5, 7], {size: 4})
    const long_label = "Long label ".repeat(6)
    points.add_labels({value: long_label}, {rows: [0], text_align: "left"})
    const {view} = await display(plot)
    using paint = restorable(sinon.spy(TextBox.prototype, "paint"))

    view.export("png")

    expect(paint.thisValues.map((box: TextBox) => box.text)).to.be.equal([long_label])
    expect(points.view.masked?.count).to.be.equal(0)
  })

  it("paints an offset label from an offscreen row until its source row is filtered", async () => {
    const plot = fig([200, 200], {
      min_border: 0, x_axis_type: null, y_axis_type: null,
      x_range: Range1d.create({start: 0, end: 10}), y_range: Range1d.create({start: 0, end: 10}),
    })
    const filter = IndexFilter.create({indices: [1, 2]})
    const points = plot.scatter([8, -0.75, 5], [5, 5, 5], {size: 4, view: IndexedSubset.create({filter})})
    points.add_labels({value: "offscreen"}, {rows: [1], x_offset: 50, y_offset: 0})
    using paint = restorable(sinon.stub(TextBox.prototype, "paint"))
    const {view} = await display(plot)
    const render = () => {
      paint.resetHistory()
      view.export("png")
      return paint.thisValues as TextBox[]
    }

    const boxes = render()
    expect(boxes.map((box) => box.text)).to.be.equal(["offscreen"])
    expect(boxes[0].position.sx > view.frame.bbox.left).to.be.true
    expect(points.view.masked?.ones()).to.be.equal(Int32Array.of(1))

    const label_point = {type: "point" as const, sx: boxes[0].position.sx, sy: boxes[0].position.sy}
    const grv = view.owner.get_one(points)
    expect(grv.hit_test(label_point)?.indices).to.be.equal([1])

    filter.indices = [2]
    await view.ready
    expect(render()).to.be.equal([])
    expect(grv.hit_test(label_point)?.indices).to.be.equal([])
  })

  it("hit-tests attached labels across point, span, rect, and poly geometries with subset-to-source mapping", async () => {
    const source = ColumnDataSource.create({
      data: {
        x0: [1, 2, 1], y0: [1, 2, 7], x1: [2, 3, 2], y1: [1, 2, 7],
        label: ["Alpha", "Beta", "Gamma target"],
      },
    })
    const filter = IndexFilter.create({indices: [2, 0]})
    const plot = fig([320, 260], {
      min_border: 0, x_axis_type: null, y_axis_type: null,
      x_range: Range1d.create({start: 0, end: 10}),
      y_range: Range1d.create({start: 0, end: 10}),
    })
    const segments = plot.segment({field: "x0"}, {field: "y0"}, {field: "x1"}, {field: "y1"}, {
      source, view: IndexedSubset.create({filter}), line_width: 1,
    })
    const labels = segments.add_labels("label", {
      at: 0.5, x_offset: 90, background_fill_color: "#ffffff", padding: 8,
    })
    using paint = restorable(sinon.stub(TextBox.prototype, "paint"))
    const {view} = await display(plot)
    paint.resetHistory()
    view.export("png")
    const boxes = paint.thisValues as TextBox[]
    expect(boxes.map((box) => box.text)).to.be.equal(["Alpha", "Gamma target"])

    const gamma_box = boxes.find((box) => box.text == "Gamma target")!
    const unpadded = gamma_box._rect()
    const padded = gamma_box.rect(8)
    const grv = view.owner.get_one(segments)

    // Hitting the right-side padded region away from the unpadded text still hits source row 2.
    const edge_sx = unpadded.p2.x + 5
    const center_sy = gamma_box.position.sy
    expect(edge_sx > unpadded.p2.x && edge_sx < padded.p2.x).to.be.true
    expect(grv.hit_test({type: "point", sx: edge_sx, sy: center_sy})?.indices).to.be.equal([2])
    expect(grv.hit_test({type: "span", direction: "h", sx: edge_sx, sy: center_sy})?.indices).to.be.equal([2])
    expect(grv.hit_test({type: "rect", sx0: edge_sx - 1, sx1: edge_sx + 1, sy0: center_sy - 1, sy1: center_sy + 1})?.indices).to.be.equal([2])
    expect(grv.hit_test({
      type: "poly",
      sx: [edge_sx - 1, edge_sx + 2, edge_sx + 2, edge_sx - 1],
      sy: [center_sy - 2, center_sy - 2, center_sy + 2, center_sy + 2],
    })?.indices).to.be.equal([2])

    // Removing the background fill shrinks the hit box to the unpadded text rect.
    labels.background_fill_color = null
    expect(grv.hit_test({type: "point", sx: edge_sx, sy: center_sy})?.indices).to.be.equal([])
    expect(grv.hit_test({type: "point", sx: gamma_box.position.sx, sy: center_sy})?.indices).to.be.equal([2])
  })

  it("hit-tests rotated path-oriented labels accurately", async () => {
    const plot = fig([300, 300], {
      min_border: 0, x_axis_type: null, y_axis_type: null,
      x_range: Range1d.create({start: 0, end: 10}),
      y_range: Range1d.create({start: 0, end: 10}),
    })
    const segments = plot.segment([2], [2], [8], [8], {line_width: 1})
    segments.add_labels({value: "Rotated Label"}, {
      at: 0.5, orientation: "path", normal_offset: 36, text_font_size: "14px",
    })
    using paint = restorable(sinon.stub(TextBox.prototype, "paint"))
    const {view} = await display(plot)
    paint.resetHistory()
    view.export("png")
    const box = paint.firstCall.thisValue as TextBox
    const {p0, p1, p2, p3} = box.rect()
    const grv = view.owner.get_one(segments)

    // Near an interior rotated endpoint: inside the rotated box and far from the host shaft.
    const rotated_sample = {
      sx: box.position.sx + 0.35*(p1.x - p0.x),
      sy: box.position.sy + 0.35*(p1.y - p0.y),
    }
    expect(grv.hit_test({type: "point", ...rotated_sample})?.indices).to.be.equal([0])

    // Inside the axis-aligned bounding box of the rotated text, yet strictly outside the rotated rect.
    const aabb_corner = {
      sx: min(p0.x, p1.x, p2.x, p3.x) + 1,
      sy: min(p0.y, p1.y, p2.y, p3.y) + 1,
    }
    expect(grv.hit_test({type: "point", ...aabb_corner})?.indices).to.be.equal([])

    // Selection rect overlapping only the rotated corner region hits row 0; one outside the rotated edge misses.
    const min_y = min(p0.y, p1.y, p2.y, p3.y)
    expect(grv.hit_test({
      type: "rect",
      sx0: rotated_sample.sx - 2, sx1: rotated_sample.sx + 2,
      sy0: rotated_sample.sy - 2, sy1: rotated_sample.sy + 2,
    })?.indices).to.be.equal([0])
    expect(grv.hit_test({
      type: "rect",
      sx0: aabb_corner.sx - 1, sx1: aabb_corner.sx + 1,
      sy0: min_y, sy1: min_y + 2,
    })?.indices ?? []).to.be.equal([])
  })

  it("never produces hits for hidden, filtered, zero-sized, or empty labels", async () => {
    const source = ColumnDataSource.create({
      data: {
        x: [2, 4, 6, 8],
        y: [5, 5, 5, 5],
        label: ["Visible", "", null, "ZeroAlpha"],
        alpha: [1, 1, 1, 0],
      },
    })
    const filter = IndexFilter.create({indices: [0, 1, 2, 3]})
    const plot = fig([400, 200], {
      min_border: 0, x_axis_type: null, y_axis_type: null,
      x_range: Range1d.create({start: 0, end: 10}),
      y_range: Range1d.create({start: 0, end: 10}),
    })
    const points = plot.scatter({field: "x"}, {field: "y"}, {
      size: 2, source, view: IndexedSubset.create({filter}),
    })
    const labels = points.add_labels("label", {
      y_offset: 40, text_alpha: {field: "alpha"}, text_font_size: "14px",
    })
    const {view} = await display(plot)
    const grv = view.owner.get_one(points)

    const band_rect = (row_x: number) => ({
      type: "rect" as const,
      sx0: view.frame.x_scale.compute(row_x) - 30,
      sx1: view.frame.x_scale.compute(row_x) + 30,
      sy0: view.frame.y_scale.compute(5) - 60,
      sy1: view.frame.y_scale.compute(5) - 20,
    })

    expect(grv.hit_test(band_rect(2))?.indices).to.be.equal([0])
    expect(grv.hit_test(band_rect(4))?.indices).to.be.equal([])
    expect(grv.hit_test(band_rect(6))?.indices).to.be.equal([])
    expect(grv.hit_test(band_rect(8))?.indices).to.be.equal([])

    labels.visible = false
    expect(grv.hit_test(band_rect(2))?.indices).to.be.equal([])

    labels.visible = true
    labels.text_color = null
    expect(grv.hit_test(band_rect(2))?.indices).to.be.equal([])

    labels.text_color = "black"
    labels.text_font_size = "0px"
    expect(grv.hit_test(band_rect(2))?.indices).to.be.equal([])

    labels.text_font_size = "14px"
    filter.indices = [1, 2, 3]
    await view.ready
    expect(grv.hit_test(band_rect(2))?.indices).to.be.equal([])

    filter.indices = [0]
    await view.ready
    points.visible = false
    expect(grv.hit_test(band_rect(2))).to.be.null
  })

  it("supports HoverTool, TapTool, BoxSelectTool, and LassoSelectTool through attached labels", async () => {
    const hover = HoverTool.create({tooltips: [["name", "@name"]]})
    const tap = TapTool.create()
    const box = BoxSelectTool.create()
    const lasso = LassoSelectTool.create()
    const source = ColumnDataSource.create({
      data: {
        x0: [2, 2], y0: [3, 7], x1: [4, 4], y1: [3, 7],
        name: ["BottomLabel", "TopLabel"],
      },
    })
    const plot = fig([360, 260], {
      min_border: 0, x_axis_type: null, y_axis_type: null,
      x_range: Range1d.create({start: 0, end: 10}),
      y_range: Range1d.create({start: 0, end: 10}),
      tools: [hover, tap, box, lasso],
      active_tap: tap,
      active_drag: box,
    })
    const segments = plot.segment({field: "x0"}, {field: "y0"}, {field: "x1"}, {field: "y1"}, {
      source, line_width: 1,
    })
    segments.add_labels("name", {at: 0.5, x_offset: 110, text_font_size: "14px"})
    using paint = restorable(sinon.spy(TextBox.prototype, "paint"))
    const {view} = await display(plot)
    const [bottom_box, top_box] = paint.thisValues as TextBox[]
    const actions = new PlotActions(view, {units: "screen"})
    const hover_view = view.owner.get_one(hover)

    await actions.hover(xy(top_box.position.sx, top_box.position.sy))
    expect(hover_view._current_entries.map((entry) => entry.vars.index)).to.be.equal([1])

    await actions.tap(xy(bottom_box.position.sx, bottom_box.position.sy))
    expect(source.selected.indices).to.be.equal([0])

    // Both selected row 0 and nonselected row 1 labels stay hit-testable after selection repaint.
    await view.ready
    view.export("png")
    const grv = view.owner.get_one(segments)
    expect(grv.hit_test({type: "point", sx: top_box.position.sx, sy: top_box.position.sy})?.indices).to.be.equal([1])
    expect(grv.hit_test({type: "point", sx: bottom_box.position.sx, sy: bottom_box.position.sy})?.indices).to.be.equal([0])

    await actions.pan(
      xy(top_box.position.sx - 10, top_box.position.sy - 6),
      xy(top_box.position.sx + 10, top_box.position.sy + 6),
    )
    expect(source.selected.indices).to.be.equal([1])

    box.active = false
    lasso.active = true
    const {p0, p1, p2, p3} = bottom_box.rect()
    const poly = [
      xy(p0.x - 4, p0.y - 4),
      xy(p1.x + 4, p1.y - 4),
      xy(p2.x + 4, p2.y + 4),
      xy(p3.x - 4, p3.y + 4),
      xy(p0.x - 4, p0.y - 4),
    ]
    await actions.pan_along({type: "poly", xys: poly})
    expect(source.selected.indices).to.be.equal([0])
  })

  it("supports HoverTool on MultiLine, Bezier, and GraphRenderer attached labels", async () => {
    const hover_bezier = HoverTool.create({tooltips: [["label", "@label"]]})
    const hover_multi = HoverTool.create({tooltips: [["label", "@label"]]})
    const hover_graph = HoverTool.create({tooltips: [["label", "@label"]]})
    const plot = fig([340, 260], {
      min_border: 0, x_axis_type: null, y_axis_type: null,
      x_range: Range1d.create({start: 0, end: 10}),
      y_range: Range1d.create({start: 0, end: 10}),
      tools: [hover_bezier, hover_multi, hover_graph],
    })
    const bezier = plot.bezier({
      x0: [1], y0: [2], x1: [3], y1: [2], cx0: [1], cy0: [3], cx1: [3], cy1: [3],
      source: {label: ["BezierEdge"]},
    })
    bezier.add_labels("label", {at: 0.5, x_offset: 120, text_font_size: "14px"})
    hover_bezier.renderers = [bezier]

    const multi = plot.multi_line({
      xs: [[1, 3]], ys: [[4, 4]],
      source: {label: ["MultiEdge"]},
    })
    multi.add_labels("label", {at: 0.5, x_offset: 120, text_font_size: "14px"})
    hover_multi.renderers = [multi]

    const node_source = ColumnDataSource.create({data: {index: [0, 1]}})
    const edge_source = ColumnDataSource.create({data: {start: [0], end: [1], label: ["GraphEdgeLabel"]}})
    const graph = GraphRenderer.create({
      node_renderer: GlyphRenderer.create({glyph: Scatter.create(), data_source: node_source}),
      edge_renderer: GlyphRenderer.create({glyph: MultiLine.create(), data_source: edge_source}),
      layout_provider: StaticLayoutProvider.create({
        graph_layout: new Map([[0, [2, 7]], [1, [5, 8]]]),
      }),
      inspection_policy: EdgesOnly.create(),
    })
    graph.add_edge_labels("label", {y_offset: 30, text_font_size: "14px"})
    plot.add_renderers(graph)
    hover_graph.renderers = [graph]

    using paint = restorable(sinon.spy(TextBox.prototype, "paint"))
    const {view} = await display(plot)
    const boxes = paint.thisValues as TextBox[]
    const bezier_box = boxes.find((box) => box.text == "BezierEdge")!
    const multi_box = boxes.find((box) => box.text == "MultiEdge")!
    const graph_box = boxes.find((box) => box.text == "GraphEdgeLabel")!
    const actions = new PlotActions(view, {units: "screen"})

    await actions.hover(xy(bezier_box.position.sx, bezier_box.position.sy))
    expect(view.owner.get_one(hover_bezier)._current_entries.map((entry) => entry.vars.index)).to.be.equal([0])

    await actions.hover(xy(multi_box.position.sx, multi_box.position.sy))
    expect(view.owner.get_one(hover_multi)._current_entries.map((entry) => entry.vars.index)).to.be.equal([0])

    await actions.hover(xy(graph_box.position.sx, graph_box.position.sy))
    expect(view.owner.get_one(hover_graph)._current_entries.map((entry) => entry.vars.index)).to.be.equal([0])
  })

  it("reuses retained hit geometry and stays synchronized across source, layout, font, and placement changes", async () => {
    const source = ColumnDataSource.create({
      data: {
        x: [2], y: [5], label: ["Hi"],
      },
    })
    const x_range = Range1d.create({start: 0, end: 10})
    const plot = fig([400, 260], {
      min_border: 0, x_axis_type: null, y_axis_type: null,
      x_range, y_range: Range1d.create({start: 0, end: 10}),
    })
    const points = plot.scatter({field: "x"}, {field: "y"}, {size: 4, source})
    const labels = points.add_labels("label", {
      x_offset: 60, y_offset: 0, text_font_size: "1em",
    })
    const {view} = await display(plot)
    const grv = view.owner.get_one(points)
    using sync = restorable(sinon.spy(grv, "sync_attachment_hits"))
    using measure = restorable(sinon.spy(TextBox, "text_reach"))

    // Initial retained hit geometry avoids re-syncing across repeated hit tests.
    const sx0 = view.frame.x_scale.compute(2) + 60
    const sy0 = view.frame.y_scale.compute(5)
    expect(grv.hit_test({type: "point", sx: sx0, sy: sy0})?.indices).to.be.equal([0])
    expect(grv.hit_test({type: "point", sx: sx0 + 1, sy: sy0})?.indices).to.be.equal([0])
    expect(sync.callCount).to.be.equal(0)
    expect(measure.callCount).to.be.equal(0)

    // Placement change invalidates and updates retained geometry immediately.
    labels.x_offset = 140
    expect(grv.hit_test({type: "point", sx: sx0, sy: sy0})?.indices).to.be.equal([])
    expect(grv.hit_test({type: "point", sx: view.frame.x_scale.compute(2) + 140, sy: sy0})?.indices).to.be.equal([0])
    expect(sync.callCount).to.be.equal(1)

    // Source update synchronizes retained geometry after source change.
    source.patch({x: [[0, 4]], label: [[0, "Wide"]]})
    await view.ready
    const sx1 = view.frame.x_scale.compute(4) + 140
    expect(grv.hit_test({type: "point", sx: sx0, sy: sy0})?.indices).to.be.equal([])
    expect(grv.hit_test({type: "point", sx: sx1, sy: sy0})?.indices).to.be.equal([0])

    // Font update via host base CSS size synchronizes relative label dimensions.
    expect(grv.hit_test({type: "point", sx: sx1, sy: sy0 - 16})?.indices).to.be.equal([])
    view.el.style.fontSize = "40px"
    expect(grv.hit_test({type: "point", sx: sx1, sy: sy0 - 16})?.indices).to.be.equal([0])

    // Range and layout updates synchronize mapped label positions.
    x_range.setv({start: 3, end: 13})
    const sx2 = view.frame.x_scale.compute(4) + 140
    expect(grv.hit_test({type: "point", sx: sx1, sy: sy0})?.indices).to.be.equal([])
    expect(grv.hit_test({type: "point", sx: sx2, sy: sy0})?.indices).to.be.equal([0])

    plot.height = 100
    await view.ready
    const sy3 = view.frame.y_scale.compute(5)
    expect(sy3 != sy0).to.be.true
    expect(grv.hit_test({type: "point", sx: sx2, sy: sy0})?.indices).to.be.equal([])
    expect(grv.hit_test({type: "point", sx: sx2, sy: sy3})?.indices).to.be.equal([0])
  })

  it("evaluates offset and visual expressions over view.indices", async () => {
    const data_source = ColumnDataSource.create({
      data: {
        x: [5, 5, 5],
        y: [2, 5, 8],
        values: [10, 20, 30],
        widths: [1, 2, 3],
        labels: ["a", "b", "c"],
      },
    })
    const filter = IndexFilter.create({indices: [0, 2]})
    const plot = fig([300, 200], {
      min_border: 0, x_axis_type: null, y_axis_type: null,
      x_range: Range1d.create({start: 0, end: 10}),
      y_range: Range1d.create({start: 0, end: 10}),
    })
    const points = plot.scatter({field: "x"}, {field: "y"}, {source: data_source, view: IndexedSubset.create({filter})})
    points.add_labels("labels", {
      at: "center",
      x_offset: {expr: CumSum.create({field: "values"})},
      text_outline_width: {expr: CumSum.create({field: "widths"})},
    })
    using paint = restorable(sinon.stub(TextBox.prototype, "paint"))
    const {view} = await display(plot)
    const render = () => {
      paint.resetHistory()
      view.export("png")
      return paint.thisValues as TextBox[]
    }

    const base_x = view.frame.x_scale.compute(5)
    const boxes = render()
    expect(boxes.map((box) => box.text)).to.be.equal(["a", "c"])
    expect(boxes[0].position.sx).to.be.similar(base_x + 10)
    expect(boxes[1].position.sx).to.be.similar(base_x + 40)
    expect(boxes.map((box) => box.outline_width)).to.be.equal([1, 4])

    filter.indices = [1, 2]
    await view.ready
    const updated = render()
    expect(updated.map((box) => box.text)).to.be.equal(["b", "c"])
    expect(updated[0].position.sx).to.be.similar(base_x + 20)
    expect(updated[1].position.sx).to.be.similar(base_x + 50)
    expect(updated.map((box) => box.outline_width)).to.be.equal([2, 5])
  })

  for (const kind of ["line", "step"] as const) {
    it(`matches painted labels during hit-cache rebuilds on filtered ${kind} renderers`, async () => {
      const source = ColumnDataSource.create({
        data: {
          x: [1, 4, 8],
          y: [5, 5, 5],
          label: ["L0", "L1", "L2"],
        },
      })
      const filter = IndexFilter.create({indices: [0, 2]})
      const glyph = kind == "line"
        ? Line.create({x: {field: "x"}, y: {field: "y"}})
        : Step.create({x: {field: "x"}, y: {field: "y"}})
      const hover_glyph = kind == "line"
        ? Line.create({x: {field: "x"}, y: {field: "y"}, line_color: "green"})
        : Step.create({x: {field: "x"}, y: {field: "y"}, line_color: "green"})
      const renderer = GlyphRenderer.create({
        glyph,
        hover_glyph,
        data_source: source,
        view: IndexedSubset.create({filter}),
      })
      const labels = renderer.add_labels("label", {
        at: "center",
        y_offset: 36,
        text_font_size: "14px",
        padding: 4,
      })
      const plot = fig([400, 260], {
        min_border: 0,
        x_axis_type: null,
        y_axis_type: null,
        x_range: Range1d.create({start: 0, end: 10}),
        y_range: Range1d.create({start: 0, end: 10}),
        renderers: [renderer],
      })

      using paint = restorable(sinon.stub(TextBox.prototype, "paint"))
      const {view} = await display(plot)
      const grv = view.owner.get_one(renderer)
      const sy = view.frame.y_scale.compute(5)
      const sx0 = view.frame.x_scale.compute(1)
      const sx2 = view.frame.x_scale.compute(8)

      const painted_texts = () => {
        paint.resetHistory()
        view.export("png")
        return (paint.thisValues as TextBox[]).map((box) => box.text)
      }

      // Initial paint only renders the pass indices passed for the filtered Line/Step.
      expect(painted_texts()).to.be.equal(["L0"])
      expect(grv.hit_test({type: "point", sx: sx0, sy: sy - 36})?.indices).to.be.equal([0])
      expect(grv.hit_test({type: "point", sx: sx2, sy: sy - 36})?.indices).to.be.equal([])

      // Cache invalidation via placement change before repaint must rebuild the same label set.
      labels.y_offset = 44
      expect(grv.hit_test({type: "point", sx: sx0, sy: sy - 44})?.indices).to.be.equal([0])
      expect(grv.hit_test({type: "point", sx: sx2, sy: sy - 44})?.indices).to.be.equal([])
      await view.ready
      expect(painted_texts()).to.be.equal(["L0"])

      // Hover-only and selection + inspection states must also match between immediate rebuild and repaint.
      source.inspected.indices = [0]
      labels.y_offset = 52
      expect(grv.hit_test({type: "point", sx: sx0, sy: sy - 52})?.indices).to.be.equal([0])
      expect(grv.hit_test({type: "point", sx: sx2, sy: sy - 52})?.indices).to.be.equal([])
      await view.ready
      expect(painted_texts()).to.be.equal(["L0"])

      source.selected.indices = [0]
      expect(grv.hit_test({type: "point", sx: sx0, sy: sy - 52})?.indices).to.be.equal([0])
      expect(grv.hit_test({type: "point", sx: sx2, sy: sy - 52})?.indices).to.be.equal([])
      await view.ready
      expect(painted_texts()).to.be.equal(["L0", "L0"])
    })
  }
})
