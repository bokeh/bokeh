import {expect, expect_instanceof} from "#framework/assertions"
import {display} from "#framework/layouts"
import * as sinon from "sinon"

import {PolarScatter, PolarScatterView} from "@bokehjs/models/glyphs/polar_scatter"
import {CustomJS} from "@bokehjs/models/callbacks/customjs"
import {Scatter, ScatterView} from "@bokehjs/models/glyphs/scatter"
import {MarkerView} from "@bokehjs/models/glyphs/marker"
import {XYGlyph, XYGlyphView} from "@bokehjs/models/glyphs/xy_glyph"
import {RThetaGlyph, RThetaGlyphView} from "@bokehjs/models/glyphs/rtheta_glyph"
import {PolarMarker, PolarMarkerView} from "@bokehjs/models/glyphs/polar_marker"
import {PolarMapping} from "@bokehjs/models/coordinates/polar_mapping"
import {CartesianMapping} from "@bokehjs/models/coordinates/cartesian_mapping"
import {PolarPlot} from "@bokehjs/models/plots/polar_plot"
import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import {GlyphRenderer} from "@bokehjs/models/renderers/glyph_renderer"
import {Range1d} from "@bokehjs/models/ranges/range1d"
import {FactorRange} from "@bokehjs/models/ranges/factor_range"

describe("PolarScatter", () => {
  it("keeps Cartesian ancestry and exposes only polar position properties", () => {
    const scatter = Scatter.create()
    const polar = PolarScatter.create()
    expect(scatter).to.be.instanceof(XYGlyph)
    expect(scatter).to.not.be.instanceof(RThetaGlyph)
    expect(polar).to.not.be.instanceof(XYGlyph)
    expect(polar).to.be.instanceof(RThetaGlyph)
    expect(polar).to.be.instanceof(PolarMarker)
    expect(polar.radius).to.be.equal({field: "radius"})
    expect(polar.theta).to.be.equal({field: "theta"})
    expect("x" in polar.properties).to.be.false
    expect("y" in polar.properties).to.be.false
    expect(ScatterView.prototype).to.be.instanceof(XYGlyphView)
    expect(ScatterView.prototype).to.be.instanceof(MarkerView)
    expect(PolarScatterView.prototype).to.not.be.instanceof(XYGlyphView)
    expect(PolarScatterView.prototype).to.be.instanceof(RThetaGlyphView)
    expect(PolarScatterView.prototype).to.be.instanceof(PolarMarkerView)
  })

  it("checks coordinate compatibility at the model boundary", () => {
    const polar = PolarMapping.create()
    const cartesian = CartesianMapping.create()
    expect(PolarScatter.create().coordinate_error(polar)).to.be.null
    expect(PolarScatter.create().coordinate_error(cartesian)).to.be.equal("PolarScatter requires PolarMapping")
    expect(Scatter.create().coordinate_error(polar)).to.be.equal("Scatter is not supported by PolarMapping")
  })

  it("inherits the polar mapping rule in custom marker subclasses", () => {
    class CustomPolarMarker extends PolarMarker {}
    const marker = CustomPolarMarker.create()
    expect(marker.coordinate_error(PolarMapping.create())).to.be.null
    expect(marker.coordinate_error(CartesianMapping.create())).to.be.equal("CustomPolarMarker requires PolarMapping")
  })

  it("maps categorical theta fields and selects the matching point", async () => {
    const source = ColumnDataSource.create({data: {distance: [5, 8], bearing: ["N", "E"]}})
    const glyph = PolarScatter.create({radius: {field: "distance"}, theta: {field: "bearing"}, size: 10})
    const renderer = GlyphRenderer.create({glyph, data_source: source})
    const plot = PolarPlot.create({
      radial_range: Range1d.create({start: 0, end: 10}),
      angular_range: FactorRange.create({factors: ["N", "E", "S", "W"]}),
      renderers: [renderer],
    })
    const {view} = await display(plot)
    const renderer_view = view.owner.get_one(renderer)
    const glyph_view = renderer_view.glyph
    expect_instanceof(glyph_view, PolarScatterView)
    expect(glyph_view).to.not.be.instanceof(XYGlyphView)
    const [sx, sy] = renderer_view.coordinates.compute(5, 0.5)
    expect(glyph_view.scenterxy(0)).to.be.similar([sx, sy])
    expect(glyph_view.hit_test({type: "point", sx, sy})?.indices).to.be.equal([0])
  })

  it("passes the native owner to custom marker callbacks and legends", async () => {
    const callback = sinon.spy((_owner: PolarScatter) => {})
    const glyph = PolarScatter.create({radius: 5, theta: 90, marker: "@custom", defs: {"@custom": callback}})
    const renderer = GlyphRenderer.create({glyph, data_source: ColumnDataSource.create({data: {index: [0]}})})
    const plot = PolarPlot.create({radial_range: Range1d.create({start: 0, end: 10}), renderers: [renderer]})
    const {view} = await display(plot)
    expect(callback.called).to.be.true
    expect(callback.firstCall.args[0]).to.be.identical(glyph)
    const glyph_view = view.owner.get_one(renderer).glyph
    expect_instanceof(glyph_view, PolarScatterView)
    callback.resetHistory()
    glyph_view.draw_legend_for_index(view.canvas_view.primary.ctx, {x0: 0, x1: 20, y0: 0, y1: 20}, 0)
    expect(callback.calledOnce).to.be.true
    expect(callback.firstCall.args[0]).to.be.identical(glyph)
  })

  it("compiles custom definitions initially and after replacement", async () => {
    const initial = CustomJS.create({code: "return new Path2D()"})
    const glyph = PolarScatter.create({radius: 5, theta: 90, marker: "@custom", defs: {"@custom": initial}})
    const renderer = GlyphRenderer.create({glyph, data_source: ColumnDataSource.create({data: {index: [0]}})})
    const plot = PolarPlot.create({radial_range: Range1d.create({start: 0, end: 10}), renderers: [renderer]})
    const {view} = await display(plot)
    expect(initial.execute_sync(glyph)).to.be.instanceof(Path2D)
    const replacement = CustomJS.create({code: "return new Path2D()"})
    glyph.defs = {"@custom": replacement}
    await view.ready
    expect(replacement.execute_sync(glyph)).to.be.instanceof(Path2D)
  })
})
