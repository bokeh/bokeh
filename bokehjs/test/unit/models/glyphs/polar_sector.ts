import * as sinon from "sinon"
import {restorable} from "#framework/util"
import {expect} from "#framework/assertions"
import {display} from "#framework/layouts"
import {figure} from "@bokehjs/api/figure"
import {polar_figure} from "@bokehjs/api/polar_figure"
import {PolarMapping} from "@bokehjs/models/coordinates/polar_mapping"
import {Range1d} from "@bokehjs/models/ranges/range1d"
import {FactorRange} from "@bokehjs/models/ranges/factor_range"
import {PolarSector} from "@bokehjs/models/glyphs/polar_sector"
import type {GlyphRenderer} from "@bokehjs/models/renderers/glyph_renderer"
import {HoverTool} from "@bokehjs/models/tools/inspectors/hover_tool"

const {PI, floor, round} = Math

describe("PolarSector", () => {
  it("anchors hover at the cursor when zoom moves the sector center offscreen", async () => {
    const p = polar_figure({radial_range: [0, 10], tools: [], width: 300, height: 300, min_border: 0, toolbar_location: null})
    const r = p.polar_sector(1, 8, 0, 90)
    const hover = HoverTool.create()
    p.add_tools(hover)
    const {view} = await display(p)
    view.set_polar_viewport({x: 0, y: 0, scale: 6})
    await view.ready
    const [sx, sy] = view.polar_transform.compute(2, 30)
    const hv = view.owner.get_one(hover)
    hv._inspect(sx, sy, "xy")
    const [entry] = hv.render_entries(r, {type: "point", sx, sy})
    expect([entry.vars.snap_sx, entry.vars.snap_sy]).to.be.equal([sx, sy])
  })

  it("retains sector hits after angular units change", async () => {
    const angular_range = Range1d.create({start: 0, end: 360})
    const p = polar_figure({radial_range: [0, 10], angular_range, tools: []})
    const model = p.polar_sector(2, 8, 7, 8)
    const {view} = await display(p)
    const renderer = view.owner.get_one(model)
    const transform = renderer.coordinates
    const hit = () => {
      const [sx, sy] = transform.compute(5, 7.5)
      expect(renderer.hit_test({type: "point", sx, sy})!.indices).to.be.equal([0])
    }
    hit()
    p.coordinate_system.angle_units = "rad"
    angular_range.end = 2*PI
    await view.ready
    hit()
  })

  it("rejects sectors with categorical angular ranges, including later range changes", async () => {
    const p = polar_figure({radial_range: [0, 10], tools: []})
    p.polar_sector(0, 5, 0, 90)
    const {view} = await display(p)
    p.angular_range = FactorRange.create({factors: ["A", "B"]})
    await expect(async () => await view.ready).to.throw(Error, "PolarSector requires numeric angular ranges")
    const categorical = polar_figure({angular_range: FactorRange.create({factors: ["A", "B"]}), tools: []})
    categorical.polar_sector(0, 1, 0, 90)
    await expect(async () => await display(categorical)).to.throw(Error, "PolarSector requires numeric angular ranges")
  })

  it("renders cells across zero with the mapping's origin and direction", async () => {
    const p = polar_figure({
      radial_range: [0, 10], coordinate_system: PolarMapping.create({padding: 20, zero_angle: "north", direction: "clock"}),
      width: 300, height: 300, min_border: 0, toolbar_location: null, tools: [],
    })
    p.renderers = []
    const r = p.polar_sector([2, -1, 2, 2], [8, 8, 8, 8], [350, 0, 20, 0], [380, 20, 10, 400],
      {fill_color: "red", fill_alpha: 1, line_color: null})
    const {view} = await display(p)
    const rv = view.owner.get_one(r)
    const {ctx, pixel_ratio} = view.canvas_view.primary
    const hit = (radius: number, angle: number) => {
      const [sx, sy] = rv.coordinates.compute(radius, angle)
      return rv.hit_test({type: "point", sx, sy})!.indices
    }
    expect(hit(5, 355)).to.be.equal([0])
    expect(hit(5, 5)).to.be.equal([0])
    expect(hit(1, 0)).to.be.equal([])
    expect(hit(5, 45)).to.be.equal([])
    const pixel = (angle: number) => {
      const [sx, sy] = rv.coordinates.compute(5, angle)
      return [...ctx.getImageData(round(sx*pixel_ratio), round(sy*pixel_ratio), 1, 1).data]
    }
    expect(pixel(15)).to.be.equal([255, 0, 0, 255])
    expect(pixel(345)).to.be.equal([255, 255, 255, 255])
    p.radial_range.start = 4
    await view.ready
    expect(hit(5, 0)).to.be.equal([0])
    expect(hit(9, 0)).to.be.equal([])
  })

  it("clips a polar cell to a sector and preserves a full annulus hole", async () => {
    const p = polar_figure({
      radial_range: [0, 10], angular_range: [300, 420], coordinate_system: PolarMapping.create({padding: 20}),
      width: 300, height: 300, min_border: 0, toolbar_location: null, tools: [],
    })
    p.renderers = []
    const r = p.polar_sector(3, 12, 0, 360, {fill_color: "blue", fill_alpha: 1, line_color: null})
    const {view} = await display(p)
    const rv = view.owner.get_one(r)
    const t = view.polar_transform
    const {ctx, pixel_ratio} = view.canvas_view.primary
    const pixel = (radius: number, angle: number) => {
      const [sx, sy] = t.position(radius*t.radius/10, angle)
      return [...ctx.getImageData(round(sx*pixel_ratio), round(sy*pixel_ratio), 1, 1).data]
    }
    expect(t.contains(...rv.glyph.scenterxy(0, NaN, NaN))).to.be.true
    expect(pixel(5, 0)).to.be.equal([0, 0, 255, 255])
    expect(pixel(2, 0)).to.be.equal([255, 255, 255, 255])
    expect(pixel(5, 180)).to.be.equal([255, 255, 255, 255])
    const [sx, sy] = t.position(t.radius/2, 180)
    expect(rv.hit_test({type: "point", sx, sy})!.is_empty()).to.be.true
  })

  it("rejects polar cells without a polar mapping", () => {
    const p = figure({tools: []})
    expect(() => p.add_glyph(PolarSector.create())).to.throw(Error, "PolarSector requires PolarMapping")
  })

  it("queries the cell index for hover candidates", async () => {
    const p = polar_figure({radial_range: [0, 10], tools: []})
    const indices = Array.from({length: 120}, (_, i) => i)
    const r = p.polar_sector(indices.map((i) => floor(i/12)), indices.map((i) => floor(i/12) + 1),
      indices.map((i) => i%12*30), indices.map((i) => i%12*30 + 28))
    const {view} = await display(p)
    const rv = view.owner.get_one(r)
    using query = restorable(sinon.spy(rv.glyph.index, "indices"))
    const [sx, sy] = rv.coordinates.compute(2.5, 15)
    expect(rv.hit_test({type: "point", sx, sy})!.indices).to.be.equal([24])
    expect(query.calledOnce).to.be.true
  })

  it("rejects polar-only visual states on Cartesian renderers", async () => {
    const p = figure({width: 200, height: 200, tools: []})
    const r: GlyphRenderer = p.scatter([1], [1])
    await display(p)
    expect(() => { r.selection_glyph = PolarSector.create({inner_radius: 0, outer_radius: 2, start_angle: 0, end_angle: 90}) }).to.throw(Error, "requires PolarMapping")
  })
})
