import * as sinon from "sinon"

import {expect} from "#framework/assertions"
import {display} from "#framework/layouts"
import {restorable} from "#framework/util"
import {PlotActions, xy} from "#framework/interactive"

import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import {GlyphRenderer, GlyphRendererView} from "@bokehjs/models/renderers/glyph_renderer"
import {Circle, Scatter} from "@bokehjs/models/glyphs"
import {build_view} from "@bokehjs/core/build_views"
import {Plot} from "@bokehjs/models/plots"
import {FactorRange, Range1d} from "@bokehjs/models/ranges"
import {CategoricalScale} from "@bokehjs/models/scales"

function mkrenderer(glyph: Scatter): GlyphRenderer {
  const data_source = new ColumnDataSource({
    data: {
      x: [10, 20, 30, 40],
      y: [1, 2, 3, 4],
      color: ["red", "green", "red", "green"],
      label: ["foo", "bar", "foo", "bar"],
    },
  })
  return new GlyphRenderer({glyph, data_source})
}

describe("GlyphRendererView", () => {
  // Basic case with no all glyphs going to their defaults
  async function make_grv() {
    const basic_circle = new Scatter({fill_color: "red"})
    const glyph_renderer = mkrenderer(basic_circle)
    const grv = await build_view(
      glyph_renderer,
      {parent: await build_view(new Plot())},
    )
    return grv
  }

  describe("get_reference_point", () => {
    it("should return 0 if no field, value is passed", async () => {
      const grv = await make_grv()
      const index = grv.get_reference_point(null)
      expect(index).to.be.equal(0)
    })

    it("should return 0 if field not in column data source", async () => {
      const grv = await make_grv()
      const index = grv.get_reference_point("milk", "bar")
      expect(index).to.be.equal(0)
    })

    it("should return correct index if field and value in column data source", async () => {
      const grv = await make_grv()
      const index = grv.get_reference_point("label", "bar")
      expect(index).to.be.equal(1)
    })

    it("should return 0 index if field in column data source but value not available", async () => {
      const grv = await make_grv()
      const index = grv.get_reference_point("label", "baz")
      expect(index).to.be.equal(0)
    })
  })

  it("should have default selection_glyph equal to main glyph", async () => {
    const {glyph, selection_glyph} = await make_grv()
    expect(selection_glyph.model.attributes).to.be.equal(glyph.model.attributes)
  })

  it("should have default nonselection_glyph with 0.2 alpha", async () => {
    const {nonselection_glyph} = await make_grv()
    expect((nonselection_glyph.model as Scatter).fill_alpha).to.be.equal({value: 0.2})
  })

  it("should have undefined hover_glyph if renderer hover_glyph is null", async () => {
    const grv = await make_grv()
    expect(grv.model.hover_glyph).to.be.null
    expect(grv.hover_glyph).to.be.undefined
  })

  it("should have default muted_glyph with 0.2 alpha", async () => {
    const {muted_glyph} = await make_grv()
    expect((muted_glyph.model as Scatter).fill_alpha).to.be.equal({value: 0.2})
  })

  it("should have default decimated_glyph with 0.3 line alpha and color grey", async () => {
    const {decimated_glyph} = await make_grv()
    expect((decimated_glyph.model as Scatter).line_alpha).to.be.equal({value: 0.3})
    expect((decimated_glyph.model as Scatter).line_color).to.be.equal({value: "grey"})
  })

  it("should call set_data() once when working with FactorRange", async () => {
    const x_range = new FactorRange({factors: ["a", "b", "c"]})
    const y_range = new FactorRange({factors: ["u", "v", "w"]})

    const x_scale = new CategoricalScale()
    const y_scale = new CategoricalScale()

    const data_source = new ColumnDataSource({
      data: {
        x: ["a", "b", "c"],
        y: ["u", "v", "w"],
      },
    })
    const gr = new GlyphRenderer({glyph: new Circle({radius: 0.5}), data_source})

    const bare = {toolbar_location: null, title: null, min_border: 0}
    const p = new Plot({width: 300, height: 300, x_range, y_range, x_scale, y_scale, renderers: [gr], ...bare})

    using spy = restorable(sinon.spy(GlyphRendererView.prototype, "set_data"))
    const {view} = await display(p)

    const actions = new PlotActions(view, {units: "screen"})
    await actions.pan(xy(100, 100), xy(200, 200))

    expect(spy.callCount).to.be.equal(1) // only initial set_data()
  })

  it("should not request repaints when a hidden renderer with hover_glyph receives shared source inspections", async () => {
    const data_source = new ColumnDataSource({data: {x: [0, 1], y: [0, 1]}})
    const visible_renderer = new GlyphRenderer({
      glyph: new Scatter({size: 20, fill_color: "blue"}),
      data_source,
      visible: true,
    })
    const hidden_hover_renderer = new GlyphRenderer({
      glyph: new Scatter({size: 20, fill_color: "red"}),
      hover_glyph: new Scatter({size: 20, fill_color: "yellow", fill_alpha: 0.6}),
      data_source,
      visible: false,
    })

    const plot = new Plot({
      width: 200,
      height: 200,
      renderers: [visible_renderer, hidden_hover_renderer],
      x_range: new Range1d({start: -1, end: 2}),
      y_range: new Range1d({start: -1, end: 2}),
    })
    const {view} = await display(plot)

    let repaints = 0
    view.repainted.connect(() => {
      repaints += 1
    })

    const sm = visible_renderer.get_selection_manager()
    const visible_view = view.owner.get_one(visible_renderer)
    const sx = visible_view.coordinates.x_scale.compute(0)
    const sy = visible_view.coordinates.y_scale.compute(0)

    const did_hit = sm.inspect(visible_view, {type: "point", sx, sy})
    expect(did_hit).to.be.true
    await view.ready
    expect(repaints).to.be.equal(0)

    hidden_hover_renderer.visible = true
    await view.ready
    expect(repaints).to.be.equal(1)

    sm.inspect(visible_view, {type: "point", sx: -100, sy: -100})
    await view.ready
    expect(repaints).to.be.equal(2)
  })
})
