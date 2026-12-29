import {spy, stub} from "sinon"
import {expect} from "#framework/assertions"
import {restorable} from "#framework/util"
import {with_log_level} from "@bokehjs/core/logging"
import type {Arrayable, Data} from "@bokehjs/core/types"
import {ndarray} from "@bokehjs/core/util/ndarray"
import {get_value} from "@bokehjs/core/util/templating"

import {GroupFilter} from "@bokehjs/models/filters/group_filter"
import {IndexedLookup} from "@bokehjs/models/expressions/indexed_lookup"
import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import {IndexedSubset} from "@bokehjs/models/sources/indexed_subset"
import {RecordDataSource} from "@bokehjs/models/sources/record_data_source"
import {MeshDataSource} from "@bokehjs/models/sources/mesh_data_source"

describe("MeshDataSource", () => {
  describe("construction", () => {
    it("starts with independent empty children and positional references", () => {
      const mesh = MeshDataSource.create()
      const other = MeshDataSource.create()
      expect(mesh.vertices).to.not.be.identical(other.vertices)
      expect(mesh.cells).to.not.be.identical(other.cells)
      expect([mesh.vertex_id_field, mesh.invalid_references]).to.be.equal([null, "error"])
      expect(mesh.fields()).to.be.equal(["vertices", "geometry", "xs", "ys"])
    })

    it("normalizes natural vertex and cell inputs", () => {
      const source = MeshDataSource.create({
        vertices: [[0, 0], [2, 0], [2, 2], [0, 2]],
        cells: [[0, 1, 2], [0, 2, 3]],
      })

      expect(source.vertices.get("x")).to.be.equal([0, 2, 2, 0])
      expect(source.vertices.get("y")).to.be.equal([0, 0, 2, 2])
      expect(source.cells.get("vertices")).to.be.equal([[0, 1, 2], [0, 2, 3]])
    })

    for (const own_selection of [false, true]) {
      for (const own_policy of [false, true]) {
        it(`uses independent overrides for selected=${own_selection}, selection_policy=${own_policy}`, () => {
          const cells = ColumnDataSource.create({data: {vertices: []}})
          const other = ColumnDataSource.create()
          const selected = own_selection ? other.selected : undefined
          const selection_policy = own_policy ? other.selection_policy : undefined
          const mesh = MeshDataSource.create({cells, selected, selection_policy})
          expect(mesh.selected).to.be.identical(selected ?? cells.selected)
          expect(mesh.selection_policy).to.be.identical(selection_policy ?? cells.selection_policy)
        })
      }
    }

    for (const child of ["vertices", "cells"] as const) {
      it(`rejects undefined columns in ${child}`, () => {
        expect(() => MeshDataSource.create({[child]: {bad: undefined}})).to.throw(Error, "mesh field 'bad' has an invalid value")
      })
    }
  })

  describe("vertex inputs", () => {
    for (const dimension of [2, 3]) {
      for (const dense of [false, true]) {
        it(`uses custom names for ${dimension}D ${dense ? "ndarrays" : "rows"}`, () => {
          const row = [1, 2, 3].slice(0, dimension)
          const vertices = dense ? ndarray(new Float64Array(row), {shape: [1, dimension]}) : [row]
          const source = MeshDataSource.create({vertices, cells: [[0]], x_field: "u", y_field: "v", z_field: "elev"})
          expect(source.vertices.get_record(0)).to.be.equal(dimension == 3 ? {u: 1, v: 2, elev: 3} : {u: 1, v: 2})
          expect(source.get_field("zs")).to.be.equal(dimension == 3 ? [[3]] : null)
        })
      }

      for (const vertex_id_field of [null, "id"]) {
        it(`streams into empty ${dimension}D arrays with vertex_id_field=${vertex_id_field}`, () => {
          const vertices = ndarray(new Float64Array(), {shape: [0, dimension]})
          const source = MeshDataSource.create({vertices, vertex_id_field})
          expect(source.vertices.fields().includes("z")).to.be.equal(dimension == 3)
          expect(source.get("geometry")).to.be.equal([])
          const data: Data = dimension == 3 ? {x: [0], y: [1], z: [2]} : {x: [0], y: [1]}
          const vertex_source = source.vertices as ColumnDataSource
          const cell_source = source.cells as ColumnDataSource
          vertex_source.stream(vertex_id_field == null ? data : {...data, id: [10]})
          cell_source.stream({vertices: [[vertex_id_field == null ? 0 : 10]]})
          expect(source.get("xs")).to.be.equal([[0]])
        })
      }
    }

    for (const vertices of [undefined, []]) {
      it(`creates the ID column for ${vertices == null ? "omitted" : "empty"} vertices`, () => {
        const source = MeshDataSource.create({vertices, vertex_id_field: "id"})
        expect(source.vertices.get("id")).to.be.equal([])
        expect(source.vertex_indices()).to.be.equal([])
      })

      it(`streams into ${vertices == null ? "omitted" : "empty"} custom vertex columns`, () => {
        const source = MeshDataSource.create({vertices, x_field: "u", y_field: "v"})
        const child = source.vertices as ColumnDataSource
        expect(child.fields()).to.be.equal(["u", "v"])
        child.stream({u: [1], v: [2]})
        expect(child.get_record(0)).to.be.equal({u: 1, v: 2})
      })
    }

    for (const [x_field, y_field, z_field] of [["x", "x", "z"], ["x", "y", "x"], ["x", "y", "y"]]) {
      it(`rejects duplicate names [${x_field}, ${y_field}, ${z_field}]`, () => {
        expect(() => MeshDataSource.create({vertices: [[0, 1, 2]], x_field, y_field, z_field})).to.throw(Error, "distinct")
      })
    }

    for (const [kind, vertices, message] of [
      ["flat coordinates", [0, 1], "coordinate sequences"],
      ["short rows", [[0]], "two or three coordinates"],
      ["mixed dimensions", [[0, 1], [0, 1, 2]], "consistent coordinate dimension"],
      ["non-numeric coordinates", [[0, "1"]], "coordinates must be numbers"],
      ["flat ndarray", ndarray(new Float64Array([1, 2])), "mesh vertices must be an"],
      ["invalid width", ndarray(new Float64Array(), {shape: [0, 4]}), "mesh vertices must be an"],
    ] as const) {
      it(`rejects ${kind}`, () => {
        expect(() => MeshDataSource.create({vertices: vertices as MeshDataSource.Vertices})).to.throw(Error, message)
      })
    }
  })

  describe("cell inputs", () => {
    for (const vertex_id_field of [null, "id"]) {
      const vertices = {id: [10, 20, 30], x: [0, 1, 2], y: [0, 0, 1]}
      const row = vertex_id_field == null ? [0, 1, 2] : [10, 20, 30]

      for (const dense of [false, true]) {
        it(`treats a flat ${dense ? "ndarray" : "array"} as one cell with vertex_id_field=${vertex_id_field}`, () => {
          const cells = dense ? ndarray(new Int32Array(row), {dtype: "int32"}) : row
          const source = MeshDataSource.create({vertices, cells, vertex_id_field})
          expect(source.length).to.be.equal(1)
          expect(source.get("xs")).to.be.equal([[0, 1, 2]])
          expect(source.cells.get_record(0).vertices).to.be.identical(cells)
        })
      }

      it(`unpacks dense input into rows with vertex_id_field=${vertex_id_field}`, () => {
        const cells = ndarray(new Int32Array(row), {dtype: "int32", shape: [1, 3]})
        const mesh = MeshDataSource.create({vertices, cells, vertex_id_field})
        expect(mesh.vertex_indices()).to.be.equal([[0, 1, 2]])
        expect(mesh.cells.get("vertices")).to.be.equal([new Int32Array(row)])
      })

      it(`keeps a dense column intact with vertex_id_field=${vertex_id_field}`, () => {
        const connectivity = ndarray(new Int32Array(row), {shape: [1, 3]})
        const cells = ColumnDataSource.create({data: {vertices: connectivity}})
        const mesh = MeshDataSource.create({vertices, cells, vertex_id_field})
        expect(mesh.vertex_indices()).to.be.equal([[0, 1, 2]])
        expect(mesh.cells.get("vertices")).to.be.identical(connectivity)
      })

      it(`accepts object-array rows with vertex_id_field=${vertex_id_field}`, () => {
        const rows = [row, [row[0], row[2]]]
        const connectivity = ndarray(rows, {dtype: "object"})
        const source = MeshDataSource.create({vertices, cells: {vertices: connectivity}, vertex_id_field})
        expect(source.get("xs")).to.be.equal([[0, 1, 2], [0, 2]])
        expect(source.vertex_indices()).to.be.equal([[0, 1, 2], [0, 2]])
        expect(source.cells.get("vertices")).to.be.identical(connectivity)
        expect(get_value("@", "vertices", source, 1, {})).to.be.equal(rows[1])
      })
    }

    it("treats an empty flat ndarray as no cells", () => {
      const source = MeshDataSource.create({vertices: [], cells: ndarray(new Int32Array(), {dtype: "int32"})})
      expect(source.length).to.be.equal(0)
    })

    it("accepts cell records", () => {
      const source = MeshDataSource.create({
        vertices: [[0, 0], [1, 0], [1, 1], [0, 1]],
        cells: [
          [[0, 1, 2], {material: "a", value: 10}],
          {vertices: [0, 2, 3], material: "b", value: 20},
        ],
      })

      expect(source.cells.get("vertices")).to.be.equal([[0, 1, 2], [0, 2, 3]])
      expect(source.cells.get("material")).to.be.equal(["a", "b"])
      expect(source.cells.get("value")).to.be.equal([10, 20])
    })

    it("rejects reserved connectivity in cell attributes", () => {
      expect(() => MeshDataSource.create({
        vertices: [[0, 0], [1, 0], [0, 1]],
        cells: [[[0, 1, 2], {faces: [2, 1, 0]}]],
        connectivity_field: "faces",
      })).to.throw(Error, "mesh cell attributes cannot contain the reserved 'faces' field")
    })

    it("rejects shaped connectivity inside a cell record", () => {
      const row = ndarray(new Int32Array([0, 1, 2, 1, 3, 2]), {shape: [2, 3]})
      expect(() => MeshDataSource.create({
        vertices: [[0, 0], [1, 0], [1, 1], [0, 1]],
        cells: [{vertices: row}],
      })).to.throw(Error, "mesh connectivity")
    })

    for (const [cells, message] of [
      [[{other: [0]}], "must define the 'vertices' connectivity field"],
      [[{vertices: [0]}, [1]], "cannot mix"],
      [ndarray(new Int32Array(), {dtype: "int32", shape: [1, 0, 3]}), "one- or two-dimensional"],
    ] satisfies [MeshDataSource.Cells, string][]) {
      it(`checks cell shape (${message})`, () => {
        expect(() => MeshDataSource.create({cells})).to.throw(Error, message)
      })
    }
  })

  describe("prototype names", () => {
    for (const field of ["__proto__", "constructor", "toString"]) {
      for (const [kind, cells] of [
        ["columns", {[field]: [[0, 1, 2]], value: [7]}],
        ["records", [{[field]: [0, 1, 2], value: 7}]],
        ["pairs", [[[0, 1, 2], {value: 7}]]],
      ] satisfies [string, MeshDataSource.Cells][]) {
        it(`preserves '${field}' for coordinates and connectivity in ${kind}`, () => {
          const source = MeshDataSource.create({
            vertices: {[field]: [0, 1, 0], y: [0, 0, 1]}, cells,
            x_field: field, connectivity_field: field,
          })
          expect(source.get(field)).to.be.equal([[0, 1, 2]])
          expect(source.get_record(0)[field]).to.be.equal([0, 1, 2])
          expect(source.get_record(0).value).to.be.equal(7)
          expect(source.get("geometry")).to.be.equal([{type: "Polygon", coordinates: [[[0, 0], [1, 0], [0, 1]]]}])
        })
      }

      it(`fills missing '${field}' attributes with null`, () => {
        const attributes = MeshDataSource.create({
          vertices: [[0, 0], [1, 0], [0, 1]],
          cells: [{vertices: [0, 1, 2], [field]: 7}, {vertices: [0, 1, 2]}],
        })
        expect(attributes.get(field)).to.be.equal([7, null])
      })

      it(`creates an empty ID field named '${field}'`, () => {
        const empty = MeshDataSource.create({vertices: [], vertex_id_field: field})
        expect(empty.vertices.get_field(field)).to.be.equal([])
        expect(empty.get("geometry")).to.be.equal([])
      })
    }
  })

  describe("ID resolution", () => {
    for (const ids of [[10, -7, 42], ["a", "b", "c"], [1, "1", "__proto__"], [Number.MIN_SAFE_INTEGER, 0, Number.MAX_SAFE_INTEGER]]) {
      function sample() {
        return MeshDataSource.create({
          vertices: {id: ids, x: [0, 2, 1], y: [0, 0, 1]},
          cells: [{nodes: [ids[2], ids[0], ids[1]], value: 10}],
          vertex_id_field: "id", connectivity_field: "nodes",
        })
      }

      it(`resolves ${ids} only for the connectivity field`, () => {
        const source = sample()
        expect(source.get_index_field("nodes", source.vertices)).to.be.equal([[2, 0, 1]])
        expect(source.vertex_indices(0)).to.be.equal([2, 0, 1])
        expect(source.get_index_field("value", source.vertices)).to.be.equal([10])
      })

      it(`preserves raw IDs ${ids} in fields and records`, () => {
        const source = sample()
        expect(source.get("nodes")).to.be.equal([[ids[2], ids[0], ids[1]]])
        expect(source.get_record(0).nodes).to.be.equal([ids[2], ids[0], ids[1]])
      })

      it(`gathers coordinates in connectivity order for ${ids}`, () => {
        const source = sample()
        expect(source.get("xs")).to.be.equal([[1, 0, 2]])
        expect(source.get("geometry")).to.be.equal([{type: "Polygon", coordinates: [[[1, 1], [0, 0], [2, 0]]]}])
      })
    }

    it("keeps raw IDs for lookups targeting another source", () => {
      const source = MeshDataSource.create({vertices: {id: [2, 1], x: [5, 9], y: [0, 0]}, cells: [[1, 2]], vertex_id_field: "id"})
      const other = ColumnDataSource.create({data: {x: [10, 20, 30]}})
      expect(source.get_index_field("vertices", source.vertices)).to.be.equal([[1, 0]])
      expect(source.get_index_field("vertices", other)).to.be.equal([[1, 2]])
      const lookup = IndexedLookup.create({source: other, field: "x", indices: "vertices"})
      expect(lookup.v_compute(source)).to.be.equal([[20, 30]])
    })
  })

  describe("reference validation", () => {
    for (const invalid_references of ["error", "omit"] as const) {
      describe(invalid_references, () => {
        it("rejects duplicate IDs", () => {
          const mesh = MeshDataSource.create({
            vertices: {id: [10, 10], x: [0, 1], y: [0, 1]}, cells: [[10]], vertex_id_field: "id", invalid_references,
          })
          expect(() => mesh.vertex_indices()).to.throw(Error, "duplicate mesh vertex ID '10' at row 1")
        })

        for (const id of [NaN, 2**53, -(2**53), true, 0.5]) {
          it(`rejects invalid vertex ID ${id}`, () => {
            const source = MeshDataSource.create({
              vertices: {id: [id], x: [0], y: [0]},
              cells: [], vertex_id_field: "id", invalid_references,
            })
            expect(() => source.get("geometry")).to.throw(Error, "mesh vertex IDs must be strings or integers")
          })
        }

        for (const vertex_id_field of [null, "id"]) {
          const vertices = {id: [10], x: [1], y: [2]}
          const options = {vertices, vertex_id_field, invalid_references}

          for (const [kind, connectivity] of [
            ["flat", [0, 1, 2]],
            ["flat ndarray", ndarray(new Int32Array([0, 1, 2]))],
            ["3D", ndarray(new Int32Array(), {shape: [1, 0, 3]})],
          ] satisfies [string, Arrayable][]) {
            it(`rejects ${kind} column connectivity with vertex_id_field=${vertex_id_field}`, () => {
              const mesh = MeshDataSource.create({...options, cells: {vertices: connectivity}})
              expect(() => mesh.vertex_indices()).to.throw(Error, "mesh connectivity")
            })
          }

          it(`rejects malformed row input with vertex_id_field=${vertex_id_field}`, () => {
            expect(() => MeshDataSource.create({...options, cells: [[0.5]]})).to.throw(Error, "mesh connectivity")
          })

          it(`rejects malformed column values with vertex_id_field=${vertex_id_field}`, () => {
            const mesh = MeshDataSource.create({...options, cells: {vertices: [[0.5]]}})
            const message = vertex_id_field == null ? "indices must be integers" : "mesh vertex IDs must be strings or integers"
            expect(() => mesh.vertex_indices()).to.throw(Error, message)
          })

          for (const missing of [-1, 1]) {
            it(`handles unresolved ${missing} with vertex_id_field=${vertex_id_field}`, () => {
              const row = [vertex_id_field == null ? 0 : 10, missing]
              const mesh = MeshDataSource.create({...options, cells: [row]})
              if (invalid_references == "error") {
                const message = vertex_id_field == null ? "out of bounds" : "unknown mesh vertex ID"
                expect(() => mesh.vertex_indices()).to.throw(Error, message)
              } else {
                expect(mesh.vertex_indices()).to.be.equal([[]])
                expect(mesh.vertex_indices(0)).to.be.equal([])
                expect(mesh.cells.get("vertices")).to.be.equal([row])
              }
            })
          }
        }
      })
    }

    it("reports missing connectivity only when required", () => {
      const mesh = MeshDataSource.create({cells: {value: [1]}})
      expect(mesh.get_index_field("vertices", mesh.vertices)).to.be.null
      expect(() => mesh.vertex_indices()).to.throw(Error, "unknown connectivity field 'vertices'")
    })

    it("starts an empty ID-based mesh and rejects unknown ID fields", () => {
      const source = MeshDataSource.create({vertex_id_field: "id"})
      expect(source.vertices.get("id")).to.be.equal([])
      expect(source.get_index_field("vertices", source.vertices)).to.be.equal([])
      source.vertex_id_field = "missing"
      expect(() => source.get("xs")).to.throw(Error, "unknown vertex ID field 'missing'")
    })

    it("rejects a vertex ID column replaced by a shaped array", () => {
      const vertices = ColumnDataSource.create({data: {id: [11, 12, 13], x: [0, 1, 1], y: [0, 0, 1]}})
      const mesh = MeshDataSource.create({vertices, cells: [[11, 12, 13]], vertex_id_field: "id", invalid_references: "omit"})
      const resolve = () => mesh.get_index_field("vertices", vertices)
      expect(resolve()).to.be.equal([[0, 1, 2]])

      const id = ndarray(new Int32Array([10, 11, 12, 13, 14, 15]), {shape: [3, 2]})
      vertices.data = {...vertices.data, id}
      expect(resolve).to.throw(Error, "vertex ID field 'id' must be one-dimensional")
    })

    for (const vertex_id_field of [null, "id"]) {
      it(`respects the shortest vertex column with vertex_id_field=${vertex_id_field}`, () => {
        const vertices = ColumnDataSource.create({data: {id: [10, 20, 30], x: [0, 1, 2], y: [0, 1, 0]}})
        const cells = vertex_id_field == null ? [[0, 1], [0, 2]] : [[10, 20], [10, 30]]
        const mesh = MeshDataSource.create({vertices, cells, vertex_id_field})
        with_log_level("error", () => {
          vertices.data = {...vertices.data, x: [0, 1]}
          expect(() => mesh.get("xs")).to.throw(Error, "out of bounds")
          mesh.invalid_references = "omit"
          expect(mesh.get("xs")).to.be.equal([[0, 1], []])
          expect(mesh.get("ys")).to.be.equal([[0, 1], []])
          vertices.data = {...vertices.data, x: [0, 1, 2]}
        })
        expect(mesh.get("xs")).to.be.equal([[0, 1], [0, 2]])
      })
    }
  })

  describe("indexed children", () => {
    for (const vertex_type of ["columns", "records"]) {
      for (const cell_type of ["columns", "records"]) {
        for (const vertex_id_field of [null, "id"]) {
          const label = `vertices=${vertex_type}, cells=${cell_type}, vertex_id_field=${vertex_id_field}`
          function sample() {
            const vertices = vertex_type == "records"
              ? RecordDataSource.create({records: [{id: "a", x: 1, y: 2}, {id: "b", x: 3, y: 4}]})
              : ColumnDataSource.create({data: {id: ["a", "b"], x: [1, 3], y: [2, 4]}})
            const row = vertex_id_field == null ? [1, 0] : ["b", "a"]
            const cells = cell_type == "records"
              ? RecordDataSource.create({records: [{vertices: row, value: 7}]})
              : ColumnDataSource.create({data: {vertices: [row], value: [7]}})
            return MeshDataSource.create({vertices, cells, vertex_id_field})
          }

          it(`gathers coordinates and attributes with ${label}`, () => {
            const source = sample()
            expect(source.get("xs")).to.be.equal([[3, 1]])
            expect(source.get_record(0).value).to.be.equal(7)
          })

          it(`uses row indices for topology and crossings with ${label}`, () => {
            const source = sample()
            expect(source.vertex_indices(0)).to.be.equal([1, 0])
            expect(source.edge_cells(0, 1)).to.be.equal([0])
            expect(source.edge_intersections(2, 0, 2, 6)).to.be.equal([{a: 1, b: 0, x: 2, y: 3, t: 0.5, u: 0.5}])
          })
        }
      }
    }

    function records() {
      const vertices = RecordDataSource.create({records: [{id: "a", x: 1, y: 2}, {id: "b", x: 3, y: 4}]})
      const cells = RecordDataSource.create({records: [{vertices: ["b", "a"], value: 7}]})
      const source = MeshDataSource.create({vertices, cells, vertex_id_field: "id"})
      const changes = spy()
      source.data_changed.connect(changes)
      return {source, vertices, cells, changes}
    }

    it("recomputes coordinates and edge orientation after record reordering", () => {
      const {source, vertices, changes} = records()
      source.get("xs")
      vertices.records = [{id: "b", x: 30, y: 40}, {id: "a", x: 10, y: 20}]
      expect(source.get("xs")).to.be.equal([[30, 10]])
      expect([...source.edges()]).to.be.equal([[0, 1]])
      expect(changes.callCount).to.be.equal(1)
    })

    it("drops obsolete edges after replacing cell records", () => {
      const {source, cells, changes} = records()
      source.edge_cells(0, 1)
      cells.records = [{vertices: ["a"], value: 9}]
      expect(source.get("xs")).to.be.equal([[1]])
      expect(source.edge_cells(0, 1)).to.be.equal([])
      expect([...source.edges()]).to.be.equal([])
      expect(changes.callCount).to.be.equal(1)
    })

    it("applies policy changes to unresolved cell records", () => {
      const {source, cells} = records()
      cells.records = [{vertices: ["a", "c"]}]
      expect(() => source.vertex_indices()).to.throw(Error, "unknown mesh vertex ID 'c' in cell 0")
      source.invalid_references = "omit"
      expect(source.vertex_indices()).to.be.equal([[]])
      expect(source.edge_intersections(2, 0, 2, 6)).to.be.equal([])
    })
  })

  describe("fields and records", () => {
    function sample() {
      return MeshDataSource.create({
        vertices: {x: [0, 2, 2, 0], y: [0, 0, 2, 2], z: [1, 2, 3, 4]},
        cells: {vertices: [[0, 1, 2], [0, 2, 3]], material: ["a", "b"]},
      })
    }

    it("exposes cell fields together with virtual fields", () => {
      const source = sample()
      expect(source.length).to.be.equal(2)
      expect(source.fields()).to.be.equal(["vertices", "material", "geometry", "xs", "ys", "zs"])
    })

    it("assembles 3D polygons", () => {
      const source = sample()
      expect(source.get("geometry")).to.be.equal([
        {type: "Polygon", coordinates: [[[0, 0, 1], [2, 0, 2], [2, 2, 3]]]},
        {type: "Polygon", coordinates: [[[0, 0, 1], [2, 2, 3], [0, 2, 4]]]},
      ])
    })

    it("gathers each coordinate in cell order", () => {
      const source = sample()
      expect(source.get("xs")).to.be.equal([[0, 2, 2], [0, 2, 0]])
      expect(source.get("ys")).to.be.equal([[0, 0, 2], [0, 2, 2]])
      expect(source.get("zs")).to.be.equal([[1, 2, 3], [1, 3, 4]])
    })

    for (const index of [1, {index: 1, i: 0, j: 0, flat_index: 0}]) {
      it(`returns the full cell record for ${index == 1 ? "a row index" : "an image index"}`, () => {
        const source = sample()
        expect(source.get_record(index)).to.be.equal({
          vertices: [0, 2, 3],
          material: "b",
          geometry: {type: "Polygon", coordinates: [[[0, 0, 1], [2, 2, 3], [0, 2, 4]]]},
          xs: [0, 2, 0],
          ys: [0, 2, 2],
          zs: [1, 3, 4],
        })
      })
    }

    for (const [name, expected] of [
      ["xs", [1]], ["ys", [2]], ["zs", [3]], ["geometry", {type: "Polygon", coordinates: [[[1, 2, 3]]]}],
    ] as const) {
      it(`reserves ${name} without modifying the underlying cell value`, () => {
        const source = MeshDataSource.create({vertices: [[1, 2, 3]], cells: {vertices: [[0]], [name]: [42]}})
        expect(source.get(name)).to.be.equal([expected])
        expect(source.get_record(0)[name]).to.be.equal(expected)
        expect(source.cells.get(name)).to.be.equal([42])
      })
    }

    for (const axis of ["x", "y"] as const) {
      it(`reports a missing ${axis} coordinate field`, () => {
        const source = MeshDataSource.create({
          vertices: {x: [0], y: [0]}, cells: [[0]],
          x_field: axis == "x" ? "missing" : "x", y_field: axis == "y" ? "missing" : "y",
        })
        expect(() => source.get("geometry")).to.throw(Error, "unknown mesh coordinate field 'missing'")
      })
    }

    it("reserves zs even when the vertex source has no z field", () => {
      const vertices = ColumnDataSource.create({data: {x: [0, 1, 1], y: [0, 0, 1]}})
      const mesh = MeshDataSource.create({vertices, cells: {vertices: [[0, 1, 2]], zs: [42]}})

      expect(mesh.fields().includes("zs")).to.be.false
      expect(mesh.get_field("zs")).to.be.null
      expect(Object.hasOwn(mesh.get_record(0), "zs")).to.be.false
      expect(mesh.get("geometry")).to.be.equal([{type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1]]]}])
    })

    it("adds zs when vertices gain a z column", () => {
      const vertices = ColumnDataSource.create({data: {x: [0, 1, 1], y: [0, 0, 1]}})
      const mesh = MeshDataSource.create({vertices, cells: {vertices: [[0, 1, 2]], zs: [42]}})
      mesh.get("geometry")
      vertices.data = {...vertices.data, z: [5, 6, 7]}
      expect(mesh.fields().includes("zs")).to.be.true
      expect(mesh.get_field("zs")).to.be.equal([[5, 6, 7]])
      expect(mesh.get_record(0).zs).to.be.equal([5, 6, 7])
      expect(mesh.cells.get("zs")).to.be.equal([42])
    })

    it("doesn't add virtual fields to a borrowed cell record", () => {
      const source = MeshDataSource.create({vertices: [[0, 0], [1, 0], [0, 1]], cells: [[0, 1, 2]]})
      const record = {vertices: [0, 1, 2]}
      using borrowed = restorable(stub(ColumnDataSource.prototype, "get_record"))
      borrowed.returns(record)
      expect(source.get_record(0).geometry).to.be.equal({type: "Polygon", coordinates: [[[0, 0], [1, 0], [0, 1]]]})
      expect(record).to.be.equal({vertices: [0, 1, 2]})
    })

    function shaped() {
      const vertices = ndarray(new Int32Array([10, 20, 30, 10, 30, 40]), {shape: [2, 3]})
      const cells = ColumnDataSource.create({data: {vertices, material: ["first", "second"]}})
      const source = MeshDataSource.create({
        vertices: {id: [10, 20, 30, 40], x: [0, 1, 1, 0], y: [0, 0, 1, 1]},
        cells, vertex_id_field: "id",
      })
      return {cells, source, vertices}
    }

    it("reads complete shaped connectivity rows in records", () => {
      const {source, cells} = shaped()
      expect(cells.get_record(1)).to.be.equal({vertices: [10, 30, 40], material: "second"})
      expect(source.get_record(1).vertices).to.be.equal([10, 30, 40])
      expect(source.get_record(1).geometry).to.be.equal({type: "Polygon", coordinates: [[[0, 0], [1, 1], [0, 1]]]})
    })

    it("reads a full shaped row for hover without changing storage", () => {
      const {source, cells, vertices} = shaped()
      expect(get_value("@", "vertices", source, 1, {})).to.be.equal([10, 30, 40])
      expect(cells.get("vertices")).to.be.identical(vertices)
    })

    it("filters on the cell axis", () => {
      const source = sample()
      const view = IndexedSubset.create({filter: GroupFilter.create({field_name: "material", group: "b"})})

      view.compute_indices(source)

      expect([...view.indices]).to.be.equal([1])
    })

    it("shares selections with cells only", () => {
      const source = sample()
      source.selected.indices = [1]
      expect(source.cells.selected.indices).to.be.equal([1])
      expect(source.vertices.selected.indices).to.be.equal([])
    })
  })
})
