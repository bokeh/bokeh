import {libtess} from "./tessellator"
import type {Mesh, MeshHalfEdge} from "libtess/libtess.cat.js"
import earcut from "earcut"

import type {SkirtGeometry} from "core/util/polygon"
import {generate_skirt_geometry, write_skirt_geometry, POLYGON_AA_WIDTH} from "core/util/polygon"
import {logger} from "core/logging"

const {abs, ceil, floor, max, min, sign, sqrt} = Math

let scratch_coords = new Float64Array(256)
let scratch_flat = new Float64Array(256)
const scratch_ring_bufs: Float64Array[] = []
const scratch_ring_lens: number[] = []

function flatten_rings_into_scratch(rings: number[][], extra: number = 0): number {
  let total = 0
  for (let r = 0, nr = rings.length; r < nr; r++) {
    total += rings[r].length
  }
  const needed = total + extra
  if (scratch_coords.length < needed) {
    scratch_coords = new Float64Array(needed)
  }
  let off = 0
  for (let r = 0, nr = rings.length; r < nr; r++) {
    const ring = rings[r]
    for (let i = 0, n = ring.length; i < n; i++) {
      scratch_coords[off++] = ring[i]
    }
  }
  return total
}

function gather_coords_into(indices: number[], coords: ArrayLike<number>, dst: Float64Array): void {
  for (let i = 0, n = indices.length; i < n; i++) {
    const idx = indices[i]
    dst[2*i] = coords[2*idx]
    dst[2*i + 1] = coords[2*idx + 1]
  }
}

type CombinedVertex = {
  sources: number[]
  weights: number[]
}

type PolygonGroup = {
  rings: number[][]
  vertices: number[]
  tri_indices: number[]
  canonical_orientation: boolean
  preserve_vertices: boolean
}

export function coordinates(indices: number[], coords: number[]): number[] {
  const ring = new Array<number>(2*indices.length)
  for (let i = 0, n = indices.length; i < n; i++) {
    ring[2*i] = coords[2*indices[i]]
    ring[2*i + 1] = coords[2*indices[i] + 1]
  }
  return ring
}

export function* subdivide_contour(indices: number[]): Generator<number[]> {
  // Long initial faces cause quadratic relabeling in the tessellator. Split
  // them into short arcs and a contour through the arc endpoints. Every added
  // chord occurs twice in opposite directions, preserving the original winding.
  const max_vertices = 128
  while (indices.length > max_vertices) {
    const backbone = [indices[0]]
    for (let start = 0; start < indices.length - 1; start += max_vertices - 1) {
      const end = min(start + max_vertices - 1, indices.length - 1)
      const arc = indices.slice(start, end + 1)
      if (arc.length >= 3) {
        yield arc
      }
      backbone.push(indices[end])
    }
    indices = backbone
  }
  yield indices
}

function orientation(a: number, b: number, c: number, ring: number[]): number {
  const abx = ring[2*b] - ring[2*a]
  const aby = ring[2*b + 1] - ring[2*a + 1]
  const acx = ring[2*c] - ring[2*a]
  const acy = ring[2*c + 1] - ring[2*a + 1]
  const cross = abx*acy - aby*acx
  const error = 8*Number.EPSILON*(abs(abx*acy) + abs(aby*acx))
  return abs(cross) <= error ? 0 : sign(cross)
}

function on_segment(a: number, b: number, p: number, ring: number[]): boolean {
  const x = ring[2*p], y = ring[2*p + 1]
  return x >= min(ring[2*a], ring[2*b]) && x <= max(ring[2*a], ring[2*b]) &&
    y >= min(ring[2*a + 1], ring[2*b + 1]) && y <= max(ring[2*a + 1], ring[2*b + 1])
}

function segments_intersect(a: number, b: number, c: number, d: number, ring: number[]): boolean {
  const abc = orientation(a, b, c, ring)
  const abd = orientation(a, b, d, ring)
  const cda = orientation(c, d, a, ring)
  const cdb = orientation(c, d, b, ring)
  if (abc*abd < 0 && cda*cdb < 0) {
    return true
  }
  return abc == 0 && on_segment(a, b, c, ring) || abd == 0 && on_segment(a, b, d, ring) ||
    cda == 0 && on_segment(c, d, a, ring) || cdb == 0 && on_segment(c, d, b, ring)
}

/** Return source indices when a small ring is simple enough to triangulate directly. */
export function simple_ring_indices(ring: number[]): number[] | null {
  const max_vertices = 4096
  const indices: number[] = []
  for (let i = 0; i < ring.length / 2; i++) {
    const previous = indices.at(-1)
    if (previous == null || ring[2*i] != ring[2*previous] || ring[2*i + 1] != ring[2*previous + 1]) {
      indices.push(i)
    }
  }
  if (indices.length > 1) {
    const first = indices[0], last = indices.at(-1)!
    if (ring[2*first] == ring[2*last] && ring[2*first + 1] == ring[2*last + 1]) {
      indices.pop()
    }
  }
  if (indices.length < 3 || indices.length > max_vertices) {
    return null
  }

  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  for (const index of indices) {
    const x = ring[2*index], y = ring[2*index + 1]
    if (!isFinite(x + y) || abs(x) > 1e150 || abs(y) > 1e150) {
      return null
    }
    x0 = min(x0, x)
    y0 = min(y0, y)
    x1 = max(x1, x)
    y1 = max(y1, y)
  }
  if (x0 == x1 || y0 == y1) {
    return null
  }

  for (let i = 0, n = indices.length; i < n; i++) {
    const previous = indices[(i + indices.length - 1) % indices.length]
    const current = indices[i]
    const next = indices[(i + 1) % indices.length]
    if (orientation(previous, current, next, ring) == 0) {
      const ax = ring[2*previous] - ring[2*current]
      const ay = ring[2*previous + 1] - ring[2*current + 1]
      const bx = ring[2*next] - ring[2*current]
      const by = ring[2*next + 1] - ring[2*current + 1]
      if (ax*bx + ay*by > 0) {
        return null
      }
    }
  }

  // A conservative uniform grid avoids comparing every pair of edges. Every
  // segment is entered into each cell touched by its bounding box, so crossing
  // segments are always tested together; false positives only select the
  // robust tessellation path.
  const grid_size = ceil(sqrt(indices.length))
  const cells = Array.from({length: grid_size*grid_size}, () => new Array<number>())
  const checked = new Int32Array(indices.length)
  const cell_index = (value: number, low: number, high: number) =>
    min(grid_size - 1, floor(grid_size*(value - low)/(high - low)))
  for (let i = 0, n = indices.length; i < n; i++) {
    const i1 = (i + 1) % indices.length
    const a = indices[i], b = indices[i1]
    const ix0 = cell_index(min(ring[2*a], ring[2*b]), x0, x1)
    const ix1 = cell_index(max(ring[2*a], ring[2*b]), x0, x1)
    const iy0 = cell_index(min(ring[2*a + 1], ring[2*b + 1]), y0, y1)
    const iy1 = cell_index(max(ring[2*a + 1], ring[2*b + 1]), y0, y1)
    for (let iy = iy0; iy <= iy1; iy++) {
      for (let ix = ix0; ix <= ix1; ix++) {
        const cell = cells[iy*grid_size + ix]
        for (const j of cell) {
          if (checked[j] == i + 1) {
            continue
          }
          checked[j] = i + 1
          const j1 = (j + 1) % indices.length
          if (j1 != i && i1 != j && segments_intersect(a, b, indices[j], indices[j1], ring)) {
            return null
          }
        }
        cell.push(i)
      }
    }
  }
  return indices
}

export function is_affine_remap(source: ArrayLike<number>, mapped: ArrayLike<number>, len: number = mapped.length): boolean {
  if (source.length != len) {
    return false
  }
  for (const offset of [0, 1]) {
    if (len <= offset) {
      continue
    }
    const first = offset
    let second = offset + 2
    while (second < len && source[second] == source[first]) {
      second += 2
    }
    if (second >= len) {
      for (let i = offset + 2; i < len; i += 2) {
        if (mapped[i] != mapped[first]) {
          return false
        }
      }
      continue
    }
    const scale = (mapped[second] - mapped[first])/(source[second] - source[first])
    const shift = mapped[first] - scale*source[first]
    for (let i = offset; i < len; i += 2) {
      const expected = scale*source[i] + shift
      // Screen coordinates are stored as float32, so an affine remap can pick
      // up rounding at both the source and destination mapping stages.
      const tolerance = 1e-6*max(1, abs(expected), abs(mapped[i]))
      if (abs(expected - mapped[i]) > tolerance) {
        return false
      }
    }
  }
  return true
}

/** Resolve an even-odd polygon into simple boundaries and cache its triangulation.
 *  Source vertex indices and intersection weights allow the same topology to be
 *  reused under affine screen mappings, including reversed axes. */
export class PolygonTopology {
  private readonly _ring_lengths: number[]
  private readonly _source_coords: number[]
  private readonly _combined: CombinedVertex[] = []
  private readonly _groups: PolygonGroup[]
  readonly nvertices: number
  readonly nelements: number

  constructor(rings: number[][]) {
    this._ring_lengths = rings.map((ring) => ring.length)
    const coords = rings.flat()
    this._source_coords = coords.slice()
    const {gluEnum, windingRule} = libtess
    const combine = ([x, y]: [number, number, number], data: (number | null)[], weights: number[]) => {
      const sources: number[] = []
      const source_weights: number[] = []
      for (let i = 0, n = data.length; i < n; i++) {
        const source = data[i]
        if (source != null && weights[i] != 0) {
          sources.push(source)
          source_weights.push(weights[i])
        }
      }
      // A source can itself be an intersection generated earlier in the sweep.
      // Keep this dependency graph instead of recursively expanding its weights.
      this._combined.push({sources, weights: source_weights})
      const index = coords.length / 2
      coords.push(x, y)
      return index
    }
    const tesselator = () => {
      const tess = new libtess.GluTesselator<number>()
      // A fixed normal handles rings whose signed area cancels, such as a
      // symmetric bow-tie, and gives resolved boundaries a known orientation.
      tess.gluTessNormal(0, 0, 1)
      tess.gluTessProperty(gluEnum.GLU_TESS_WINDING_RULE, windingRule.GLU_TESS_WINDING_ODD)
      tess.gluTessCallback(gluEnum.GLU_TESS_COMBINE, combine)
      tess.gluTessCallback(gluEnum.GLU_TESS_ERROR, (code) => {
        throw new Error(`Polygon tessellation failed (${code})`)
      })
      return tess
    }
    // Most Patches datasets contain many modest, non-self-intersecting rings.
    // Checking those rings directly avoids the boundary-resolution sweep while
    // retaining the robust path for crossings, overlaps, and large contours.
    if (rings.length == 1) {
      const indices = simple_ring_indices(rings[0])
      if (indices != null) {
        const tri_indices = earcut(coordinates(indices, coords))
        this._groups = [{
          rings: [indices], vertices: indices, tri_indices, canonical_orientation: false, preserve_vertices: false,
        }]
        const [nv, ne] = this._count_geometry()
        this.nvertices = nv
        this.nelements = ne
        return
      }
    }

    const tess = tesselator()
    const groups: PolygonGroup[] = []
    // The mesh callback runs after libtess has triangulated the interior and
    // discarded exterior faces. Read both products from that single mesh so
    // complex polygons don't need a second tessellation pass for their fill.
    tess.gluTessCallback(gluEnum.GLU_TESS_MESH, (mesh: Mesh<number>) => {
      const boundaries: number[][] = []
      const visited = new Set<MeshHalfEdge<number>>()
      for (let face = mesh.fHead.next; face !== mesh.fHead; face = face.next) {
        let edge = face.anEdge
        do {
          if (edge.sym.lFace == null && !visited.has(edge)) {
            const start = edge
            const boundary: number[] = []
            let current = start
            do {
              visited.add(current)
              boundary.push(current.org.data)
              // Cross adjacent interior triangles around the destination until
              // the next edge with the filled region on its left is reached.
              current = current.lNext
              while (current.sym.lFace != null) {
                current = current.sym.lNext
              }
            } while (current !== start)
            boundaries.push(boundary)
          }
          edge = edge.lNext
        } while (edge !== face.anEdge)
      }

      const vertices = boundaries.flat()
      const preserve_vertices = new Set(vertices).size < vertices.length
      const vertex_indices = new Map(vertices.map((index, i) => [index, i]))
      const local_index = (index: number) => {
        let local = vertex_indices.get(index)
        if (local == null) {
          local = vertices.length
          vertices.push(index)
          vertex_indices.set(index, local)
        }
        return local
      }
      const tri_indices: number[] = []
      for (let face = mesh.fHead.next; face !== mesh.fHead; face = face.next) {
        let edge = face.anEdge
        do {
          tri_indices.push(local_index(edge.org.data))
          edge = edge.lNext
        } while (edge !== face.anEdge)
      }
      if (tri_indices.length != 0) {
        groups.push({rings: boundaries, vertices, tri_indices, canonical_orientation: true, preserve_vertices})
      }
    })

    tess.gluTessBeginPolygon()
    let offset = 0
    for (const ring of rings) {
      if (ring.length >= 6) {
        const indices = Array.from({length: ring.length / 2}, (_, i) => offset + i)
        for (const contour of subdivide_contour(indices)) {
          tess.gluTessBeginContour()
          for (const index of contour) {
            tess.gluTessVertex([coords[2*index], coords[2*index + 1], 0], index)
          }
          tess.gluTessEndContour()
        }
      }
      offset += ring.length / 2
    }
    tess.gluTessEndPolygon()

    this._groups = groups
    const [nv, ne] = this._count_geometry()
    this.nvertices = nv
    this.nelements = ne
  }

  private _count_geometry(): [number, number] {
    let total_verts = 0
    let total_elems = 0
    for (let g = 0, ng = this._groups.length; g < ng; g++) {
      const {rings: boundaries, vertices, tri_indices} = this._groups[g]
      const n_orig = vertices.length
      const n_fill_elems = tri_indices.length
      if (n_orig < 3 || n_fill_elems == 0) {
        total_verts += n_orig
        total_elems += n_fill_elems
      } else {
        let n_boundary = 0
        for (let b = 0, nb = boundaries.length; b < nb; b++) {
          n_boundary += boundaries[b].length
        }
        total_verts += n_orig + n_boundary
        total_elems += n_fill_elems + 6 * n_boundary
      }
    }
    return [total_verts, total_elems]
  }

  // Check mapped ring structure; callers invalidate separately on data changes.
  matches(rings: number[][]): boolean {
    const nrings = rings.length
    if (nrings != this._ring_lengths.length) {
      return false
    }
    for (let i = 0; i < nrings; i++) {
      if (rings[i].length != this._ring_lengths[i]) {
        return false
      }
    }
    const total = flatten_rings_into_scratch(rings)
    return is_affine_remap(this._source_coords, scratch_coords, total)
  }

  write_geometries(
    rings: number[][],
    pos_out: Float32Array,
    pos_offset: number,
    ed_out: Float32Array,
    ed_offset: number,
    elem_out: Uint32Array | null,
    elem_offset: number,
    vertex_offset: number,
    antialias_width: number = POLYGON_AA_WIDTH,
  ): void {
    const combined_len = this._combined.length
    let coord_len = flatten_rings_into_scratch(rings, combined_len * 2)
    for (let c = 0; c < combined_len; c++) {
      const {sources, weights} = this._combined[c]
      let x = 0
      let y = 0
      for (let i = 0, n = sources.length; i < n; i++) {
        const source = sources[i]
        x += weights[i] * scratch_coords[2*source]
        y += weights[i] * scratch_coords[2*source + 1]
      }
      scratch_coords[coord_len++] = x
      scratch_coords[coord_len++] = y
    }

    for (let g = 0, ng = this._groups.length; g < ng; g++) {
      const group = this._groups[g]
      const {rings: boundaries, vertices, tri_indices, canonical_orientation} = group
      let {preserve_vertices} = group
      const nb = boundaries.length
      let boundary_vertices = 0
      scratch_ring_lens.length = nb
      for (let b = 0; b < nb; b++) {
        const b_indices = boundaries[b]
        const blen = b_indices.length * 2
        boundary_vertices += b_indices.length
        scratch_ring_lens[b] = blen
        let rbuf: Float64Array
        if (b >= scratch_ring_bufs.length || scratch_ring_bufs[b].length < blen) {
          rbuf = new Float64Array(blen)
          scratch_ring_bufs[b] = rbuf
        } else {
          rbuf = scratch_ring_bufs[b]
        }
        gather_coords_into(b_indices, scratch_coords, rbuf)
      }

      let flat_coords: Float64Array
      if (nb == 1 && vertices === boundaries[0]) {
        flat_coords = scratch_ring_bufs[0]
      } else {
        const flen = vertices.length * 2
        if (scratch_flat.length < flen) {
          scratch_flat = new Float64Array(flen)
        }
        gather_coords_into(vertices, scratch_coords, scratch_flat)
        flat_coords = scratch_flat
      }
      preserve_vertices ||= vertices.length > boundary_vertices

      write_skirt_geometry(
        flat_coords, vertices.length, scratch_ring_bufs, scratch_ring_lens, tri_indices,
        antialias_width, pos_out, pos_offset, ed_out, ed_offset,
        elem_out, elem_offset, vertex_offset, preserve_vertices, canonical_orientation,
      )
      const n_orig = vertices.length
      const n_fill_elems = tri_indices.length
      const nvertices = n_orig < 3 || n_fill_elems == 0 ? n_orig : n_orig + boundary_vertices
      const nelements = n_orig < 3 || n_fill_elems == 0 ? n_fill_elems : n_fill_elems + 6 * boundary_vertices
      pos_offset += nvertices * 2
      ed_offset += nvertices
      elem_offset += nelements
      vertex_offset += nvertices
    }
  }

  geometries(rings: number[][], antialias_width: number = POLYGON_AA_WIDTH): SkirtGeometry[] {
    const coords = rings.flat()
    for (const {sources, weights} of this._combined) {
      let x = 0
      let y = 0
      for (let i = 0, n = sources.length; i < n; i++) {
        const source = sources[i]
        x += weights[i] * coords[2*source]
        y += weights[i] * coords[2*source + 1]
      }
      coords.push(x, y)
    }
    return this._groups.map(({rings: boundaries, vertices, tri_indices, canonical_orientation, preserve_vertices}) => {
      const group_rings = boundaries.map((indices) => coordinates(indices, coords))
      const flat_coords = boundaries.length == 1 && vertices === boundaries[0] ?
        group_rings[0] : coordinates(vertices, coords)
      const boundary_vertices = boundaries.reduce((count, ring) => count + ring.length, 0)
      // Shared boundary occurrences and fill-only mesh vertices must keep their
      // triangulated positions when the AA fringe is added.
      preserve_vertices ||= vertices.length > boundary_vertices
      return generate_skirt_geometry(
        flat_coords, group_rings, tri_indices, antialias_width, preserve_vertices, canonical_orientation,
      )
    })
  }
}

let warned_tessellation_error = false

/** Construct polygon topology without allowing invalid geometry to abort a plot render. */
export function try_create_polygon_topology(rings: number[][]): PolygonTopology | null {
  try {
    return new PolygonTopology(rings)
  } catch (error) {
    if (!warned_tessellation_error) {
      warned_tessellation_error = true
      logger.warn("unable to tessellate a WebGL polygon fill; rendering its outline only", error)
    }
    return null
  }
}
