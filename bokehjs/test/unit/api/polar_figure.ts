import {PolarText} from "@bokehjs/models/glyphs/polar_text"
import {polar_figure} from "@bokehjs/api/polar_figure"
import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import {expect, expect_instanceof} from "#framework/assertions"
import {display} from "#framework/layouts"
import {CustomJS} from "@bokehjs/models/callbacks/customjs"
import {PolarGrid} from "@bokehjs/models/grids/polar_grid"
import {HoverTool} from "@bokehjs/models/tools/inspectors/hover_tool"
import {Range1d} from "@bokehjs/models/ranges/range1d"
import {FactorRange} from "@bokehjs/models/ranges/factor_range"
import {CategoricalTicker} from "@bokehjs/models/tickers/categorical_ticker"
import {CategoricalTickFormatter} from "@bokehjs/models/formatters/categorical_tick_formatter"
import {PolarMapping} from "@bokehjs/models/coordinates/polar_mapping"
import type {PolarPlot} from "@bokehjs/models/plots/polar_plot"
import {AngularAxis} from "@bokehjs/models/axes/angular_axis"
import {polar_ticks} from "@bokehjs/models/axes/polar_axis"
import {CoordinateMapping} from "@bokehjs/models/coordinates/coordinate_mapping"
import {PolarScatter} from "@bokehjs/models/glyphs/polar_scatter"
import type {TextBox} from "@bokehjs/core/graphics"

type PolarOptions = Pick<PolarPlot.Attrs, "radial_range" | "angular_range" | "coordinate_system">

function polar_options(attrs: Partial<PolarMapping.Attrs> & Partial<PolarOptions> = {}): PolarOptions {
  const {radial_range = Range1d.create({start: 0, end: 10}),
         angular_range = Range1d.create({start: 0, end: 360}), ...settings} = attrs
  return {radial_range, angular_range, coordinate_system: PolarMapping.create(settings)}
}

describe("polar_figure()", () => {
  it("rejects foreign renderer coordinates at the figure API boundary", () => {
    const p = polar_figure({radial_range: [0, 10], tools: []})
    const coordinates = CoordinateMapping.create({
      x_source: Range1d.create({start: 0, end: 1}),
      y_source: Range1d.create({start: 0, end: 1}),
      x_target: Range1d.create({start: 0, end: 1}),
      y_target: Range1d.create({start: 0, end: 1}),
    })
    expect(() => p.add_glyph(PolarScatter.create(), undefined, {coordinates})).to.throw(Error, "require a Cartesian parent")
    expect(() => p.scatter([0.5], [0.5], {coordinates})).to.throw(Error, "require a Cartesian parent")
  })

  it("uses native polar coordinates without confusing marker rotation", () => {
    const p = polar_figure({radial_range: [0, 10], tools: []})
    const r = p.scatter({radius: [1, 2], theta: [0, 90], angle: 0.5})
    expect(r.glyph).to.be.instanceof(PolarScatter)
    expect(r.data_source.get_field("radius")).to.be.equal([1, 2])
    expect(r.data_source.get_field("theta")).to.be.equal([0, 90])
    expect(r.glyph.angle).to.be.equal({value: 0.5})
    const rotated = p.scatter({radius: [1, 2], theta: [0, 90], angle: [0.25, 0.5]})
    expect(rotated.data_source.get_field("theta")).to.be.equal([0, 90])
    expect(rotated.data_source.get_field("angle")).to.be.equal([0.25, 0.5])
    expect(rotated.glyph.angle).to.be.equal({field: "angle"})
    expect(p.scatter([1], [90], {angle: 0.25}).glyph.angle).to.be.equal({value: 0.25})
    // @ts-expect-error Polar scatter has no Cartesian x property.
    expect(() => p.scatter({radius: [1], theta: [90], x: [1]})).to.throw(Error, "unknown property PolarScatter.x")
  })

  it("accepts partial polar scatter coordinates with native field defaults", () => {
    const p = polar_figure({tools: []})
    const radial = p.scatter({radius: [1]})
    expect(radial.data_source.get_field("radius")).to.be.equal([1])
    expect(radial.glyph.theta).to.be.equal({field: "theta"})
    const angular = p.scatter({theta: [90]})
    expect(angular.data_source.get_field("theta")).to.be.equal([90])
    expect(angular.glyph.radius).to.be.equal({field: "radius"})
  })

  it("rejects axis labels on polar paths", () => {
    const p = polar_figure({tools: []})
    const r = p.line([5, 8], [0, 90])
    // @ts-expect-error Axis labels need independent Cartesian scales.
    expect(() => r.add_axis_labels()).to.throw(Error, "does not support PolarLine")
    expect(r.attachments).to.be.equal([])
  })

  it("supports auxiliary text box visuals", () => {
    const p = polar_figure({tools: []})
    const positional = p.text([4], [45], ["A"], {hover_border_line_color: "red"})
    expect(positional.hover_glyph!.border_line_color).to.be.equal({value: "red"})
    const keywords = p.text({radius: [4], theta: [45], text: ["A"], selection_background_fill_color: "blue"})
    const selection = keywords.selection_glyph
    expect_instanceof(selection, PolarText)
    expect(selection.background_fill_color).to.be.equal({value: "blue"})
  })

  it("uses public names for generated columns, defaults and collision suffixes", () => {
    const p = polar_figure({tools: []})
    const renderers = [
      p.scatter([1, 2], [0, 90]), p.line([1, 2], [0, 90]), p.patch([1, 2], [0, 90]),
      p.multi_line({radius: [[1, 2]], theta: [[0, 90]]}),
    ]
    for (const renderer of renderers) {
      expect(renderer.data_source.columns()).to.be.equal(["radius", "theta"])
    }
    const text = p.text([1, 2], [0, 90], ["A", "B"])
    expect(text.data_source.columns()).to.be.equal(["radius", "theta", "text"])
    const source = ColumnDataSource.create({data: {radius: [10], theta: [20]}})
    const defaults = p.scatter({source})
    expect(defaults.glyph.radius).to.be.equal({field: "radius"})
    expect(defaults.glyph.theta).to.be.equal({field: "theta"})
    const collision = p.line([1], [90], {source})
    expect(collision.glyph.radius).to.be.equal({field: "radius__1"})
    expect(collision.glyph.theta).to.be.equal({field: "theta__1"})
    expect(source.get_field("radius")).to.be.equal([10])
  })

  it("rejects extra positional arguments after the options object", () => {
    const p = polar_figure({tools: []})
    // @ts-expect-error plain JavaScript callers can pass excess arguments
    expect(() => p.scatter([1], [90], {}, "extra")).to.throw(Error, "wrong number of arguments; the method signature is scatter(radius, theta, args?)")
  })

  it("styles rings and spokes with singular and plural grid accessors", () => {
    const p = polar_figure({tools: []})
    const radial = p.radial_grid
    const angular = p.angular_grid
    expect(radial.axis.dimension).to.be.equal("radial")
    expect(angular.axis.dimension).to.be.equal("angular")
    p.radial_grid.grid_line_color = "navy"
    p.angular_grid.grid_line_alpha = 0.3
    expect(radial.grid_line_color).to.be.equal("navy")
    expect(radial.grid_line_alpha).to.be.equal(1)
    expect(angular.grid_line_color).to.be.equal("#e5e5e5")
    expect(angular.grid_line_alpha).to.be.equal(0.3)
    const extra = PolarGrid.create({axis: radial.axis})
    p.add_layout(extra)
    expect([...p.radial_grids]).to.be.equal([radial, extra])
    p.radial_grids.grid_line_color = "purple"
    expect(extra.grid_line_color).to.be.equal("purple")
    expect(radial.grid_line_color).to.be.equal("purple")
    expect(angular.grid_line_color).to.be.equal("#e5e5e5")
    p.renderers = []
    p.center = []
    expect(p.radial_grids.length).to.be.equal(0)
    expect(() => p.radial_grid).to.throw(Error, "radial_grids")
  })

  it("collects owned polar guides in order without following callbacks", () => {
    const p = polar_figure({tools: []})
    const other = polar_figure({tools: []})
    const radial = p.radial_grid
    const angular = p.angular_grid
    p._js_property_callbacks = {"change:width": [CustomJS.create({args: {other}, code: ""})]}
    expect(p.select(PolarGrid).length).to.be.equal(4)
    expect([...p.grids]).to.be.equal([radial, angular])
    expect([...p.axes]).to.be.equal([radial.axis, angular.axis])
    expect(p.axis).to.be.identical(radial.axis)
    p.grids.grid_line_alpha = 0.25
    expect(other.grids.every((grid) => grid.grid_line_alpha == 1)).to.be.true
  })

  it("accepts named active tools and an empty tool list", () => {
    const p = polar_figure({tools: " pan, hover ", active_drag: "pan", active_inspect: "hover"})
    expect(p.toolbar.active_drag == p.toolbar.tools[0]).to.be.true
    expect(p.toolbar.active_inspect == p.toolbar.tools[1]).to.be.true
    expect(polar_figure({tools: ""}).toolbar.tools).to.be.equal([])
  })

  it("rejects unsupported glyphs and tools before a JavaScript figure paints", () => {
    const mapping = polar_options({radial_range: Range1d.create({start: 0, end: 10})})
    const p = polar_figure({...mapping, tools: []})
    expect("segment" in p).to.be.false
    for (const tool of ["box_zoom", "zoom_in", "zoom_out", "xpan", "ypan", "xwheel_zoom", "ywheel_zoom", "xwheel_pan", "ywheel_pan"] as const) {
      expect(() => polar_figure({...mapping, tools: [tool]})).to.throw(Error)
    }
  })

  it("uses radius and theta labels in JavaScript default hover tooltips", () => {
    const p = polar_figure({...polar_options({radial_range: Range1d.create({start: 0, end: 10})})})
    const hover = p.toolbar.tools.find((tool) => tool instanceof HoverTool) as HoverTool
    expect(hover.tooltips).to.be.equal([["radius", "$radius"], ["theta", "$theta"]])
  })

  it("uses 45-degree ticks on a default full-circle figure", async () => {
    const p = polar_figure({
      ...polar_options({radial_range: Range1d.create({start: 0, end: 10})}),
      width: 300, height: 300,
    })
    const {view} = await display(p)
    const axis = p.renderers.find((r): r is AngularAxis => r instanceof AngularAxis)!
    expect(polar_ticks(axis, view.polar_transform)).to.be.equal([0, 45, 90, 135, 180, 225, 270, 315])
  })

  it("uses factor ticks and labels for a categorical angular range", async () => {
    const p = polar_figure({radial_range: [0, 10], angular_range: FactorRange.create({factors: ["N", "E", "S", "W"]}), tools: []})
    const renderer = p.scatter({radius: [2, 4], theta: ["N", "S"]})
    expect(renderer.data_source.get_field("theta")).to.be.equal(["N", "S"])
    expect(p.angular_axis.ticker).to.be.instanceof(CategoricalTicker)
    expect(p.angular_axis.formatter).to.be.instanceof(CategoricalTickFormatter)
    const {view} = await display(p)
    const ticks = polar_ticks(p.angular_axis, view.polar_transform)
    expect(ticks).to.be.equal([0.5, 1.5, 2.5, 3.5])
    const axis_view = view.owner.get_one(p.angular_axis)
    expect(axis_view.compute_labels(ticks, view.polar_transform).map((label) => (label as TextBox).text)).to.be.equal(["N", "E", "S", "W"])
  })

})
