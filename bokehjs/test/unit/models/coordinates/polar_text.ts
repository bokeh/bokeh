import {expect} from "#framework/assertions"
import {display} from "#framework/layouts"
import {polar_figure} from "@bokehjs/api/polar_figure"
import {figure} from "@bokehjs/api/figure"
import {uses_data_coordinates} from "@bokehjs/models/annotations/annotation"
import {Node} from "@bokehjs/models/coordinates/node"
import {Label} from "@bokehjs/models/annotations/label"
import {LabelSet} from "@bokehjs/models/annotations/label_set"
import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import {PolarMapping} from "@bokehjs/models/coordinates/polar_mapping"
import {Range1d} from "@bokehjs/models/ranges/range1d"
import type {TextView} from "@bokehjs/models/glyphs/text"

// Exercise real renderer positions so independent Cartesian scale mapping cannot pass.
describe("Polar text and labels", () => {
  it("maps text anchors together and keeps rotation independent of position", async () => {
    const p = polar_figure({radial_range: Range1d.create({start: 0, end: 10}), tools: []})
    const r = p.text({radius: [4, 6, -1], angle: [45, 90, 0], text: ["A", "B", "invalid"], text_angle: 0.3})
    const positional = p.text([3], [180], ["C"], {text_angle: 0.5})
    const {view} = await display(p)
    const rv = view.owner.get_one(r)
    const glyph = rv.glyph as TextView
    for (const [i, radius, angle] of [[0, 4, 45], [1, 6, 90]]) {
      expect([glyph.sx[i], glyph.sy[i]]).to.be.similar(rv.coordinates.compute(radius, angle))
    }
    expect(Number.isNaN(glyph.sx[2])).to.be.true
    expect(r.glyph.angle).to.be.equal({value: 0.3})
    expect(positional.glyph.angle).to.be.equal({value: 0.5})
    const [sx, sy] = rv.coordinates.compute(4, 45)
    expect(rv.hit_test({type: "point", sx: sx + 2, sy: sy - 2})!.indices).to.be.equal([0])
    p.radial_range.end = 20
    await view.ready
    expect([glyph.sx[0], glyph.sy[0]]).to.be.similar(rv.coordinates.compute(4, 45))
  })

  for (const local of [false, true]) {
    it(`maps Label and LabelSet in ${local ? "subplot" : "plot"} data coordinates and updates sources`, async () => {
      const parent = figure({x_range: [0, 10], y_range: [0, 10], tools: []})
      const p = local ? parent : polar_figure({radial_range: Range1d.create({start: 0, end: 10}),
                                               coordinate_system: PolarMapping.create({zero_direction: "north", direction: "clock"}), tools: []})
      const coordinates = local ? parent.polar_subplot({radial_range: Range1d.create({start: 0, end: 10}),
                                                        x_target: Range1d.create({start: 2, end: 8}), y_target: Range1d.create({start: 2, end: 8})}).coordinates : null
      const source = ColumnDataSource.create({data: {r: [4, 6], a: [45, 120], text: ["A", "B"]}})
      const label = Label.create({x: 4, y: 45, text: "A", x_offset: 8, y_offset: 6, coordinates})
      const labels = LabelSet.create({x: {field: "r"}, y: {field: "a"}, text: {field: "text"}, source, coordinates})
      p.add_layout(label)
      p.add_layout(labels)
      const {view} = await display(p)
      const lv = view.owner.get_one(label)
      const lsv = view.owner.get_one(labels)
      expect(lv.coordinates.is_separable).to.be.false
      expect(lsv.coordinates.is_separable).to.be.false
      const positions = lsv as unknown as {sx: ArrayLike<number>, sy: ArrayLike<number>}
      const check = () => {
        const [sx, sy] = lv.coordinates.compute(label.x as number, label.y as number)
        expect([lv.origin.sx, lv.origin.sy]).to.be.similar([sx + 8, sy - 6])
        lsv.map_data()
        expect([positions.sx[0], positions.sy[0]]).to.be.similar(lsv.coordinates.compute(source.get_array<number>("r")[0], source.get_array<number>("a")[0]))
      }
      check()
      source.data = {r: [7, 5], a: [180, 270], text: ["C", "D"]}
      label.setv({x: 7, y: 180})
      await view.ready
      check()
      expect(uses_data_coordinates("screen", "canvas")).to.be.false
      const transform = lv.coordinates
      transform.x_source.setv({end: 20})
      await view.ready
      check()
      label.y_units = "screen"
      labels.y_units = "screen"
      await view.ready
      expect(lv.is_renderable).to.be.false
      expect(lsv.is_renderable).to.be.false
      expect(Number.isNaN(lv.origin.sx)).to.be.true
      label.y_units = "data"
      labels.y_units = "data"
      label.x = Node.create({target: "frame", symbol: "left"})
      await view.ready
      expect(lv.is_renderable).to.be.false
      expect(lsv.is_renderable).to.be.true
      label.x = 7
      await view.ready
      expect(lv.is_renderable).to.be.true
      check()
    })
  }
})
