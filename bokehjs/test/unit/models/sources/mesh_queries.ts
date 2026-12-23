import {spy} from "sinon"
import {expect} from "#framework/assertions"
import {restorable} from "#framework/util"
import {check_2_segments_intersect} from "@bokehjs/core/hittest"
import {range} from "@bokehjs/core/util/array"
import {Random} from "@bokehjs/core/util/random"
import {SpatialIndex} from "@bokehjs/core/util/spatial"

import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import {MeshDataSource} from "@bokehjs/models/sources/mesh_data_source"

describe("MeshDataSource queries", () => {
  describe("vertex_indices()", () => {
    for (const single of [false, true]) {
      it(`protects the cache when editing ${single ? "one row" : "all rows"}`, () => {
        const mesh = MeshDataSource.create({vertices: [[0, 0], [2, 0], [1, 1]], cells: [[2, 0, 1]]})
        if (single) {
          mesh.vertex_indices(0).reverse()
        } else {
          const rows = mesh.vertex_indices()
          rows[0][0] = 1
          rows.pop()
        }
        expect(mesh.vertex_indices()).to.be.equal([[2, 0, 1]])
        expect(mesh.get("xs")).to.be.equal([[1, 0, 2]])
      })
    }

    it("preserves the positions of omitted and empty cells", () => {
      const mesh = MeshDataSource.create({
        vertices: [[0, 0], [1, 0]], cells: [[0, 2], [], [1, 0]], invalid_references: "omit",
      })
      expect(mesh.vertex_indices()).to.be.equal([[], [], [1, 0]])
      expect(mesh.vertex_indices(0)).to.be.equal([])
    })

    for (const i of [-1, 0.5, 3]) {
      it(`rejects cell index ${i} even under the omit policy`, () => {
        const mesh = MeshDataSource.create({cells: [[], [], []], invalid_references: "omit"})
        expect(() => mesh.vertex_indices(i)).to.throw(RangeError, "unknown mesh cell")
      })
    }
  })

  describe("edges()", () => {
    for (const [kind, cells, expected] of [
      ["empty cells and self loops", [[], [1], [1, 1]], []],
      ["two-vertex cells", [[2, 1], [1, 2]], [[2, 1]]],
      ["implicit closure", [[0, 1, 2]], [[0, 1], [1, 2], [2, 0]]],
      ["explicit closure", [[0, 1, 2, 0]], [[0, 1], [1, 2], [2, 0]]],
      ["omitted cells", [[0, 1, 99], [2, 1]], [[2, 1]]],
    ] satisfies [string, number[][], [number, number][]][]) {
      it(`yields each undirected edge once for ${kind}`, () => {
        const mesh = MeshDataSource.create({vertices: [[0, 0], [1, 0], [1, 1]], cells, invalid_references: "omit"})
        expect([...mesh.edges()]).to.be.equal(expected)
      })
    }

    it("closes polygon edges, skipping repeated vertices and reversed duplicates", () => {
      const mesh = MeshDataSource.create({
        vertices: [[0, 0], [1, 0], [1, 1], [0, 1], [2, 0]],
        cells: [[0, 1, 1, 2, 3, 0], [2, 1, 4], [], [0]],
      })
      expect([...mesh.edges()]).to.be.equal([[0, 1], [1, 2], [2, 3], [3, 0], [1, 4], [4, 2]])
    })
  })

  describe("edge_cells()", () => {
    function shared_edge() {
      return MeshDataSource.create({
        vertices: [[0, 0], [1, 0], [1, 1], [0, 1], [2, 1]],
        cells: [[0, 1, 2, 3], [2, 1, 4], [1, 2, 99], [1, 1, 2, 1]],
        invalid_references: "omit",
      })
    }

    for (const [a, b, expected] of [
      [0, 2, []], [1, 1, []], [2, 99, []], [3, 0, [0]], [1, 2, [0, 1, 3]],
    ] satisfies [number, number, number[]][]) {
      it(`finds distinct cells for ${a} and ${b} in either direction`, () => {
        const mesh = shared_edge()
        expect(mesh.edge_cells(a, b)).to.be.equal(expected)
        expect(mesh.edge_cells(b, a)).to.be.equal(expected)
      })
    }

    it("returns a copy of the adjacent rows", () => {
      const mesh = shared_edge()
      mesh.edge_cells(1, 2).pop()
      expect(mesh.edge_cells(2, 1)).to.be.equal([0, 1, 3])
    })

    it("renumbers adjacent cells after a stream with rollover", () => {
      const cells = ColumnDataSource.create({data: {vertices: [[0, 1], [1, 2]]}})
      const mesh = MeshDataSource.create({vertices: [[0, 0], [1, 0], [1, 1]], cells})
      expect(mesh.edge_cells(1, 2)).to.be.equal([1])
      cells.stream({vertices: [[0, 2]]}, 2)
      expect(mesh.edge_cells(0, 1)).to.be.equal([])
      expect(mesh.edge_cells(1, 2)).to.be.equal([0])
      expect(mesh.edge_cells(0, 2)).to.be.equal([1])
    })

    it("invalidates cached adjacency when switching to strict references", () => {
      const mesh = shared_edge()
      mesh.edge_cells(1, 2)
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

  describe("edge_intersections()", () => {
    it("matches a full scan for vertex and off-grid cuts after spatial reordering", () => {
      // A triangle strip long enough to span several index nodes.
      const random = new Random(1)
      const xs = range(17).flatMap((x) => [x, x])
      const ys = xs.map((_, i) => i%2 + random.float())
      const cells = range(xs.length - 2).map((i) => i%2 == 0 ? [i, i+1, i+2] : [i+1, i, i+2])
      const mesh = MeshDataSource.create({vertices: {x: xs, y: ys}, cells})

      function check(...cut: [number, number, number, number]) {
        const expected: MeshDataSource.EdgeIntersection[] = []
        for (const [a, b] of mesh.edges()) {
          const {hit, x, y, t, u} = check_2_segments_intersect(...cut, xs[a], ys[a], xs[b], ys[b], "closed")
          if (hit) {
            expected.push({a, b, x, y, t, u})
          }
        }
        expect(mesh.edge_intersections(...cut)).to.be.equal(expected.sort((a, b) => a.t - b.t))
      }

      for (const i of range(xs.length)) {
        const j = xs.length - 1 - i
        check(xs[i], ys[i], xs[j], ys[j])
        check(18*random.float() - 1, 4*random.float() - 1, 18*random.float() - 1, 4*random.float() - 1)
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

    for (const [kind, cut, expected] of [
      ["incident edges", [-1, -1, 0, 0], [[0, 1], [2, 0]]],
      ["collinear overlap", [0.1, 0, 0.9, 0], []],
      ["zero length", [0, 0, 0, 0], []],
      ["outside x bounds", [-2, 0.5, -1, 0.5], []],
      ["outside y bounds", [-1, 2, 1, 2], []],
    ] satisfies [string, [number, number, number, number], number[][]][]) {
      it(`handles ${kind}`, () => {
        const mesh = MeshDataSource.create({vertices: [[0, 0], [1, 0], [0, 1]], cells: [[0, 1, 2]]})
        expect(mesh.edge_intersections(...cut).map(({a, b}) => [a, b])).to.be.equal(expected)
      })
    }

    it("keeps both incident edges when the section ends at a decimal vertex", () => {
      const mesh = MeshDataSource.create({vertices: [[0, 1], [0.9, 0.3], [1, 1]], cells: [[0, 1, 2]]})
      const hits = mesh.edge_intersections(0.1, 0.1, 0.9, 0.3)
      expect(hits.map(({a, b, t, u}) => [a, b, t, u])).to.be.equal([[0, 1, 1, 1], [1, 2, 1, 0]])
      expect(mesh.edge_intersections(0.1, 0.1, 0.9, 0.3 - Number.EPSILON)).to.be.equal([])
    })

    for (const cell of [[0, 1, 2], [2, 1, 0]]) {
      it(`keeps a crossing near a vertex inside an oblique section for [${cell}]`, () => {
        const vertices = [[0, 1], [1, 0.3], [1, 0]]
        const mesh = MeshDataSource.create({vertices, cells: [cell]})
        const hits = mesh.edge_intersections(0, 0, 3, 0.9)
        expect(hits.map(({x}) => x)).to.be.similar([1/1.3, 1])
      })
    }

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

    it("keeps finite edges after empty, omitted, and non-finite cells", () => {
      const mesh = MeshDataSource.create({
        vertices: [[NaN, 0], [0, Infinity], [0, 0], [2, 0]],
        cells: [[], [0, 4], [0, 1], [0, 2, 3]],
        invalid_references: "omit",
      })
      expect(mesh.edge_intersections(1, -1, 1, 1)).to.be.equal([{a: 2, b: 3, x: 1, y: 0, t: 0.5, u: 0.5}])
    })
  })

  describe("cell spatial index", () => {
    function section() {
      const vertices = ColumnDataSource.create({data: {x: [0, 1, 4], y: [0, 0, 0], X: [0, 4, 1], id: [0, 2, 1]}})
      const cells = ColumnDataSource.create({data: {vertices: [[0, 1]], other: [[2, 0]]}})
      const mesh = MeshDataSource.create({vertices, cells})
      const crossings = () => mesh.edge_intersections(2, -1, 2, 1).map(({a, b}) => [a, b])
      return {mesh, vertices, cells, crossings}
    }

    it("rebuilds the index when y_field changes", () => {
      const mesh = MeshDataSource.create({vertices: {x: [0, 0], y: [0, 1], Y: [0, 4]}, cells: [[0, 1]]})
      const crossings = () => mesh.edge_intersections(-1, 2, 1, 2)
      expect(crossings()).to.be.equal([])
      mesh.y_field = "Y"
      expect(crossings()).to.be.equal([{a: 0, b: 1, x: 0, y: 2, t: 0.5, u: 0.5}])
    })

    for (const vertex_id_field of [null, "id"]) {
      it(`indexes a restored cell after streaming a missing vertex with vertex_id_field=${vertex_id_field}`, () => {
        const {mesh, vertices, cells, crossings} = section()
        mesh.setv({vertex_id_field, invalid_references: "omit"})
        const missing = vertex_id_field == null ? 3 : 30
        cells.patch({vertices: [[0, [0, missing]]]})
        expect(crossings()).to.be.equal([])
        expect(mesh.edge_cells(0, 3)).to.be.equal([])

        vertices.stream({x: [4], y: [0], X: [4], id: [30]})
        expect(crossings()).to.be.equal([[0, 3]])
        expect(mesh.edge_cells(0, 3)).to.be.equal([0])
      })
    }

    for (const child of ["vertices", "cells"] as const) {
      it(`finds new crossings after in-place edits to ${child}`, () => {
        const {mesh, vertices, cells, crossings} = section()
        expect(crossings()).to.be.equal([])
        if (child == "vertices") {
          vertices.get("x")[1] = 4
        } else {
          cells.get("vertices")[0] = [0, 2]
        }
        mesh[child].change.emit()
        expect(crossings()).to.be.equal(child == "vertices" ? [[0, 1]] : [[0, 2]])
      })
    }

    it("builds lazily and reuses the index between edits", () => {
      using finish = restorable(spy(SpatialIndex.prototype, "finish"))
      const {mesh, vertices, crossings} = section()
      mesh.vertex_indices()
      expect(finish.callCount).to.be.equal(0)
      crossings()
      mesh.edge_intersections(0.5, -1, 0.5, 1)
      expect(finish.callCount).to.be.equal(1)
      vertices.patch({x: [[1, 4]]})
      crossings()
      expect(finish.callCount).to.be.equal(2)
    })

    for (const [kind, edit, expected] of [
      ["vertex patch", ({vertices}) => vertices.patch({x: [[1, 4]]}), [0, 1]],
      ["cell patch", ({cells}) => cells.patch({vertices: [[0, [2, 0]]]}), [2, 0]],
      ["cell stream", ({cells}) => cells.stream({vertices: [[2, 0]], other: [[0, 1]]}), [2, 0]],
      ["x_field", ({mesh}) => { mesh.x_field = "X" }, [0, 1]],
      ["vertex_id_field", ({mesh}) => { mesh.vertex_id_field = "id" }, [0, 2]],
      ["connectivity_field", ({mesh}) => { mesh.connectivity_field = "other" }, [2, 0]],
    ] satisfies [string, (data: ReturnType<typeof section>) => void, number[]][]) {
      it(`finds edges moved into a section by changing ${kind}`, () => {
        const data = section()
        expect(data.crossings()).to.be.equal([])
        edit(data)
        expect(data.crossings()).to.be.equal([expected])
      })
    }
  })
})
