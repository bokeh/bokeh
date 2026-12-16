import {expect} from "#framework/assertions"
import {display} from "#framework/layouts"
import {polar_figure} from "@bokehjs/api/polar_figure"
import {PolarMapping} from "@bokehjs/models/coordinates/polar_mapping"
import {Range1d} from "@bokehjs/models/ranges/range1d"
import {FactorRange} from "@bokehjs/models/ranges/factor_range"
import type {PolarLineView} from "@bokehjs/models/glyphs/polar_line"
import type {PolarMultiLineView} from "@bokehjs/models/glyphs/polar_multi_line"
import {NormalHead} from "@bokehjs/models/annotations/arrow_head"
import {PathPlacement} from "@bokehjs/models/graphics/path_placement"
import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import {UnionRenderers, IntersectRenderers} from "@bokehjs/models/selections/interaction_policy"
import {HoverTool} from "@bokehjs/models/tools/inspectors/hover_tool"

const {round, sqrt} = Math

function polar_options(attrs: Partial<PolarMapping.Attrs> & {radial_range?: Range1d, angular_range?: Range1d} = {}) {
  const {radial_range = Range1d.create({start: 0, end: 10}), angular_range = Range1d.create({start: 0, end: 360}), ...settings} = attrs
  return {radial_range, angular_range, coordinate_system: PolarMapping.create(settings)}
}

describe("Polar paths", () => {
  it("maps categorical paths through their factor range", async () => {
    const factors = ["North", "East", "South", "West"]
    const angular_range = FactorRange.create({factors})
    const p = polar_figure({angular_range, radial_range: [0, 10], tools: []})
    const theta = [...factors, factors[0]]
    const radius = [3, 4, 5, 6, 3]
    const line = p.line(radius, theta)
    const multi = p.multi_line([radius], [theta])
    const {view} = await display(p)
    const rv = view.owner.get_one(line)
    const glyph = rv.glyph as PolarLineView
    for (let i = 0, n = theta.length; i < n; i++) {
      expect([glyph.sx[i], glyph.sy[i]]).to.be.similar(rv.coordinates.compute(radius[i], angular_range.synthetic(theta[i])))
    }
    const trajectories = view.owner.get_one(multi).glyph as PolarMultiLineView
    expect([...trajectories.sxs.get(0)]).to.be.equal([...glyph.sx])
    expect([...trajectories.sys.get(0)]).to.be.equal([...glyph.sy])
  })

  it("hits polar Line spans and snaps interpolated hover along screen chords", async () => {
    const p = polar_figure({
      ...polar_options({padding: 20}), width: 300, height: 300,
      min_border: 0, toolbar_location: null, tools: [],
    })
    const r = p.line([6, 6, 6, 6], [0, 90, 180, 0], {line_width: 4})
    const hover = HoverTool.create({renderers: [r], line_policy: "interp"})
    p.add_tools(hover)
    const {view} = await display(p)
    const rv = view.owner.get_one(r)
    const [ax, ay] = rv.coordinates.compute(6, 0)
    const [bx, by] = rv.coordinates.compute(6, 90)
    const sx = (ax + bx)/2
    const sy = (ay + by)/2
    expect(rv.hit_test({type: "point", sx, sy})!.is_empty()).to.be.false
    expect(rv.hit_test({type: "span", direction: "h", sx, sy})!.line_indices).to.be.equal([0, 2])
    const hv = view.owner.get_one(hover)
    hv._inspect(sx, sy, "xy")
    const [entry] = hv.render_entries(r, {type: "point", sx, sy})
    expect([entry.vars.snap_x, entry.vars.snap_y]).to.be.similar([6/sqrt(2), 45])
    expect([entry.vars.snap_sx, entry.vars.snap_sy]).to.be.similar([sx, sy])
  })

  for (const kind of ["line", "multi_line"] as const) {
    for (const [line_policy, theta] of [["prev", 0], ["next", 90]] as const) {
      it(`snaps polar ${kind} hover to the ${line_policy} vertex`, async () => {
        const p = polar_figure({radial_range: [0, 10], tools: []})
        const r = kind == "line" ? p.line([6, 6], [0, 90]) : p.multi_line([[6, 6]], [[0, 90]])
        const hover = HoverTool.create({renderers: [r], line_policy})
        p.add_tools(hover)
        const {view} = await display(p)
        const rv = view.owner.get_one(r)
        const [ax, ay] = rv.coordinates.compute(6, 0)
        const [bx, by] = rv.coordinates.compute(6, 90)
        const sx = (ax + bx)/2
        const sy = (ay + by)/2
        const hv = view.owner.get_one(hover)
        hv._inspect(sx, sy, "xy")
        const [entry] = hv.render_entries(r, {type: "point", sx, sy})
        expect([entry.vars.snap_x, entry.vars.snap_y]).to.be.equal([6, theta])
      })
    }
  }

  it("keeps interpolated hover at the polar origin where theta is undefined", async () => {
    const p = polar_figure({radial_range: [0, 10], tools: []})
    const line = p.line([6, 6], [0, 180])
    const multi = p.multi_line([[6, 6]], [[0, 180]])
    const hover = HoverTool.create({line_policy: "interp"})
    p.add_tools(hover)
    const {view} = await display(p)
    const [sx, sy] = view.polar_transform.center
    const hv = view.owner.get_one(hover)
    hv._inspect(sx, sy, "xy")
    for (const renderer of [line, multi]) {
      const [entry] = hv.render_entries(renderer, {type: "point", sx, sy})
      expect([entry.vars.snap_sx, entry.vars.snap_sy]).to.be.equal([sx, sy])
      expect(entry.vars.snap_x).to.be.equal(0)
      expect(Number.isNaN(entry.vars.snap_y)).to.be.true
    }
  })

  it("paints selection and hover on the matching polar patch of a shared source", async () => {
    const p = polar_figure({radial_range: [0, 10], tools: []})
    p.renderers = []
    const source = ColumnDataSource.create({data: {r: [4, 4, 4, 4], a: [0, 45, 90, 135], b: [180, 225, 270, 315]}})
    const options = {source, fill_color: "red", nonselection_fill_color: "purple", nonselection_fill_alpha: 1, hover_fill_color: "green", selection_fill_color: "blue", line_color: null}
    const a = p.patch({field: "r"}, {field: "a"}, options)
    const b = p.patch({field: "r"}, {field: "b"}, options)
    const hover = HoverTool.create({renderers: [a, b]})
    p.add_tools(hover)
    const {view} = await display(p)
    const {ctx, pixel_ratio} = view.canvas_view.primary
    const pixel = (theta: number) => {
      const [sx, sy] = view.polar_transform.compute(3, theta)
      return [...ctx.getImageData(round(sx*pixel_ratio), round(sy*pixel_ratio), 1, 1).data]
    }
    const [sx, sy] = view.polar_transform.compute(3, 65)
    const hv = view.owner.get_one(hover)
    hv._inspect(sx, sy, "xy")
    await view.ready
    expect(pixel(65)).to.be.equal([0, 128, 0, 255])
    expect(pixel(245)).to.be.equal([255, 0, 0, 255])
    hv._inspect(0, 0, "xy")
    const renderers = [view.owner.get_one(a), view.owner.get_one(b)]
    const tap = () => source.selection_manager.select(renderers, {type: "point", sx, sy}, true, "toggle")
    tap()
    await view.ready
    expect(pixel(65)).to.be.equal([0, 0, 255, 255])
    expect(pixel(245)).to.be.equal([255, 0, 0, 255])
    tap()
    await view.ready
    expect(source.selected.is_empty()).to.be.true
    expect(pixel(65)).to.be.equal([255, 0, 0, 255])
    source.selected.indices = [0, 1]
    await view.ready
    expect(pixel(65)).to.be.equal([128, 0, 128, 255])
    expect(pixel(245)).to.be.equal([128, 0, 128, 255])
  })

  for (const Policy of [UnionRenderers, IntersectRenderers]) {
    it(`keeps only selected segments after a tap with ${Policy.name}`, async () => {
      const p = polar_figure({radial_range: [0, 10], tools: []})
      const source = ColumnDataSource.create({selection_policy: Policy.create(), data: {r: [2, 5, 8, 9], theta: [0, 90, 180, 270]}})
      const line = p.line({field: "r"}, 0, {source})
      const patch = p.patch(3, {field: "theta"}, {source})
      const {view} = await display(p)
      const renderers = [view.owner.get_one(line), view.owner.get_one(patch)]
      const tap = (radius: number) => {
        const [sx, sy] = view.polar_transform.compute(radius, 0)
        source.selection_manager.select(renderers, {type: "point", sx, sy}, true, "toggle")
      }
      tap(7)
      expect(source.selected.line_indices).to.be.equal([1])
      tap(2.5)
      expect(source.selected.selected_glyphs).to.be.equal([patch.glyph])
      expect(source.selected.line_indices).to.be.equal([])
      tap(2.5)
      expect(source.selected.selected_glyphs).to.be.equal([line.glyph])
      expect(source.selected.line_indices).to.be.equal([0])
      patch.visible = false
      tap(7)
      expect(source.selected.is_empty()).to.be.true
    })
  }

  it("only highlights the line targeted by a scoped hover tool", async () => {
    const p = polar_figure({radial_range: [0, 10], tools: []})
    p.renderers = []
    const source = ColumnDataSource.create({data: {r: [2, 8], a: [0, 0], b: [180, 180]}})
    const options = {source, line_color: "red", hover_line_color: "green", line_width: 5}
    const a = p.line({field: "r"}, {field: "a"}, options)
    p.line({field: "r"}, {field: "b"}, options)
    const hover = HoverTool.create({renderers: [a]})
    p.add_tools(hover)
    const {view} = await display(p)
    const [sx, sy] = view.polar_transform.compute(4, 0)
    view.owner.get_one(hover)._inspect(sx, sy, "xy")
    await view.ready
    const [bx, by] = view.polar_transform.compute(4, 180)
    const {ctx, pixel_ratio} = view.canvas_view.primary
    expect([...ctx.getImageData(round(bx*pixel_ratio), round(by*pixel_ratio), 1, 1).data]).to.be.equal([255, 0, 0, 255])
  })

  it("keeps a filled polar band's hole empty", async () => {
    const p = polar_figure({
      ...polar_options({padding: 20}),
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
    const [hole_x, hole_y] = rv.coordinates.compute(2, 45)
    const [band_x, band_y] = rv.coordinates.compute(6, 45)
    expect(rv.hit_test({type: "point", sx: hole_x, sy: hole_y})!.is_empty()).to.be.true
    expect(rv.hit_test({type: "point", sx: band_x, sy: band_y})!.is_empty()).to.be.false
  })

  it("maps multiple trajectories independently and retains screen-space selection and hover", async () => {
    const mapping = polar_options({padding: 20})
    const p = polar_figure({
      ...mapping, width: 300, height: 300, min_border: 0,
      toolbar_location: null, tools: [],
    })
    const r = p.multi_line([[6, 6], [], [3, -1, 3]], [[0, 90], [], [180, 200, 270]], {line_color: ["red", "blue", "green"]})
    const hover = HoverTool.create({renderers: [r], line_policy: "interp"})
    p.add_tools(hover)
    const {view} = await display(p)
    const rv = view.owner.get_one(r)
    const glyph = rv.glyph as PolarMultiLineView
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
  })

  it("excludes clipped line segments from rectangle selection and span inspection in wide sectors", async () => {
    const mapping = polar_options({
      angular_range: Range1d.create({start: 0, end: 270}), padding: 20,
    })
    const p = polar_figure({...mapping, width: 300, height: 300, min_border: 0, toolbar_location: null, tools: []})
    const path_markings = [PathPlacement.create({marking: NormalHead.create({size: 12}), positions: "middle"})]
    const r = p.multi_line([[8, 8]], [[10, 260]], {path_markings})
    const line = p.line([8, 8], [10, 260], {path_markings})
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

  it("keeps every trajectory within hit tolerance regardless of row order", async () => {
    const p = polar_figure({radial_range: [0, 10], tools: []})
    const r = p.multi_line([[5, 5], [5.1, 5.1]], [[0, 90], [0, 90]], {line_width: 8})
    const {view} = await display(p)
    const rv = view.owner.get_one(r)
    for (const radius of [5, 5.1]) {
      const [sx, sy] = rv.coordinates.compute(radius/sqrt(2), 45)
      expect(rv.hit_test({type: "point", sx, sy})!.indices).to.be.equal([0, 1])
    }
  })

  for (const line_policy of ["none", "interp"] as const) {
    for (const angle of [90, 270]) {
      it(`keeps the cursor on a ${angle}° trajectory with ${line_policy} span hover`, async () => {
        const p = polar_figure({width: 300, height: 300, radial_range: [0, 10], tools: [], toolbar_location: null})
        const r = p.multi_line([[2, 8]], [[angle, angle]])
        const hover = HoverTool.create({mode: "vline", line_policy})
        p.add_tools(hover)
        const {view} = await display(p)
        const [sx, sy] = view.polar_transform.compute(4, angle)
        const hv = view.owner.get_one(hover)
        hv._inspect(sx, sy, "xy")
        const [entry] = hv.render_entries(r, {type: "span", direction: "h", sx, sy})
        expect([entry.vars.snap_sx, entry.vars.snap_sy]).to.be.similar([sx, sy])
        expect(entry.vars.segment_index).to.be.equal(0)
      })
    }
  }

  it("maps mismatched trajectory lengths without pairing across rows", async () => {
    const p = polar_figure({radial_range: [0, 10], tools: []})
    const r = p.multi_line([[2, 4], [6]], [[0], [90, 180]])
    const {view} = await display(p)
    const rv = view.owner.get_one(r)
    const glyph = rv.glyph as PolarMultiLineView
    expect(glyph.sxs.get(0).length).to.be.equal(2)
    expect(isNaN(glyph.sxs.get(0)[1])).to.be.true
    expect([glyph.sxs.get(1)[0], glyph.sys.get(1)[0]]).to.be.similar(rv.coordinates.compute(6, 90))
  })
})
