import {stub} from "sinon"
import {restorable} from "#framework/util"
import {color2hexrgb} from "@bokehjs/core/util/color"
import {logger} from "@bokehjs/core/logging"
import {expect} from "#framework/assertions"
import {display} from "#framework/layouts"
import {polar_figure} from "@bokehjs/api/polar_figure"
import {Node} from "@bokehjs/models/coordinates/node"
import {HoverTool} from "@bokehjs/models/tools/inspectors/hover_tool"
import {Label} from "@bokehjs/models/annotations/label"
import {GlyphAxisLabel} from "@bokehjs/models/renderers/axis_label"
import {LabelSet} from "@bokehjs/models/annotations/label_set"
import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import {PolarMapping} from "@bokehjs/models/coordinates/polar_mapping"
import {FactorRange} from "@bokehjs/models/ranges/factor_range"
import {Range1d} from "@bokehjs/models/ranges/range1d"
import type {PolarTextView} from "@bokehjs/models/glyphs/polar_text"

// Exercise real renderer positions so independent Cartesian scale mapping cannot pass.
describe("Polar text, markers and labels", () => {
  it("exports polar paths, sectors, text and annotations together", async () => {
    const p = polar_figure({radial_range: [0, 10], tools: [], toolbar_location: null})
    p.renderers = []
    p.patch([3, 5, 4], [0, 90, 180], {fill_color: "red"})
    p.polar_sector(5, 7, 180, 270, {fill_color: "blue"})
    p.line([1, 2], [20, 60], {line_color: "green"})
    p.multi_line([[3, 4]], [[30, 120]], {line_color: "purple"})
    p.text([2], [90], ["Base"])
    p.add_layout(Label.create({x: 4, y: 0, text: "East"}))
    const source = ColumnDataSource.create({data: {r: [6], a: [180], name: ["West"]}})
    p.add_layout(LabelSet.create({x: {field: "r"}, y: {field: "a"}, text: {field: "name"}, source}))
    const {view} = await display(p)
    const svg = view.export("svg").canvas
    const texts = [...svg.querySelectorAll("text")].map((el) => el.textContent)
    expect(texts).to.be.equal(["Base", "East", "West"])
    const colors = [...svg.querySelectorAll("path")].flatMap((el) => [el.getAttribute("fill"), el.getAttribute("stroke")])
    const painted = colors.filter((color) => color != null && color != "none").map((color) => color2hexrgb(color))
    for (const color of ["red", "blue", "green", "purple"]) {
      expect(painted.includes(color2hexrgb(color))).to.be.true
    }
  })

  it("mirrors native text labels in the DOM", async () => {
    const p = polar_figure({radial_range: [0, 10], tools: []})
    const r = p.text([4, 6], [45, 90], ["A", "B"])
    const {view} = await display(p)
    const glyph = view.owner.get_one(r).glyph
    const labels = [...glyph.shadow_el.children].filter((el) => el instanceof HTMLDivElement)
    expect(labels.map((el) => el.textContent)).to.be.equal(["A", "B"])
  })

  it("maps text anchors together for rendering and hit testing", async () => {
    const p = polar_figure({radial_range: Range1d.create({start: 0, end: 10}), tools: []})
    const r = p.text({radius: [4, 6], theta: [45, 90], text: ["A", "B"], angle: 0.3})
    const {view} = await display(p)
    const rv = view.owner.get_one(r)
    const glyph = rv.glyph as PolarTextView
    for (const [i, radius, angle] of [[0, 4, 45], [1, 6, 90]]) {
      expect([glyph.sx[i], glyph.sy[i]]).to.be.similar(rv.coordinates.compute(radius, angle))
    }
    const [sx, sy] = rv.coordinates.compute(4, 45)
    expect(rv.hit_test({type: "point", sx: sx + 2, sy: sy - 2})!.indices).to.be.equal([0])
  })

  for (const kind of ["scatter", "text"] as const) {
    it(`preserves polar ${kind} coordinates in hover snap variables`, async () => {
      const p = polar_figure({radial_range: [0, 10], tools: []})
      const r = kind == "scatter" ? p.scatter([4], [45]) : p.text([4], [45], ["A"])
      const hover = HoverTool.create({renderers: [r]})
      p.add_tools(hover)
      const {view} = await display(p)
      const rv = view.owner.get_one(r)
      const [sx, sy] = rv.coordinates.compute(4, 45)
      const hv = view.owner.get_one(hover)
      hv._inspect(sx, sy, "xy")
      const [entry] = hv.render_entries(r, {type: "point", sx, sy})
      expect([entry.vars.snap_x, entry.vars.snap_y]).to.be.equal([4, 45])
    })
  }

  it("positions Label and LabelSet at paired polar coordinates with screen offsets", async () => {
    const p = polar_figure({
      radial_range: Range1d.create({start: 0, end: 10}),
      coordinate_system: PolarMapping.create({zero_angle: "north", direction: "clock"}), tools: [],
    })
    const source = ColumnDataSource.create({data: {r: [4, 6], a: [45, 120], text: ["A", "B"]}})
    const label = Label.create({x: 4, y: 45, text: "A", x_offset: 8, y_offset: 6})
    const labels = LabelSet.create({x: {field: "r"}, y: {field: "a"}, text: {field: "text"}, source})
    p.add_layout(label)
    p.add_layout(labels)
    const {view} = await display(p)
    const lv = view.owner.get_one(label)
    const lsv = view.owner.get_one(labels)
    const [sx, sy] = lv.coordinates.compute(4, 45)
    expect([lv.origin.sx, lv.origin.sy]).to.be.similar([sx + 8, sy - 6])
    const positions = lsv as unknown as {sx: ArrayLike<number>, sy: ArrayLike<number>}
    expect([positions.sx[0], positions.sy[0]]).to.be.similar(lsv.coordinates.compute(4, 45))
    expect([positions.sx[1], positions.sy[1]]).to.be.similar(lsv.coordinates.compute(6, 120))
  })

  it("rejects manually attached Cartesian axis labels", async () => {
    const p = polar_figure({tools: []})
    const r = p.line([1, 2], [0, 90])
    r.attachments = [GlyphAxisLabel.create()]
    await expect(async () => await display(p)).to.throw(Error, "GlyphAxisLabel requires Cartesian coordinates")
  })

  it("keeps categorical LabelSet positions aligned with their factors", async () => {
    const angular_range = FactorRange.create({factors: ["A", "B"]})
    const p = polar_figure({radial_range: [0, 10], angular_range, tools: []})
    const source = ColumnDataSource.create({data: {r: [4], a: ["A"]}})
    const labels = LabelSet.create({x: {field: "r"}, y: {field: "a"}, text: {field: "a"}, source})
    p.add_layout(labels)
    const {view} = await display(p)
    const lv = view.owner.get_one(labels)
    const positions = lv as unknown as {sx: ArrayLike<number>, sy: ArrayLike<number>}
    expect([positions.sx[0], positions.sy[0]]).to.be.similar(lv.coordinates.compute(4, angular_range.synthetic("A")))
    angular_range.factors = ["B", "A"]
    await view.ready
    expect([positions.sx[0], positions.sy[0]]).to.be.similar(lv.coordinates.compute(4, angular_range.synthetic("A")))
  })

  it("hides a data label while the polar range is invalid", async () => {
    const p = polar_figure({radial_range: [0, 10], tools: []})
    const label = Label.create({x: 4, y: 45, text: "A"})
    p.add_layout(label)
    const {view} = await display(p)
    const lv = view.owner.get_one(label)
    p.radial_range.start = -1
    await view.ready
    expect(isNaN(lv.origin.sx)).to.be.true
    p.radial_range.start = 0
    await view.ready
    expect([lv.origin.sx, lv.origin.sy]).to.be.similar(view.polar_transform.compute(4, 45))
  })

  it("warns once for invalid polar labels and recovers after correction", async () => {
    using warn = restorable(stub(logger, "warn"))
    const p = polar_figure({radial_range: [0, 10], tools: []})
    const label = Label.create({x: 4, y: 45, text: "A"})
    const labels = LabelSet.create({x: 4, y: 45, text: "A"})
    p.add_layout(label)
    p.add_layout(labels)
    const {view} = await display(p)
    const lv = view.owner.get_one(label)
    const lsv = view.owner.get_one(labels)
    label.y_units = "screen"
    labels.y_units = "screen"
    await view.ready
    expect(lv.has_valid_data).to.be.false
    expect(lsv.has_valid_data).to.be.false
    expect(Number.isNaN(lv.origin.sx)).to.be.true
    expect(warn.callCount).to.be.equal(2)
    label.y_units = "data"
    labels.y_units = "data"
    label.x = Node.create({target: "frame", symbol: "left"})
    await view.ready
    expect(lv.has_valid_data).to.be.false
    expect(lsv.has_valid_data).to.be.true
    label.x = 4
    await view.ready
    expect(lv.has_valid_data).to.be.true
    expect([lv.origin.sx, lv.origin.sy]).to.be.similar(lv.coordinates.compute(4, 45))
    label.y_units = "screen"
    await view.ready
    expect(warn.callCount).to.be.equal(3)
  })
})
