import {spy} from "sinon"
import {expect} from "#framework/assertions"
import {Document} from "@bokehjs/document"

import {IndexedLookup} from "@bokehjs/models/expressions/indexed_lookup"
import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import {GeometryDataSource} from "@bokehjs/models/sources/geometry_data_source"
import {MeshDataSource} from "@bokehjs/models/sources/mesh_data_source"
import {WebDataSource} from "@bokehjs/models/sources/web_data_source"

describe("MeshDataSource updates", () => {
  describe("web sources", () => {
    class DeferredSource extends WebDataSource {
      override setup(): void {}
    }

    it("uses only the coordinates supplied as data arrives", async () => {
      const vertices = DeferredSource.create({data_url: "/nodes"})
      const mesh = MeshDataSource.create({vertices, cells: [[0]], invalid_references: "omit"})
      expect(mesh.get("xs")).to.be.equal([[]])

      await vertices.load_data({x: [1], y: [2]}, "replace")
      expect(mesh.get("geometry")).to.be.equal([{type: "Polygon", coordinates: [[[1, 2]]]}])
      expect(mesh.fields().includes("zs")).to.be.false

      await vertices.load_data({x: [1], y: [2], z: [3]}, "replace")
      expect(mesh.get("zs")).to.be.equal([[3]])
    })

    for (const [field, data] of [["x", {y: []}], ["y", {x: [1]}]] as const) {
      it(`reports a missing ${field} column once data arrives`, async () => {
        const vertices = DeferredSource.create({data_url: "/nodes"})
        const mesh = MeshDataSource.create({vertices, cells: [[0]], invalid_references: "omit"})
        await vertices.load_data(data, "replace")
        expect(() => mesh.get("geometry")).to.throw(Error, `unknown mesh coordinate field '${field}'`)
        expect(() => mesh.edge_intersections(0, 0, 1, 1)).to.throw(Error, `unknown mesh coordinate field '${field}'`)
      })
    }

    it("distinguishes a missing ID column from unresolved references", async () => {
      const vertices = DeferredSource.create({data_url: "/nodes", data: {x: [], y: [], id: []}})
      const mesh = MeshDataSource.create({vertices, cells: [[10]], vertex_id_field: "id", invalid_references: "omit"})
      expect(mesh.vertex_indices()).to.be.equal([[]])
      await vertices.load_data({x: [1], y: [2], ID: [10]}, "replace")
      expect(() => mesh.vertex_indices()).to.throw(Error, "unknown vertex ID field 'id'")
    })

    it("reports a missing connectivity column once cells arrive", async () => {
      const cells = DeferredSource.create({data_url: "/cells", data: {vertices: []}})
      const mesh = MeshDataSource.create({vertices: [[0, 1]], cells})
      await cells.load_data({nodes: [[0]]}, "replace")
      expect(() => mesh.vertex_indices()).to.throw(Error, "unknown connectivity field 'vertices'")
    })
  })

  describe("field changes", () => {
    it("regathers coordinates edited inside a vertex data callback", () => {
      const vertices = ColumnDataSource.create({data: {x: [0], y: [1]}})
      const mesh = MeshDataSource.create({vertices, cells: [[0]]})
      vertices.properties.data.change.connect(() => {
        expect(mesh.get("xs")).to.be.equal([[2]])
        vertices.get("x")[0] = 99
        vertices.change.emit()
      })
      vertices.data = {x: [2], y: [1]}
      expect(mesh.get("xs")).to.be.equal([[99]])
    })

    for (const [field, point] of [
      ["x_field", [4, 2, 3]], ["y_field", [1, 4, 3]], ["z_field", [1, 2, 4]],
    ] as const) {
      it(`regathers cached coordinates when ${field} changes`, () => {
        const mesh = MeshDataSource.create({vertices: {x: [1], y: [2], z: [3], other: [4]}, cells: [[0]]})
        expect(mesh.get("geometry")).to.be.equal([{type: "Polygon", coordinates: [[[1, 2, 3]]]}])
        mesh[field] = "other"
        expect(mesh.get("geometry")).to.be.equal([{type: "Polygon", coordinates: [[point]]}])
      })
    }

    it("updates gathered rows when connectivity_field changes", () => {
      const source = MeshDataSource.create({vertices: [[0, 1], [2, 3]], cells: {vertices: [[0]], alt: [[1]]}})
      expect(source.get("xs")).to.be.equal([[0]])
      source.connectivity_field = "alt"
      expect(source.get("xs")).to.be.equal([[2]])
    })
  })

  describe("IndexedLookup", () => {
    function sample() {
      const vertices = ColumnDataSource.create({data: {id: [10, 20, 30], alt: [30, 10, 20], x: [1, 2, 3], y: [0, 0, 1]}})
      const cells = ColumnDataSource.create({data: {vertices: [[10, 30]], value: [1]}})
      const mesh = MeshDataSource.create({vertices, cells, vertex_id_field: "id"})
      const lookup = IndexedLookup.create({source: vertices, field: "x", indices: "vertices"})
      lookup.v_compute(mesh)
      return {vertices, cells, mesh, lookup}
    }

    it("caches the resolved connectivity", () => {
      const {mesh, vertices} = sample()
      const rows = mesh.get_index_field("vertices", vertices)
      expect(mesh.get_index_field("vertices", vertices)).to.be.identical(rows)
    })

    it("tracks replacement of vertex IDs and coordinates", () => {
      const {vertices, mesh, lookup} = sample()
      vertices.data = {id: [30, 10, 20], x: [30, 10, 20], y: [1, 0, 0]}
      expect(mesh.get("xs")).to.be.equal([[10, 30]])
      expect(lookup.v_compute(mesh)).to.be.equal([[10, 30]])
    })

    it("recovers once a renamed ID is patched into the cells", () => {
      const {vertices, cells, mesh, lookup} = sample()
      vertices.patch({id: [[2, 40]], x: [[2, 4]]})
      const message = "unknown mesh vertex ID '30' in cell 0"
      expect(() => mesh.get("xs")).to.throw(Error, message)
      expect(() => lookup.v_compute(mesh)).to.throw(Error, message)

      cells.patch({vertices: [[0, [10, 40]]]})
      expect(mesh.get("xs")).to.be.equal([[1, 4]])
      expect(lookup.v_compute(mesh)).to.be.equal([[1, 4]])
    })

    it("resolves new connectivity after streaming both children", () => {
      const {vertices, cells, mesh, lookup} = sample()
      vertices.stream({id: [50], alt: [50], x: [50], y: [2]})
      cells.stream({vertices: [[30, 50]], value: [2]})
      expect(lookup.v_compute(mesh)).to.be.equal([[1, 3], [3, 50]])
    })

    it("switches the ID field without changing either child", () => {
      const {mesh, lookup} = sample()
      mesh.vertex_id_field = "alt"
      expect(mesh.get("xs")).to.be.equal([[2, 1]])
      expect(lookup.v_compute(mesh)).to.be.equal([[2, 1]])
    })

    it("reuses the result until the cell axis changes", () => {
      const {cells, mesh, lookup} = sample()
      const result = lookup.v_compute(mesh)
      expect(result).to.be.equal([[1, 3]])
      expect(lookup.v_compute(mesh)).to.be.identical(result)
      cells.data = {vertices: [[20, 30]]}
      expect(lookup.v_compute(mesh)).to.be.equal([[2, 3]])
    })
  })

  describe("data changes", () => {
    for (const kind of ["replacement", "explicit edit"]) {
      it(`emits one notification on geometry child ${kind}`, () => {
        const vertices = GeometryDataSource.create({geometries: [null], data: {x: [1], y: [2]}})
        const source = MeshDataSource.create({vertices, cells: [[0]]})
        let changes = 0
        source.data_changed.connect(() => changes++)
        expect(source.get("xs")).to.be.equal([[1]])
        if (kind == "replacement") {
          vertices.data = {x: [3], y: [4]}
        } else {
          vertices.get("x")[0] = 3
          vertices.change.emit()
        }
        expect(changes).to.be.equal(1)
        expect(source.get("xs")).to.be.equal([[3]])
      })
    }

    for (const child of ["vertices", "cells"] as const) {
      it(`rebuilds geometry once after replacing ${child} data`, () => {
        const source = MeshDataSource.create({vertices: [[0, 0], [1, 0], [2, 0]], cells: [[0, 1]]})
        const changes = spy()
        source.data_changed.connect(changes)
        expect(source.get("geometry")).to.be.equal([{type: "Polygon", coordinates: [[[0, 0], [1, 0]]]}])
        const target = source[child] as ColumnDataSource
        target.data = child == "vertices" ? {x: [2, 0, 1], y: [0, 0, 0]} : {vertices: [[2, 0]]}
        expect(changes.callCount).to.be.equal(1)
        expect(source.get("geometry")).to.be.equal([{type: "Polygon", coordinates: [[[2, 0], [0, 0]]]}])
      })
    }

    function observe() {
      const vertices = ColumnDataSource.create({data: {x: [0, 1, 2], y: [0, 0, 0]}})
      const cells = ColumnDataSource.create({data: {vertices: [[0, 1], [1, 2]]}})
      const source = MeshDataSource.create({vertices, cells})
      const changes: unknown[] = []
      source.data_changed.connect((change) => changes.push(change))
      return {vertices, cells, changes}
    }

    it("doesn't forward vertex patch indices as cell indices", () => {
      const {vertices, changes} = observe()
      vertices.patch({x: [[1, 10]]})
      expect(changes).to.be.equal([{structural: false}])
    })

    it("forwards cell patch indices", () => {
      const {cells, changes} = observe()
      cells.patch({vertices: [[1, [2, 0]]]})
      expect(changes).to.be.equal([{indices: [1], structural: false}])
    })

    it("notifies data consumers once on an explicit mesh change", () => {
      const mesh = MeshDataSource.create()
      const changes = spy()
      for (const signal of mesh.data_change_signals) {
        signal.connect(changes)
      }
      mesh.change.emit()
      expect(changes.callCount).to.be.equal(1)
    })

    it("refreshes geometry and lookups on an explicit mesh change", () => {
      const mesh = MeshDataSource.create({vertices: [[0, 0], [1, 2]], cells: [[0, 1]]})
      const lookup = IndexedLookup.create({source: mesh.vertices, field: "x", indices: "vertices"})
      expect(mesh.get("geometry")).to.be.equal([{type: "Polygon", coordinates: [[[0, 0], [1, 2]]]}])
      expect(lookup.v_compute(mesh)).to.be.equal([[0, 1]])

      mesh.vertices.get("x")[0] = 5
      mesh.cells.get("vertices")[0] = [1, 0]
      mesh.change.emit()

      expect(mesh.get("xs")).to.be.equal([[1, 5]])
      expect(mesh.get("geometry")).to.be.equal([{type: "Polygon", coordinates: [[[1, 2], [5, 0]]]}])
      expect(lookup.v_compute(mesh)).to.be.equal([[1, 5]])
    })
  })

  describe("document updates", () => {
    function round_trip() {
      const mesh = MeshDataSource.create({
        vertices: {id: [10, 20, 30], x: [0, 2, 1], y: [0, 0, 1]},
        cells: [[10, 20, 30]], vertex_id_field: "id",
      })
      const document = new Document()
      document.add_root(mesh)
      mesh.get("geometry")
      const copy = Document.from_json(document.to_json())
      const copy_mesh = copy.get_model_by_id(mesh.id) as MeshDataSource
      return {document, mesh, copy, copy_mesh}
    }

    it("preserves IDs and derives geometry after deserialization", () => {
      const {copy_mesh} = round_trip()
      expect(copy_mesh.vertex_id_field).to.be.equal("id")
      expect(copy_mesh.vertex_indices(0)).to.be.equal([0, 1, 2])
      expect(copy_mesh.get("xs")).to.be.equal([[0, 2, 1]])
    })

    it("shares selections after a round trip", () => {
      const {copy_mesh} = round_trip()
      expect(copy_mesh.selected).to.be.identical(copy_mesh.cells.selected)
      expect(copy_mesh.selection_policy).to.be.identical(copy_mesh.cells.selection_policy)
    })

    it("serializes only the original cell fields", () => {
      const {document, copy_mesh} = round_trip()
      expect(JSON.stringify(document.to_json()).includes('"Polygon"')).to.be.false
      expect(copy_mesh.cells.fields()).to.be.equal(["vertices"])
    })

    it("re-resolves IDs after a document patch", () => {
      const {document, mesh, copy, copy_mesh} = round_trip()
      copy_mesh.vertex_indices()
      document.on_change((event) => copy.apply_json_patch(document.create_json_patch([event])))
      const vertices = mesh.vertices as ColumnDataSource
      vertices.data = {id: [30, 20, 10], x: [3, 2, 1], y: [1, 0, 0]}
      expect(copy_mesh.get("vertices")).to.be.equal([[10, 20, 30]])
      expect(copy_mesh.vertex_indices(0)).to.be.equal([2, 1, 0])
      expect([...copy_mesh.edges()]).to.be.equal([[2, 1], [1, 0], [0, 2]])
      expect(copy_mesh.get("xs")).to.be.equal([[1, 2, 3]])
    })
  })
})
