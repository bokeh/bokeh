import {expect} from "#framework/assertions"

import type {SkirtGeometry} from "@bokehjs/core/util/polygon"
import {
  PolygonTopology, coordinates, is_affine_remap, simple_ring_indices, subdivide_contour, try_create_polygon_topology,
} from "@bokehjs/models/glyphs/webgl/polygon"
import {libtess, with_upstream_mesh_operations} from "@bokehjs/models/glyphs/webgl/tessellator"

const {abs, cos, floor, fround, imul, max, min, PI, sin, sqrt} = Math

describe("polygon topology helpers", () => {
  it("should gather indexed coordinate pairs in order", () => {
    expect(coordinates([2, 0, 2], [10, 11, 20, 21, 30, 31])).to.be.equal([30, 31, 10, 11, 30, 31])
  })

  it("should preserve contour winding when recursively subdividing long contours", () => {
    const indices = Array.from({length: 20_000}, (_, i) => i)
    const contours = [...subdivide_contour(indices)]
    expect(contours.length).to.be.above(1)
    expect(contours.every((contour) => contour.length >= 3 && contour.length <= 128)).to.be.equal(true)

    function directed_edges(cycles: number[][]): [string, number][] {
      const edges = new Map<string, number>()
      for (const cycle of cycles) {
        for (let i = 0, n = cycle.length; i < n; i++) {
          const a = cycle[i], b = cycle[(i + 1) % cycle.length]
          const key = a < b ? `${a}:${b}` : `${b}:${a}`
          const direction = a < b ? 1 : -1
          edges.set(key, (edges.get(key) ?? 0) + direction)
        }
      }
      return [...edges].filter(([_, count]) => count != 0).sort(([a], [b]) => a.localeCompare(b))
    }

    // Synthetic closing chords occur in both directions and cancel, leaving
    // exactly the directed edges of the original contour.
    expect(directed_edges(contours)).to.be.equal(directed_edges([indices]))
  })

  it("should split at the contour-size boundary without losing the tail", () => {
    const indices = Array.from({length: 129}, (_, i) => i)
    expect([...subdivide_contour(indices)]).to.be.equal([
      indices.slice(0, 128),
      [0, 127, 128],
    ])
  })

  it("should identify small simple rings without accepting crossings", () => {
    expect(simple_ring_indices(square(0, 0, 10))).to.be.equal([0, 1, 2, 3])
    expect(simple_ring_indices([0, 0, 5, 0, 5, 0, 5, 5, 0, 5, 0, 0])).to.be.equal([0, 1, 3, 4])
    expect(simple_ring_indices([0, 0, 10, 0, 4, 4, 10, 10, 0, 10])).to.be.equal([0, 1, 2, 3, 4])
    expect(simple_ring_indices([0, 0, 10, 10, 0, 10, 10, 0])).to.be.null
    expect(simple_ring_indices([0, 0, 10, 0, 5, 0, 10, 10, 0, 10])).to.be.null
  })

  it("should match a brute-force intersection check for randomized rings", () => {
    const random = random_generator(0x5eed)
    const intersects = (ring: number[], a: number, b: number, c: number, d: number) => {
      const cross = (i: number, j: number, k: number) =>
        (ring[2*j] - ring[2*i])*(ring[2*k + 1] - ring[2*i + 1]) -
        (ring[2*j + 1] - ring[2*i + 1])*(ring[2*k] - ring[2*i])
      const on_segment = (i: number, j: number, k: number) =>
        ring[2*k] >= min(ring[2*i], ring[2*j]) && ring[2*k] <= max(ring[2*i], ring[2*j]) &&
        ring[2*k + 1] >= min(ring[2*i + 1], ring[2*j + 1]) &&
        ring[2*k + 1] <= max(ring[2*i + 1], ring[2*j + 1])
      const abc = cross(a, b, c), abd = cross(a, b, d)
      const cda = cross(c, d, a), cdb = cross(c, d, b)
      return abc*abd < 0 && cda*cdb < 0 || abc == 0 && on_segment(a, b, c) ||
        abd == 0 && on_segment(a, b, d) || cda == 0 && on_segment(c, d, a) ||
        cdb == 0 && on_segment(c, d, b)
    }

    for (let iteration = 0; iteration < 500; iteration++) {
      const n = 3 + floor(22*random())
      const ring = Array.from({length: 2*n}, () => floor(1000*random()))
      let simple = true
      for (let i = 0; i < n && simple; i++) {
        const i1 = (i + 1) % n
        for (let j = i + 1; j < n; j++) {
          const j1 = (j + 1) % n
          if (j != i1 && j1 != i && intersects(ring, i, i1, j, j1)) {
            simple = false
            break
          }
        }
      }
      expect(simple_ring_indices(ring) != null).to.be.equal(simple)
    }
  })

  it("should distinguish affine coordinate remaps from nonlinear ones", () => {
    const source = [0, 0, 1, 2, 2, 4]
    expect(is_affine_remap(source, [10, 5, 13, 9, 16, 13])).to.be.equal(true)
    expect(is_affine_remap(source, [10, 5, 13, 9, 17, 13])).to.be.equal(false)
    expect(is_affine_remap(source, [10, 5, 13, 9])).to.be.equal(false)
    expect(is_affine_remap(source, [10, 5, 13, 9, 16, 13, 19, 17])).to.be.equal(false)

    const vertical = [2, 0, 2, 1, 2, 2]
    expect(is_affine_remap(vertical, [8, 10, 8, 7, 8, 4])).to.be.equal(true)
    expect(is_affine_remap(vertical, [8, 10, 9, 7, 8, 4])).to.be.equal(false)

    const data = [0, 0, 0.3, 0.7, 1.1, -0.2, 3.7, 2.4]
    const float32_source = data.map((v, i) => fround((i % 2 == 0 ? 17 : -23) + 31*v))
    const float32_mapped = data.map((v, i) => fround((i % 2 == 0 ? -11 : 29) + 19*v))
    expect(is_affine_remap(float32_source, float32_mapped)).to.be.equal(true)
  })

})

function area(geometries: SkirtGeometry[]): number {
  let area = 0
  for (const {positions, indices} of geometries) {
    for (let i = 0, n = indices.length; i < n; i += 3) {
      const a = 2*indices[i], b = 2*indices[i + 1], c = 2*indices[i + 2]
      area += abs((positions[b] - positions[a])*(positions[c + 1] - positions[a + 1]) -
                      (positions[c] - positions[a])*(positions[b + 1] - positions[a + 1])) / 2
    }
  }
  return area
}

function covers(geometries: SkirtGeometry[], x: number, y: number): boolean {
  for (const {positions, indices} of geometries) {
    for (let i = 0, n = indices.length; i < n; i += 3) {
      const a = 2*indices[i], b = 2*indices[i + 1], c = 2*indices[i + 2]
      const ax = positions[a], ay = positions[a + 1]
      const bx = positions[b], by = positions[b + 1]
      const cx = positions[c], cy = positions[c + 1]
      const det = (bx - ax)*(cy - ay) - (cx - ax)*(by - ay)
      if (abs(det) < 1e-12) {
        continue
      }
      const u = ((x - ax)*(cy - ay) - (cx - ax)*(y - ay)) / det
      const v = ((bx - ax)*(y - ay) - (x - ax)*(by - ay)) / det
      if (u >= 0 && v >= 0 && u + v <= 1) {
        return true
      }
    }
  }
  return false
}

function square(x: number, y: number, size: number): number[] {
  return [x, y, x + size, y, x + size, y + size, x, y + size]
}

function triangulate(rings: number[][]): SkirtGeometry[] {
  // Disable AA to check the exact filled region independently of its fringe.
  return new PolygonTopology(rings).geometries(rings, 0)
}

function random_generator(seed: number): () => number {
  return () => {
    seed |= 0
    seed = seed + 0x6D2B79F5 | 0
    let value = imul(seed ^ seed >>> 15, 1 | seed)
    value = value + imul(value ^ value >>> 7, 61 | value) ^ value
    return ((value ^ value >>> 14) >>> 0) / 4294967296
  }
}

describe("PolygonTopology", () => {
  it("should fill both lobes of a self-intersecting bow-tie", () => {
    const geometries = triangulate([[0, 0, 2, 2, 0, 2, 2, 0]])
    expect(area(geometries)).to.be.similar(2)
    expect(covers(geometries, 1, 0.25)).to.be.equal(true)
    expect(covers(geometries, 1, 1.75)).to.be.equal(true)
    expect(covers(geometries, 0.25, 1)).to.be.equal(false)
    expect(covers(geometries, 1.75, 1)).to.be.equal(false)
  })

  it("should fill every lobe of a sine curve crossing its baseline (issue #15453)", () => {
    const n = 500
    const xs = Array.from({length: n + 1}, (_, i) => 10*i/n)
    const ys = xs.map(sin)
    const ring = xs.flatMap((x) => [x, 0])
    for (let i = n; i >= 0; i--) {
      ring.push(xs[i], ys[i])
    }
    let expected_area = 0
    for (let i = 1; i <= n; i++) {
      const a = abs(ys[i - 1]), b = abs(ys[i])
      const height = ys[i - 1]*ys[i] < 0 ? (a*a + b*b)/(a + b) : a + b
      expected_area += (xs[i] - xs[i - 1])*height/2
    }

    const geometries = triangulate([ring])
    expect(area(geometries)).to.be.similar(expected_area, 1e-6)
    for (const x of [1, 4, 7, 9.9]) {
      expect(covers(geometries, x, sin(x)/2)).to.be.equal(true)
      expect(covers(geometries, x, -sin(x)/2)).to.be.equal(false)
    }
  })

  it("should exclude the overlap of intersecting rings under the even-odd rule", () => {
    const geometries = triangulate([square(0, 0, 10), square(5, 0, 10)])
    expect(area(geometries)).to.be.similar(100)
    expect(covers(geometries, 2, 5)).to.be.equal(true)
    expect(covers(geometries, 12, 5)).to.be.equal(true)
    expect(covers(geometries, 7, 5)).to.be.equal(false)
  })

  it("should preserve the fill when subdividing long self-intersecting contours", () => {
    const corners = [[0, 0], [200, 200], [0, 200], [200, 0]]
    const ring: number[] = []
    for (let i = 0, n = corners.length; i < n; i++) {
      const [x0, y0] = corners[i]
      const [x1, y1] = corners[(i + 1) % corners.length]
      for (let j = 0; j < 100; j++) {
        ring.push(x0 + (x1 - x0)*j/100, y0 + (y1 - y0)*j/100)
      }
    }
    const topology = new PolygonTopology([ring])
    const original = topology.geometries([ring], 0)
    expect(area(original)).to.be.similar(20_000)
    const mapped = ring.map((v, i) => i % 2 == 0 ? 13 - 3*v : 7 + 2*v)
    const geometries = topology.geometries([mapped], 0)
    expect(area(geometries)).to.be.similar(120_000)
    for (const [x, y, inside] of [[100, 25, true], [100, 175, true], [25, 100, false], [175, 100, false]] as const) {
      expect(covers(original, x, y)).to.be.equal(inside)
      expect(covers(geometries, 13 - 3*x, 7 + 2*y)).to.be.equal(inside)
    }
  })

  it("should preserve holes, nested islands, and disjoint rings", () => {
    const rings = [square(0, 0, 20), square(2, 2, 16), square(5, 5, 10), square(7, 7, 6), square(30, 0, 4)]
    const geometries = triangulate(rings)
    expect(geometries.length).to.be.equal(1)
    expect(area(geometries)).to.be.similar(224)
    expect(covers(geometries, 1, 1)).to.be.equal(true)
    expect(covers(geometries, 3, 3)).to.be.equal(false)
    expect(covers(geometries, 6, 6)).to.be.equal(true)
    expect(covers(geometries, 8, 8)).to.be.equal(false)
    expect(covers(geometries, 31, 1)).to.be.equal(true)
    expect(covers(geometries, 25, 1)).to.be.equal(false)
  })

  it("should match upstream mesh operations on randomized finite polygons", () => {
    const random = random_generator(0x15453)
    for (let iteration = 0; iteration < 200; iteration++) {
      const rings: number[][] = []
      const nrings = iteration % 4 == 0 ? 2 : 1
      for (let r = 0; r < nrings; r++) {
        const n = 3 + floor(17*random())
        const ring: number[] = []
        for (let i = 0; i < n; i++) {
          ring.push(100*random() + 10*r, 100*random() + 10*r)
        }
        if (iteration % 7 == 0) {
          ring.push(ring[0], ring[1])
        }
        rings.push(ring)
      }

      const adapted = triangulate(rings)
      const upstream = with_upstream_mesh_operations(() => triangulate(rings))
      expect(area(adapted)).to.be.similar(area(upstream), 1e-4)
      for (let sample = 0; sample < 25; sample++) {
        const x = 120*random() - 5
        const y = 120*random() - 5
        expect(covers(adapted, x, y)).to.be.equal(covers(upstream, x, y))
      }
    }
  })

  it("should skip a fill when libtess rejects an extreme coordinate", () => {
    const topology = try_create_polygon_topology([[0, 0, 1e151, 0, 0, 1]])
    expect(topology).to.be.null
  })

  it("should handle a hole touching the outer boundary", () => {
    const geometries = triangulate([square(0, 0, 10), square(0, 3, 4)])
    expect(area(geometries)).to.be.similar(84)
    expect(covers(geometries, 2, 5)).to.be.equal(false)
    expect(covers(geometries, 6, 5)).to.be.equal(true)
  })

  it("should preserve separate filled contours that touch at an intersection", () => {
    const rings = [
      [3, 5, 3, 7, 1, 4, 9, 5],
      [5, 0, 5, 5, 0, 0],
      [3, 5, 5, 3, 8, 7, 3, 9],
    ]
    const geometries = triangulate(rings)
    expect(covers(geometries, 3.56604, 4.62420)).to.be.equal(false)
    expect(covers(geometries, 4.8, 4.6)).to.be.equal(true)
  })

  it("should triangulate boundaries that touch their own edges without overlap", () => {
    const rings = [
      [9, 2, 4, 7, 5, 0, 8, 9, 2, 1],
      [9, 4, 6, 3, 8, 0],
      [2, 5, 8, 4, 0, 4],
    ]
    const geometries = triangulate(rings)
    const x = 6.044331181328744, y = 2.7202809555456042
    let count = 0
    for (const geometry of geometries) {
      for (let i = 0, n = geometry.indices.length; i < n; i += 3) {
        const triangle = {...geometry, indices: geometry.indices.slice(i, i + 3)}
        count += covers([triangle], x, y) ? 1 : 0
      }
    }
    expect(count).to.be.equal(1)
  })

  it("should keep mesh fill vertices aligned with their antialiased boundaries", () => {
    // The resolved boundary visits (3,4) twice. The mesh exposes both boundary
    // visits while its triangles share the same combined intersection vertex.
    const rings = [[3, 5, 2, 6, 7, 1, 4, 4, 0, 4, 3, 7, 9, 0, 7, 3, 3, 1].map((v) => 60*v)]
    const topology = new PolygonTopology(rings)
    const plain = topology.geometries(rings, 0)
    const antialiased = topology.geometries(rings)
    const {vertices, rings: boundaries, preserve_vertices} = (topology as unknown as {
      _groups: {vertices: number[], rings: number[][], preserve_vertices: boolean}[]
    })._groups[0]
    expect(vertices.length).to.be.equal(boundaries.reduce((count, ring) => count + ring.length, 0))
    expect(new Set(vertices).size).to.be.below(vertices.length)
    expect(preserve_vertices).to.be.equal(true)
    for (let i = 0, n = antialiased.length; i < n; i++) {
      const geometry = antialiased[i]
      const fill_vertices = geometry.edge_distance.findIndex((v) => v == 0)
      expect(fill_vertices).to.be.equal(vertices.length)
      expect(geometry.positions.slice(0, 2*fill_vertices)).to.be.equal(plain[i].positions.slice(0, 2*fill_vertices))
      expect([...geometry.positions].every(isFinite)).to.be.equal(true)
    }
  })

  it("should cancel coincident rings regardless of orientation", () => {
    const ring = square(0, 0, 10)
    const reversed = [0, 0, 0, 10, 10, 10, 10, 0]
    expect(triangulate([ring, ring])).to.be.equal([])
    expect(triangulate([ring, reversed])).to.be.equal([])
  })

  it("should ignore empty and degenerate contours", () => {
    const rings = [[], [1, 1], [0, 0, 1, 1], [0, 0, 1, 1, 2, 2], [1, 1, 1, 1, 1, 1]]
    expect(triangulate(rings)).to.be.equal([])
    expect(area(triangulate([...rings, square(0, 0, 10)]))).to.be.similar(100)
  })

  it("should retain fill topology when remapping intersection vertices", () => {
    // Repeat a closing vertex to exercise coincident-vertex combination too.
    const rings = [[0, 0, 2, 2, 0, 2, 2, 0, 0, 0]]
    const topology = new PolygonTopology(rings)
    const original = topology.geometries(rings, 0)
    const mapped = rings.map((ring) => ring.map((v, i) => i % 2 == 0 ? 13 - 3*v : 7 + 2*v))
    const geometries = topology.geometries(mapped, 0)
    expect(topology.matches(mapped)).to.be.equal(true)
    expect(geometries.map(({indices}) => indices)).to.be.equal(original.map(({indices}) => indices))
    expect(area(geometries)).to.be.similar(12)
    expect(covers(geometries, 10, 7.5)).to.be.equal(true)
    expect(covers(geometries, 10, 10.5)).to.be.equal(true)
    expect(covers(geometries, 12.25, 9)).to.be.equal(false)
    expect(covers(geometries, 7.75, 9)).to.be.equal(false)
  })

  it("should reject structural and nonlinear changes to source rings", () => {
    const rings = [square(0, 0, 10), square(20, 0, 10)]
    const topology = new PolygonTopology(rings)
    expect(topology.matches(rings)).to.be.equal(true)
    expect(topology.matches([rings[0]])).to.be.equal(false)
    expect(topology.matches([rings[0], rings[1].slice(2)])).to.be.equal(false)
    expect(topology.matches([rings[0], [...rings[1], 20, 0]])).to.be.equal(false)

    const affine = rings.map((ring) => ring.map((v, i) => i % 2 == 0 ? 5 - 2*v : 3 + 4*v))
    expect(topology.matches(affine)).to.be.equal(true)
    affine[1][4] += 1
    expect(topology.matches(affine)).to.be.equal(false)
  })

  it("should bound mesh relabeling for a large contour with many touching regions", () => {
    type Point = [number, number]
    const points: Point[] = []
    function koch([x0, y0]: Point, [x1, y1]: Point, depth: number): void {
      if (depth == 0) {
        points.push([x0, y0])
        return
      }
      const a: Point = [x0 + (x1 - x0)/3, y0 + (y1 - y0)/3]
      const b: Point = [x0 + 2*(x1 - x0)/3, y0 + 2*(y1 - y0)/3]
      const tip: Point = [(a[0] + b[0])/2 + sqrt(3)*(y0 - y1)/6,
                          (a[1] + b[1])/2 + sqrt(3)*(x1 - x0)/6]
      koch([x0, y0], a, depth - 1)
      koch(a, tip, depth - 1)
      koch(tip, b, depth - 1)
      koch(b, [x1, y1], depth - 1)
    }
    const vertices = Array.from({length: 3}, (_, i): Point =>
      [200*cos(PI/2 + i*2*PI/3), 200*sin(PI/2 + i*2*PI/3)])
    for (let i = 0, n = vertices.length; i < n; i++) {
      koch(vertices[i], vertices[(i + 1) % vertices.length], 5)
    }
    const ring = points.flatMap(([x, y]) => [fround(260 + x), fround(260 - y)])

    // Count work instead of timing it: the upstream mesh operations perform
    // over a million face assignments for these 3,072 vertices.
    const {mesh} = libtess
    const make_edge = mesh.makeEdgePair_
    let assignments = 0
    mesh.makeEdgePair_ = (next: Parameters<typeof make_edge>[0]) => {
      const edge = make_edge(next)
      for (const e of [edge, edge.sym]) {
        let face = e.lFace
        Object.defineProperty(e, "lFace", {
          get: () => face,
          set: (replacement: typeof face) => {
            face = replacement
            assignments++
          },
        })
      }
      return edge
    }
    try {
      new PolygonTopology([ring])
    } finally {
      mesh.makeEdgePair_ = make_edge
    }
    expect(assignments).to.be.above(0)
    expect(assignments).to.be.below(100*points.length)
  })

  it("should bound added vertices when subdivision chords cross a jagged contour", () => {
    const n = 4096
    const ring: number[] = []
    for (let i = 0; i < n; i++) {
      const angle = 2*PI*i/n
      const radius = i % 2 == 0 ? 200 : 40
      ring.push(260 + radius*cos(angle), 260 + radius*sin(angle))
    }
    const topology = new PolygonTopology([ring])
    const geometry = topology.geometries([ring], 0)[0]
    const {length: combined} = (topology as unknown as {_combined: unknown[]})._combined

    expect(combined).to.be.below(2*n)
    expect(geometry.nvertices).to.be.below(5*n)
  })

  it("should write identical geometry via write_geometries and geometries with offsets and null elements", () => {
    const cases: number[][][] = [
      [square(0, 0, 20)],
      [square(0, 0, 40), square(10, 10, 10)],
      [[0, 0, 20, 20, 20, 0, 0, 20]],
    ]

    for (const rings of cases) {
      const topology = new PolygonTopology(rings)
      const expected_groups = topology.geometries(rings)

      let expected_verts = 0
      let expected_elems = 0
      for (const geom of expected_groups) {
        expected_verts += geom.nvertices
        expected_elems += geom.indices.length
      }
      expect(topology.nvertices).to.be.equal(expected_verts)
      expect(topology.nelements).to.be.equal(expected_elems)

      const pos_offset = 6
      const ed_offset = 3
      const elem_offset = 4
      const vertex_offset = 7
      const pos = new Float32Array(pos_offset + expected_verts * 2).fill(-1)
      const ed = new Float32Array(ed_offset + expected_verts).fill(-1)
      const elem = new Uint32Array(elem_offset + expected_elems).fill(999)

      topology.write_geometries(rings, pos, pos_offset, ed, ed_offset, elem, elem_offset, vertex_offset)

      let p_off = pos_offset
      let e_off = ed_offset
      let i_off = elem_offset
      let v_off = vertex_offset
      for (const geom of expected_groups) {
        expect([...pos.subarray(p_off, p_off + geom.positions.length)]).to.be.equal([...geom.positions])
        expect([...ed.subarray(e_off, e_off + geom.edge_distance.length)]).to.be.equal([...geom.edge_distance])
        const n = geom.indices.length
        const shifted = new Uint32Array(n)
        for (let k = 0; k < n; k++) {
          shifted[k] = geom.indices[k] + v_off
        }
        expect([...elem.subarray(i_off, i_off + n)]).to.be.equal([...shifted])
        p_off += geom.positions.length
        e_off += geom.edge_distance.length
        i_off += n
        v_off += geom.nvertices
      }

      // Calling with elem_out = null writes positions and edge_distance without touching indices.
      const pos2 = new Float32Array(pos_offset + expected_verts * 2).fill(-1)
      const ed2 = new Float32Array(ed_offset + expected_verts).fill(-1)
      topology.write_geometries(rings, pos2, pos_offset, ed2, ed_offset, null, elem_offset, vertex_offset)
      expect(pos2).to.be.equal(pos)
      expect(ed2).to.be.equal(ed)
    }
  })
})
