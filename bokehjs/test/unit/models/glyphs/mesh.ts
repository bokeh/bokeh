import {render} from "preact"
import {expect} from "#framework/assertions"
import {display, fig} from "#framework/layouts"
import {Document} from "@bokehjs/document"
import {MeshDataSource} from "@bokehjs/models/sources/mesh_data_source"
import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import {IndexedSubset} from "@bokehjs/models/sources/indexed_subset"
import {IndexFilter} from "@bokehjs/models/filters/index_filter"
import {Geometry} from "@bokehjs/models/glyphs/geometry"
import type {GeometryView} from "@bokehjs/models/glyphs/geometry"
import {HoverTool} from "@bokehjs/models/tools/inspectors/hover_tool"
import type {TooltipVars} from "@bokehjs/models/tools/inspectors/hover_tool"
import {IndexedLookup} from "@bokehjs/models/expressions/indexed_lookup"

function mesh(by_id = true) {
  return MeshDataSource.create({
    vertices: {id: [10, 20, 30, 40], x: [0, 2, 2, 0], y: [0, 0, 2, 2]},
    cells: {vertices: by_id ? [[10, 20, 30], [10, 30, 40]] : [[0, 1, 2], [0, 2, 3]], value: [1, 2], color: ["red", "blue"]},
    vertex_id_field: by_id ? "id" : null,
  })
}

function rename_vertex(doc: Document, source: MeshDataSource) {
  const copy = Document.from_json(doc.to_json())
  const other = copy.get_model_by_id(source.id) as MeshDataSource
  const events: Parameters<Document["create_json_patch"]>[0] = []
  copy.on_change((event) => events.push(event))
  const vertices = other.vertices as ColumnDataSource
  const cells = other.cells as ColumnDataSource
  vertices.patch({id: [[0, 100]], x: [[0, -0.5]]})
  cells.patch({vertices: [[0, [100, 20, 30]], [1, [100, 30, 40]]]})
  return {copy, events}
}

describe("Mesh rendering", () => {
  it("resolves connectivity only for its vertex target", () => {
    const source = mesh()
    const other = ColumnDataSource.create({data: {x: Array.from({length: 41}, (_, i) => i)}})
    expect(source.get_index_field("vertices", source.vertices)).to.be.equal([[0, 1, 2], [0, 2, 3]])
    expect(source.get_index_field("vertices", other)).to.be.equal([[10, 20, 30], [10, 30, 40]])
    const lookup = IndexedLookup.create({source: other, field: "x", indices: "vertices"})
    expect(lookup.v_compute(source)).to.be.equal([[10, 20, 30], [10, 30, 40]])
  })

  for (const output_backend of ["canvas", "webgl", "svg"] as const) {
    it(`rebuilds an initially empty mesh with different connectivity on ${output_backend}`, async () => {
      const vertices = ColumnDataSource.create({data: {x: [], y: []}})
      const cells = ColumnDataSource.create({data: {vertices: []}})
      const source = MeshDataSource.create({vertices, cells})
      const plot = fig([320, 320], {output_backend, x_range: [-1, 4], y_range: [-1, 4]})
      const renderer = plot.geometry({source})
      const {view} = await display(plot)
      const glyph = view.owner.get_one(renderer).glyph as GeometryView
      expect(glyph.data_size).to.be.equal(0)

      vertices.data = {x: [0, 1, 2, 0, 1, 2], y: [0, 0, 0, 1, 1, 1]}
      cells.data = {vertices: [[0, 1, 4, 3], [1, 2, 5, 4]]}
      await view.ready
      expect(glyph.data_size).to.be.equal(2)
      expect(glyph.screen_coordinates(1)[0][2]).to.be.similar(glyph.renderer.xscale.compute(2), 1e-4)

      // Drop old references before the new section shrinks the vertex table.
      cells.data = {vertices: []}
      vertices.data = {x: [0, 3, 3, 0], y: [0, 0, 1, 1]}
      cells.data = {vertices: [[0, 1, 2, 3]]}
      await view.ready
      expect(glyph.data_size).to.be.equal(1)
      expect(glyph.screen_coordinates(0)[0][2]).to.be.similar(glyph.renderer.xscale.compute(3), 1e-4)
      expect(source.edge_intersections(-1, 0.5, 4, 0.5).map(({x}) => x)).to.be.similar([0, 3])
    })

    it(`renders filtered cells, styling, linked selection and hover on ${output_backend}`, async () => {
      const source = mesh()
      const plot = fig([320, 320], {output_backend, x_range: [-1, 4], y_range: [-1, 4]})
      const renderer = plot.geometry({
        source, fill_color: {field: "color"}, hover_color: "orange",
        view: IndexedSubset.create({filter: IndexFilter.create({indices: [1]})}),
      })
      const linked = plot.geometry({source, fill_alpha: 0.1})
      expect(renderer.glyph).to.be.instanceof(Geometry)
      expect(renderer.glyph.geometry).to.be.equal({field: "geometry"})
      plot.scatter({source: source.vertices, x: {field: "x"}, y: {field: "y"}})
      const hover = HoverTool.create({renderers: [renderer], tooltips: [["value", "@value"], ["nodes", "@vertices"]]})
      plot.add_tools(hover)
      const {view} = await display(plot)
      const rv = view.owner.get_one(renderer)
      const glyph = rv.glyph as GeometryView
      expect(glyph.has_webgl()).to.be.equal(output_backend == "webgl")
      expect(glyph.data_size).to.be.equal(1)
      const point = {type: "point", sx: rv.xscale.compute(0.3), sy: rv.yscale.compute(1)} as const
      source.selection_manager.select([rv], point, true)
      await view.ready
      expect(source.selected.indices).to.be.equal([1])
      expect(linked.data_source.selected.indices).to.be.equal([1])
      expect(source.cells.selected.indices).to.be.equal([1])
      source.selection_manager.inspect(rv, point)
      expect(source.inspected.indices).to.be.equal([1])
      const content = view.owner.get_one(hover)._render_tooltips(source, {index: 1} as TooltipVars)
      const element = document.createElement("div")
      if (content instanceof Element) {
        element.append(content)
      } else {
        render(content, element)
      }
      expect(element.textContent).to.be.equal("value: 2nodes: 10,30,40")
      const cells = source.cells as ColumnDataSource
      cells.patch({color: [[1, "green"]], value: [[1, 9]]})
      const vertices = source.vertices as ColumnDataSource
      vertices.patch({x: [[3, -0.5]]})
      await view.ready
      expect(glyph.screen_coordinates(0)[0][4]).to.be.similar(rv.xscale.compute(-0.5), 1e-4)
      vertices.get<number>("x")[3] = -0.75
      vertices.change.emit() // Vertex edit tools publish their in-place moves this way.
      await view.ready
      expect(glyph.screen_coordinates(0)[0][4]).to.be.similar(rv.xscale.compute(-0.75), 1e-4)
      cells.stream({vertices: [[10, 20, 40]], value: [3], color: ["purple"]})
      renderer.view.filter = IndexFilter.create({indices: [2]})
      await view.ready
      expect(glyph.data_size).to.be.equal(1)
      cells.data = {vertices: [], value: [], color: []}
      await view.ready
      expect(glyph.data_size).to.be.equal(0)
      expect(source.selected.indices).to.be.equal([])
    })

    it(`reports invalid split ID patches and recovers after references align on ${output_backend}`, async () => {
      const source = mesh()
      const plot = fig([320, 320], {output_backend, x_range: [-1, 4], y_range: [-1, 4]})
      const renderer = plot.geometry({source})
      const {view} = await display(plot)
      const doc = plot.document!
      const {copy, events} = rename_vertex(doc, source)
      doc.apply_json_patch(copy.create_json_patch([events[0]]))
      const error = await view.ready.then(() => null, (error: unknown) => error)
      expect(error).to.be.instanceof(Error)
      doc.apply_json_patch(copy.create_json_patch([events[1]]))
      await view.ready
      const glyph = view.owner.get_one(renderer).glyph as GeometryView
      expect(glyph.screen_coordinates(0)[0][0]).to.be.similar(glyph.renderer.xscale.compute(-0.5), 1e-4)
    })

    for (const by_id of [false, true]) {
      it(`omits unresolved ${by_id ? "ID" : "positional"} cells without changing row identity on ${output_backend}`, async () => {
        const source = mesh(by_id)
        source.invalid_references = "omit"
        const plot = fig([320, 320], {output_backend, x_range: [-1, 4], y_range: [-1, 4]})
        const renderer = plot.geometry({source, fill_color: {field: "color"}})
        const {view} = await display(plot)
        const cells = source.cells as ColumnDataSource
        const vertices = source.vertices as ColumnDataSource
        const missing = by_id ? 999 : 4
        source.selected.indices = [0]
        cells.patch({vertices: [[0, by_id ? [10, 20, missing] : [0, 1, missing]]]})
        await view.ready
        const glyph = view.owner.get_one(renderer).glyph as GeometryView
        expect(glyph.data_size).to.be.equal(2)
        expect(glyph.screen_coordinates(0)).to.be.equal([])
        expect(glyph.screen_coordinates(1).length).to.be.equal(1)
        expect(source.selected.indices).to.be.equal([0])
        expect(source.get_record(0).color).to.be.equal("red")
        expect(source.get_index_field("vertices", source.vertices)?.[0]).to.be.equal([])
        source.invalid_references = "error"
        expect(await view.ready.then(() => null, (error: unknown) => error)).to.be.instanceof(Error)
        source.invalid_references = "omit"
        await view.ready
        expect(glyph.screen_coordinates(0)).to.be.equal([])
        vertices.stream({id: [missing], x: [3], y: [3]})
        await view.ready
        expect(glyph.screen_coordinates(0).length).to.be.equal(1)
        expect(cells.get("vertices")[0]).to.be.equal(by_id ? [10, 20, missing] : [0, 1, missing])
      })
    }

    it(`renders coordinated ID changes at the document patch boundary on ${output_backend}`, async () => {
      const source = mesh()
      const plot = fig([320, 320], {output_backend, x_range: [-1, 4], y_range: [-1, 4]})
      const renderer = plot.geometry({source})
      const {view} = await display(plot)
      const doc = plot.document!
      const {copy, events} = rename_vertex(doc, source)
      doc.apply_json_patch(copy.create_json_patch(events))
      await view.ready
      const glyph = view.owner.get_one(renderer).glyph as GeometryView
      expect(glyph.screen_coordinates(0)[0][0]).to.be.similar(glyph.renderer.xscale.compute(-0.5), 1e-4)
      expect(source.cells.get("vertices")).to.be.equal([[100, 20, 30], [100, 30, 40]])
      const serialized = JSON.stringify(doc.to_json())
      expect(serialized.includes('"type":"Polygon"')).to.be.false
      expect(source.cells.fields()).to.be.equal(["vertices", "value", "color"])
    })
  }
})
