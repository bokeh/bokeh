import {expect} from "#framework/assertions"
import type {Geometry} from "@bokehjs/models/glyphs/geometry"
import type {GeometryView} from "@bokehjs/models/glyphs/geometry"
import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import {render_geometry} from "./_geometry"

describe("Geometry variant and hover regressions", () => {
  it("clears inherited handlers when a variant changes geometry", async () => {
    const source = ColumnDataSource.create({data: {geometry: [
      {type: "MultiPoint", coordinates: [[1, 1], [2, 2]]},
      {type: "LineString", coordinates: [[3, 3], [4, 4]]},
    ]}})
    const {view, renderer, glyph} = await render_geometry("canvas", source)
    const variant = renderer.nonselection_glyph as Geometry
    variant.geometry = {value: {type: "Point", coordinates: [8, 8]}}
    await view.ready
    const derived = view.owner.get_one(renderer).nonselection_glyph as GeometryView
    const expected = [glyph.renderer.xscale.compute(8), glyph.renderer.yscale.compute(8)]
    expect(derived.screen_coordinates(0)).to.be.similar([expected])
    expect(derived.screen_coordinates(1)).to.be.similar([expected])
    variant.geometry = {field: "geometry"}
    await view.ready
    expect(derived.screen_coordinates(0)).to.be.equal(glyph.screen_coordinates(0))
    expect(derived.screen_coordinates(1)).to.be.equal(glyph.screen_coordinates(1))
  })

  it("anchors diagonal line hover on the finite hit segment", async () => {
    const source = ColumnDataSource.create({data: {geometry: [{type: "LineString", coordinates: [[1, 1], [8, 8]]}]}})
    const {glyph, view} = await render_geometry("canvas", source)
    const {xscale, yscale} = glyph.renderer
    source.data = {geometry: [{type: "LineString", coordinates: [[xscale.invert(100), yscale.invert(200)], [xscale.invert(200), yscale.invert(100)]]}]}
    await view.ready
    const sx = 150
    const sy = 151
    expect(glyph.hit_test({type: "point", sx, sy})!.indices).to.be.equal([0])
    const [x, y] = glyph.scenterxy(0, sx, sy)
    expect([x, y]).to.be.similar([149.5, 150.5])
  })
})
