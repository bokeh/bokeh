// Shared utilities for polygon rendering (Patch, Patches glyphs).

import type {Arrayable} from "core/types"

const {abs, max, min, sign, sqrt} = Math

/** Width of the anti-aliasing skirt in CSS pixels. Must match the
 *  `antialias` uniform passed to the polygon shader so that the
 *  smoothstep fade range equals the skirt geometry extent. */
export const POLYGON_AA_WIDTH = 0.75

/** Return false to stop visiting paths. Ranges refer to the original coordinate arrays. */
export type PathVisitor = (x: Arrayable<number>, y: Arrayable<number>, start: number, end: number) => boolean

function finite_run_end(x: Arrayable<number>, y: Arrayable<number>, start: number, end: number, finite: boolean): number {
  while (start < end && isFinite(x[start] + y[start]) == finite) {
    start++
  }
  return start
}

/** Yield the half-open bounds of contiguous finite screen coordinates. */
export function* ring_ranges(sx: Arrayable<number>, sy: Arrayable<number>): Iterable<[number, number]> {
  const n = min(sx.length, sy.length)
  for (let i = 0; i < n;) {
    const start = finite_run_end(sx, sy, i, n, false)
    const end = finite_run_end(sx, sy, start, n, true)
    if (start < end) {
      yield [start, end]
    }
    i = end + 1
  }
}

/** Visit finite ranges without coordinate copies. False stops before scanning the next ring. */
export function visit_ring_ranges(x: Arrayable<number>, y: Arrayable<number>,
    visit: (start: number, end: number) => boolean,
    start: number = 0, end: number = min(x.length, y.length)): boolean {
  const n = min(end, x.length, y.length)
  for (let i = start; i < n;) {
    const start = finite_run_end(x, y, i, n, false)
    const end = finite_run_end(x, y, start, n, true)
    if (start < end && !visit(start, end)) {
      return false
    }
    i = end + 1
  }
  return true
}

/** Vertex-average hover anchor, or null when the range has no paired coordinates. */
export function ring_center(x: Arrayable<number>, y: Arrayable<number>,
    start: number = 0, end: number = min(x.length, y.length)): [number, number] | null {
  const length = min(end, x.length, y.length) - start
  if (length <= 0) {
    return null
  }
  const last = start + length - 1
  const closed = length > 1 && x[start] == x[last] && y[start] == y[last]
  const n = length - Number(closed)
  let sx = 0, sy = 0
  for (let i = start; i < start + n; i++) {
    sx += x[i]
    sy += y[i]
  }
  return [sx/n, sy/n]
}

/** Interleave paired axes without allocating intermediate coordinate tuples. */
export function interleave_coordinates(x: Arrayable<number>, y: Arrayable<number>,
    start: number = 0, end: number = min(x.length, y.length)): number[] {
  const result: number[] = []
  for (let i = start; i < end; i++) {
    result.push(x[i], y[i])
  }
  return result
}

/** Split x/y coordinates into rings of interleaved x/y pairs. */
export function split_rings(sx: Arrayable<number>, sy: Arrayable<number>): number[][] {
  const rings: number[][] = []
  for (const [start, end] of ring_ranges(sx, sy)) {
    rings.push(interleave_coordinates(sx, sy, start, end))
  }
  return rings
}

export type SkirtGeometry = {
  positions: Float32Array      // [x,y,...] for original + skirt vertices
  edge_distance: Float32Array  // 1 float per vertex
  indices: Uint32Array         // fill + skirt triangle indices
  nvertices: number
  ntriangles: number
}

/** Compute the signed area of a ring (shoelace formula).
 *  Positive for counter-clockwise, negative for clockwise. */
function signed_area_2(ring: ArrayLike<number>, length: number = ring.length): number {
  const n = length / 2
  let area = 0
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n
    area += ring[i * 2] * ring[j * 2 + 1] - ring[j * 2] * ring[i * 2 + 1]
  }
  return area
}

let normals_scratch = new Float64Array(64)

/** Write expanded skirt geometry directly into preallocated output buffers.
 *  When `indices` is null, triangle indices are skipped (useful when topology
 *  is unchanged across remaps). */
export function write_skirt_geometry(
  flat_coords: ArrayLike<number>,
  n_original: number,
  rings: ArrayLike<number>[],
  ring_lengths: ArrayLike<number>,
  tri_indices: ArrayLike<number>,
  antialias_width: number,
  positions: Float32Array,
  pos_offset: number,
  edge_distance: Float32Array,
  ed_offset: number,
  indices: Uint32Array | null,
  elem_offset: number,
  vertex_offset: number,
  preserve_vertices: boolean = false,
  canonical_orientation: boolean = false,
): {nvertices: number, nelements: number} {
  const n_fill_elems = tri_indices.length
  const n_fill_tris = n_fill_elems / 3

  if (n_original < 3 || n_fill_tris == 0) {
    positions.fill(0, pos_offset, pos_offset + n_original * 2)
    edge_distance.fill(antialias_width, ed_offset, ed_offset + n_original)
    if (indices != null) {
      for (let i = 0; i < n_fill_elems; i++) {
        indices[elem_offset + i] = tri_indices[i] + vertex_offset
      }
    }
    return {nvertices: n_original, nelements: n_fill_elems}
  }

  let n_boundary = 0
  for (let r = 0, nr = ring_lengths.length; r < nr; r++) {
    n_boundary += ring_lengths[r] / 2
  }

  const n_total_verts = n_original + n_boundary
  const n_total_elems = n_fill_elems + 6 * n_boundary

  // 1. Copy original vertices, set edge_distance = antialias_width
  for (let i = 0, n = n_original * 2; i < n; i++) {
    positions[pos_offset + i] = flat_coords[i]
  }
  edge_distance.fill(antialias_width, ed_offset, ed_offset + n_original)

  // 2. Copy fill indices
  if (indices != null) {
    for (let i = 0; i < n_fill_elems; i++) {
      indices[elem_offset + i] = tri_indices[i] + vertex_offset
    }
  }

  // 3. Generate skirt vertices and triangles
  let skirt_vert_idx = n_original
  let skirt_tri_idx = elem_offset + n_fill_elems
  let ring_offset = 0  // local vertex index offset for current ring

  for (let ring_idx = 0, n = ring_lengths.length; ring_idx < n; ring_idx++) {
    const ring = rings[ring_idx]
    const ring_len = ring_lengths[ring_idx]
    const npts = ring_len / 2

    if (npts < 2) {
      ring_offset += npts
      continue
    }

    const area = signed_area_2(ring, ring_len)
    const normal_sign = canonical_orientation ? 1 : ring_idx == 0 ? sign(area) : -sign(area)

    if (normal_sign == 0) {
      const skirt_base = skirt_vert_idx
      for (let i = 0; i < npts; i++) {
        const vx = flat_coords[(ring_offset + i) * 2]
        const vy = flat_coords[(ring_offset + i) * 2 + 1]
        positions[pos_offset + skirt_vert_idx * 2] = vx
        positions[pos_offset + skirt_vert_idx * 2 + 1] = vy
        edge_distance[ed_offset + skirt_vert_idx] = 0

        if (indices != null) {
          const a_inner = vertex_offset + ring_offset + i
          const b_inner = vertex_offset + ring_offset + (i + 1) % npts
          const a_out = vertex_offset + skirt_base + i
          const b_out = vertex_offset + skirt_base + (i + 1) % npts

          indices[skirt_tri_idx++] = a_inner
          indices[skirt_tri_idx++] = b_inner
          indices[skirt_tri_idx++] = b_out

          indices[skirt_tri_idx++] = a_inner
          indices[skirt_tri_idx++] = b_out
          indices[skirt_tri_idx++] = a_out
        }

        skirt_vert_idx++
      }
      ring_offset += npts
      continue
    }

    if (normals_scratch.length < npts * 2) {
      normals_scratch = new Float64Array(npts * 2)
    }
    const normals = normals_scratch
    let perimeter = 0
    let min_edge_length = Infinity
    for (let i = 0; i < npts; i++) {
      const j = (i + 1) % npts
      const ex = ring[j * 2] - ring[i * 2]
      const ey = ring[j * 2 + 1] - ring[i * 2 + 1]
      const len = sqrt(ex * ex + ey * ey)
      perimeter += len
      if (len < min_edge_length) {
        min_edge_length = len
      }
      if (len < 1e-10) {
        normals[i * 2] = 0
        normals[i * 2 + 1] = 0
      } else {
        normals[i * 2] = normal_sign * ey / len
        normals[i * 2 + 1] = normal_sign * (-ex) / len
      }
    }

    const skirt_base = skirt_vert_idx
    const abs_area = abs(area)
    const inradius = perimeter > 0 ? abs_area / perimeter : 0
    const half_aa = min(0.5 * antialias_width, 0.25 * inradius)
    const preserve_topology = preserve_vertices || min_edge_length < antialias_width

    for (let i = 0; i < npts; i++) {
      const prev_edge = (i - 1 + npts) % npts
      const curr_edge = i

      const n0x = normals[prev_edge * 2]
      const n0y = normals[prev_edge * 2 + 1]
      const n1x = normals[curr_edge * 2]
      const n1y = normals[curr_edge * 2 + 1]

      const n0_zero = (n0x == 0 && n0y == 0)
      const n1_zero = (n1x == 0 && n1y == 0)

      let dx: number, dy: number, inv_cos: number
      if (n0_zero && n1_zero) {
        dx = 0
        dy = 0
        inv_cos = 1
      } else if (n0_zero) {
        dx = n1x
        dy = n1y
        inv_cos = 1
      } else if (n1_zero) {
        dx = n0x
        dy = n0y
        inv_cos = 1
      } else {
        let bx = n0x + n1x
        let by = n0y + n1y
        const blen = sqrt(bx * bx + by * by)
        if (blen < 1e-10) {
          dx = n0x
          dy = n0y
          inv_cos = 1
        } else {
          bx /= blen
          by /= blen
          const cos_half = bx * n0x + by * n0y
          const clamped_cos = max(cos_half, 0.1)
          inv_cos = 1.0 / clamped_cos
          dx = bx
          dy = by
        }
      }

      const inner_offset = (preserve_topology ? 0 : half_aa) * inv_cos
      const outer_offset = (preserve_topology ? antialias_width : half_aa) * inv_cos
      const vx = flat_coords[(ring_offset + i) * 2]
      const vy = flat_coords[(ring_offset + i) * 2 + 1]

      positions[pos_offset + (ring_offset + i) * 2] = vx - dx * inner_offset
      positions[pos_offset + (ring_offset + i) * 2 + 1] = vy - dy * inner_offset

      positions[pos_offset + skirt_vert_idx * 2] = vx + dx * outer_offset
      positions[pos_offset + skirt_vert_idx * 2 + 1] = vy + dy * outer_offset
      edge_distance[ed_offset + skirt_vert_idx] = 0

      skirt_vert_idx++
    }

    if (indices != null) {
      for (let i = 0; i < npts; i++) {
        const j = (i + 1) % npts
        const a_inner = vertex_offset + ring_offset + i
        const b_inner = vertex_offset + ring_offset + j
        const a_outer = vertex_offset + skirt_base + i
        const b_outer = vertex_offset + skirt_base + j

        indices[skirt_tri_idx++] = a_inner
        indices[skirt_tri_idx++] = b_inner
        indices[skirt_tri_idx++] = b_outer

        indices[skirt_tri_idx++] = a_inner
        indices[skirt_tri_idx++] = b_outer
        indices[skirt_tri_idx++] = a_outer
      }
    }

    ring_offset += npts
  }

  return {nvertices: n_total_verts, nelements: n_total_elems}
}

/** Generate expanded geometry with an anti-aliasing skirt around polygon boundaries.
 *
 *  The skirt approach adds a thin fringe of extra triangles around each polygon
 *  boundary edge. Interior vertices get `edge_distance = antialias_width`
 *  (fully opaque). Skirt outer vertices get `edge_distance = 0.0` (fully
 *  transparent). The GPU linearly interpolates across the skirt, producing a
 *  smooth alpha gradient for anti-aliased polygon edges. Ordinarily the skirt
 *  straddles the mathematical boundary. Rings with subpixel segments instead
 *  keep their triangulated vertices fixed and place the entire fade outwards,
 *  because moving those vertices can invalidate skinny fill triangles.
 *
 *  @param flat_coords      Interleaved [x0,y0,...] screen-pixel coordinates.
 *  @param rings            Ring arrays as returned by {@link split_rings}.
 *  @param tri_indices      Fill triangle indices into flat_coords.
 *  @param antialias_width  Width of the AA skirt in CSS pixels.
 *  @param preserve_vertices Keep boundary vertices fixed when the tessellator
 *                           adds vertices shared by touching boundaries.
 *  @param canonical_orientation Every boundary has the filled region on its
 *                               left, regardless of whether it is an outer or hole.
 *  @returns SkirtGeometry with combined positions, edge distances, and indices.
 */
export function generate_skirt_geometry(
  flat_coords: ArrayLike<number>,
  rings: number[][],
  tri_indices: ArrayLike<number>,
  antialias_width: number,
  preserve_vertices: boolean = false,
  canonical_orientation: boolean = false,
): SkirtGeometry {
  const n_original = flat_coords.length / 2
  const n_fill_tris = tri_indices.length / 3

  if (n_original < 3 || n_fill_tris == 0) {
    return {
      positions: new Float32Array(flat_coords.length),
      edge_distance: new Float32Array(n_original).fill(antialias_width),
      indices: new Uint32Array(tri_indices),
      nvertices: n_original,
      ntriangles: n_fill_tris,
    }
  }

  const ring_lengths = rings.map((ring) => ring.length)
  let n_boundary = 0
  for (const len of ring_lengths) {
    n_boundary += len / 2
  }

  const n_total_verts = n_original + n_boundary
  const n_total_tris = n_fill_tris + 2 * n_boundary

  const positions = new Float32Array(n_total_verts * 2)
  const edge_distance = new Float32Array(n_total_verts)
  const indices = new Uint32Array(n_total_tris * 3)

  write_skirt_geometry(
    flat_coords, n_original, rings, ring_lengths, tri_indices, antialias_width,
    positions, 0, edge_distance, 0, indices, 0, 0, preserve_vertices, canonical_orientation,
  )

  return {
    positions,
    edge_distance,
    indices,
    nvertices: n_total_verts,
    ntriangles: n_total_tris,
  }
}

export type RingLineData = {
  points: Float32Array  // (nline+2)*2 with guard points
  show: Uint8Array      // nline+1
  nline: number
  length_so_far: Float32Array  // nsegments (nline-1)
}

const EMPTY_SHOW = new Uint8Array(0)

/** Build or update line rendering data in-place from a flat ring [x0,y0,x1,y1,...].
 *  Reuses `existing`'s typed arrays when `nline` is unchanged to avoid per-frame
 *  GC churn during remapping. */
export function update_line_from_ring(
  ring: ArrayLike<number>,
  ring_length: number = ring.length,
  existing?: RingLineData,
  include_show: boolean = true,
): RingLineData {
  const npoints = ring_length / 2

  if (npoints < 2) {
    return {
      points: new Float32Array(0),
      show: EMPTY_SHOW,
      nline: 0,
      length_so_far: new Float32Array(0),
    }
  }

  const is_closed = (npoints > 2 &&
    ring[0] == ring[(npoints - 1) * 2] &&
    ring[1] == ring[(npoints - 1) * 2 + 1])

  const nline = is_closed ? npoints : npoints + 1
  const nsegments = nline - 1
  const reuse = existing != null && existing.nline == nline
  const points = reuse ? existing.points : new Float32Array((nline + 2) * 2)

  for (let i = 0; i < npoints; i++) {
    points[(i + 1) * 2] = ring[i * 2]
    points[(i + 1) * 2 + 1] = ring[i * 2 + 1]
  }

  if (!is_closed) {
    points[(npoints + 1) * 2] = ring[0]
    points[(npoints + 1) * 2 + 1] = ring[1]
  }

  if (is_closed) {
    points[0] = points[(npoints - 1) * 2]
    points[1] = points[(npoints - 1) * 2 + 1]
    points[(nline + 1) * 2] = points[4]
    points[(nline + 1) * 2 + 1] = points[5]
  } else {
    points[0] = points[npoints * 2]
    points[1] = points[npoints * 2 + 1]
    points[(nline + 1) * 2] = points[4]
    points[(nline + 1) * 2 + 1] = points[5]
  }

  let show: Uint8Array
  if (!include_show) {
    show = EMPTY_SHOW
  } else if (reuse && existing.show.length == nline + 1) {
    show = existing.show
  } else {
    show = new Uint8Array(nline + 1)
    show.fill(1)
  }

  const length_so_far = reuse ? existing.length_so_far : new Float32Array(nsegments)
  let length = 0.0
  for (let i = 0; i < nsegments; i++) {
    length_so_far[i] = length
    const dx = points[2*i + 4] - points[2*i + 2]
    const dy = points[2*i + 5] - points[2*i + 3]
    length += sqrt(dx * dx + dy * dy)
  }

  if (reuse && existing.show === show) {
    return existing
  }
  return {points, show, nline, length_so_far}
}

/** Build line rendering data from a flat ring [x0,y0,x1,y1,...].
 *  Produces points with guard vertices, show flags, and
 *  cumulative segment lengths (always computed so that any glyph view
 *  e.g. selection or hover can render dashed if needed). */
export function build_line_from_ring(ring: number[]): RingLineData {
  return update_line_from_ring(ring, ring.length, undefined, true)
}
