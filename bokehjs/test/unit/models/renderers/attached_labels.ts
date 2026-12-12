import * as sinon from "sinon"

import {expect} from "#framework/assertions"
import {display, fig} from "#framework/layouts"
import {restorable} from "#framework/util"

import {figure} from "@bokehjs/api/plotting"
import type {ArcView} from "@bokehjs/models/glyphs/arc"
import {attachment_anchor, resolve_anchor} from "@bokehjs/models/renderers/attachment_anchor"
import {upright_angle} from "@bokehjs/models/renderers/label_layout"
import {TextBox} from "@bokehjs/core/graphics"
import {IndexedSubset, ColumnDataSource, CumSum, GlyphRenderer, IndexFilter, Range1d, VBar} from "@bokehjs/models"

const {abs, cos, hypot, PI, sin} = Math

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

  it("places arc labels at explicit coordinates with path orientation", async () => {
    const source = ColumnDataSource.create({
      data: {
        x: [0, 1], y: [0, 0], radius: [1, 1.5], start: [0, 0], end: [PI/2, PI/2],
        label: ["first", "second"], label_x: [2, 4], label_y: [3, 2],
      },
    })
    const plot = figure({
      width: 320, height: 280, x_range: [-2, 5], y_range: [-2, 5],
      x_axis_type: null, y_axis_type: null,
    })
    const arcs = plot.arc({field: "x"}, {field: "y"}, {field: "radius"},
      {field: "start"}, {field: "end"}, {source})
    arcs.add_labels("label", {x: {field: "label_x"}, y: {field: "label_y"}, at: "middle", orientation: "path"})
    using paint = restorable(sinon.stub(TextBox.prototype, "paint"))
    const {view} = await display(plot)
    paint.resetHistory()
    view.export("png")
    const boxes = paint.thisValues as TextBox[]
    const glyph = view.owner.get_one(arcs).glyph as ArcView
    expect(boxes.map((box) => box.text)).to.be.equal(["first", "second"])
    for (let i = 0, n = boxes.length; i < n; i++) {
      const box = boxes[i]
      expect(box.position.sx).to.be.equal(view.frame.x_scale.compute(source.get_array<number>("label_x")[i]))
      expect(box.position.sy).to.be.equal(view.frame.y_scale.compute(source.get_array<number>("label_y")[i]))
      const anchor = resolve_anchor(glyph, i, "middle")!
      expect(box.angle).to.be.equal(upright_angle(anchor.angle!))
    }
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

  it("places explicit coordinates per Line row and preserves source mapping", async () => {
    const source = ColumnDataSource.create({
      data: {
        x: [0, 1, 2, 3], y: [0, 1, 0, 1], label_x: [2, 3, 4, 5], label_y: [2, 3, 4, 5],
        label: ["zero", "one", "two", "three"], fraction: [0.2, 0.4, 0.6, 0.8],
      },
    })
    const filter = IndexFilter.create({indices: [1, 2, 3]})
    const plot = figure({
      width: 320, height: 260, x_range: [-1, 7], y_range: [-1, 7],
      x_axis_type: null, y_axis_type: null,
    })
    const line = plot.line({field: "x"}, {field: "y"}, {source, view: IndexedSubset.create({filter})})
    line.add_labels("label", {
      x: {field: "label_x"}, y: {field: "label_y"}, at: "middle", rows: [1, 3, 4],
      orientation: "path",
    })
    using paint = restorable(sinon.stub(TextBox.prototype, "paint"))
    const {view} = await display(plot)
    const render = () => {
      paint.resetHistory()
      view.export("png")
      return paint.thisValues as TextBox[]
    }
    let boxes = render()
    expect(boxes.map((box) => box.text)).to.be.equal(["one", "three"])
    expect(boxes[0].position.sx).to.be.equal(view.frame.x_scale.compute(3))
    expect(boxes[0].position.sy).to.be.equal(view.frame.y_scale.compute(3))
    expect(boxes[0].angle != null && boxes[0].angle != 0).to.be.true

    source.patch({label_x: [[3, 6]], label_y: [[3, 6]]})
    filter.indices = [3]
    await view.ready
    boxes = render()
    expect(boxes.map((box) => box.text)).to.be.equal(["three"])
    expect(boxes[0].position.sx).to.be.equal(view.frame.x_scale.compute(6))
    expect(boxes[0].position.sy).to.be.equal(view.frame.y_scale.compute(6))

    source.stream({x: [4], y: [0], label_x: [7], label_y: [6], label: ["four"], fraction: [0.9]})
    filter.indices = [3, 4]
    await view.ready
    boxes = render()
    expect(boxes.map((box) => box.text)).to.be.equal(["three", "four"])
    expect(boxes[1].position.sx).to.be.equal(view.frame.x_scale.compute(7))
    expect(boxes[1].position.sy).to.be.equal(view.frame.y_scale.compute(6))
  })

  it("uses per-row Line anchors with explicit coordinates and field at", async () => {
    const source = ColumnDataSource.create({
      data: {
        x: [0, 1, 2], y: [0, 1, 0], label_x: [3, 4, 5], label_y: [3, 4, 5],
        label: ["a", "b", "c"], fraction: [0, 0.5, 1],
      },
    })
    const plot = figure({
      width: 320, height: 260, x_range: [-1, 6], y_range: [-1, 6],
      x_axis_type: null, y_axis_type: null,
    })
    const line = plot.line({field: "x"}, {field: "y"}, {source})
    line.add_labels("label", {
      x: {field: "label_x"}, y: {field: "label_y"}, at: {field: "fraction"},
      orientation: "path",
    })
    using paint = restorable(sinon.stub(TextBox.prototype, "paint"))
    const {view} = await display(plot)
    paint.resetHistory()
    view.export("png")
    const boxes = paint.thisValues as TextBox[]
    expect(boxes.map((box) => box.text)).to.be.equal(["a", "b", "c"])
    expect(boxes.map((box) => box.position.sx)).to.be.equal([3, 4, 5].map((x) => view.frame.x_scale.compute(x)))
    const glyph = view.owner.get_one(line).glyph
    for (let i = 0, n = boxes.length; i < n; i++) {
      expect(boxes[i].angle).to.be.equal(upright_angle(resolve_anchor(glyph, i, [0, 0.5, 1][i])!.angle!))
    }
  })

  it("applies offsets at explicit coordinates using host path normals", async () => {
    const plot = figure({
      width: 360, height: 260, x_range: [0, 10], y_range: [0, 10],
      x_axis_type: null, y_axis_type: null,
    })
    const segments = plot.segment([1], [1], [5], [6])
    segments.add_labels({value: "point"}, {
      x: 3, y: 4, at: 0.5, orientation: "path",
      x_offset: {value: 1, units: "data"}, y_offset: -5, normal_offset: 4,
    })
    using paint = restorable(sinon.stub(TextBox.prototype, "paint"))
    const {view} = await display(plot)
    view.export("png")
    const box = paint.firstCall.thisValue as TextBox
    const anchor = resolve_anchor(view.owner.get_one(segments).glyph, 0, 0.5)!
    expect(abs(box.position.sx - (view.frame.x_scale.compute(4) + 4*sin(anchor.angle!))) < 1e-9).to.be.true
    expect(abs(box.position.sy - (view.frame.y_scale.compute(4) + 5 - 4*cos(anchor.angle!))) < 1e-9).to.be.true
    expect(box.angle).to.be.equal(upright_angle(anchor.angle!))
  })

  it("keeps scalar Line path anchors single when explicit coordinates are omitted", async () => {
    const plot = figure({width: 300, height: 220, x_axis_type: null, y_axis_type: null})
    const line = plot.line([0, 1, 2], [0, 1, 0])
    line.add_labels({value: "path"}, {at: "middle"})
    using paint = restorable(sinon.stub(TextBox.prototype, "paint"))
    const {view} = await display(plot)
    paint.resetHistory()
    view.export("png")
    expect(paint.callCount).to.be.equal(1)
  })

  it("requires explicit coordinates as a pair", () => {
    const points = figure().scatter([0], [0])
    expect(() => points.add_labels("label", {x: 1})).to.throw(Error, /x and y coordinates must be supplied together/)
    expect(() => points.add_labels("label", {y: 1})).to.throw(Error, /x and y coordinates must be supplied together/)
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
