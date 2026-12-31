import {Figure, figure} from "@bokehjs/api/figure"
import {polar_figure} from "@bokehjs/api/polar_figure"
import {display} from "#framework/layouts"
import {wgs84_mercator} from "@bokehjs/core/util/projections"
import {expect, expect_instanceof} from "#framework/assertions"
import {RThetaGlyph, RThetaGlyphView} from "@bokehjs/models/glyphs/rtheta_glyph"
import {XYGlyph, XYGlyphView} from "@bokehjs/models/glyphs/xy_glyph"
import {TeXGlyph} from "@bokehjs/models/glyphs/tex_glyph"
import {MathMLGlyph} from "@bokehjs/models/glyphs/mathml_glyph"
import {Circle} from "@bokehjs/models/glyphs/circle"
import {Scatter} from "@bokehjs/models/glyphs/scatter"
import {PolarScatter} from "@bokehjs/models/glyphs/polar_scatter"
import {Block} from "@bokehjs/models/glyphs/block"
import {Line} from "@bokehjs/models/glyphs/line"
import {Patch} from "@bokehjs/models/glyphs/patch"
import {Text} from "@bokehjs/models/glyphs/text"
import {MultiLine} from "@bokehjs/models/glyphs/multi_line"
import {PolarLine} from "@bokehjs/models/glyphs/polar_line"
import {PolarPatch} from "@bokehjs/models/glyphs/polar_patch"
import {PolarText} from "@bokehjs/models/glyphs/polar_text"
import {PolarMultiLine} from "@bokehjs/models/glyphs/polar_multi_line"

describe("XYGlyph", () => {
  it("preserves Cartesian model ancestry", () => {
    expect(Circle.create()).to.be.instanceof(XYGlyph)
    expect(Scatter.create()).to.be.instanceof(XYGlyph)
    expect(Line.create()).to.be.instanceof(XYGlyph)
    expect(Patch.create()).to.be.instanceof(XYGlyph)
    expect(Text.create()).to.be.instanceof(XYGlyph)
    expect(TeXGlyph.create()).to.be.instanceof(XYGlyph)
    expect(MathMLGlyph.create()).to.be.instanceof(XYGlyph)
  })

  it("keeps other coordinate models outside Cartesian ancestry", () => {
    expect(PolarScatter.create()).to.not.be.instanceof(XYGlyph)
    expect(MultiLine.create()).to.not.be.instanceof(XYGlyph)
    expect(PolarLine.create()).to.not.be.instanceof(XYGlyph)
    expect(PolarPatch.create()).to.not.be.instanceof(XYGlyph)
    expect(PolarText.create()).to.not.be.instanceof(XYGlyph)
    expect(PolarMultiLine.create()).to.not.be.instanceof(XYGlyph)
    expect(Block.create()).to.not.be.instanceof(XYGlyph)
  })

  it("keeps scalar polar glyphs on the RThetaGlyph branch", () => {
    for (const glyph of [PolarScatter.create(), PolarLine.create(), PolarPatch.create(), PolarText.create()]) {
      expect(glyph).to.be.instanceof(RThetaGlyph)
      expect("x" in glyph.properties || "y" in glyph.properties).to.be.false
    }
  })

  it("preserves Cartesian view ancestry", async () => {
    const p = figure({tools: []})
    const renderers = [
      p.line([1, 2], [1, 2]), p.patch([1, 2, 3], [1, 3, 1]),
      p.text([1], [1], ["A"]), p.scatter([1], [1]),
    ]
    const {view} = await display(p)
    for (const renderer of renderers) {
      expect(view.owner.get_one(renderer).glyph).to.be.instanceof(XYGlyphView)
    }
  })

  it("keeps native polar views outside Cartesian ancestry", async () => {
    const p = polar_figure({radial_range: [0, 10], tools: []})
    const renderers = [
      p.line([1, 2], [0, 90]), p.patch([1, 2, 3], [0, 90, 180]),
      p.text([1], [90], ["A"]), p.scatter([1], [90]),
    ]
    const {view} = await display(p)
    for (const renderer of renderers) {
      const glyph = view.owner.get_one(renderer).glyph
      expect(glyph).to.not.be.instanceof(XYGlyphView)
      expect(glyph).to.be.instanceof(RThetaGlyphView)
    }
  })

  it("retains Cartesian map projection for shared families", async () => {
    class ProjectedFigure extends Figure {
      override use_map = true
    }
    const p = ProjectedFigure.create({tools: [], x_range: [-2e7, 2e7], y_range: [-2e7, 2e7]})
    const renderers = [
      p.line([10, 20], [45, 45]), p.patch([10, 20, 30], [45, 50, 45]),
      p.text([10], [45], ["A"]), p.scatter([10], [45]),
    ]
    const {view} = await display(p)
    const expected = wgs84_mercator.compute(10, 45)
    for (const renderer of renderers) {
      const glyph = view.owner.get_one(renderer).glyph
      expect_instanceof(glyph, XYGlyphView)
      expect([glyph.x[0], glyph.y[0]]).to.be.similar(expected)
    }
  })
})
