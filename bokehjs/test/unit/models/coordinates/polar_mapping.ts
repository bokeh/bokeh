import {PolarLine} from "@bokehjs/models/glyphs/polar_line"
import {PolarPatch} from "@bokehjs/models/glyphs/polar_patch"
import {PolarMultiLine} from "@bokehjs/models/glyphs/polar_multi_line"
import {PolarText} from "@bokehjs/models/glyphs/polar_text"
import {PolarSector} from "@bokehjs/models/glyphs/polar_sector"
import type {PlotView} from "@bokehjs/models/plots/plot"
import {ColorBar} from "@bokehjs/models/annotations/color_bar"
import {canvas} from "@bokehjs/core/dom"
import {load_image} from "@bokehjs/core/util/image"
import {SVGRenderingContext2D} from "@bokehjs/core/util/svg"
import {LinearColorMapper} from "@bokehjs/models/mappers/linear_color_mapper"
import {LinearAxis} from "@bokehjs/models/axes/linear_axis"
import {Grid} from "@bokehjs/models/grids/grid"
import {ScaleBar} from "@bokehjs/models/annotations/scale_bar"
import {isFunction} from "@bokehjs/core/util/types"
import {MenuItem} from "@bokehjs/models/ui/menus/menu_item"
import {Span} from "@bokehjs/models/annotations/span"
import {Band} from "@bokehjs/models/annotations/band"
import {Slope} from "@bokehjs/models/annotations/slope"
import {RadialAxis} from "@bokehjs/models/axes/radial_axis"
import {AngularAxis} from "@bokehjs/models/axes/angular_axis"
import {logger} from "@bokehjs/core/logging"
import * as Events from "@bokehjs/core/bokeh_events"
import type {TapEvent} from "@bokehjs/core/ui_events"
import {actions, xy} from "#framework/interactive"
import {BoxSelectTool} from "@bokehjs/models/tools/gestures/box_select_tool"
import {TapTool} from "@bokehjs/models/tools/gestures/tap_tool"
import type {TapToolCallback} from "@bokehjs/models/tools/gestures/tap_tool"
import {CoordinateTransform} from "@bokehjs/models/coordinates/coordinate_mapping"
import * as sinon from "sinon"
import {restorable} from "#framework/util"
import {SpatialIndex} from "@bokehjs/core/util/spatial"
import {BoxAnnotation} from "@bokehjs/models/annotations/box_annotation"
import {TileRenderer} from "@bokehjs/models/tiles/tile_renderer"
import {WMTSTileSource} from "@bokehjs/models/tiles/wmts_tile_source"
import {Segment} from "@bokehjs/models/glyphs/segment"
import {ZoomOutTool} from "@bokehjs/models/tools/actions/zoom_out_tool"
import {BoxZoomTool} from "@bokehjs/models/tools/gestures/box_zoom_tool"
import {ToolProxy} from "@bokehjs/models/tools/tool_proxy"
import {settings} from "@bokehjs/core/settings"
import {TextBox} from "@bokehjs/core/graphics"
import {expect, expect_instanceof} from "#framework/assertions"
import {display} from "#framework/layouts"
import {build_view} from "@bokehjs/core/build_views"
import {BBox} from "@bokehjs/core/util/bbox"
import type {CartesianFrameView} from "@bokehjs/models/canvas/cartesian_frame"
import {CartesianFrame} from "@bokehjs/models/canvas/cartesian_frame"
import {PolarMapping} from "@bokehjs/models/coordinates/polar_mapping"
import {CartesianMapping} from "@bokehjs/models/coordinates/cartesian_mapping"
import {Range1d} from "@bokehjs/models/ranges/range1d"
import {FactorRange} from "@bokehjs/models/ranges/factor_range"
import {CategoricalScale} from "@bokehjs/models/scales/categorical_scale"
import {Row} from "@bokehjs/models/layouts/row"
import {PolarPlot} from "@bokehjs/models/plots/polar_plot"
import {XYPlot} from "@bokehjs/models/plots/xy_plot"
import {PolarScatter} from "@bokehjs/models/glyphs/polar_scatter"
import type {PolarScatterView} from "@bokehjs/models/glyphs/polar_scatter"
import {GlyphRenderer} from "@bokehjs/models/renderers/glyph_renderer"
import {GraphRenderer} from "@bokehjs/models/renderers/graph_renderer"
import {StaticLayoutProvider} from "@bokehjs/models/graphs/static_layout_provider"
import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import {WheelZoomTool} from "@bokehjs/models/tools/gestures/wheel_zoom_tool"
import {PanTool} from "@bokehjs/models/tools/gestures/pan_tool"
import {RangeTool} from "@bokehjs/models/tools/gestures/range_tool"
import {HoverTool} from "@bokehjs/models/tools/inspectors/hover_tool"
import {PolarAxis, polar_ticks} from "@bokehjs/models/axes/polar_axis"
import {PlainText} from "@bokehjs/models/text/plain_text"
import {PolarGrid} from "@bokehjs/models/grids/polar_grid"
import {FixedTicker} from "@bokehjs/models/tickers/fixed_ticker"

const {cos, PI, round, sin, sqrt} = Math

type PolarOptions = Pick<PolarPlot.Attrs, "radial_range" | "angular_range" | "coordinate_system">

function polar_options(attrs: Partial<PolarMapping.Attrs> & Partial<PolarOptions> = {}): PolarOptions {
  const {radial_range = Range1d.create({start: 0, end: 10}),
         angular_range = Range1d.create({start: 0, end: 360}), ...settings} = attrs
  return {radial_range, angular_range, coordinate_system: PolarMapping.create(settings)}
}

async function transform(attrs: Partial<PolarMapping.Attrs> & Partial<PolarOptions> = {}) {
  const mapping = polar_options({padding: 0, ...attrs})
  const frame = await build_view(CartesianFrame.create({
    x_range: mapping.radial_range, y_range: mapping.angular_range,
    ...(mapping.angular_range instanceof FactorRange ? {y_scale: CategoricalScale.create()} : {}),
  }), {parent: null})
  frame.set_geometry(new BBox({x: 0, y: 0, width: 400, height: 200}))
  return mapping.coordinate_system.get_transform(mapping, frame)
}

function scatter_models(mapping?: PolarOptions) {
  mapping ??= polar_options({padding: 20})
  const source = ColumnDataSource.create({data: {radius: [5, 5, 5, -1, NaN, 5], theta: [0, 90, 359, 30, 30, 180]}})
  const renderer = GlyphRenderer.create({glyph: PolarScatter.create({radius: {field: "radius"}, theta: {field: "theta"}, size: 10}), data_source: source})
  const axes = [RadialAxis.create(), AngularAxis.create()]
  const plot = PolarPlot.create({
    width: 300, height: 300, min_border: 0, toolbar_location: null, ...mapping,
    renderers: [...axes.map((axis) => PolarGrid.create({axis})), ...axes, renderer],
  })
  const wheel = WheelZoomTool.create()
  const pan = PanTool.create()
  const hover = HoverTool.create({renderers: [renderer]})
  plot.add_tools(wheel, pan, hover)
  return {plot, renderer, source, mapping: plot, wheel, pan, hover}
}

async function scatter_plot(mapping?: PolarOptions) {
  const {plot, renderer, source, mapping: coordinates, wheel, pan, hover} = scatter_models(mapping)
  const {view} = await display(plot)
  return {view, renderer: view.owner.get_one(renderer), source, mapping: coordinates, wheel: view.owner.get_one(wheel), pan: view.owner.get_one(pan), hover: view.owner.get_one(hover)}
}

function clipping_plot(attrs: Partial<PolarPlot.Attrs> = {}, glyph_attrs: Partial<PolarScatter.Attrs> = {}): PolarPlot {
  const glyph = PolarScatter.create({
    radius: {value: 10}, theta: {value: 0}, size: 40,
    fill_color: "red", line_color: null, ...glyph_attrs,
  })
  const renderer = GlyphRenderer.create({glyph, data_source: ColumnDataSource.create({data: {index: [0]}})})
  return PolarPlot.create({
    ...polar_options({padding: 20}), width: 200, height: 200, min_border: 0,
    toolbar_location: null, border_fill_alpha: 0, outline_line_color: null, renderers: [renderer], ...attrs,
  })
}

function pixel(view: PlotView, x: number, y: number): number[] {
  const {ctx, pixel_ratio} = view.canvas_view.primary
  return [...ctx.getImageData(round(x*pixel_ratio), round(y*pixel_ratio), 1, 1).data]
}

describe("PolarMapping", () => {
  it("keeps the polar plot's coordinate system fixed after construction", () => {
    const mapping = PolarMapping.create()
    const plot = PolarPlot.create({coordinate_system: mapping})
    expect(() => {
      // @ts-expect-error The coordinate system is set during construction.
      plot.coordinate_system = PolarMapping.create()
    }).to.throw(Error, /initialization/)
    expect(plot.coordinate_system).to.be.identical(mapping)
  })

  it("maps flat categorical factors around a full circle", async () => {
    const range = FactorRange.create({factors: ["N", "E", "S", "W"]})
    const t = await transform({angular_range: range})
    expect(t.full_circle).to.be.true
    expect(t.is_valid).to.be.true
    const offset = 100/sqrt(2)
    expect(t.compute(10, range.synthetic("N"))).to.be.similar([200 + offset, 100 - offset])
    expect(t.compute(10, range.synthetic("S"))).to.be.similar([200 - offset, 100 + offset])
    expect(t.invert(...t.compute(10, range.synthetic("E")))).to.be.similar([10, range.synthetic("E")])
    expect((await transform({angular_range: FactorRange.create({factors: [["N", "first"]]})})).is_valid).to.be.false
  })

  it("rebinds the shared transform before frame change listeners run", async () => {
    const {view, renderer, mapping} = await scatter_plot()
    const replacement = Range1d.create({start: 0, end: 20})
    let observed: CoordinateTransform | undefined
    view.frame.model.change.connect(() => { observed = renderer.coordinates })
    mapping.radial_range = replacement
    expect(observed!.x_source).to.be.identical(replacement)
    expect(renderer.coordinates.x_source).to.be.identical(replacement)
  })

  it("rejects unsupported state glyphs during initialization and later changes", async () => {
    const {plot, renderer} = scatter_models()
    const invalid: GlyphRenderer = renderer
    invalid.selection_glyph = Segment.create()
    await expect(async () => await display(plot)).to.throw(Error, "not supported by PolarMapping")

    const valid = await scatter_plot()
    const current: GlyphRenderer = valid.renderer.model
    let changes = 0
    current.change.connect(() => changes++)
    for (const state of ["glyph", "selection_glyph", "nonselection_glyph", "hover_glyph", "muted_glyph"] as const) {
      expect(() => { current[state] = Segment.create() }).to.throw(Error, "not supported by PolarMapping")
      current[state] = PolarScatter.create()
      await valid.view.ready
    }
    expect(changes).to.be.equal(5)
  })

  it("rejects a graph before building its unsupported children", async () => {
    const graph = GraphRenderer.create({layout_provider: StaticLayoutProvider.create()})
    await expect(async () => await display(PolarPlot.create({renderers: [graph]}))).to.throw(Error, "GraphRenderer")
  })

  for (const kind of ["axis", "grid"] as const) {
    it(`rejects a misplaced polar ${kind} during initialization and later additions`, async () => {
      const axis = RadialAxis.create()
      const guide = kind == "axis" ? axis : PolarGrid.create({axis})
      const plot = XYPlot.create({renderers: [guide]})
      await expect(async () => await display(plot)).to.throw(Error, "requires a PolarMapping")
      const {view} = await display(XYPlot.create())
      await expect(async () => {
        const added_axis = RadialAxis.create()
        view.model.add_layout(kind == "axis" ? added_axis : PolarGrid.create({axis: added_axis}))
        await view.ready
      }).to.throw(Error, "requires a PolarMapping")
    })
  }

  it("maps cardinal angles with a circular aspect in a rectangular frame", async () => {
    const t = await transform()
    expect(t.compute(10, 0)).to.be.similar([300, 100])
    expect(t.compute(10, 90)).to.be.similar([200, 0])
    expect(t.compute(10, 180)).to.be.similar([100, 100])
    expect(t.compute(10, 270)).to.be.similar([200, 200])
    expect(t.compute(10, 360)).to.be.similar(t.compute(10, 0))
  })

  it("inverts paired coordinates and leaves the angle at the origin undefined", async () => {
    const t = await transform()
    for (const theta of [0, 45, 90, 200, 359]) {
      expect(t.invert(...t.compute(7, theta))).to.be.similar([7, theta])
    }
    expect(t.invert(...t.center)[0]).to.be.equal(0)
    expect(t.invert(...t.center)[1]).to.be.NaN
    const [rs, angles] = t.map_from_screen(...t.map_to_screen([1, 3], [45, 270]))
    expect(rs).to.be.similar(new Float64Array([1, 3]))
    expect(angles).to.be.similar(new Float64Array([45, 270]))
  })

  it("supports clockwise angles, other zero angles, and radians", async () => {
    const t = await transform({zero_angle: "north", direction: "clock", angle_units: "rad", angular_range: Range1d.create({start: 0, end: 2*PI})})
    expect(t.compute(10, 0)).to.be.similar([200, 0])
    expect(t.compute(10, PI/2)).to.be.similar([300, 100])
    expect(t.invert(...t.compute(3, PI))).to.be.similar([3, PI])
  })

  for (const [angle_units, period] of [["deg", 360], ["rad", 2*PI], ["grad", 400], ["turn", 1]] as const) {
    for (const direction of ["clock", "anticlock"] as const) {
      it(`supports numeric zero angle in ${angle_units} with ${direction} angles`, async () => {
        const options = {angle_units, direction, angular_range: Range1d.create({start: 0, end: period})}
        const t = await transform({...options, zero_angle: period/12})
        expect(t.compute(10, 0)).to.be.similar([200 + 100*cos(PI/6), 100 - 100*sin(PI/6)])
        expect(t.invert(...t.compute(3, period/5))).to.be.similar([3, period/5])
        const north = await transform({...options, zero_angle: "north"})
        const numeric_north = await transform({...options, zero_angle: period/4})
        expect(north.compute(5, period/8)).to.be.similar(numeric_north.compute(5, period/8))
      })
    }
  }

  it("normalizes large and negative zero angles and rejects nonfinite zero angles", async () => {
    const t = await transform({zero_angle: -30})
    expect(t.invert(...t.compute(3, 45))).to.be.similar([3, 45])
    t.mapping.zero_angle = 1e300
    expect(t.invert(...t.compute(3, 45))).to.be.similar([3, 45])

    for (const value of [NaN, Infinity, -Infinity]) {
      expect(() => { t.mapping.zero_angle = value }).to.throw()
    }
  })

  it("warns once for nonfinite radial limits until the range is valid again", async () => {
    using warn = restorable(sinon.stub(logger, "warn"))
    const t = await transform()
    t.source.radial_range.start = NaN
    expect(t.validate()).to.be.false
    expect(t.validate()).to.be.false
    expect(warn.callCount).to.be.equal(1)
    t.source.radial_range.start = 0
    expect(t.validate()).to.be.true
    t.source.radial_range.end = NaN
    expect(t.validate()).to.be.false
    expect(warn.callCount).to.be.equal(2)
  })

  describe("clip_to_sector()", () => {
    it("preserves interior segments and clips markings at the outer circle", async () => {
      const t = await transform()
      const [x, y] = t.center
      const middle = {x, y}
      const edge = {x: x + t.radius, y}
      const outside = {x: x + 2*t.radius, y}
      expect(t.clip_to_sector(middle, edge)).to.be.equal([[middle, edge]])
      expect(t.clip_to_sector(middle, outside)).to.be.equal([[middle, edge]])
      expect(t.clip_to_sector(outside, {x: outside.x, y: y + 1})).to.be.equal([])
    })

    it("splits screen segments at both visible angular boundaries", async () => {
      const t = await transform({angular_range: Range1d.create({start: 0, end: 270})})
      const [ax, ay] = t.compute(8, 10)
      const [bx, by] = t.compute(8, 260)
      const pieces = t.clip_to_sector({x: ax, y: ay}, {x: bx, y: by})
      expect(pieces.length).to.be.equal(2)
      expect([pieces[0][0].x, pieces[0][0].y]).to.be.similar([ax, ay])
      expect([pieces[1][1].x, pieces[1][1].y]).to.be.similar([bx, by])
      const [cx, cy] = t.center
      expect(pieces[0][1].y).to.be.similar(cy)
      expect(pieces[1][0].x).to.be.similar(cx)
    })

    it("excludes segments in the angular gap", async () => {
      const t = await transform({angular_range: Range1d.create({start: 0, end: 270})})
      const [ax, ay] = t.position(t.radius/2, 300)
      const [bx, by] = t.position(t.radius/2, 330)
      expect(t.clip_to_sector({x: ax, y: ay}, {x: bx, y: by})).to.be.equal([])
    })
  })

  it("handles sectors crossing the seam with unwrapped bounds", async () => {
    const t = await transform({angular_range: Range1d.create({start: 300, end: 420})})
    expect(t.compute(5, 30)).to.be.similar(t.compute(5, 390))
    expect(t.invert(...t.compute(5, 30))).to.be.similar([5, 390])
    expect(t.compute(5, 180)[0]).to.be.NaN
    expect(t.contains(150, 100)).to.be.false
    expect(t.contains(...t.center)).to.be.true
    expect(t.contains(301, 100)).to.be.false
  })

  it("excludes invalid radii, angles, and data outside explicit radial limits", async () => {
    const t = await transform()
    for (const [r, theta] of [[-1, 0], [NaN, 0], [1, NaN], [Infinity, 0], [11, 0]]) {
      expect(t.compute(r, theta)[0]).to.be.NaN
    }
  })

  it("rejects invalid range configurations", async () => {
    for (const attrs of [
      {radial_range: Range1d.create({start: -1, end: 10})},
      {radial_range: Range1d.create({start: 10, end: 0})},
      {angular_range: Range1d.create({start: 0, end: 400})},
      {angular_range: Range1d.create({start: 0, end: 0})},
    ]) {
      const t = await transform(attrs)
      expect(t.validate()).to.be.false
    }
  })

  it("updates geometry after frame resizing", async () => {
    const t = await transform()
    ;(t.frame as CartesianFrameView).set_geometry(new BBox({x: 20, y: 30, width: 200, height: 400}))
    expect(t.compute(10, 0)).to.be.similar([220, 230])
    expect(t.invert(220, 230)).to.be.similar([10, 0])
  })

  it("uses axis tickers for polar guides without a duplicate seam label", async () => {
    const t = await transform()
    const axis = AngularAxis.create({ticker: FixedTicker.create({ticks: [0, 90, 180, 270, 360]})})
    expect(polar_ticks(axis, t)).to.be.equal([0, 90, 180, 270])
    t.source.angular_range.end = 180
    expect(polar_ticks(axis, t)).to.be.equal([0, 90, 180])
  })

  it("hits scatter points and selects rectangles, lassos, and spans in screen space", async () => {
    const {renderer} = await scatter_plot()
    const {sx, sy} = renderer.glyph as PolarScatterView
    const point = renderer.hit_test({type: "point", sx: sx[0], sy: sy[0]})!
    expect(point.indices).to.be.equal([0, 2])
    const rect = renderer.hit_test({type: "rect", sx0: sx[1] - 2, sx1: sx[1] + 2, sy0: sy[1] - 2, sy1: sy[1] + 2})!
    expect(rect.indices).to.be.equal([1])
    const poly = renderer.hit_test({type: "poly", sx: [sx[1] - 2, sx[1] + 2, sx[1]], sy: [sy[1] + 2, sy[1] + 2, sy[1] - 2]})!
    expect(poly.indices).to.be.equal([1])
    const span = renderer.hit_test({type: "span", direction: "h", sx: sx[1], sy: sy[1]})!
    expect(span.indices).to.be.equal([1])
  })

  it("pans the frame in both directions and zooms around the pointer without changing data ranges", async () => {
    const {view, mapping, wheel, pan, renderer} = await scatter_plot()
    const t = view.polar_transform
    const center = t.center
    const radius = t.radius
    const anchor = t.compute(5, 45)
    wheel.zoom(...anchor, 60)
    await view.ready
    expect(t.compute(5, 45)).to.be.similar(anchor)
    expect(t.radius).to.be.similar(radius/0.9)
    expect([mapping.radial_range.start, mapping.radial_range.end]).to.be.equal([0, 10])
    const before = t.compute(5, 90)
    pan._pan_start({type: "pan_start", sx: center[0], sy: center[1], dx: 0, dy: 0, modifiers: {shift: false, ctrl: false, alt: false}, native: new PointerEvent("pointerdown")})
    pan._update(30, -20)
    pan._pan_end({type: "pan_end", sx: center[0] + 30, sy: center[1] - 20, dx: 30, dy: -20, modifiers: {shift: false, ctrl: false, alt: false}, native: new PointerEvent("pointerup")})
    await view.ready
    expect(t.compute(5, 90)).to.be.similar([before[0] + 30, before[1] - 20])
    expect(renderer.hit_test({type: "point", sx: before[0] + 30, sy: before[1] - 20})!.indices).to.be.equal([1])
    expect([mapping.angular_range.start, mapping.angular_range.end]).to.be.equal([0, 360])
    expect([mapping.radial_range.start, mapping.radial_range.end]).to.be.equal([0, 10])
    view.state.undo()
    expect(t.compute(5, 90)).to.be.similar(before)
    view.state.redo()
    expect(t.compute(5, 90)).to.be.similar([before[0] + 30, before[1] - 20])
    view.reset()
    expect(t.center).to.be.similar(center)
    expect(t.radius).to.be.similar(radius)
    expect(view.polar_viewport).to.be.equal({x: 0, y: 0, scale: 1})
  })

  it("ignores wheel events outside the rectangular viewport", async () => {
    const {view, wheel} = await scatter_plot()
    wheel.zoom(view.frame.bbox.right + 10, view.frame.bbox.bottom + 10, 60)
    expect(view.polar_viewport).to.be.equal({x: 0, y: 0, scale: 1})
  })

  it("rebuilds screen hits after data changes", async () => {
    const {renderer, source, view} = await scatter_plot()
    source.data = {radius: [5], theta: [180]}
    await view.ready
    const [sx, sy] = renderer.coordinates.compute(5, 180)
    expect(renderer.hit_test({type: "point", sx, sy})!.indices).to.be.equal([0])
  })

  it("reports polar hover values, including an undefined angle at the center", async () => {
    const {renderer, hover, source, view} = await scatter_plot()
    const [sx, sy] = renderer.coordinates.compute(5, 90)
    hover._inspect(sx, sy, "xy")
    const entries = hover.render_entries(renderer.model, {type: "point", sx, sy})
    expect(entries[0].vars.x).to.be.similar(5)
    expect(entries[0].vars.y).to.be.similar(90)
    source.data = {radius: [0], theta: [30]}
    await view.ready
    const [cx, cy] = view.polar_transform.center
    hover._inspect(cx, cy, "xy")
    const origin = hover.render_entries(renderer.model, {type: "point", sx: cx, sy: cy})
    expect(origin[0].vars.x).to.be.equal(0)
    expect(origin[0].vars.y).to.be.NaN
    expect(origin[0].vars.radius).to.be.equal(0)
    expect(origin[0].vars.theta).to.be.NaN
  })

  it("clears hover and tap selections outside the polar disk", async () => {
    const {renderer, hover, source, view} = await scatter_plot()
    const [sx, sy] = renderer.coordinates.compute(5, 90)
    hover._inspect(sx, sy, "xy")
    expect(source.inspected.indices).to.be.equal([1])
    hover._clear()
    expect(source.inspected.indices).to.be.equal([])
    const manager = source.selection_manager
    manager.select([renderer], {type: "point", sx, sy}, true, "replace")
    expect(source.selected.indices).to.be.equal([1])
    const {left, top} = view.frame.bbox
    manager.select([renderer], {type: "point", sx: left, sy: top}, true, "replace")
    expect(source.selected.indices).to.be.equal([])
  })

  it("disables dimension-restricted pan menu choices on polar plots", async () => {
    const {pan} = await scatter_plot()
    const items = pan.model.menu
    for (const item of items.slice(1)) {
      expect_instanceof(item, MenuItem)
      expect(isFunction(item.disabled) && item.disabled()).to.be.true
    }
  })

  it("disables merged pan menu choices if any underlying plot rejects them", async () => {
    const {plot: polar, pan} = scatter_models()
    const cartesian = PanTool.create()
    const plot = XYPlot.create({width: 200, height: 200})
    plot.add_tools(cartesian)
    const {view} = await display(Row.create({children: [plot, polar]}))
    for (const tools of [[cartesian, pan], [pan, cartesian]]) {
      const proxy = ToolProxy.create({tools})
      const items = proxy.menu!
      for (const item of items.slice(1)) {
        expect_instanceof(item, MenuItem)
        expect(isFunction(item.disabled) && item.disabled()).to.be.true
      }
    }
    view.remove()
  })

  it("rejects Cartesian annotation data units at initialization and on changes", async () => {
    const annotation = Span.create({location: 5, location_units: "screen"})
    const {plot} = scatter_models()
    plot.add_renderers(annotation)
    const {view} = await display(plot)
    expect(() => annotation.location_units = "data").to.throw(Error, "not supported by PolarMapping")
    view.remove()
    const {plot: invalid} = scatter_models()
    invalid.add_renderers(Span.create({location: 5}))
    await expect(async () => await display(invalid)).to.throw(Error, "not supported by PolarMapping")
  })

  it("preserves the independent Cartesian context of color-bar guides", async () => {
    const {plot} = scatter_models()
    const color_bar = ColorBar.create({color_mapper: LinearColorMapper.create({palette: ["red", "blue"], low: 0, high: 10})})
    plot.add_layout(color_bar, "right")
    const {view} = await display(plot)
    expect(view.owner.get_one(color_bar).bbox!.width).to.be.above(0)
  })

  it("rejects Cartesian guides and slopes in a polar frame", async () => {
    for (const guide of [LinearAxis.create(), Grid.create(), Slope.create({gradient: 1, y_intercept: 0})]) {
      const {plot} = scatter_models()
      plot.add_renderers(guide)
      await expect(async () => await display(plot)).to.throw(Error, "not supported by PolarMapping")
    }
  })

  it("checks the mapping contract rather than a concrete mapping class", async () => {
    class CoupledMapping extends CartesianMapping {
      override get is_separable(): boolean {
        return false
      }
    }
    const mapping = CoupledMapping.create()
    const plot = XYPlot.create({coordinate_system: mapping, renderers: [LinearAxis.create()]})
    await expect(async () => await display(plot)).to.throw(Error, mapping.type)
  })

  it("rejects scale bars with an error naming the scale bar", async () => {
    const {plot} = scatter_models()
    plot.add_renderers(ScaleBar.create())
    await expect(async () => await display(plot)).to.throw(Error, "ScaleBar requires a Cartesian plot context")
  })

  it("preserves screen units on coordinate specifications", async () => {
    const spec = (field: string, units: "screen" | "data") => ({field, units})
    const band = Band.create({
      base: spec("base", "screen"), lower: spec("lower", "screen"), upper: spec("upper", "screen"),
      source: ColumnDataSource.create({data: {base: [20, 30], lower: [40, 40], upper: [60, 60]}}),
    })
    const {plot} = scatter_models()
    plot.add_renderers(band)
    const {view} = await display(plot)
    expect(() => band.base = spec("base", "data")).to.throw(Error, "base in data units is not supported by PolarMapping")
    band.base = spec("base", "screen")
    await view.ready
  })

  it("rejects data offsets on attached labels and accepts screen offsets", async () => {
    const {plot, renderer} = scatter_models()
    const labels = renderer.add_labels({value: "point"}, {rows: [0]})
    using paint = restorable(sinon.stub(TextBox.prototype, "paint"))
    const {view} = await display(plot)
    view.export("png")
    expect(paint.thisValues.some((box: TextBox) => box.text == "point")).to.be.true
    expect(() => labels.x_offset = {value: 1, units: "data"}).to.throw(Error, "data offsets are not supported by PolarMapping")
    labels.x_offset = {value: 10, units: "screen"}
    await view.ready
  })

  it("keeps linked polar ranges and screen hits synchronized", async () => {
    const a = scatter_models()
    const b = scatter_models(polar_options({radial_range: a.mapping.radial_range, padding: 20}))
    const {view} = await display(Row.create({children: [a.plot, b.plot]}))
    const av = view.owner.get_one(a.plot)
    const bv = view.owner.get_one(b.plot)
    view.owner.get_one(a.wheel).zoom(...av.polar_transform.compute(5, 0), 60)
    await bv.ready
    expect(bv.polar_viewport).to.be.equal({x: 0, y: 0, scale: 1})
    a.mapping.radial_range.end = 20
    await bv.ready
    expect(b.mapping.radial_range).to.be.identical(a.mapping.radial_range)
    const ar = view.owner.get_one(a.renderer)
    const br = view.owner.get_one(b.renderer)
    const [sx, sy] = br.coordinates.compute(5, 90)
    expect(br.coordinates.invert(sx, sy)).to.be.similar(ar.coordinates.invert(...ar.coordinates.compute(5, 90)))
    expect(br.hit_test({type: "point", sx, sy})!.indices).to.be.equal([1])
  })

  it("rebinds replaced ranges and updates the screen index on range changes", async () => {
    const {mapping, view, renderer} = await scatter_plot()
    mapping.radial_range = Range1d.create({start: 0, end: 20})
    await view.ready
    expect(view.frame.x_range).to.be.identical(mapping.radial_range)
    mapping.radial_range.end = 15
    await view.ready
    const [sx, sy] = renderer.coordinates.compute(5, 90)
    expect(renderer.hit_test({type: "point", sx, sy})!.indices).to.be.equal([1])
  })

  it("constrains replacement polar ranges and clears camera history", async () => {
    const {mapping, view, wheel} = await scatter_plot()
    const original = mapping.radial_range
    wheel.zoom(...view.polar_transform.compute(5, 45), 60)
    expect(view.state.can_undo).to.be.true
    const replacement = Range1d.create({start: 0, end: 20, bounds: [0, 20]})
    mapping.radial_range = replacement
    expect(view.state.can_undo).to.be.false
    replacement.max_interval = 10
    expect([replacement.start, replacement.end]).to.be.equal([5, 15])
    replacement.max_interval = null
    replacement.min_interval = 30
    expect([replacement.start, replacement.end]).to.be.equal([0, 20])
    original.max_interval = 2
    expect([original.start, original.end]).to.be.equal([0, 10])
    await view.ready
  })

  it("rejects range updates that overflow the polar normalization scales", async () => {
    const {view, mapping} = await scatter_plot()
    const range = mapping.radial_range
    const update = (end: number) => view.update_range({
      xrs: new Map([[range, {start: 0, end}]]), yrs: new Map(),
    })
    update(Number.MIN_VALUE)
    expect(range.end).to.be.equal(10)
    update(20)
    expect(range.end).to.be.equal(20)
    await view.ready
  })

  it("resets polar ranges and notifies linked Cartesian plots", async () => {
    const range = Range1d.create({start: 0, end: 10, reset_end: 15})
    const polar = PolarPlot.create(polar_options({radial_range: range}))
    const cartesian = XYPlot.create({y_range: range})
    const polar_events: Events.RangesUpdate[] = []
    const cartesian_events: Events.RangesUpdate[] = []
    polar.on_event(Events.RangesUpdate, (event) => polar_events.push(event))
    cartesian.on_event(Events.RangesUpdate, (event) => cartesian_events.push(event))
    const {view} = await display(Row.create({children: [polar, cartesian]}))
    const pv = view.owner.get_one(polar)
    pv.set_polar_viewport({x: 10, y: 20, scale: 2})
    range.end = 20
    pv.reset_range()
    expect(range.end).to.be.equal(15)
    expect(pv.polar_viewport).to.be.equal({x: 0, y: 0, scale: 1})
    expect(polar_events.length).to.be.equal(1)
    expect(cartesian_events.length).to.be.equal(1)
    expect(polar_events[0].x1).to.be.equal(15)
    expect(cartesian_events[0].y1).to.be.equal(15)
  })

  it("honors polar range bounds when a Cartesian overview range tool pans", async () => {
    const range = Range1d.create({start: 0, end: 10, bounds: [0, 10]})
    const polar = PolarPlot.create(polar_options({radial_range: range}))
    const tool = RangeTool.create({x_range: range})
    const overview = XYPlot.create({x_range: Range1d.create({start: 0, end: 20})})
    overview.add_tools(tool)
    const {view} = await display(Row.create({children: [polar, overview]}))
    tool.overlay.setv({left: 12, right: 18})
    tool.update_ranges_from_overlay()
    expect([range.start, range.end]).to.be.equal([4, 10])
    await view.ready
  })

  it("selects only visible points in a seam-crossing sector", async () => {
    const {renderer, view} = await scatter_plot(polar_options({
      radial_range: Range1d.create({start: 0, end: 10}),
      angular_range: Range1d.create({start: 300, end: 420}),
    }))
    const {left: sx0, right: sx1, top: sy0, bottom: sy1} = view.frame.bbox
    expect(renderer.hit_test({type: "rect", sx0, sx1, sy0, sy1})!.indices).to.be.equal([0, 2])
  })

  it("positions the box-selection overlay in the dragged screen rectangle", async () => {
    const models = scatter_models()
    const box = BoxSelectTool.create()
    models.plot.add_tools(box)
    const {view} = await display(models.plot)
    const tool = view.owner.get_one(box)
    const modifiers = {shift: false, ctrl: false, alt: false}
    tool._pan_start({type: "pan_start", sx: 110, sy: 120, dx: 0, dy: 0, modifiers, native: new PointerEvent("pointerdown")})
    tool._pan({type: "pan", sx: 190, sy: 200, dx: 80, dy: 80, modifiers, native: new PointerEvent("pointermove")})
    await view.ready
    const overlay = view.owner.get_one(box.overlay)
    expect(overlay.coordinates.is_separable).to.be.true
    expect(overlay.bbox.rect).to.be.similar(new BBox({left: 110, right: 190, top: 120, bottom: 200}).rect)
  })

  it("reports paired polar coordinates in tap callbacks and plot events", async () => {
    const models = scatter_models()
    const callbacks: [number, number][] = []
    const selections: Events.SelectionGeometry[] = []
    const taps: Events.Tap[] = []
    const callback: TapToolCallback = (_, {geometries}) => callbacks.push([geometries.x, geometries.y])
    const tap = TapTool.create({callback})
    models.plot.add_tools(tap)
    models.plot.on_event(Events.Tap, (event) => taps.push(event))
    models.plot.on_event(Events.SelectionGeometry, (event) => selections.push(event))
    const {view} = await display(models.plot)
    const [sx, sy] = view.polar_transform.compute(5, 90)
    const modifiers = {shift: false, ctrl: false, alt: false}
    view.owner.get_one(tap)._tap({sx, sy, modifiers} as TapEvent)
    await actions(view, {units: "screen"}).tap(xy(sx, sy))
    expect(callbacks[0]).to.be.similar([5, 90])
    expect([taps[0].x, taps[0].y]).to.be.similar([5, 90])
    const point = selections[0].geometry
    expect(point.type).to.be.equal("point")
    if (point.type == "point") {
      expect([point.x, point.y]).to.be.similar([5, 90])
    }
    const previous_taps = taps.length
    await actions(view).tap(xy(5, 90))
    expect(taps.length).to.be.equal(previous_taps + 1)
    const last_tap = taps[taps.length - 1]
    expect([last_tap.x, last_tap.y]).to.be.similar([5, 90])
  })

  it("skips invalid ranges and recovers after they become valid", async () => {
    const {view, mapping, renderer} = await scatter_plot()
    const ctx = view.canvas_view.primary.ctx
    const before = ctx.getTransform()
    mapping.radial_range.start = -1
    await view.ready
    expect(view.polar_transform.is_valid).to.be.false
    expect([...renderer.glyph.mask_data()]).to.be.equal([])
    expect([...ctx.getTransform().toFloat64Array()]).to.be.equal([...before.toFloat64Array()])
    mapping.radial_range.start = 0
    await view.ready
    const [sx, sy] = renderer.coordinates.compute(5, 90)
    expect(renderer.hit_test({type: "point", sx, sy})!.indices).to.be.equal([1])
  })

  it("preserves custom renderer coordinates when the mapping changes", async () => {
    const {view, mapping, renderer} = await scatter_plot()
    const coordinates = new CoordinateTransform(view.frame.x_scale, view.frame.y_scale)
    renderer.coordinates = coordinates
    mapping.coordinate_system.zero_angle = "north"
    await view.ready
    expect(renderer.coordinates).to.be.identical(coordinates)
  })

  it("updates geometry when the mapping orientation changes", async () => {
    const {view, mapping, renderer} = await scatter_plot()
    mapping.coordinate_system.zero_angle = "north"
    await view.ready
    const [cx, cy] = view.polar_transform.center
    expect(renderer.coordinates.compute(5, 0)).to.be.similar([cx, cy - 65])
    expect(renderer.hit_test({type: "point", sx: cx, sy: cy - 65})!.indices).to.be.equal([0, 2])
  })

  for (const level of ["glyph", "image", "underlay", "annotation"] as const) {
    it(`clips scatter markers at the circular boundary at level ${level}`, async () => {
      const p = clipping_plot()
      p.renderers[0].level = level
      const {view} = await display(p)
      expect(pixel(view, 175, 100)).to.be.equal([255, 0, 0, 255])
      expect(pixel(view, 185, 100)).to.be.equal([0, 0, 0, 0])
    })
  }

  it("does not hit the clipped part of a boundary marker", async () => {
    const p = clipping_plot()
    const {view} = await display(p)
    const renderer = view.owner.get_one(p.renderers[0] as GlyphRenderer)
    expect(renderer.hit_test({type: "point", sx: 175, sy: 100})!.indices).to.be.equal([0])
    expect(renderer.hit_test({type: "point", sx: 185, sy: 100})!.indices).to.be.equal([])
  })

  it("does not build a screen-space tree until a hit-test needs it", async () => {
    const {view, renderer} = await scatter_plot()
    using finish = restorable(sinon.spy(SpatialIndex.prototype, "finish"))
    view.request_repaint()
    await view.ready
    expect(finish.callCount).to.be.equal(0)
    const [sx, sy] = renderer.coordinates.compute(5, 90)
    expect(renderer.hit_test({type: "point", sx, sy})!.indices).to.be.equal([1])
    expect(finish.callCount).to.be.equal(1)
    view.request_repaint()
    await view.ready
    renderer.hit_test({type: "point", sx, sy})
    expect(finish.callCount).to.be.equal(1)
    view.model.coordinate_system.zero_angle = "north"
    await view.ready
    const [nx, ny] = renderer.coordinates.compute(5, 90)
    expect(renderer.hit_test({type: "point", sx: nx, sy: ny})!.indices).to.be.equal([1])
    expect(finish.callCount).to.be.equal(2)
  })

  it("clips the sector background and markers crossing a sector edge", async () => {
    const p = clipping_plot({angular_range: Range1d.create({start: 0, end: 90}), background_fill_color: "blue"},
      {radius: {value: 5}})
    const {view} = await display(p)
    const renderer = view.owner.get_one(p.renderers[0] as GlyphRenderer)
    expect(pixel(view, 135, 95)).to.be.equal([255, 0, 0, 255])
    expect(pixel(view, 135, 105)).to.be.equal([0, 0, 0, 0])
    expect(renderer.hit_test({type: "point", sx: 135, sy: 95})!.indices).to.be.equal([0])
    expect(renderer.hit_test({type: "point", sx: 135, sy: 105})!.indices).to.be.equal([])
    expect(pixel(view, 110, 80)).to.be.equal([0, 0, 255, 255])
    expect(pixel(view, 110, 120)).to.be.equal([0, 0, 0, 0])
  })

  it("rejects an unsupported renderer added to an existing polar plot", async () => {
    const {view} = await scatter_plot()
    const bad = GlyphRenderer.create({glyph: Segment.create(), data_source: ColumnDataSource.create()})
    await expect(async () => {
      view.model.renderers = [...view.model.renderers, bad]
      await view.ready
    }).to.throw(Error, "not supported by PolarMapping")
  })

  it("accepts native path, text and sector glyphs through Plot.add_glyph", () => {
    const p = PolarPlot.create(polar_options())
    for (const glyph of [PolarLine.create(), PolarPatch.create(), PolarMultiLine.create(), PolarText.create(), PolarSector.create()]) {
      expect(() => p.add_glyph(glyph)).to.not.throw()
    }
  })

  it("rejects unsupported glyphs added directly through Plot.add_glyph", () => {
    const p = PolarPlot.create(polar_options())
    expect(() => p.add_glyph(Segment.create())).to.throw(Error, "not supported by PolarMapping")
  })

  it("rejects unsupported toolbar tools during initialization and later additions", async () => {
    const models = scatter_models()
    models.plot.toolbar.tools = [ToolProxy.create({tools: [BoxZoomTool.create()]})]
    await expect(async () => await display(models.plot)).to.throw(Error, "BoxZoomTool")
    const {view} = await scatter_plot()
    await expect(async () => {
      view.model.toolbar.tools = [...view.model.toolbar.tools, ZoomOutTool.create()]
      await view.ready
    }).to.throw(Error, "ZoomOutTool")
  })

  it("rejects incompatible tool replacements inside an existing proxy", async () => {
    const models = scatter_models()
    const proxy = ToolProxy.create({tools: [models.pan]})
    models.plot.toolbar.tools = [proxy]
    const {view} = await display(models.plot)
    let changes = 0
    proxy.change.connect(() => changes++)
    expect(() => { proxy.tools = [BoxZoomTool.create()] }).to.throw(Error, "BoxZoomTool")
    const replacement = PanTool.create()
    proxy.tools = [replacement]
    expect(changes).to.be.equal(1)
    await view.ready
    expect(view.owner.get_one(replacement).model).to.be.identical(replacement)
    expect(() => { replacement.dimensions = "width" }).to.throw(Error, "dimensions='both'")
    replacement.dimensions = "both"
    await view.ready
  })

  it("wraps sector tick labels while retaining their unwrapped tick positions", async () => {
    const mapping = polar_options({
      radial_range: Range1d.create({start: 0, end: 10}),
      angular_range: Range1d.create({start: 300, end: 420}),
    })
    const models = scatter_models(mapping)
    const axis = models.plot.renderers.find((r): r is AngularAxis => r instanceof AngularAxis)!
    axis.ticker = FixedTicker.create({ticks: [300, 330, 360, 390, 420]})
    const {view} = await display(models.plot)
    const axis_view = view.owner.get_one(axis)
    const ticks = polar_ticks(axis, view.polar_transform)
    const labels = () => axis_view.compute_labels(ticks).map((label) => {
      expect_instanceof(label, TextBox)
      return label.text
    })
    expect(ticks).to.be.equal([300, 330, 360, 390, 420])
    expect(labels()).to.be.equal(["300", "330", "0", "30", "60"])
    axis.wrap_labels = false
    expect(labels()).to.be.equal(["300", "330", "360", "390", "420"])
  })

  it("overrides polar tick labels and updates wrapped values and text models", async () => {
    const models = scatter_models(polar_options({angular_range: Range1d.create({start: 300, end: 420})}))
    const axis = models.plot.renderers.find((r): r is AngularAxis => r instanceof AngularAxis)!
    const northeast = PlainText.create({text: "NE"})
    axis.ticker = FixedTicker.create({ticks: [300, 360, 420]})
    axis.major_label_overrides = new Map<number, string | PlainText>([[0, "N"], [60, northeast], [90, "E"]])
    const {view} = await display(models.plot)
    const av = view.owner.get_one(axis)
    const labels = () => av.compute_labels([300, 360, 420]).map((label) => {
      expect_instanceof(label, TextBox)
      return label.text
    })
    expect(labels()).to.be.equal(["300", "N", "NE"])
    {
      using pending = restorable(sinon.stub(view.owner.get_one(northeast), "has_finished"))
      pending.returns(false)
      expect(av.has_finished()).to.be.false
      expect(view.has_finished()).to.be.false
      axis.visible = false
      await view.ready
      expect(av.has_finished()).to.be.true
      expect(view.has_finished()).to.be.true
      axis.visible = true
      await view.ready
      expect(av.has_finished()).to.be.false
    }
    expect(av.has_finished()).to.be.true
    northeast.text = "Northeast"
    await view.ready
    expect(labels()).to.be.equal(["300", "N", "Northeast"])
    axis.major_label_overrides = new Map([[360, "North"]])
    await view.ready
    expect(labels()).to.be.equal(["300", "0", "60"])
    axis.wrap_labels = false
    expect(labels()).to.be.equal(["300", "North", "420"])
  })

  it("does not wait for a suppressed radial start label", async () => {
    const p = PolarPlot.create()
    const axis = RadialAxis.create()
    p.add_renderers(axis)
    const label = PlainText.create({text: "origin"})
    axis.major_label_overrides = new Map([[0, label]])
    const {view} = await display(p)
    using pending = restorable(sinon.stub(view.owner.get_one(label), "has_finished"))
    pending.returns(false)
    expect(view.owner.get_one(axis).has_finished()).to.be.true
    expect(view.has_finished()).to.be.true
  })

  it("renders and clips polar scatter on canvas when the plot requests WebGL", async () => {
    // The test harness forces WebGL, so restore the production fallback policy for this case.
    using fallback = restorable(sinon.stub(settings, "force_webgl"))
    fallback.get(() => false)
    const models = scatter_models()
    models.plot.output_backend = "webgl"
    const {view} = await display(models.plot)
    const renderer = view.owner.get_one(models.renderer)
    expect(renderer.glyph.has_webgl()).to.be.false
    const [sx, sy] = renderer.coordinates.compute(5, 90)
    expect(pixel(view, sx, sy)[3]).to.be.equal(255)
    expect(renderer.hit_test({type: "point", sx, sy})!.indices).to.be.equal([1])
  })

  it("rejects tiles before they can rewrite polar ranges", async () => {
    const models = scatter_models()
    const tile = TileRenderer.create({tile_source: WMTSTileSource.create({url: "https://example.invalid/{Z}/{X}/{Y}.png"})})
    models.plot.renderers = [tile, ...models.plot.renderers]
    await expect(async () => await display(models.plot)).to.throw(Error, "tiles are not supported by PolarMapping")
    expect([models.mapping.radial_range.start, models.mapping.radial_range.end]).to.be.equal([0, 10])
    expect([models.mapping.angular_range.start, models.mapping.angular_range.end]).to.be.equal([0, 360])
  })

  it("clips scatter nested in an annotation to the polar boundary", async () => {
    const p = clipping_plot()
    p.renderers = [BoxAnnotation.create({fill_color: null, line_color: null, renderers: p.renderers})]
    const {view} = await display(p)
    expect(pixel(view, 175, 100)).to.be.equal([255, 0, 0, 255])
    expect(pixel(view, 185, 100)).to.be.equal([0, 0, 0, 0])
  })

  it("rejects Cartesian-only plot properties", () => {
    const p = PolarPlot.create(polar_options())
    for (const attr of ["x_range", "y_range", "x_scale", "y_scale", "x_axis_type"]) {
      expect(attr in p.properties).to.be.false
    }
  })

  it("updates coordinates throughout nested renderer trees", async () => {
    const mapping = polar_options({padding: 20})
    const renderer = GlyphRenderer.create({
      glyph: PolarScatter.create({radius: {value: 5}, theta: {value: 0}}),
      data_source: ColumnDataSource.create({data: {index: [0]}}),
    })
    const inner = BoxAnnotation.create({fill_color: null, line_color: null, renderers: [renderer]})
    const outer = BoxAnnotation.create({fill_color: null, line_color: null, renderers: [inner]})
    const p = PolarPlot.create({
      ...mapping, width: 200, height: 200, min_border: 0,
      toolbar_location: null, renderers: [outer],
    })
    const {view} = await display(p)
    const rv = view.owner.get_one(renderer)
    const original = rv.coordinates
    mapping.coordinate_system.zero_angle = "north"
    await view.ready
    expect(rv.coordinates).to.be.identical(original)
    const [sx, sy] = view.polar_transform.compute(5, 0)
    expect(rv.coordinates.compute(5, 0)).to.be.similar([sx, sy])
    expect(rv.hit_test({type: "point", sx, sy})!.indices).to.be.equal([0])
  })

  it("keeps externally changed data limits when undoing camera navigation", async () => {
    const {view, mapping, wheel} = await scatter_plot()
    wheel.zoom(...view.polar_transform.compute(5, 45), 60)
    mapping.radial_range.end = 20
    mapping.angular_range.end = 270
    await view.ready
    view.state.undo()
    expect(mapping.radial_range.end).to.be.equal(20)
    expect(mapping.angular_range.end).to.be.equal(270)
    expect(view.polar_viewport).to.be.equal({x: 0, y: 0, scale: 1})
    view.state.redo()
    expect(mapping.radial_range.end).to.be.equal(20)
    expect(mapping.angular_range.end).to.be.equal(270)
    expect(view.polar_viewport.scale).to.be.similar(1/0.9)
  })

  it("does not add camera history for unchanged gestures", async () => {
    const {view, pan, wheel, mapping} = await scatter_plot()
    const [sx, sy] = view.polar_transform.center
    const event = {
      type: "pan_start" as const, sx, sy, dx: 0, dy: 0,
      modifiers: {shift: false, ctrl: false, alt: false}, native: new PointerEvent("pointerdown"),
    }
    pan._pan_start(event)
    pan._pan_end({...event, type: "pan_end"})
    expect(view.state.can_undo).to.be.false
    pan._pan_start(event)
    pan._update(10, 10)
    pan._update(0, 0)
    pan._pan_end({...event, type: "pan_end"})
    expect(view.state.can_undo).to.be.false
    mapping.radial_range.start = -1
    pan._pan_start(event)
    pan._update(10, 10)
    pan._pan_end({...event, type: "pan_end"})
    expect(view.state.can_undo).to.be.false
    mapping.radial_range.start = 0
    view.set_polar_viewport({x: 0, y: 0, scale: 1e3})
    wheel.zoom(sx, sy, 60)
    expect(view.state.can_undo).to.be.false
  })

  it("clips translated and magnified polar backgrounds and guides to the viewport", async () => {
    const p = PolarPlot.create({
      ...polar_options({padding: 20}),
      width: 300, height: 300, min_border: 50, toolbar_location: null,
      background_fill_color: "red", border_fill_color: "white",
    })
    const {view} = await display(p)
    view.set_polar_viewport({x: 0, y: -view.frame.bbox.height/2, scale: 2})
    await view.ready
    const box = view.frame.bbox
    expect(pixel(view, box.hcenter, box.top - 10)).to.be.equal([255, 255, 255, 255])
    expect(pixel(view, box.left - 10, box.top + 10)).to.be.equal([255, 255, 255, 255])
    expect(pixel(view, box.hcenter + 13, box.top + 9)).to.be.equal([255, 0, 0, 255])
    for (const model of p.select(PolarAxis)) {
      expect(view.owner.get_one(model).needs_clip).to.be.true
    }
  })

  for (const output_backend of ["canvas", "svg"] as const) {
    it(`paints a translucent polar border once after panning and zooming on ${output_backend}`, async () => {
      const p = PolarPlot.create({
        ...polar_options({padding: 20}), width: 300, height: 300,
        min_border: 50, toolbar_location: null, outline_line_color: null, output_backend,
        background_fill_color: "red", background_fill_alpha: 0.5,
        border_fill_color: "blue", border_fill_alpha: 0.5,
      })
      const {view} = await display(p)
      view.set_polar_viewport({x: 0, y: -100, scale: 2})
      await view.ready
      const {ctx, pixel_ratio} = view.canvas_view.primary
      const [pixels, ratio] = await (async () => {
        if (ctx instanceof SVGRenderingContext2D) {
          const image = await load_image(`data:image/svg+xml,${encodeURIComponent(ctx.get_serialized_svg(true))}`)
          const raster = canvas({width: 300, height: 300}).getContext("2d")!
          raster.drawImage(image, 0, 0)
          return [raster, 1] as const
        } else {
          return [ctx, pixel_ratio] as const
        }
      })()
      const pixel = (x: number, y: number) => [...pixels.getImageData(x*ratio, y*ratio, 1, 1).data]
      expect(pixel(150, 25)).to.be.equal([0, 0, 255, 128])
      expect(pixel(60, 240)).to.be.equal([0, 0, 255, 128])
      expect(pixel(150, 100)).to.be.equal([255, 0, 0, 128])
    })
  }

})
