import {PolarPlot} from "@bokehjs/models/plots/polar_plot"
import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import {MultiLine} from "@bokehjs/models/glyphs/multi_line"
import {Text} from "@bokehjs/models/glyphs/text"
import * as sinon from "sinon"
import {restorable} from "#framework/util"
import {expect} from "#framework/assertions"
import {display} from "#framework/layouts"
import {figure} from "@bokehjs/api/figure"
import {polar_figure} from "@bokehjs/api/polar_figure"
import {PolarMapping} from "@bokehjs/models/coordinates/polar_mapping"
import {Range1d} from "@bokehjs/models/ranges/range1d"
import {FactorRange} from "@bokehjs/models/ranges/factor_range"
import type {XYGlyphView} from "@bokehjs/models/glyphs/xy_glyph"
import {Line} from "@bokehjs/models/glyphs/line"
import type {LineView} from "@bokehjs/models/glyphs/line"
import {Patch} from "@bokehjs/models/glyphs/patch"
import {PolarSector} from "@bokehjs/models/glyphs/polar_sector"
import type {MultiLineView} from "@bokehjs/models/glyphs/multi_line"
import type {GlyphRenderer} from "@bokehjs/models/renderers/glyph_renderer"
import {WheelZoomTool} from "@bokehjs/models/tools/gestures/wheel_zoom_tool"
import {HoverTool} from "@bokehjs/models/tools/inspectors/hover_tool"
import {settings} from "@bokehjs/core/settings"

const {PI, floor, round, sqrt} = Math

function polar_options(attrs: Partial<PolarMapping.Attrs> & {radial_range?: Range1d, angular_range?: Range1d} = {}) {
  const {radial_range = Range1d.create({start: 0, end: 10}), angular_range = Range1d.create({start: 0, end: 360}), ...settings} = attrs
  return {radial_range, angular_range, coordinate_system: PolarMapping.create(settings)}
}

describe("Polar paths and sectors", () => {
  it("maps categorical radar paths and text through their factor range", async () => {
    const factors = ["North", "East", "South", "West"]
    const angular_range = FactorRange.create({factors})
    const p = polar_figure({angular_range, radial_range: [0, 10], tools: []})
    const theta = [...factors, factors[0]]
    const radius = [3, 4, 5, 6, 3]
    const paths = [p.line(radius, theta), p.patch(radius, theta), p.text(radius, theta, theta)]
    const multi = p.multi_line([radius], [theta])
    const {view} = await display(p)
    for (const renderer of paths) {
      const rv = view.owner.get_one(renderer)
      const glyph = rv.glyph as XYGlyphView
      for (let i = 0, n = theta.length; i < n; i++) {
        expect([glyph.sx[i], glyph.sy[i]]).to.be.similar(rv.coordinates.compute(radius[i], angular_range.synthetic(theta[i])))
      }
      expect([glyph.sx[0], glyph.sy[0]]).to.be.equal([glyph.sx[4], glyph.sy[4]])
    }
    const glyph = view.owner.get_one(multi).glyph as MultiLineView
    expect([...glyph.sxs.get(0)]).to.be.equal([...(view.owner.get_one(paths[0]).glyph as XYGlyphView).sx])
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

  it("maps supported glyphs on a low-level PolarPlot without the figure factory", async () => {
    const p = PolarPlot.create({radial_range: Range1d.create({start: 0, end: 10})})
    const source = ColumnDataSource.create({
      data: {
        r: [2, 4], t: [45, 90], rs: [[2, 4], [3, 5]], ts: [[45, 90], [90, 180]], text: ["A", "B"],
      },
    })
    const line = p.add_glyph(Line.create({x: {field: "r"}, y: {field: "t"}}), source)
    p.add_glyph(Patch.create({x: {field: "r"}, y: {field: "t"}}), source)
    p.add_glyph(MultiLine.create({xs: {field: "rs"}, ys: {field: "ts"}}), source)
    p.add_glyph(Text.create({x: {field: "r"}, y: {field: "t"}, text: {field: "text"}}), source)
    p.add_glyph(PolarSector.create({inner_radius: 0, outer_radius: 5, start_angle: 180, end_angle: 270}), source)
    const {view} = await display(p)
    const renderer = view.owner.get_one(line)
    const glyph = renderer.glyph as LineView
    expect([glyph.sx[0], glyph.sy[0]]).to.be.similar(renderer.coordinates.compute(2, 45))
    p.radial_range = Range1d.create({start: 0, end: 20})
    await view.ready
    expect(renderer.coordinates.x_source).to.be.identical(p.radial_range)
    expect([glyph.sx[0], glyph.sy[0]]).to.be.similar(renderer.coordinates.compute(2, 45))
  })

  it("keeps filled paths intact through view zoom", async () => {
    const p = polar_figure({...polar_options({radial_range: Range1d.create({start: 0, end: 10})}), tools: []})
    const r = p.patch([2, 8, 7, 3], [0, 90, 180, 270])
    const wheel = WheelZoomTool.create()
    p.add_tools(wheel)
    const {view} = await display(p)
    const rv = view.owner.get_one(r)
    const glyph = rv.glyph as LineView
    const before = [...glyph.sx].map((sx, i) => [sx, glyph.sy[i]])
    const center = view.polar_transform.center
    view.owner.get_one(wheel).zoom(...center, 300)
    await view.ready
    const ratio = view.polar_viewport.scale
    for (const [i, [sx, sy]] of before.entries()) {
      expect([glyph.sx[i], glyph.sy[i]]).to.be.similar([center[0] + ratio*(sx - center[0]), center[1] + ratio*(sy - center[1])])
    }
  })

  for (const cls of [Line, Patch]) {
    it(`maps native ${cls == Line ? "Line" : "Patch"} vertices, refreshes ranges, and uses canvas fallback`, async () => {
      using fallback = restorable(sinon.stub(settings, "force_webgl"))
      fallback.get(() => false)
      const mapping = polar_options({radial_range: Range1d.create({start: 0, end: 10}), padding: 20})
      const p = polar_figure({
        ...mapping, width: 300, height: 300, min_border: 0,
        toolbar_location: null, output_backend: "webgl", tools: [],
      })
      const r = cls == Line ? p.line([6, 6, 6, 6], [0, 90, 180, 0], {line_width: 4})
                           : p.patch([6, 6, 6, 6], [0, 90, 180, 0], {fill_color: "red"})
      const {view} = await display(p)
      const rv = view.owner.get_one(r)
      expect(rv.is_renderable).to.be.true
      expect(rv.glyph.has_webgl()).to.be.false
      const glyph = rv.glyph as LineView
      const [ax, ay] = rv.coordinates.compute(6, 0)
      const [bx, by] = rv.coordinates.compute(6, 90)
      expect([glyph.sx[0], glyph.sy[0], glyph.sx[1], glyph.sy[1]]).to.be.similar([ax, ay, bx, by])
      const sx = (ax + bx)/2
      const sy = (ay + by)/2
      const hit = rv.hit_test({type: "point", sx, sy: cls == Line ? sy : sy + 5})!
      expect(hit.is_empty()).to.be.false
      expect(rv.hit_test({type: "point", sx: -1, sy: -1})!.is_empty()).to.be.true
      if (cls == Line) {
        const line = rv.glyph as LineView
        expect(line.hit_test({type: "span", direction: "h", sx, sy})!.line_indices).to.be.equal([0, 2])
        const [radius, angle] = line.get_interpolation_hit(0, {type: "point", sx, sy})
        expect([radius, angle]).to.be.similar([6/sqrt(2), 45])
        const hover = HoverTool.create({renderers: [r], line_policy: "interp"})
        p.add_tools(hover)
        await view.ready
        const hv = view.owner.get_one(hover)
        hv._inspect(sx, sy, "xy")
        const entry = hv.render_entries(r, {type: "point", sx, sy})[0]
        expect([entry.vars.snap_sx, entry.vars.snap_sy]).to.be.similar([sx, sy])
        expect([entry.vars.snap_x, entry.vars.snap_y]).to.be.similar([radius, angle])
      }
      p.radial_range.end = 20
      await view.ready
      expect([glyph.sx[0], glyph.sy[0]]).to.be.similar(rv.coordinates.compute(6, 0))
      expect(glyph.sx[0]).to.not.be.equal(ax)
      r.data_source.data = {x: [3, -1, 3, NaN, 3], y: [350, 355, 360, 365, 370]}
      await view.ready
      expect(Number.isNaN(glyph.sx[1])).to.be.true
      expect(Number.isNaN(glyph.sx[3])).to.be.true
      expect(Number.isFinite(glyph.sx[2])).to.be.true
    })
  }

  it("keeps a filled polar band's hole empty", async () => {
    using fallback = restorable(sinon.stub(settings, "force_webgl"))
    fallback.get(() => false)
    const p = polar_figure({
      ...polar_options({radial_range: Range1d.create({start: 0, end: 10}), padding: 20}),
      width: 300, height: 300, min_border: 0, toolbar_location: null, tools: [],
    })
    p.setv({renderers: [], background_fill_color: null, border_fill_color: null, outline_line_color: null})
    const angles = Array.from({length: 73}, (_, i) => i*5)
    const r = p.patch([...angles.map(() => 8), ...angles.map(() => 4)], [...angles, ...angles.toReversed()],
      {fill_color: "red", fill_alpha: 1, line_color: null})
    const {view} = await display(p)
    const rv = view.owner.get_one(r)
    const {ctx, pixel_ratio} = view.canvas_view.primary
    const pixel = (radius: number) => {
      const [sx, sy] = rv.coordinates.compute(radius, 45)
      return [...ctx.getImageData(round(sx*pixel_ratio), round(sy*pixel_ratio), 1, 1).data]
    }
    expect(pixel(6)).to.be.equal([255, 0, 0, 255])
    expect(pixel(2)).to.be.equal([0, 0, 0, 0])
    for (const radius of [2, 6]) {
      const [sx, sy] = rv.coordinates.compute(radius, 45)
      expect(rv.hit_test({type: "point", sx, sy})!.is_empty()).to.be.equal(radius == 2)
    }
  })

  it("renders cells across zero with the mapping's units, origin, and direction", async () => {
    const mapping = polar_options({
      radial_range: Range1d.create({start: 0, end: 10}), padding: 20,
      zero_angle: "north", direction: "clock",
    })
    const p = polar_figure({...mapping, width: 300, height: 300, min_border: 0, toolbar_location: null, tools: []})
    p.renderers = []
    const r = p.polar_sector([2, -1, 2, 2], [8, 8, 8, 8], [350, 0, 20, 0], [370, 20, 10, 400],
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
    const [sx, sy] = rv.coordinates.compute(5, 0)
    expect([...ctx.getImageData(round(sx*pixel_ratio), round(sy*pixel_ratio), 1, 1).data]).to.be.equal([255, 0, 0, 255])
    p.radial_range.start = 4
    await view.ready
    expect(hit(5, 0)).to.be.equal([0])
    expect(hit(9, 0)).to.be.equal([])
    r.data_source.data = {inner_radius: [4], outer_radius: [8], start_angle: [-PI/8], end_angle: [PI/8]}
    p.coordinate_system.angle_units = "rad"
    p.angular_range = Range1d.create({start: 0, end: 2*PI})
    await view.ready
    expect(hit(5, 0.1)).to.be.equal([0])
    expect(hit(5, PI)).to.be.equal([])
  })

  it("clips a polar cell to a sector and preserves a full annulus hole", async () => {
    const mapping = polar_options({
      radial_range: Range1d.create({start: 0, end: 10}), padding: 20,
      angular_range: Range1d.create({start: 300, end: 420}),
    })
    const p = polar_figure({...mapping, width: 300, height: 300, min_border: 0, toolbar_location: null, tools: []})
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

  it("maps multiple trajectories independently and retains screen-space selection and hover", async () => {
    using fallback = restorable(sinon.stub(settings, "force_webgl"))
    fallback.get(() => false)
    const mapping = polar_options({radial_range: Range1d.create({start: 0, end: 10}), padding: 20})
    const p = polar_figure({
      ...mapping, width: 300, height: 300, min_border: 0,
      toolbar_location: null, output_backend: "webgl", tools: [],
    })
    const r = p.multi_line([[6, 6], [], [3, -1, 3]], [[0, 90], [], [180, 200, 270]], {line_color: ["red", "blue", "green"]})
    const hover = HoverTool.create({renderers: [r], line_policy: "interp"})
    p.add_tools(hover)
    const {view} = await display(p)
    const rv = view.owner.get_one(r)
    const glyph = rv.glyph as MultiLineView
    using batch = restorable(sinon.spy(rv.coordinates, "map_to_screen"))
    glyph.map_data()
    expect(batch.callCount).to.be.equal(1)
    expect(glyph.has_webgl()).to.be.false
    expect(glyph.sxs.get(1).length).to.be.equal(0)
    expect(isNaN(glyph.sxs.get(2)[1])).to.be.true
    const [ax, ay] = rv.coordinates.compute(6, 0)
    const [bx, by] = rv.coordinates.compute(6, 90)
    const sx = (ax + bx)/2
    const sy = (ay + by)/2
    const geometry = {type: "point" as const, sx, sy}
    const hit = rv.hit_test(geometry)!
    expect(hit.indices).to.be.equal([0])
    expect([...glyph.sxs.get(0)]).to.be.similar([ax, bx])
    expect(hit.multiline_indices.get(0)).to.be.equal([0])
    expect(rv.hit_test({type: "rect", sx0: sx - 3, sx1: sx + 3, sy0: sy - 3, sy1: sy + 3})!.indices).to.be.equal([0])
    const hv = view.owner.get_one(hover)
    hv._inspect(sx, sy, "xy")
    const entry = hv.render_entries(r, geometry)[0]
    expect([entry.vars.snap_x, entry.vars.snap_y]).to.be.similar([6/sqrt(2), 45])
    expect([entry.vars.snap_sx, entry.vars.snap_sy]).to.be.similar([sx, sy])
    for (const [policy, angle] of [["prev", 0], ["next", 90]] as const) {
      hover.line_policy = policy
      hv._inspect(sx, sy, "xy")
      const entry = hv.render_entries(r, geometry)[0]
      expect([entry.vars.snap_x, entry.vars.snap_y]).to.be.similar([6, angle])
    }
    p.radial_range.end = 20
    await view.ready
    expect([glyph.sxs.get(0)[0], glyph.sys.get(0)[0]]).to.be.similar(rv.coordinates.compute(6, 0))
    r.data_source.stream({xs: [[4, 4]], ys: [[270, 360]], line_color: ["purple"]})
    await view.ready
    expect(glyph.sxs.length).to.be.equal(4)
  })

  it("rejects polar cells without a polar mapping", () => {
    const p = figure({tools: []})
    expect(() => p.add_glyph(PolarSector.create())).to.throw(Error, "PolarSector requires a PolarMapping")
  })

  it("uses the cell index to narrow hover candidates", async () => {
    const p = polar_figure({...polar_options({radial_range: Range1d.create({start: 0, end: 10})}), tools: []})
    const indices = Array.from({length: 120}, (_, i) => i)
    const r = p.polar_sector(indices.map((i) => floor(i/12)), indices.map((i) => floor(i/12) + 1),
      indices.map((i) => i%12*30), indices.map((i) => i%12*30 + 28))
    const {view} = await display(p)
    const rv = view.owner.get_one(r)
    using query = restorable(sinon.spy(rv.glyph.index, "indices"))
    const [sx, sy] = rv.coordinates.compute(2.5, 15)
    expect(rv.hit_test({type: "point", sx, sy})!.indices).to.be.equal([24])
    expect(query.calledOnce).to.be.true
    expect(query.returnValues[0].count).to.be.equal(1)
  })

  it("excludes clipped line segments from rectangle selection and span inspection in wide sectors", async () => {
    const mapping = polar_options({
      radial_range: Range1d.create({start: 0, end: 10}),
      angular_range: Range1d.create({start: 0, end: 270}), padding: 20,
    })
    const p = polar_figure({...mapping, width: 300, height: 300, min_border: 0, toolbar_location: null, tools: []})
    const r = p.multi_line([[8, 8]], [[10, 260]])
    const line = p.line([8, 8], [10, 260])
    const {view} = await display(p)
    const rv = view.owner.get_one(r)
    const [ax, ay] = rv.coordinates.compute(8, 10)
    const [bx, by] = rv.coordinates.compute(8, 260)
    const sx = (ax + bx)/2
    const sy = (ay + by)/2
    const box = {type: "rect" as const, sx0: sx - 4, sx1: sx + 4, sy0: sy - 3, sy1: sy + 3}
    expect(rv.hit_test(box)!.indices).to.be.equal([])
    expect(rv.hit_test({type: "point", sx, sy})!.is_empty()).to.be.true
    for (const renderer of [rv, view.owner.get_one(line)]) {
      expect(renderer.hit_test({type: "span", direction: "h", sx, sy})!.is_empty()).to.be.true
      expect(renderer.hit_test({type: "span", direction: "v", sx, sy})!.is_empty()).to.be.true
    }
    const vx = ax + 0.03*(bx - ax)
    const vy = ay + 0.03*(by - ay)
    expect(rv.hit_test({type: "rect", sx0: vx - 2, sx1: vx + 2, sy0: vy - 1, sy1: vy + 1})!.indices).to.be.equal([0])
    p.angular_range.end = 360
    await view.ready
    expect(rv.hit_test(box)!.indices).to.be.equal([0])
    for (const renderer of [rv, view.owner.get_one(line)]) {
      expect(renderer.hit_test({type: "span", direction: "h", sx, sy})!.is_empty()).to.be.false
      expect(renderer.hit_test({type: "span", direction: "v", sx, sy})!.is_empty()).to.be.false
    }
  })

  it("rejects polar-only visual states on Cartesian renderers", async () => {
    const p = figure({width: 200, height: 200, tools: []})
    const r: GlyphRenderer = p.scatter([1], [1])
    await display(p)
    expect(() => { r.selection_glyph = PolarSector.create({inner_radius: 0, outer_radius: 2, start_angle: 0, end_angle: 90}) }).to.throw(Error, "requires a PolarMapping")
    r.selection_glyph = "auto"

  })

  it("maps mismatched trajectory lengths without pairing across rows", async () => {
    const p = polar_figure({...polar_options({radial_range: Range1d.create({start: 0, end: 10})}), tools: []})
    const r = p.multi_line([[2, 4], [6]], [[0], [90, 180]])
    const {view} = await display(p)
    const rv = view.owner.get_one(r)
    const glyph = rv.glyph as MultiLineView
    expect(glyph.sxs.get(0).length).to.be.equal(2)
    expect(isNaN(glyph.sxs.get(0)[1])).to.be.true
    expect([glyph.sxs.get(1)[0], glyph.sys.get(1)[0]]).to.be.similar(rv.coordinates.compute(6, 90))
  })

})
