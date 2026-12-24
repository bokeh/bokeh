import {expect, expect_instanceof} from "#framework/assertions"
import {display} from "#framework/layouts"
import {PolarMultiLine, PolarMultiLineView} from "@bokehjs/models/glyphs/polar_multi_line"
import {MultiLine} from "@bokehjs/models/glyphs/multi_line"
import {PolarPlot} from "@bokehjs/models/plots/polar_plot"
import {PolarMapping} from "@bokehjs/models/coordinates/polar_mapping"
import {CartesianMapping} from "@bokehjs/models/coordinates/cartesian_mapping"
import {Range1d} from "@bokehjs/models/ranges/range1d"
import {FactorRange} from "@bokehjs/models/ranges/factor_range"
import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import {GlyphRenderer} from "@bokehjs/models/renderers/glyph_renderer"
import {resolve_anchor} from "@bokehjs/models/renderers/attachment_anchor"

describe("PolarMultiLine", () => {
  it("defines native polar coordinates", () => {
    const glyph = PolarMultiLine.create()
    expect(glyph.radius).to.be.equal({field: "radius"})
    expect(glyph.theta).to.be.equal({field: "theta"})
    for (const name of ["x", "y", "xs", "ys"]) {
      expect(name in glyph.properties).to.be.false
    }
  })

  it("checks its coordinate mapping contract", () => {
    const polar = PolarMapping.create()
    const cartesian = CartesianMapping.create()
    expect(PolarMultiLine.create().coordinate_error(polar)).to.be.null
    expect(PolarMultiLine.create().coordinate_error(cartesian)).to.be.equal("PolarMultiLine requires PolarMapping")
    expect(MultiLine.create().coordinate_error(cartesian)).to.be.null
    expect(MultiLine.create().coordinate_error(polar)).to.be.equal("MultiLine is not supported by PolarMapping")
  })

  it("maps categorical coordinates and resolves row anchors", async () => {
    const source = ColumnDataSource.create({data: {r: [[5, 8]], a: [["N", "E"]]}})
    const glyph = PolarMultiLine.create({radius: {field: "r"}, theta: {field: "a"}})
    const renderer = GlyphRenderer.create({glyph, data_source: source})
    const plot = PolarPlot.create({
      radial_range: Range1d.create({start: 0, end: 10}),
      angular_range: FactorRange.create({factors: ["N", "E", "S", "W"]}),
      renderers: [renderer],
    })
    const {view} = await display(plot)
    const rv = view.owner.get_one(renderer)
    const gv = rv.glyph
    expect_instanceof(gv, PolarMultiLineView)
    const [ax, ay] = rv.coordinates.compute(5, 0.5)
    const [bx, by] = rv.coordinates.compute(8, 1.5)
    expect([...gv.sxs.get(0)]).to.be.similar([ax, bx])
    expect([...gv.sys.get(0)]).to.be.similar([ay, by])
    const anchor = resolve_anchor(gv, 0, "middle")!
    expect([anchor.x, anchor.y]).to.be.similar([(ax + bx)/2, (ay + by)/2])
  })
})
