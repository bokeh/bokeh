import {PointDrawTool} from "@bokehjs/models/tools/edit/point_draw_tool"
import * as sinon from "sinon"
import {restorable} from "#framework/util"
import {expect} from "#framework/assertions"
import {display} from "#framework/layouts"
import {figure} from "@bokehjs/api/figure"
import {polar_figure} from "@bokehjs/api/polar_figure"
import {PolarMapping, PolarCoordinateTransform} from "@bokehjs/models/coordinates/polar_mapping"
import {PolarSubplot} from "@bokehjs/models/coordinates/polar_subplot"
import {CoordinateMapping} from "@bokehjs/models/coordinates/coordinate_mapping"
import {Range1d} from "@bokehjs/models/ranges/range1d"
import {DataRange1d} from "@bokehjs/models/ranges/data_range1d"
import {RadialAxis} from "@bokehjs/models/axes/radial_axis"
import {PolarAxis} from "@bokehjs/models/axes/polar_axis"
import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import {Scatter} from "@bokehjs/models/glyphs/scatter"
import type {ScatterView} from "@bokehjs/models/glyphs/scatter"
import {GlyphRenderer} from "@bokehjs/models/renderers/glyph_renderer"
import {HoverTool} from "@bokehjs/models/tools/inspectors/hover_tool"
import {ZoomInTool} from "@bokehjs/models/tools/actions/zoom_in_tool"

const interval = (start = 0, end = 1) => Range1d.create({start, end})

describe("Polar subplot source owners", () => {
  it("rejects edit targets that use coupled coordinates before editing data", async () => {
    const p = figure({tools: []})
    const sub = p.polar_subplot({x_target: interval(), y_target: interval()})
    const polar = sub.scatter([0.5], [90])
    const cartesian = p.scatter([0.5], [0.5])
    const tool = PointDrawTool.create({renderers: [polar]})
    expect(() => p.add_tools(tool)).to.throw(Error, "PointDrawTool")
    tool.renderers = [cartesian]
    p.add_tools(tool)
    const {view} = await display(p)
    expect(() => { tool.renderers = [polar] }).to.throw(Error, "PointDrawTool")
    tool.renderers = [cartesian]
    await view.ready
    expect(() => { cartesian.coordinates = sub.coordinates }).to.throw(Error, "PointDrawTool")
    cartesian.coordinates = null
    await view.ready
  })

  it("embeds paths, sectors and guides with local hover and selection", async () => {
    const p = figure({x_range: [0, 2], y_range: [0, 1], width: 500, height: 300, tools: []})
    const sub = p.polar_subplot({radial_range: interval(0, 10), coordinate_system: PolarMapping.create({padding: 10}),
                                 x_target: interval(), y_target: interval()})
    const r = sub.scatter([5], [90], {size: 12})
    sub.line([1, 8], [0, 90])
    const sector = sub.polar_sector(0, 8, 180, 270)
    const hover = HoverTool.create({renderers: [r]})
    p.add_tools(hover)
    const {view} = await display(p)
    const rv = view.owner.get_one(r)
    const transform = rv.coordinates as PolarCoordinateTransform
    expect(transform instanceof PolarCoordinateTransform).to.be.true
    expect(transform.source).to.be.identical(sub.coordinates)
    expect(transform.x_source).to.be.identical(sub.coordinates.radial_range)
    expect(view.owner.get_one(sector).is_renderable).to.be.true
    expect(view.polar_transform).to.be.null
    expect(transform.center).to.be.similar([view.frame.x_scale.compute(0.5), view.frame.y_scale.compute(0.5)])
    const [sx, sy] = transform.compute(5, 90)
    expect(rv.hit_test({type: "point", sx, sy})!.indices).to.be.equal([0])
    const hv = view.owner.get_one(hover)
    hv._inspect(sx, sy, "xy")
    const entry = hv.render_entries(r, {type: "point", sx, sy})[0]
    expect([entry.vars.x, entry.vars.y]).to.be.similar([5, 90])
    expect(p.renderers.filter((renderer) => renderer instanceof PolarAxis).length).to.be.equal(2)
    sub.coordinates.coordinate_system.zero_direction = "north"
    await view.ready
    expect(rv.coordinates.compute(5, 0)).to.be.similar([transform.center[0], transform.center[1] - transform.radius/2])
  })

  it("rebinds owned ranges, detaches old sources, and keeps mapping identity fixed", async () => {
    const p = figure({x_range: [0, 2], y_range: [0, 1], tools: []})
    const sub = p.polar_subplot({radial_range: interval(0, 10), x_target: interval(), y_target: interval()})
    const r = sub.scatter([5], [0])
    const {view} = await display(p)
    const previous = sub.coordinates.radial_range
    const replacement = interval(0, 20)
    const changes: Range1d[] = []
    sub.coordinates.on_change(sub.coordinates.properties.radial_range, () => changes.push(sub.coordinates.radial_range))
    sub.coordinates.radial_range = replacement
    await view.ready
    const rv = view.owner.get_one(r)
    const transform = rv.coordinates as PolarCoordinateTransform
    expect(changes).to.be.equal([replacement])
    expect(transform.source).to.be.identical(sub.coordinates)
    expect(transform.x_source).to.be.identical(replacement)
    expect(previous.linked_plots.has(view)).to.be.false
    expect(replacement.linked_plots.has(view)).to.be.true
    using repaint = restorable(sinon.spy(rv, "request_paint"))
    previous.end = 30
    await view.ready
    expect(repaint.called).to.be.false
    expect(() => sub.coordinates.setv({coordinate_system: PolarMapping.create()})).to.throw(Error)
    expect(Object.hasOwn(sub.coordinates.coordinate_system.properties, "radial_range")).to.be.false
  })

  it("shares settings without sharing or copying independent source ranges", async () => {
    const p = figure({x_range: [0, 2], y_range: [0, 1], tools: []})
    const mapping = PolarMapping.create()
    const a = p.polar_subplot({coordinate_system: mapping, radial_range: interval(0, 10), x_target: interval(), y_target: interval()})
    const b = p.polar_subplot({coordinate_system: mapping, radial_range: interval(0, 20), x_target: interval(1, 2), y_target: interval()})
    const ar = a.scatter([5], [0])
    const br = b.scatter([5], [0])
    const {view} = await display(p)
    const at = view.owner.get_one(ar).coordinates as PolarCoordinateTransform
    const bt = view.owner.get_one(br).coordinates as PolarCoordinateTransform
    expect(at.source).to.be.identical(a.coordinates)
    expect(bt.source).to.be.identical(b.coordinates)
    expect(a.coordinates.radial_range).to.not.be.identical(b.coordinates.radial_range)
    a.coordinates.radial_range.end = 15
    await view.ready
    expect(b.coordinates.radial_range.end).to.be.equal(20)
    mapping.direction = "clock"
    await view.ready
    expect((view.owner.get_one(ar).coordinates as PolarCoordinateTransform).mapping).to.be.identical(mapping)
    expect((view.owner.get_one(br).coordinates as PolarCoordinateTransform).mapping).to.be.identical(mapping)
  })

  it("updates targets and parent unions without reloading raw glyph data", async () => {
    const p = figure({tools: []})
    const sub = p.polar_subplot({radial_range: interval(0, 10), x_target: interval(), y_target: interval()})
    const r = sub.scatter([5], [0])
    const {view} = await display(p)
    const rv = view.owner.get_one(r)
    const glyph = rv.glyph as ScatterView
    using update = restorable(sinon.spy(rv, "update_data"))
    sub.coordinates.x_target.end = 3
    await view.ready
    expect(p.x_range.end > 3).to.be.true
    expect(update.called).to.be.false
    expect([glyph.sx[0], glyph.sy[0]]).to.be.similar(rv.coordinates.compute(5, 0))
    sub.coordinates.x_target = interval(2, 4)
    await view.ready
    update.resetHistory()
    sub.coordinates.x_target.end = 5
    await view.ready
    expect(p.x_range.end > 5).to.be.true
    expect(update.called).to.be.false
    expect([glyph.sx[0], glyph.sy[0]]).to.be.similar(rv.coordinates.compute(5, 0))
  })

  it("autoranges Cartesian owners separately and unions shared source ranges", async () => {
    const p = figure({tools: []})
    const a = p.subplot({x_target: interval(), y_target: interval()})
    const b = p.subplot({x_target: interval(2, 3), y_target: interval()})
    a.line([100, 200], [10, 20])
    b.line([-10, -5], [-100, -50])
    await display(p)
    expect(p.x_range.start < 0 && p.x_range.end > 3 && p.x_range.end < 10).to.be.true
    expect(a.coordinates.x_source.start > 0 && a.coordinates.x_source.end > 200).to.be.true
    expect(b.coordinates.x_source.start < -10 && b.coordinates.x_source.end < 0).to.be.true
    const shared = DataRange1d.create()
    const q = figure({x_range: shared, tools: []})
    q.line([-100, -50], [0, 1])
    for (const values of [[10, 20], [100, 200]]) {
      q.subplot({x_source: shared, y_source: interval(), x_target: interval(), y_target: interval()}).line(values, [0, 1])
    }
    await display(q)
    expect([shared.start, shared.end]).to.be.similar([-115, 215])
  })

  it("keeps legacy source aspect and no-reload behavior with mixed targets", async () => {
    const p = figure({x_range: [0, 10], y_range: [0, 100], width: 400, height: 400, match_aspect: true, tools: []})
    const x_source = DataRange1d.create({range_padding: 0})
    const y_source = DataRange1d.create({range_padding: 0})
    const sub = p.subplot({x_source, y_source, x_target: p.x_range, y_target: interval(0, 100)})
    const r = sub.scatter([0, 1], [0, 1])
    const {view} = await display(p)
    using update = restorable(sinon.spy(view.owner.get_one(r), "update_data"))
    expect([y_source.start, y_source.end]).to.be.similar([-4.5, 5.5])
    p.x_range.end = 20
    await view.ready
    expect([y_source.start, y_source.end]).to.be.similar([-4.5, 5.5])
    sub.coordinates.y_target.end = 400
    await view.ready
    expect([y_source.start, y_source.end]).to.be.similar([-9.5, 10.5])
    expect(update.called).to.be.false
  })

  it("zooms a Cartesian parent without changing local polar limits", async () => {
    const zoom = ZoomInTool.create()
    const p = figure({x_range: [0, 2], y_range: [0, 1], tools: [zoom]})
    const sub = p.polar_subplot({radial_range: interval(0, 10), x_target: interval(), y_target: interval()})
    sub.line([1, 5], [0, 90])
    const {view} = await display(p)
    view.owner.get_one(zoom).doit()
    await view.ready
    expect(p.x_range.start > 0 && p.x_range.end < 2).to.be.true
    expect(sub.coordinates.radial_range.interval).to.be.equal([0, 10])
    expect(sub.coordinates.angular_range.interval).to.be.equal([0, 360])
  })

  it("rejects raw foreign contexts and guides in a polar parent", async () => {
    for (const context of [PolarSubplot.create({x_target: interval(), y_target: interval()}),
                           CoordinateMapping.create({x_target: interval(), y_target: interval()})]) {
      const p = polar_figure({radial_range: [0, 10], tools: []})
      expect(() => p.scatter([0.5], [0.5], {coordinates: context})).to.throw(Error, "Cartesian parent")
      const raw = GlyphRenderer.create({glyph: Scatter.create(), coordinates: context, data_source: ColumnDataSource.create()})
      const guide = RadialAxis.create({coordinates: context})
      p.add_renderers(raw, guide)
      await expect(async () => { await display(p) }).to.throw(Error, "Cartesian parent")
    }
  })
})
