import {stub} from "sinon"
import {expect} from "#framework/assertions"
import {Document} from "@bokehjs/document"
import {check_2_segments_intersect} from "@bokehjs/core/hittest"
import {with_log_level} from "@bokehjs/core/logging"
import type {Arrayable, Data} from "@bokehjs/core/types"
import {range} from "@bokehjs/core/util/array"
import {ndarray} from "@bokehjs/core/util/ndarray"
import {Random} from "@bokehjs/core/util/random"
import {get_value} from "@bokehjs/core/util/templating"

import {GroupFilter} from "@bokehjs/models/filters/group_filter"
import {IndexedLookup} from "@bokehjs/models/expressions/indexed_lookup"
import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import {GeometryDataSource} from "@bokehjs/models/sources/geometry_data_source"
import {IndexedSubset} from "@bokehjs/models/sources/indexed_subset"
import {RecordDataSource} from "@bokehjs/models/sources/record_data_source"
import {MeshDataSource} from "@bokehjs/models/sources/mesh_data_source"

describe("MeshDataSource", () => {
  it("keeps edits to returned vertex indices separate from cached connectivity", () => {
    const mesh = MeshDataSource.create({vertices: [[0, 0], [2, 0], [1, 1]], cells: [[2, 0, 1]]})
    mesh.vertex_indices(0).reverse()
    const rows = mesh.vertex_indices()
    expect(rows).to.be.equal([[2, 0, 1]])
    rows[0][0] = 1
    rows.pop()
    expect(mesh.vertex_indices(0)).to.be.equal([2, 0, 1])
    expect(mesh.get("xs")).to.be.equal([[1, 0, 2]])
  })

  it("distinguishes omitted and empty cells from invalid cell indices", () => {
    const mesh = MeshDataSource.create({
      vertices: [[0, 0], [1, 0]], cells: [[0, 2], [], [1, 0]], invalid_references: "omit",
    })
    expect(mesh.vertex_indices()).to.be.equal([[], [], [1, 0]])
    expect(mesh.vertex_indices(0)).to.be.equal([])
    for (const i of [-1, 0.5, 3]) {
      expect(() => mesh.vertex_indices(i)).to.throw(RangeError, "unknown mesh cell")
    }
    mesh.invalid_references = "error"
    expect(() => mesh.vertex_indices()).to.throw(Error, "out of bounds")
  })

  it("closes polygon edges, skipping repeated vertices and reversed duplicates", () => {
    const mesh = MeshDataSource.create({
      vertices: [[0, 0], [1, 0], [1, 1], [0, 1], [2, 0]],
      cells: [[0, 1, 1, 2, 3, 0], [2, 1, 4], [], [0]],
    })
    expect([...mesh.edges()]).to.be.equal([[0, 1], [1, 2], [2, 3], [3, 0], [1, 4], [4, 2]])
  })

  describe("edge_cells", () => {
    it("returns distinct cell rows for actual edges in either direction", () => {
      const mesh = MeshDataSource.create({
        vertices: [[0, 0], [1, 0], [1, 1], [0, 1], [2, 1]],
        cells: [[0, 1, 2, 3], [2, 1, 4], [1, 2, 99], [1, 1, 2, 1]],
        invalid_references: "omit",
      })
      expect(mesh.edge_cells(0, 2)).to.be.equal([])
      expect(mesh.edge_cells(1, 1)).to.be.equal([])
      expect(mesh.edge_cells(2, 99)).to.be.equal([])
      expect(mesh.edge_cells(3, 0)).to.be.equal([0])
      const cells = mesh.edge_cells(1, 2)
      expect(cells).to.be.equal([0, 1, 3])
      cells.pop()
      expect(mesh.edge_cells(2, 1)).to.be.equal([0, 1, 3])
      mesh.invalid_references = "error"
      expect(() => mesh.edge_cells(1, 2)).to.throw(Error, "out of bounds")
    })

    it("tracks changes to IDs and cell connectivity", () => {
      const vertices = ColumnDataSource.create({data: {id: [30, 10, 20], x: [0, 2, 1], y: [0, 0, 1]}})
      const cells = ColumnDataSource.create({data: {vertices: [[10, 20], [20, 30]]}})
      const mesh = MeshDataSource.create({vertices, cells, vertex_id_field: "id"})
      expect(mesh.edge_cells(1, 2)).to.be.equal([0])
      vertices.data = {...vertices.data, id: [10, 20, 30]}
      expect(mesh.edge_cells(1, 2)).to.be.equal([1])
      cells.patch({vertices: [[1, [10, 20]]]})
      expect(mesh.edge_cells(1, 2)).to.be.equal([])
      expect(mesh.edge_cells(0, 1)).to.be.equal([0, 1])
    })
  })

  describe("edge_intersections", () => {
    it("matches a full scan through shared vertices after spatial reordering", () => {
      // A triangle strip long enough to span several index nodes.
      const random = new Random(1)
      const xs = range(17).flatMap((x) => [x, x])
      const ys = xs.map((_, i) => i%2 + random.float())
      const cells = range(xs.length - 2).map((i) => i%2 == 0 ? [i, i+1, i+2] : [i+1, i, i+2])
      const mesh = MeshDataSource.create({vertices: {x: xs, y: ys}, cells})

      for (const i of range(xs.length)) {
        const j = xs.length - 1 - i
        const cut = [xs[i], ys[i], xs[j], ys[j]] as const
        const expected: MeshDataSource.EdgeIntersection[] = []
        for (const [a, b] of mesh.edges()) {
          const {hit, x, y, t, u} = check_2_segments_intersect(...cut, xs[a], ys[a], xs[b], ys[b], "closed")
          if (hit) {
            expected.push({a, b, x, y, t, u})
          }
        }
        expect(mesh.edge_intersections(...cut)).to.be.equal(expected.sort((a, b) => a.t - b.t))
      }
    })

    it("resolves IDs and orders unique crossings along the segment", () => {
      const mesh = MeshDataSource.create({
        vertices: {id: [30, 10, 40, 20], X: [9, 1, 11, 5], Y: [3, 1, 7, 7]},
        cells: {nodes: [[10, 20, 30], [20, 40, 30]]},
        x_field: "X", y_field: "Y", vertex_id_field: "id", connectivity_field: "nodes",
      })
      const hits = mesh.edge_intersections(0.5, 4.625, 11.5, 7.375)
      expect(hits.map(({x}) => x)).to.be.similar([4, 6, 10])
      expect(hits.map(({a, b}) => mesh.edge_cells(a, b))).to.be.equal([[0], [0, 1], [1]])
      expect(hits[1]).to.be.equal({a: 3, b: 0, x: 6, y: 6, t: 0.5, u: 0.25})
      expect(mesh.edge_intersections(11.5, 7.375, 0.5, 4.625).map(({x}) => x)).to.be.similar([10, 6, 4])
    })

    it("includes touches on each incident edge and skips collinear or degenerate segments", () => {
      const mesh = MeshDataSource.create({vertices: [[0, 0], [1, 0], [0, 1]], cells: [[0, 1, 2]]})
      expect(mesh.edge_intersections(-1, -1, 0, 0).map(({a, b}) => [a, b])).to.be.equal([[0, 1], [2, 0]])
      expect(mesh.edge_intersections(0.1, 0, 0.9, 0)).to.be.equal([])
      expect(mesh.edge_intersections(0, 0, 0, 0)).to.be.equal([])
      expect(mesh.edge_intersections(-2, 0.5, -1, 0.5)).to.be.equal([])
      expect(mesh.edge_intersections(-1, 2, 1, 2)).to.be.equal([])
    })

    it("keeps both incident edges when the section ends at a decimal vertex", () => {
      const mesh = MeshDataSource.create({vertices: [[0, 1], [0.9, 0.3], [1, 1]], cells: [[0, 1, 2]]})
      const hits = mesh.edge_intersections(0.1, 0.1, 0.9, 0.3)
      expect(hits.map(({a, b, t, u}) => [a, b, t, u])).to.be.equal([[0, 1, 1, 1], [1, 2, 1, 0]])
      expect(mesh.edge_intersections(0.1, 0.1, 0.9, 0.3 - Number.EPSILON)).to.be.equal([])
    })

    it("keeps a crossing near a vertex inside an oblique section in either edge direction", () => {
      const vertices = [[0, 1], [1, 0.3], [1, 0]]
      for (const cell of [[0, 1, 2], [2, 1, 0]]) {
        const mesh = MeshDataSource.create({vertices, cells: [cell]})
        const hits = mesh.edge_intersections(0, 0, 3, 0.9)
        expect(hits.map(({x}) => x)).to.be.similar([1/1.3, 1])
      }
    })

    it("rejects near misses even when another cell brings the edge into the query", () => {
      const mesh = MeshDataSource.create({
        vertices: [[1e-11, -1], [1e-11, 1], [-1, 0]],
        cells: [[0, 1], [1, 0, 2]],
      })
      // The crossing with edge 0-1 lies beyond the section, but t rounds to 1.
      const hits = mesh.edge_intersections(-1e6, 0, 0, 0)
      expect(hits.map(({a, b}) => [a, b])).to.be.equal([[0, 2], [2, 1]])
    })

    it("preserves coincident edges with separate vertices and follows edits", () => {
      const vertices = ColumnDataSource.create({data: {x: [0, 2, 0, 2], y: [0, 0, 0, 0]}})
      const mesh = MeshDataSource.create({vertices, cells: [[0, 1], [2, 3], [0, 4]], invalid_references: "omit"})
      expect(mesh.edge_intersections(1, -1, 1, 1).length).to.be.equal(2)
      vertices.patch({x: [[3, 0]]})
      expect(mesh.edge_intersections(1, -1, 1, 1).length).to.be.equal(1)
    })

    it("finds edges moved into the section by coordinate and connectivity changes", () => {
      const vertices = ColumnDataSource.create({data: {x: [0, 1, 4], y: [0, 0, 0], X: [0, 1, 4]}})
      const cells = ColumnDataSource.create({data: {vertices: [[0, 1]]}})
      const mesh = MeshDataSource.create({vertices, cells})
      const crossings = () => mesh.edge_intersections(2, -1, 2, 1).map(({a, b}) => [a, b])
      expect(crossings()).to.be.equal([])
      vertices.patch({x: [[1, 4]]})
      expect(crossings()).to.be.equal([[0, 1]])
      mesh.x_field = "X"
      expect(crossings()).to.be.equal([])
      cells.patch({vertices: [[0, [2, 0]]]})
      expect(crossings()).to.be.equal([[2, 0]])
    })

    it("keeps finite edges after empty, omitted, and non-finite cells", () => {
      const mesh = MeshDataSource.create({
        vertices: [[NaN, 0], [0, Infinity], [0, 0], [2, 0]],
        cells: [[], [0, 4], [0, 1], [0, 2, 3]],
        invalid_references: "omit",
      })
      expect(mesh.edge_intersections(1, -1, 1, 1)).to.be.equal([{a: 2, b: 3, x: 1, y: 0, t: 0.5, u: 0.5}])
    })
  })

  for (const field of ["__proto__", "constructor", "toString"]) {
    it(`preserves '${field}' as a coordinate and connectivity field`, () => {
      const inputs: MeshDataSource.Cells[] = [
        {[field]: [[0, 1, 2]], value: [7]},
        [{[field]: [0, 1, 2], value: 7}],
        [[[0, 1, 2], {value: 7}]],
      ]
      for (const cells of inputs) {
        const source = MeshDataSource.create({
          vertices: {[field]: [0, 1, 0], y: [0, 0, 1]}, cells,
          x_field: field, connectivity_field: field,
        })
        expect(source.get(field)).to.be.equal([[0, 1, 2]])
        expect(source.get_record(0)[field]).to.be.equal([0, 1, 2])
        expect(source.get_record(0).value).to.be.equal(7)
        expect(source.get("geometry")).to.be.equal([{type: "Polygon", coordinates: [[[0, 0], [1, 0], [0, 1]]]}])
      }
      const attributes = MeshDataSource.create({
        vertices: [[0, 0], [1, 0], [0, 1]],
        cells: [{vertices: [0, 1, 2], [field]: 7}, {vertices: [0, 1, 2]}],
      })
      expect(attributes.get(field)).to.be.equal([7, null])
      const empty = MeshDataSource.create({vertices: [], vertex_id_field: field})
      expect(empty.vertices.get_field(field)).to.be.equal([])
      expect(empty.get("geometry")).to.be.equal([])
    })
  }

  for (const by_id of [false, true]) {
    it(`accepts flat ndarray connectivity ${by_id ? "by ID" : "by row"}`, () => {
      const cells = ndarray(new Int32Array(by_id ? [10, 20, 30] : [0, 1, 2]), {dtype: "int32"})
      const source = MeshDataSource.create({
        vertices: {id: [10, 20, 30], x: [0, 1, 0], y: [0, 0, 1]},
        cells, vertex_id_field: by_id ? "id" : null,
      })
      expect(source.length).to.be.equal(1)
      expect(source.get("xs")).to.be.equal([[0, 1, 0]])
      expect(source.cells.get_record(0).vertices === cells).to.be.true
    })
  }

  it("treats an empty flat ndarray as no cells", () => {
    const source = MeshDataSource.create({vertices: [], cells: ndarray(new Int32Array(), {dtype: "int32"})})
    expect(source.length).to.be.equal(0)
  })

  for (const ids of [[10, -7, 42], ["a", "b", "c"], [1, "1", "__proto__"]]) {
    it(`resolves vertex IDs ${ids.join(", ")} while preserving raw connectivity`, () => {
      const source = MeshDataSource.create({
        vertices: {id: ids, x: [0, 2, 1], y: [0, 0, 1]},
        cells: [{nodes: [ids[2], ids[0], ids[1]], value: 10}],
        vertex_id_field: "id", connectivity_field: "nodes",
      })
      expect(source.get("nodes")).to.be.equal([[ids[2], ids[0], ids[1]]])
      expect(source.get_index_field("nodes", source.vertices)).to.be.equal([[2, 0, 1]])
      expect(source.vertex_indices(0)).to.be.equal([2, 0, 1])
      expect(source.get("xs")).to.be.equal([[1, 0, 2]])
      expect(source.get("geometry")).to.be.equal([{type: "Polygon", coordinates: [[[1, 1], [0, 0], [2, 0]]]}])
      expect(source.get_record(0).nodes).to.be.equal([ids[2], ids[0], ids[1]])
      expect(source.get_index_field("value", source.vertices)).to.be.equal([10])
    })
  }

  it("resolves shaped connectivity without changing its stored IDs", () => {
    const cells = ndarray(new Int32Array([10, 20, 30]), {dtype: "int32", shape: [1, 3]})
    const mesh = MeshDataSource.create({
      vertices: {id: [10, 20, 30], x: [0, 1, 2], y: [0, 0, 1]}, cells,
      vertex_id_field: "id",
    })
    expect(mesh.get_index_field("vertices", mesh.vertices)).to.be.equal([[0, 1, 2]])
    expect(mesh.cells.get("vertices")).to.be.equal([new Int32Array([10, 20, 30])])
    const shaped = MeshDataSource.create({
      vertices: mesh.vertices,
      cells: ColumnDataSource.create({data: {vertices: cells}}),
      vertex_id_field: "id",
    })
    expect(shaped.get_index_field("vertices", shaped.vertices)).to.be.equal([[0, 1, 2]])
    expect(shaped.cells.get("vertices") === cells).to.be.true
  })

  it("reads complete shaped connectivity rows in records and hover fields", () => {
    const vertices = ndarray(new Int32Array([10, 20, 30, 10, 30, 40]), {shape: [2, 3]})
    const cells = ColumnDataSource.create({data: {vertices, material: ["first", "second"]}})
    const source = MeshDataSource.create({
      vertices: {id: [10, 20, 30, 40], x: [0, 1, 1, 0], y: [0, 0, 1, 1]},
      cells, vertex_id_field: "id",
    })
    expect(cells.get_record(1)).to.be.equal({vertices: [10, 30, 40], material: "second"})
    expect(source.get_record(1).vertices).to.be.equal([10, 30, 40])
    expect(source.get_record(1).geometry).to.be.equal({type: "Polygon", coordinates: [[[0, 0], [1, 1], [0, 1]]]})
    expect(get_value("@", "vertices", source, 1, {})).to.be.equal([10, 30, 40])
    expect(cells.get("vertices") === vertices).to.be.true
  })

  for (const by_id of [false, true]) {
    it(`accepts object-array connectivity rows ${by_id ? "by ID" : "by row"}`, () => {
      const rows = by_id ? [[10, 20, 30], [10, 30]] : [[0, 1, 2], [0, 2]]
      const connectivity = ndarray(rows, {dtype: "object"})
      const source = MeshDataSource.create({
        vertices: {id: [10, 20, 30], x: [0, 1, 2], y: [0, 0, 1]},
        cells: {vertices: connectivity}, vertex_id_field: by_id ? "id" : null,
      })
      expect(source.get("xs")).to.be.equal([[0, 1, 2], [0, 2]])
      expect(source.vertex_indices()).to.be.equal([[0, 1, 2], [0, 2]])
      expect(source.cells.get("vertices") === connectivity).to.be.true
      expect(get_value("@", "vertices", source, 1, {})).to.be.equal(rows[1])
    })
  }

  it("re-resolves IDs after child updates and keeps IndexedLookup in the same index space", () => {
    const vertices = ColumnDataSource.create({data: {id: [10, 20, 30], x: [1, 2, 3], y: [0, 0, 1]}})
    const cells = ColumnDataSource.create({data: {vertices: [[10, 30]], value: [1]}})
    const mesh = MeshDataSource.create({vertices, cells, vertex_id_field: "id"})
    const lookup = IndexedLookup.create({source: vertices, field: "x", indices: "vertices"})
    expect(lookup.v_compute(mesh)).to.be.equal([[1, 3]])
    expect(mesh.get_index_field("vertices", mesh.vertices) === mesh.get_index_field("vertices", mesh.vertices)).to.be.true
    vertices.data = {id: [30, 10, 20], x: [30, 10, 20], y: [1, 0, 0]}
    expect(mesh.get("xs")).to.be.equal([[10, 30]])
    expect(lookup.v_compute(mesh)).to.be.equal([[10, 30]])
    vertices.patch({id: [[0, 40]]})
    expect(() => mesh.get("xs")).to.throw(Error, "unknown mesh vertex ID '30' in cell 0")
    cells.patch({vertices: [[0, [10, 40]]]})
    expect(mesh.get("xs")).to.be.equal([[10, 30]])
    expect(lookup.v_compute(mesh)).to.be.equal([[10, 30]])
    vertices.stream({id: [50], x: [50], y: [2]})
    cells.stream({vertices: [[40, 50]], value: [2]})
    expect(lookup.v_compute(mesh)).to.be.equal([[10, 30], [30, 50]])
    vertices.data = {...vertices.data, alternate_id: [40, 20, 10, 50]}
    mesh.vertex_id_field = "alternate_id"
    expect(mesh.get("xs")).to.be.equal([[20, 30], [30, 50]])
    expect(lookup.v_compute(mesh)).to.be.equal([[20, 30], [30, 50]])
  })

  it("applies the reference policy to IDs beyond the shortest vertex column", () => {
    const vertices = ColumnDataSource.create({data: {id: [10, 20, 30], x: [0, 1, 2], y: [0, 1, 0]}})
    const mesh = MeshDataSource.create({vertices, cells: [[10, 20], [10, 30]], vertex_id_field: "id"})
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

  it("rejects a vertex ID column replaced by a shaped array", () => {
    const vertices = ColumnDataSource.create({data: {id: [11, 12, 13], x: [0, 1, 1], y: [0, 0, 1]}})
    const mesh = MeshDataSource.create({vertices, cells: [[11, 12, 13]], vertex_id_field: "id", invalid_references: "omit"})
    const resolve = () => mesh.get_index_field("vertices", vertices)
    expect(resolve()).to.be.equal([[0, 1, 2]])

    const id = ndarray(new Int32Array([10, 11, 12, 13, 14, 15]), {shape: [3, 2]})
    vertices.data = {...vertices.data, id}
    expect(resolve).to.throw(Error, "vertex ID field 'id' must be one-dimensional")
  })

  it("preserves IDs and resolves updates received through document patches", () => {
    const mesh = MeshDataSource.create({
      vertices: {id: [10, 20, 30], x: [0, 2, 1], y: [0, 0, 1]},
      cells: [[10, 20, 30]], vertex_id_field: "id",
    })
    const document = new Document()
    document.add_root(mesh)
    const copy = Document.from_json(document.to_json())
    const copy_mesh = copy.get_model_by_id(mesh.id) as MeshDataSource
    expect(copy_mesh.vertex_id_field).to.be.equal("id")
    expect(copy_mesh.vertex_indices(0)).to.be.equal([0, 1, 2])
    expect(copy_mesh.get("xs")).to.be.equal([[0, 2, 1]])
    document.on_change((event) => copy.apply_json_patch(document.create_json_patch([event])))
    const vertices = mesh.vertices as ColumnDataSource
    vertices.data = {id: [30, 20, 10], x: [3, 2, 1], y: [1, 0, 0]}
    expect(copy_mesh.get("vertices")).to.be.equal([[10, 20, 30]])
    expect(copy_mesh.vertex_indices(0)).to.be.equal([2, 1, 0])
    expect([...copy_mesh.edges()]).to.be.equal([[2, 1], [1, 0], [0, 2]])
    expect(copy_mesh.get("xs")).to.be.equal([[1, 2, 3]])
  })

  for (const [ids, references, message] of [
    [[10, 10], [[10]], "duplicate mesh vertex ID"],
    [[10], [[20]], "unknown mesh vertex ID"],
    [[NaN], [], "mesh vertex IDs must be strings or integers"],
    [[2**53], [], "mesh vertex IDs must be strings or integers"],
  ] as [number[], number[][], string][]) {
    it(`rejects invalid IDs: ${message}, ${ids}`, () => {
      const mesh = MeshDataSource.create({
        vertices: {id: ids, x: ids.map(() => 0), y: ids.map(() => 0)},
        cells: {vertices: references}, vertex_id_field: "id",
      })
      expect(() => mesh.get("xs")).to.throw(Error, message)
    })
  }
  for (const [kind, connectivity] of [["flat", [0, 1, 2]], ["flat ndarray", ndarray(new Int32Array([0, 1, 2]))],
                                      ["3D", ndarray(new Int32Array(), {shape: [1, 0, 3]})]] as [string, Arrayable][]) {
    it(`rejects ${kind} column connectivity that doesn't contain one-dimensional rows`, () => {
      const source = MeshDataSource.create({vertices: [[0, 0], [1, 0], [0, 1]], cells: {vertices: connectivity}})
      expect(() => source.get("geometry")).to.throw(Error, "mesh connectivity")
    })
  }

  it("supports non-columnar vertex and cell children", () => {
    const vertices = RecordDataSource.create({records: [{id: "a", x: 1, y: 2}, {id: "b", x: 3, y: 4}]})
    const cells = RecordDataSource.create({records: [{vertices: ["b", "a"], value: 7}]})
    const source = MeshDataSource.create({vertices, cells, vertex_id_field: "id"})
    let changes = 0
    source.data_changed.connect(() => changes++)
    expect(source.get("xs")).to.be.equal([[3, 1]])
    expect(source.vertex_indices(0)).to.be.equal([1, 0])
    expect(source.edge_cells(0, 1)).to.be.equal([0])
    expect(source.edge_intersections(2, 0, 2, 6)).to.be.equal([{a: 1, b: 0, x: 2, y: 3, t: 0.5, u: 0.5}])
    expect(source.get_record(0).value).to.be.equal(7)
    vertices.records = [{id: "b", x: 30, y: 40}, {id: "a", x: 10, y: 20}]
    expect(source.get("xs")).to.be.equal([[30, 10]])
    expect([...source.edges()]).to.be.equal([[0, 1]])
    expect(changes).to.be.equal(1)
    cells.records = [{vertices: ["a"], value: 9}]
    expect(source.get("xs")).to.be.equal([[10]])
    expect(source.edge_cells(0, 1)).to.be.equal([])
    expect([...source.edges()]).to.be.equal([])
    expect(changes).to.be.equal(2)
    cells.records = [{vertices: ["a", "c"]}]
    expect(() => source.vertex_indices()).to.throw(Error, "unknown mesh vertex ID 'c' in cell 0")
    source.invalid_references = "omit"
    expect(source.vertex_indices()).to.be.equal([[]])
    expect(source.edge_intersections(20, 0, 20, 60)).to.be.equal([])
  })

  it("rejects shaped connectivity inside a cell record", () => {
    const row = ndarray(new Int32Array([0, 1, 2, 1, 3, 2]), {shape: [2, 3]})
    expect(() => MeshDataSource.create({
      vertices: [[0, 0], [1, 0], [1, 1], [0, 1]],
      cells: [{vertices: row}],
    })).to.throw(Error, "mesh connectivity")
  })

  it("accepts explicitly empty vertices in ID mode", () => {
    const source = MeshDataSource.create({vertices: [], cells: [], vertex_id_field: "id"})
    expect(source.vertices.get("id")).to.be.equal([])
    expect(source.get("geometry")).to.be.equal([])
  })

  it("uses the configured names for generated vertex columns", () => {
    for (const vertices of [[[1, 2, 3]], ndarray(new Float64Array([1, 2, 3]), {shape: [1, 3]})]) {
      const source = MeshDataSource.create({vertices, cells: [[0]], x_field: "u", y_field: "v", z_field: "elev"})
      expect(source.vertices.get_record(0)).to.be.equal({u: 1, v: 2, elev: 3})
      expect(source.get("zs")).to.be.equal([[3]])
    }
    expect(() => MeshDataSource.create({vertices: [[0, 1, 2]], z_field: "x"})).to.throw(Error, "distinct")
  })

  it("streams into empty custom vertex columns", () => {
    for (const vertices of [undefined, []]) {
      const source = MeshDataSource.create({vertices, x_field: "u", y_field: "v"})
      const child = source.vertices as ColumnDataSource
      expect(child.fields()).to.be.equal(["u", "v"])
      child.stream({u: [1], v: [2]})
      expect(child.get_record(0)).to.be.equal({u: 1, v: 2})
    }
  })

  for (const axis of ["x", "y"] as const) {
    it(`reports a missing ${axis} coordinate field`, () => {
      const source = MeshDataSource.create({
        vertices: {x: [0], y: [0]}, cells: [[0]],
        x_field: axis == "x" ? "missing" : "x", y_field: axis == "y" ? "missing" : "y",
      })
      expect(() => source.get("geometry")).to.throw(Error, "unknown mesh coordinate field 'missing'")
    })
  }

  it("emits one data notification per geometry child update", () => {
    const vertices = GeometryDataSource.create({geometries: [null], data: {x: [1], y: [2]}})
    const source = MeshDataSource.create({vertices, cells: [[0]]})
    let changes = 0
    source.data_changed.connect(() => changes++)
    expect(source.get("xs")).to.be.equal([[1]])
    vertices.data = {x: [3], y: [4]}
    expect(changes).to.be.equal(1)
    expect(source.get("xs")).to.be.equal([[3]])
    vertices.get("x")[0] = 5
    vertices.change.emit()
    expect(changes).to.be.equal(2)
    expect(source.get("xs")).to.be.equal([[5]])
  })

  it("emits one data notification per columnar child replacement", () => {
    const source = MeshDataSource.create({vertices: [[0, 0]], cells: [[0]]})
    let changes = 0
    source.data_changed.connect(() => changes++)
    const vertices = source.vertices as ColumnDataSource
    const cells = source.cells as ColumnDataSource
    vertices.data = {x: [1], y: [2]}
    expect(changes).to.be.equal(1)
    cells.data = {vertices: [[0], [0]]}
    expect(changes).to.be.equal(2)
  })

  it("doesn't hide malformed or ambiguous IDs under the omit policy", () => {
    for (const ids of [[10, 10], [true], [0.5]]) {
      const source = MeshDataSource.create({
        vertices: {id: ids, x: ids.map(() => 0), y: ids.map(() => 0)},
        cells: [], vertex_id_field: "id", invalid_references: "omit",
      })
      expect(() => source.get("geometry")).to.throw(Error, "mesh vertex ID")
    }
  })

  for (const dimension of [2, 3]) {
    it(`initializes empty shaped ${dimension}D vertices in ID mode`, () => {
      const vertices = ndarray(new Float64Array(), {shape: [0, dimension]})
      const source = MeshDataSource.create({vertices, vertex_id_field: "id"})
      expect(source.vertices.get("id")).to.be.equal([])
      expect(source.get("geometry")).to.be.equal([])
      expect(source.vertices.fields().includes("z")).to.be.equal(dimension == 3)
      const data: Data = dimension == 3 ? {x: [0], y: [1], z: [2], id: [10]} : {x: [0], y: [1], id: [10]}
      const vertex_source = source.vertices as ColumnDataSource
      const cell_source = source.cells as ColumnDataSource
      vertex_source.stream(data)
      cell_source.stream({vertices: [[10]]})
      expect(source.get("xs")).to.be.equal([[0]])
    })
  }

  it("rejects an empty shaped vertex array with an invalid width", () => {
    const vertices = ndarray(new Float64Array(), {shape: [0, 4]})
    expect(() => MeshDataSource.create({vertices, vertex_id_field: "id"})).to.throw(Error, "mesh vertices")
  })

  it("normalizes natural vertex and cell inputs", () => {
    const source = MeshDataSource.create({
      vertices: [[0, 0], [2, 0], [2, 2], [0, 2]],
      cells: [[0, 1, 2], [0, 2, 3]],
    })

    expect(source.vertices.get("x")).to.be.equal([0, 2, 2, 0])
    expect(source.vertices.get("y")).to.be.equal([0, 0, 2, 2])
    expect(source.cells.get("vertices")).to.be.equal([[0, 1, 2], [0, 2, 3]])
    expect(source.selected).to.be.equal(source.cells.selected)
    expect(source.selection_policy).to.be.equal(source.cells.selection_policy)

    const single = MeshDataSource.create({vertices: [[0, 0], [1, 0], [0, 1]], cells: [0, 1, 2]})
    expect(single.cells.get("vertices")).to.be.equal([[0, 1, 2]])
  })

  it("starts an empty ID-based mesh and rejects unknown ID fields", () => {
    const source = MeshDataSource.create({vertex_id_field: "id"})
    expect(source.vertices.get("id")).to.be.equal([])
    expect(source.get_index_field("vertices", source.vertices)).to.be.equal([])
    source.vertex_id_field = "missing"
    expect(() => source.get("xs")).to.throw(Error, "unknown vertex ID field 'missing'")
  })

  it("exposes cell fields and gathered geometry and coordinate fields", () => {
    const source = MeshDataSource.create({
      vertices: {x: [0, 2, 2, 0], y: [0, 0, 2, 2], z: [1, 2, 3, 4]},
      cells: {vertices: [[0, 1, 2], [0, 2, 3]], material: ["a", "b"]},
    })

    expect(source.length).to.be.equal(2)
    expect(source.fields()).to.be.equal(["vertices", "material", "geometry", "xs", "ys", "zs"])
    expect(source.get("geometry")).to.be.equal([
      {type: "Polygon", coordinates: [[[0, 0, 1], [2, 0, 2], [2, 2, 3]]]},
      {type: "Polygon", coordinates: [[[0, 0, 1], [2, 2, 3], [0, 2, 4]]]},
    ])
    expect(source.get("xs")).to.be.equal([[0, 2, 2], [0, 2, 0]])
    expect(source.get("ys")).to.be.equal([[0, 0, 2], [0, 2, 2]])
    expect(source.get("zs")).to.be.equal([[1, 2, 3], [1, 3, 4]])
    expect(source.get_record(1)).to.be.equal({
      vertices: [0, 2, 3],
      material: "b",
      geometry: {type: "Polygon", coordinates: [[[0, 0, 1], [2, 2, 3], [0, 2, 4]]]},
      xs: [0, 2, 0],
      ys: [0, 2, 2],
      zs: [1, 3, 4],
    })
  })

  it("reserves zs even when the vertex source has no z field", () => {
    const vertices = ColumnDataSource.create({data: {x: [0, 1, 1], y: [0, 0, 1]}})
    const mesh = MeshDataSource.create({vertices, cells: {vertices: [[0, 1, 2]], zs: [42]}})

    expect(mesh.fields().includes("zs")).to.be.false
    expect(mesh.get_field("zs")).to.be.null
    expect(Object.hasOwn(mesh.get_record(0), "zs")).to.be.false
    expect(mesh.get("geometry")).to.be.equal([{type: "Polygon", coordinates: [[[0, 0], [1, 0], [1, 1]]]}])

    vertices.data = {...vertices.data, z: [5, 6, 7]}
    expect(mesh.fields().includes("zs")).to.be.true
    expect(mesh.get_field("zs")).to.be.equal([[5, 6, 7]])
    expect(mesh.get_record(0).zs).to.be.equal([5, 6, 7])
    expect(mesh.cells.get("zs")).to.be.equal([42])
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

  it("doesn't add virtual fields to a borrowed cell record", () => {
    const source = MeshDataSource.create({vertices: [[0, 0], [1, 0], [0, 1]], cells: [[0, 1, 2]]})
    const record = {vertices: [0, 1, 2]}
    const borrowed = stub(ColumnDataSource.prototype, "get_record").returns(record)
    try {
      expect(source.get_record(0).geometry).to.be.equal({type: "Polygon", coordinates: [[[0, 0], [1, 0], [0, 1]]]})
      expect(record).to.be.equal({vertices: [0, 1, 2]})
    } finally {
      borrowed.restore()
    }
  })

  it("filters and selects on the cell axis", () => {
    const source = MeshDataSource.create({
      vertices: [[0, 0], [1, 0], [1, 1], [0, 1]],
      cells: {vertices: [[0, 1, 2], [0, 2, 3]], material: ["a", "b"]},
    })
    const view = IndexedSubset.create({filter: GroupFilter.create({field_name: "material", group: "b"})})

    view.compute_indices(source)
    source.selected.indices = [1]

    expect([...view.indices]).to.be.equal([1])
    expect(source.selected.indices).to.be.equal([1])
    expect(source.cells.selected.indices).to.be.equal([1])
    expect(source.vertices.selected.indices).to.be.equal([])
  })

  it("invalidates gathered coordinates when either child source changes", () => {
    const source = MeshDataSource.create({
      vertices: {x: [0, 1, 2], y: [0, 0, 0]},
      cells: [[0, 1]],
    })

    expect(source.get("xs")).to.be.equal([[0, 1]])
    expect(source.get("geometry")).to.be.equal([{type: "Polygon", coordinates: [[[0, 0], [1, 0]]]}])

    expect(source.vertices).to.be.instanceof(ColumnDataSource)
    const vertices = source.vertices as ColumnDataSource
    vertices.data = {x: [10, 11, 12], y: [0, 0, 0]}
    expect(source.get("xs")).to.be.equal([[10, 11]])
    expect(source.get("geometry")).to.be.equal([{type: "Polygon", coordinates: [[[10, 0], [11, 0]]]}])

    expect(source.cells).to.be.instanceof(ColumnDataSource)
    const cells = source.cells as ColumnDataSource
    cells.data = {vertices: [[2, 0]]}
    expect(source.get("xs")).to.be.equal([[12, 10]])

    vertices.data = {x: [10, 11, 12], u: [20, 21, 22], y: [0, 0, 0]}
    source.x_field = "u"
    expect(source.get("xs")).to.be.equal([[22, 20]])
  })

  it("refreshes geometry and lookups on an explicit mesh change", () => {
    const mesh = MeshDataSource.create({vertices: [[0, 0], [1, 2]], cells: [[0, 1]]})
    const lookup = IndexedLookup.create({source: mesh.vertices, field: "x", indices: "vertices"})
    expect(mesh.get("geometry")).to.be.equal([{type: "Polygon", coordinates: [[[0, 0], [1, 2]]]}])
    expect(lookup.v_compute(mesh)).to.be.equal([[0, 1]])

    let changes = 0
    for (const signal of mesh.data_change_signals) {
      signal.connect(() => changes++)
    }
    mesh.vertices.get("x")[0] = 5
    mesh.cells.get("vertices")[0] = [1, 0]
    mesh.change.emit()

    expect(changes).to.be.equal(1)
    expect(mesh.get("xs")).to.be.equal([[1, 5]])
    expect(mesh.get("geometry")).to.be.equal([{type: "Polygon", coordinates: [[[1, 2], [5, 0]]]}])
    expect(lookup.v_compute(mesh)).to.be.equal([[1, 5]])
  })

  it("invalidates expressions evaluated against the cell axis", () => {
    const source = MeshDataSource.create({
      vertices: {x: [10, 20, 30], y: [0, 0, 0]},
      cells: [[0, 1]],
    })
    const lookup = IndexedLookup.create({source: source.vertices, field: "x", indices: "vertices"})

    expect(lookup.v_compute(source)).to.be.equal([[10, 20]])
    expect(lookup.v_compute(source)).to.be.equal([[10, 20]])

    expect(source.cells).to.be.instanceof(ColumnDataSource)
    const cells = source.cells as ColumnDataSource
    cells.data = {vertices: [[1, 2]]}

    expect(lookup.v_compute(source)).to.be.equal([[20, 30]])
  })

  it("doesn't forward vertex patch indices as cell indices", () => {
    const source = MeshDataSource.create({
      vertices: {x: [0, 1, 2], y: [0, 0, 0]},
      cells: [[0, 1], [1, 2]],
    })
    const changes: {path?: string[], indices?: number[]}[] = []
    source.data_changed.connect((change) => changes.push(change))

    expect(source.vertices).to.be.instanceof(ColumnDataSource)
    const vertices = source.vertices as ColumnDataSource
    vertices.patch({x: [[1, 10]]})

    expect(changes.length).to.be.above(0)
    expect(changes.at(-1)?.indices).to.be.undefined
  })
})
