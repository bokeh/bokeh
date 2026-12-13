import {isField} from "@bokehjs/core/vectorization"
import {keys, to_object} from "@bokehjs/core/util/object"
import {Document} from "@bokehjs/document/document"
import {expect} from "#framework/assertions"
import {spy} from "sinon"
import type {Feature, GeometryCollection, Polygon} from "geojson"
import {display, fig} from "#framework/layouts"
import type {Geometry, GeometryView} from "@bokehjs/models/glyphs/geometry"
import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import type {GeometryInput} from "@bokehjs/models/sources/geometry_data_source"
import {GeometryDataSource} from "@bokehjs/models/sources/geometry_data_source"

describe("Geometry plotting API", () => {
  it("accepts a single GeoJSON Feature with properties", () => {
    const geometry: Polygon = {type: "Polygon", coordinates: [[[0, 0], [1, 0], [0, 1]]]}
    const feature: Feature = {type: "Feature", geometry, properties: {name: "one"}}
    const renderer = fig([300, 300]).geometry(feature)
    expect(renderer.data_source.get_field("geometry")).to.be.equal([geometry])
    expect(renderer.data_source.get_field("name")).to.be.equal(["one"])
  })

  it("keeps literal collection members individually selectable across GeoJSON input forms", () => {
    const collection: GeometryCollection = {
      type: "GeometryCollection",
      geometries: [
        {type: "Point", coordinates: [1, 1]}, {type: "LineString", coordinates: [[1, 1], [2, 2]]},
      ],
    }
    const feature: Feature = {type: "Feature", geometry: collection, properties: {name: "station"}}
    const inputs: Exclude<GeometryInput, string>[] = [
      collection, [collection], feature,
      {type: "FeatureCollection", features: [feature]}, [{geometry: collection, name: "station"}],
    ]
    for (const input of inputs) {
      const renderer = fig([300, 300]).geometry({geometry: input, fill_color: ["red", "blue"]})
      expect(renderer.data_source.get_field("geometry")).to.be.equal(collection.geometries)
      expect(renderer.data_source.get_field("fill_color")).to.be.equal(["red", "blue"])
      expect(renderer.data_source.length).to.be.equal(2)
    }
    expect(GeometryDataSource.create(collection).length).to.be.equal(2)
  })

  it("reserves JSON text for GeometryDataSource", () => {
    const shape: Polygon = {type: "Polygon", coordinates: [[[0, 0], [1, 0], [0, 1]]]}
    const text = JSON.stringify(shape)
    const plot = fig([300, 300])
    expect(() => Reflect.apply(plot.geometry, plot, [text])).to.throw(Error, "pass JSON geometry text to GeometryDataSource")
    expect(GeometryDataSource.create(text).geometries).to.be.equal([shape])
  })

  it("keeps collection rows consistent after stream and replace", () => {
    const collection: GeometryCollection = {
      type: "GeometryCollection",
      geometries: [
        {type: "Point", coordinates: [1, 2]}, {type: "Point", coordinates: [3, 4]},
      ],
    }
    const source = fig([300, 300]).geometry([collection]).data_source
    expect(source.length).to.be.equal(2)
    source.stream([collection])
    expect(source.length).to.be.equal(4)
    source.replace([collection])
    expect(source.length).to.be.equal(2)
    expect(source.get_field("geometry")).to.be.equal(collection.geometries)
  })

  it("preserves attributes supplied with a geometry record", () => {
    const shape: Polygon = {type: "Polygon", coordinates: [[[0, 0], [1, 0], [0, 1]]]}
    const plot = fig([300, 300])
    const renderer = plot.geometry({geometry: {geometry: shape, label: "one"}})
    expect(renderer.data_source.get_field("label")).to.be.equal(["one"])
    expect(renderer.data_source.get_field("geometry")).to.be.equal([shape])
  })

  it("keeps feature attributes distinct from literal visual columns", () => {
    const feature: Feature = {
      type: "Feature",
      geometry: {type: "Point", coordinates: [1, 2]},
      properties: {size: 5, size__1: 7, hover_fill_color: "habitat", hover_fill_color__1: "protected"},
    }
    const renderer = fig([300, 300]).geometry(feature, {size: [10], hover_fill_color: ["red"]})
    expect(renderer.data_source.get_field("size")).to.be.equal([5])
    expect(renderer.data_source.get_field("hover_fill_color")).to.be.equal(["habitat"])
    expect(renderer.glyph.size).to.be.equal({field: "size__2"})
    expect(renderer.data_source.get_field("size__2")).to.be.equal([10])
    const hover_color = (renderer.hover_glyph as Geometry).fill_color
    if (!isField(hover_color)) {
      throw new Error("expected a field for the literal hover colors")
    }
    expect(renderer.data_source.get_field(hover_color.field)).to.be.equal(["red"])
  })

  for (const override of [false, true]) {
    it(`shares inherited color fields across states with selection override=${override}`, () => {
      const feature: Feature = {
        type: "Feature", geometry: {type: "Point", coordinates: [1, 2]}, properties: {fill_color: "orange"},
      }
      const selection = override ? {selection_fill_color: ["green"]} : {}
      const renderer = fig([300, 300]).geometry(feature, {fill_color: ["red"], ...selection})
      const source = renderer.data_source
      expect(keys(source.data).length).to.be.equal(override ? 3 : 2)
      expect(source.get_field("fill_color__1")).to.be.equal(["red"])
      source.data = {...to_object(source.data), fill_color__1: ["blue"]}

      const doc = new Document()
      doc.add_root(renderer)
      const restored = Document.from_json(doc.to_json()).roots()[0] as typeof renderer
      for (const r of [renderer, restored]) {
        expect(r.data_source.get_field("fill_color")).to.be.equal(["orange"])
        for (const glyph of [r.glyph, r.selection_glyph, r.nonselection_glyph, r.hover_glyph, r.muted_glyph]) {
          const color = (glyph as Geometry).fill_color
          if (!isField(color)) {
            throw new Error("expected a field for the literal colors")
          }
          const selected = override && glyph == r.selection_glyph
          expect(r.data_source.get_field(color.field)).to.be.equal([selected ? "green" : "blue"])
        }
      }
    })
  }

  it("validates ordinary glyph API arguments", () => {
    const plot = fig([300, 300])
    const empty = plot.geometry()
    expect(empty.glyph.geometry).to.be.equal({field: "geometry"})
    expect(empty.data_source.get_field("geometry")).to.be.equal([])
    expect(() => Reflect.apply(plot.geometry, plot, [1])).to.throw(Error, "expected a geometry value or spec")
    expect(() => Reflect.apply(plot.geometry, plot, [{field: "shape"}, {}, {}])).to.throw(Error, "wrong number of arguments")
    const source = ColumnDataSource.create()
    const renderer = plot.geometry({field: "shape"}, {source})
    expect(renderer.glyph.geometry).to.be.equal({field: "shape"})
    expect(renderer.data_source).to.be.identical(source)
    expect(source.get_field("shape")).to.be.null
    const shape: Polygon = {type: "Polygon", coordinates: [[[0, 0], [1, 0], [0, 1]]]}
    expect(() => plot.geometry(shape, {source})).to.throw(Error, "provide either literal geometry or a source")
  })

})

describe("Geometry scalar geometry specifications", () => {
  it("stores literal geometry and visual columns in a GeometryDataSource", async () => {
    const plot = fig([300, 300], {x_range: [-1, 5], y_range: [-1, 5]})
    const shape: Polygon = {type: "Polygon", coordinates: [[[0, 0], [4, 0], [0, 4]]]}
    const renderer = plot.geometry([shape], {fill_color: ["red"], hover_fill_color: ["blue"]})
    expect(renderer.data_source instanceof GeometryDataSource).to.be.true
    expect(renderer.data_source.get_field("geometry")).to.be.equal([shape])
    expect(renderer.data_source.get_field("fill_color")).to.be.equal(["red"])
    const hover_color = (renderer.hover_glyph as Geometry).fill_color
    if (!isField(hover_color)) {
      throw new Error("expected a field for the literal hover colors")
    }
    expect(renderer.data_source.get_field(hover_color.field)).to.be.equal(["blue"])
    const {view} = await display(plot)
    const glyph = view.owner.get_one(renderer).glyph as GeometryView
    expect(glyph.screen_coordinates(0)[0].length).to.be.equal(6)
  })

  for (const source_type of [ColumnDataSource, GeometryDataSource]) {
    it(`does not modify a supplied ${source_type.name}`, () => {
      const shape: Polygon = {type: "Polygon", coordinates: [[[0, 0], [4, 0], [0, 4]]]}
      const source = source_type == ColumnDataSource
        ? ColumnDataSource.create({data: {geometry: [shape], color: ["red"]}})
        : GeometryDataSource.create({geometries: [shape], data: {color: ["red"]}})
      const data = source.data
      const changed = spy()
      source.properties.data.change.connect(changed)
      const plot = fig([300, 300])
      plot.geometry({source, fill_color: {field: "color"}, hover_fill_color: {field: "color"}})
      for (const name of ["fill_color", "selection_fill_color", "nonselection_fill_color", "hover_fill_color", "muted_fill_color"]) {
        expect(() => plot.geometry({source, [name]: ["blue"]})).to.throw(Error, "use fields or scalar values")
      }
      expect(source.data).to.be.identical(data)
      expect(changed.callCount).to.be.equal(0)
    })
  }

  it("does not add literal visual columns to a supplied plain source", () => {
    const shape: Polygon = {type: "Polygon", coordinates: [[[0, 0], [1, 0], [0, 1]]]}
    const source = {geometry: [shape]}
    expect(() => fig([300, 300]).geometry({source, fill_color: ["red"]}))
      .to.throw(Error, "use fields or scalar values")
    expect(source).to.be.equal({geometry: [shape]})
  })

  it("retains literal-column behavior for other glyphs with a supplied CDS", () => {
    const source = ColumnDataSource.create({data: {}})
    fig([300, 300]).scatter({source, x: [0], y: [1]})
    expect(source.data).to.be.equal({x: [0], y: [1]})
  })

  it("rejects misaligned literal visual columns", () => {
    const plot = fig([300, 300])
    const shape: Polygon = {type: "Polygon", coordinates: [[[0, 0], [4, 0], [0, 4]]]}
    expect(() => plot.geometry([shape], {fill_color: ["red", "blue"]}))
      .to.throw(Error, "geometry attributes must have the same length as geometries")
  })

  it("renders a uniform geometry value without an explicit source", async () => {
    const plot = fig([300, 300], {x_range: [-1, 5], y_range: [-1, 5]})
    const renderer = plot.geometry({type: "Polygon", coordinates: [[[0, 0], [4, 0], [0, 4]]]})
    const {view} = await display(plot)
    expect((view.owner.get_one(renderer).glyph as GeometryView).screen_coordinates(0).length).to.be.equal(1)
  })
})
