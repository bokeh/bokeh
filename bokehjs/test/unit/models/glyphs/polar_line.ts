import {expect, expect_instanceof} from "#framework/assertions"
import {display} from "#framework/layouts"
import {PolarLine, PolarLineView} from "@bokehjs/models/glyphs/polar_line"
import {Line, is_line_view} from "@bokehjs/models/glyphs/line"
import {PolarPlot} from "@bokehjs/models/plots/polar_plot"
import {PolarMapping} from "@bokehjs/models/coordinates/polar_mapping"
import {CartesianMapping} from "@bokehjs/models/coordinates/cartesian_mapping"
import {Range1d} from "@bokehjs/models/ranges/range1d"
import {FactorRange} from "@bokehjs/models/ranges/factor_range"
import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import {GlyphRenderer} from "@bokehjs/models/renderers/glyph_renderer"
import {resolve_anchor} from "@bokehjs/models/renderers/attachment_anchor"

describe("PolarLine", () => {
  it("defines native polar coordinates", () => {
    const glyph = PolarLine.create()
    expect(glyph.radius).to.be.equal({field: "radius"})
    expect(glyph.theta).to.be.equal({field: "theta"})
    for (const name of ["x", "y", "xs", "ys"]) {
      expect(name in glyph.properties).to.be.false
    }
  })

  it("checks its coordinate mapping contract", () => {
    const polar = PolarMapping.create()
    const cartesian = CartesianMapping.create()
    expect(PolarLine.create().coordinate_error(polar)).to.be.null
    expect(PolarLine.create().coordinate_error(cartesian)).to.be.equal("PolarLine requires PolarMapping")
    expect(Line.create().coordinate_error(cartesian)).to.be.null
    expect(Line.create().coordinate_error(polar)).to.be.equal("Line is not supported by PolarMapping")
  })

  it("maps categorical coordinates and resolves row anchors", async () => {
    const source = ColumnDataSource.create({data: {r: [5, 8], a: ["N", "E"]}})
    const glyph = PolarLine.create({radius: {field: "r"}, theta: {field: "a"}})
    const renderer = GlyphRenderer.create({glyph, data_source: source})
    const plot = PolarPlot.create({
      radial_range: Range1d.create({start: 0, end: 10}),
      angular_range: FactorRange.create({factors: ["N", "E", "S", "W"]}),
      renderers: [renderer],
    })
    const {view} = await display(plot)
    const rv = view.owner.get_one(renderer)
    const gv = rv.glyph
    expect_instanceof(gv, PolarLineView)
    expect(is_line_view(gv)).to.be.true
    const [ax, ay] = rv.coordinates.compute(5, 0.5)
    const [bx, by] = rv.coordinates.compute(8, 1.5)
    expect([...gv.sx]).to.be.similar([ax, bx])
    expect([...gv.sy]).to.be.similar([ay, by])
    const anchor = resolve_anchor(gv, 0, "start")!
    expect([anchor.x, anchor.y]).to.be.similar([ax, ay])
  })
})
