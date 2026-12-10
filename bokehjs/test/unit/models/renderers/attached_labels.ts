import * as sinon from "sinon"

import {expect} from "#framework/assertions"
import {display, fig} from "#framework/layouts"
import {restorable} from "#framework/util"

import {figure} from "@bokehjs/api/plotting"
import type {ArcView} from "@bokehjs/models/glyphs/arc"
import {attachment_anchor, resolve_anchor} from "@bokehjs/models/renderers/attachment_anchor"
import {upright_angle} from "@bokehjs/models/renderers/label_layout"
import {TextBox} from "@bokehjs/core/graphics"
import {
  BoxAnnotation, ColumnDataSource, CumSum, GlyphRenderer, GraphDataSource, GraphRenderer,
  IndexFilter, IndexedSubset, Label, Range1d, Scatter, StaticLayoutProvider, VBar,
} from "@bokehjs/models"

const {abs, cos, hypot, PI, round, sin} = Math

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

    filter.indices = [2]
    await view.ready
    expect(render()).to.be.equal([])
  })

  it("paints labels at a separate render level above later glyph renderers", async () => {
    const plot = fig([240, 200], {
      min_border: 0, x_axis_type: null, y_axis_type: null,
      x_range: Range1d.create({start: 0, end: 10}), y_range: Range1d.create({start: 0, end: 10}),
    })
    const first = plot.scatter([5], [5], {size: 6, fill_color: "navy", line_color: null})
    const labels = first.add_labels({value: "TOP"}, {
      text_font_size: "18px", text_font_style: "bold",
      text_color: "#ff0000", background_fill_color: "#ff0000", padding: 6,
    })
    const second = plot.rect({x: [5], y: [5], width: 8, height: 8, fill_color: "#0000ff", line_color: null})

    const {view} = await display(plot)
    const center_pixel = () => {
      const layer = view.export("png")
      const cx = round(view.frame.x_scale.compute(5)*layer.pixel_ratio)
      const cy = round(view.frame.y_scale.compute(5)*layer.pixel_ratio)
      const [r, g, b] = layer.ctx.getImageData(cx, cy, 1, 1).data
      return [r, g, b]
    }

    // Inline labels (level=null) paint with first renderer, so second covers them in blue.
    expect(center_pixel()).to.be.equal([0, 0, 255])

    labels.level = "annotation"
    await view.ready
    expect(center_pixel()).to.be.equal([255, 0, 0])

    // Overlay labels paint onto the overlays layer above primary renderers and clear cleanly when moved back.
    labels.level = "overlay"
    await view.ready
    expect(center_pixel()).to.be.equal([255, 0, 0])
    const overlay_cx = round(view.frame.x_scale.compute(5)*view.canvas_view.overlays.pixel_ratio)
    const overlay_cy = round(view.frame.y_scale.compute(5)*view.canvas_view.overlays.pixel_ratio)
    const overlay_before = [...view.canvas_view.overlays.ctx.getImageData(overlay_cx, overlay_cy, 1, 1).data]
    expect(overlay_before[0]).to.be.equal(255)
    expect(overlay_before[3]).to.be.equal(255)

    labels.level = null
    await view.ready
    expect(center_pixel()).to.be.equal([0, 0, 255])
    const overlay_after = [...view.canvas_view.overlays.ctx.getImageData(overlay_cx, overlay_cy, 1, 1).data]
    expect(overlay_after[3]).to.be.equal(0)

    expect(second.level).to.be.equal("glyph")
  })

  it("orders attachments by level, renderer order, and attachment order across state and visibility changes", async () => {
    const plot = fig([260, 200], {
      min_border: 0, x_axis_type: null, y_axis_type: null,
      x_range: Range1d.create({start: 0, end: 10}), y_range: Range1d.create({start: 0, end: 10}),
    })
    const calls: string[] = []

    const source = ColumnDataSource.create({data: {x: [-1, 5], y: [5, 5], label: ["offscreen", "main"]}})
    const filter = IndexFilter.create({indices: [0, 1]})
    const hover_glyph = Scatter.create({fill_color: "green"})
    const r1 = GlyphRenderer.create({
      glyph: Scatter.create({fill_color: "navy"}),
      hover_glyph,
      data_source: source,
      view: IndexedSubset.create({filter}),
    })
    const l_under = r1.add_labels({value: "under"}, {rows: [1], level: "underlay"})
    const l_inline = r1.add_labels({value: "inline"}, {rows: [1]})
    const l_ann1 = r1.add_labels("label", {x_offset: 30, level: "annotation"})
    const l_ann2 = r1.add_labels({value: "ann2"}, {rows: [1], level: "annotation"})
    const r2 = plot.scatter([5], [5])
    r2.add_labels({value: "r2_ann"}, {level: "annotation"})
    const plot_label = Label.create({x: 5, y: 5, text: "plot_ann", level: "annotation"})
    const box = BoxAnnotation.create({left: 2, right: 8, bottom: 2, top: 8, level: "annotation"})
    plot.renderers = [r1, r2]
    plot.add_layout(plot_label)
    plot.add_layout(box)

    const {view} = await display(plot)
    const r1v = view.owner.get_one(r1)
    const r2v = view.owner.get_one(r2)
    const plot_label_v = view.owner.get_one(plot_label)
    const box_v = view.owner.get_one(box)

    const stub_glyph = (glyph: {paint: (...args: any[]) => void}, tag: string) =>
      restorable(sinon.stub(glyph, "paint").callsFake((_ctx, indices: Int32Array) => {
        if (indices.length > 0) {
          calls.push(tag)
        }
      }))

    using gp1 = stub_glyph(r1v.glyph, "r1:glyph")
    using gp1h = stub_glyph(r1v.hover_glyph!, "r1:hover")
    using gp1s = stub_glyph(r1v.selection_glyph, "r1:sel")
    using gp1n = stub_glyph(r1v.nonselection_glyph, "r1:nonsel")
    using gp2 = restorable(sinon.stub(r2v.glyph, "paint").callsFake(() => { calls.push("r2:glyph") }))
    using plp = restorable(sinon.stub(plot_label_v, "paint").callsFake(() => { calls.push("plot_label") }))
    using bp = restorable(sinon.stub(box_v, "paint").callsFake(() => { calls.push("box") }))
    using tbp = restorable(sinon.stub(TextBox.prototype, "paint").callsFake(function(this: TextBox) {
      calls.push(`text:${this.text}`)
    }))
    void [gp1, gp1h, gp1s, gp1n, gp2, plp, bp, tbp]

    const render = () => {
      calls.length = 0
      view.export("png")
      return [...calls]
    }

    expect(render()).to.be.equal([
      "text:under",
      "r1:glyph",
      "text:inline",
      "r2:glyph",
      "text:offscreen",
      "text:main",
      "text:ann2",
      "text:r2_ann",
      "plot_label",
      "box",
    ])

    // Reordering attachments updates deferred paint order within the same host and level.
    r1.attachments = [l_under, l_inline, l_ann2, l_ann1]
    await view.ready
    expect(render()).to.be.equal([
      "text:under",
      "r1:glyph",
      "text:inline",
      "r2:glyph",
      "text:ann2",
      "text:offscreen",
      "text:main",
      "text:r2_ann",
      "plot_label",
      "box",
    ])

    // Preserves host filtering, selection, and hover state behavior.
    // Row 0 is offscreen so only its deferred label paints during selection; row 1 is onscreen.
    source.selected.indices = [0]
    await view.ready
    expect(render()).to.be.equal([
      "text:under",
      "r1:nonsel",
      "text:inline",
      "r2:glyph",
      "text:ann2",
      "text:main",
      "text:offscreen",
      "text:r2_ann",
      "plot_label",
      "box",
    ])

    source.selected.indices = [1]
    await view.ready
    expect(render()).to.be.equal([
      "text:under",
      "r1:sel",
      "text:inline",
      "r2:glyph",
      "text:ann2",
      "text:offscreen",
      "text:main",
      "text:r2_ann",
      "plot_label",
      "box",
    ])

    source.selected.indices = [0]
    source.inspected.indices = [1]
    await view.ready
    expect(render()).to.be.equal([
      "text:under",
      "r1:hover",
      "text:inline",
      "r2:glyph",
      "text:ann2",
      "text:offscreen",
      "text:main",
      "text:r2_ann",
      "plot_label",
      "box",
    ])

    filter.indices = [0]
    source.inspected.indices = []
    await view.ready
    expect(render()).to.be.equal([
      "r2:glyph",
      "text:offscreen",
      "text:r2_ann",
      "plot_label",
      "box",
    ])

    // Hiding the host suppresses its deferred labels as well.
    r1.visible = false
    await view.ready
    expect(render()).to.be.equal([
      "r2:glyph",
      "text:r2_ann",
      "plot_label",
      "box",
    ])
  })

  it("clips deferred labels consistently with the host renderer's frame clipping", async () => {
    const plot = fig([280, 200], {
      min_border: 60, x_axis_type: null, y_axis_type: null,
      x_range: Range1d.create({start: 0, end: 10}), y_range: Range1d.create({start: 0, end: 10}),
    })
    // Point at x = -1.5 sits in the left canvas margin outside frame.bbox, inside canvas.bbox.
    const points = plot.scatter([-1.5, 5], [5, 5], {size: 4})
    points.add_labels({value: "MARGIN"}, {
      rows: [0], level: "annotation",
      background_fill_color: "#00aa00", text_color: "#00aa00", padding: 6,
    })
    points.add_labels({value: "INSIDE"}, {
      rows: [1], level: "annotation",
      background_fill_color: "#ff0000", text_color: "#ff0000", padding: 6,
    })

    const {view} = await display(plot)
    const layer = view.export("png")
    const scale = layer.pixel_ratio

    const mx = round(view.frame.x_scale.compute(-1.5)*scale)
    const my = round(view.frame.y_scale.compute(5)*scale)
    expect(mx < view.frame.bbox.left*scale).to.be.true
    const margin_pixel = [...layer.ctx.getImageData(mx, my, 1, 1).data]
    expect(margin_pixel[1]).to.not.be.equal(170)

    const ix = round(view.frame.x_scale.compute(5)*scale)
    const iy = round(view.frame.y_scale.compute(5)*scale)
    const inside_pixel = [...layer.ctx.getImageData(ix, iy, 1, 1).data]
    expect(inside_pixel.slice(0, 3)).to.be.equal([255, 0, 0])
  })

  it("paints GraphRenderer node and edge labels at a separate level above graph marks", async () => {
    const graph = GraphRenderer.create({
      data_source: GraphDataSource.create({
        nodes: ColumnDataSource.create({data: {index: [0, 1], name: ["N0", "N1"]}}),
        edges: ColumnDataSource.create({data: {start: [0], end: [1], weight: ["E0"]}}),
      }),
      layout_provider: StaticLayoutProvider.create({graph_layout: new Map([[0, [0, 0]], [1, [1, 1]]])}),
    })
    graph.add_edge_labels("weight", {level: "annotation"})
    graph.add_node_labels("name", {rows: [0], level: "annotation"})
    const later = Scatter.create({x: 0.5, y: 0.5})
    const r2 = GlyphRenderer.create({glyph: later, data_source: ColumnDataSource.create({data: {}})})
    const plot = fig([240, 200], {
      min_border: 0, x_axis_type: null, y_axis_type: null,
      renderers: [graph, r2],
      x_range: Range1d.create({start: -1, end: 2}), y_range: Range1d.create({start: -1, end: 2}),
    })

    const {view} = await display(plot)
    const gv = view.owner.get_one(graph)
    const r2v = view.owner.get_one(r2)
    const calls: string[] = []
    using ep = restorable(sinon.stub(gv.edge_view.glyph, "paint").callsFake(() => { calls.push("edges") }))
    using np = restorable(sinon.stub(gv.node_view.glyph, "paint").callsFake(() => { calls.push("nodes") }))
    using lp = restorable(sinon.stub(r2v.glyph, "paint").callsFake(() => { calls.push("later") }))
    using tbp = restorable(sinon.stub(TextBox.prototype, "paint").callsFake(function(this: TextBox) {
      calls.push(`label:${this.text}`)
    }))
    void [ep, np, lp, tbp]

    const render = () => {
      calls.length = 0
      view.export("png")
      return [...calls]
    }

    expect(render()).to.be.equal(["edges", "nodes", "later", "label:E0", "label:N0"])

    graph.edge_renderer.visible = false
    await view.ready
    expect(render()).to.be.equal(["nodes", "later", "label:N0"])

    graph.visible = false
    await view.ready
    expect(render()).to.be.equal(["later"])
  })

  it("maps and paints a deferred label when its target level precedes the host renderer's level", async () => {
    const plot = fig([240, 200], {
      min_border: 0, x_axis_type: null, y_axis_type: null,
      x_range: Range1d.create({start: 0, end: 10}), y_range: Range1d.create({start: 0, end: 10}),
    })
    const host = plot.scatter([5], [5], {level: "overlay"})
    host.add_labels({value: "early"}, {level: "glyph"})

    const {view} = await display(plot)
    const hv = view.owner.get_one(host)
    const calls: string[] = []
    using hp = restorable(sinon.stub(hv.glyph, "paint").callsFake(() => { calls.push("host:overlay") }))
    using tbp = restorable(sinon.stub(TextBox.prototype, "paint").callsFake(function(this: TextBox) {
      calls.push(`label:${this.text}@${round(this.position.sx)}`)
    }))
    void [hp, tbp]

    view.export("png")
    const expected_sx = round(view.frame.x_scale.compute(5))
    expect(calls).to.be.equal([`label:early@${expected_sx}`, "host:overlay"])
  })

  it("clears overlay pixels when moving GraphRenderer attached labels back to inline level", async () => {
    const graph = GraphRenderer.create({
      data_source: GraphDataSource.create({
        nodes: ColumnDataSource.create({data: {index: [0, 1], name: ["N0", "N1"]}}),
        edges: ColumnDataSource.create({data: {start: [0], end: [1], weight: ["E0"]}}),
      }),
      layout_provider: StaticLayoutProvider.create({
        graph_layout: new Map([[0, [0, 0]], [1, [10, 10]]]),
      }),
    })
    const edge_labels = graph.add_edge_labels("weight", {
      level: "overlay",
      text_font_size: "18px",
      text_font_style: "bold",
      text_color: "#ff0000",
      background_fill_color: "#ff0000",
      padding: 6,
    })
    const plot = fig([240, 200], {
      min_border: 0, x_axis_type: null, y_axis_type: null,
      x_range: Range1d.create({start: 0, end: 10}), y_range: Range1d.create({start: 0, end: 10}),
    })
    const cover = plot.rect({x: [5], y: [5], width: 8, height: 8, fill_color: "#0000ff", line_color: null})
    plot.renderers = [graph, cover]

    const {view} = await display(plot)
    const center_pixel = () => {
      const layer = view.export("png")
      const cx = round(view.frame.x_scale.compute(5)*layer.pixel_ratio)
      const cy = round(view.frame.y_scale.compute(5)*layer.pixel_ratio)
      const [r, g, b] = layer.ctx.getImageData(cx, cy, 1, 1).data
      return [r, g, b]
    }
    const overlay_pixel = () => {
      const {overlays} = view.canvas_view
      const ox = round(view.frame.x_scale.compute(5)*overlays.pixel_ratio)
      const oy = round(view.frame.y_scale.compute(5)*overlays.pixel_ratio)
      return [...overlays.ctx.getImageData(ox, oy, 1, 1).data]
    }

    expect(center_pixel()).to.be.equal([255, 0, 0])
    expect(overlay_pixel()[0]).to.be.equal(255)
    expect(overlay_pixel()[3]).to.be.equal(255)

    edge_labels.level = null
    await view.ready
    expect(center_pixel()).to.be.equal([0, 0, 255])
    expect(overlay_pixel()[3]).to.be.equal(0)

    // Even when invalidation arrives with the child renderer view directly, the host's overlay is still cleared.
    edge_labels.level = "overlay"
    await view.ready
    expect(overlay_pixel()[3]).to.be.equal(255)

    const gv = view.owner.get_one(graph)
    {
      using _ = restorable(sinon.stub(gv.edge_view, "request_paint"))
      edge_labels.level = null
    }
    view.request_paint(gv.edge_view)
    await view.ready
    expect(center_pixel()).to.be.equal([0, 0, 255])
    expect(overlay_pixel()[3]).to.be.equal(0)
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
})
