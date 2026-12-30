import {expect} from "#framework/assertions"

import {default_resolver} from "@bokehjs/base"
import {Serializer} from "@bokehjs/core/serialization"
import {Deserializer} from "@bokehjs/core/serialization/deserializer"
import {ColumnDataSource, ContourRenderer, Geometry, GlyphRenderer} from "@bokehjs/models"

describe("ContourRenderer", () => {
  it("accepts open-ended levels across serialization", () => {
    const fill_renderer = GlyphRenderer.create({
      glyph: Geometry.create({geometry: {field: "geometry"}, geometry_types: ["polygon"]}),
      data_source: ColumnDataSource.create({data: {geometry: []}}),
    })
    const line_renderer = GlyphRenderer.create({
      glyph: Geometry.create({geometry: {field: "geometry"}, geometry_types: ["line"]}),
      data_source: ColumnDataSource.create({data: {geometry: []}}),
    })
    const levels = [-Infinity, 0, Infinity]
    const contours = ContourRenderer.create({fill_renderer, line_renderer, levels})

    const json = JSON.stringify(new Serializer().encode(contours))
    expect(json.includes('"levels":[{"type":"number","value":"-inf"},0,{"type":"number","value":"+inf"}]')).to.be.true

    const restored = new Deserializer(default_resolver).decode(JSON.parse(json)) as ContourRenderer
    expect(restored.levels).to.be.equal(levels)
  })
})
