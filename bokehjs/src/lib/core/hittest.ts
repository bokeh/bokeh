import type {HitTestPoly, HitTestRect, RectGeometry} from "./geometry"
import type {Arrayable} from "./types"
import type {PathVisitor} from "./util/polygon"
import type {Selection} from "../models/selections/selection"

const {abs, cos, max, min, sin, sqrt} = Math

export type HitTestResult = Selection | null

export function rect_to_poly({sx0, sx1, sy0, sy1, greedy}: HitTestRect): HitTestPoly {
  return {type: "poly", sx: [sx0, sx1, sx1, sx0], sy: [sy0, sy0, sy1, sy1], greedy}
}

export function hit_test_polygon_vertices(
  candidates: Iterable<number>,
  {sx, sy, greedy=false}: HitTestPoly,
  paths: (i: number, visit: PathVisitor) => boolean,
): number[] {
  const indices: number[] = []

  for (const i of candidates) {
    const result = {has_vertices: false, hit: !greedy}
    paths(i, (x, y, start, end) => {
      for (let j = start; j < end; j++) {
        const xj = x[j]
        const yj = y[j]
        if (!isFinite(xj + yj)) {
          continue
        }
        result.has_vertices = true
        const inside = point_in_poly(xj, yj, sx, sy)
        if (inside == greedy) {
          result.hit = greedy
          return false
        }
      }
      return true
    })
    if (result.has_vertices && result.hit) {
      indices.push(i)
    }
  }

  return indices
}

export function point_in_poly(x: number, y: number, px: Arrayable<number>, py: Arrayable<number>): boolean {
  let inside = false

  let x1 = px[px.length-1]
  let y1 = py[py.length-1]

  for (let i = 0, n = px.length; i < n; i++) {
    const x2 = px[i]
    const y2 = py[i]
    if ((y1 < y) != (y2 < y)) {
      if ((x1 + (y - y1)/(y2 - y1)*(x2 - x1)) < x) {
        inside = !inside
      }
    }
    x1 = x2
    y1 = y2
  }

  return inside
}

export function point_in_ellipse(x: number, y: number, angle: number, b: number, a: number, x0: number, y0: number): boolean {
  const A = ((cos(angle) / a) ** 2 + (sin(angle) / b) ** 2)
  const B = 2 * cos(angle) * sin(angle) * ((1 / a) ** 2 - (1 / b) ** 2)
  const C = ((cos(angle) / b) ** 2 + (sin(angle) / a) ** 2)
  const eqn = A * (x - x0) ** 2 + B * (x - x0) * (y - y0) + C * (y - y0) ** 2
  const inside = eqn <= 1
  return inside
}

export type Point = {
  x: number
  y: number
}

export function point_in_rect({x, y}: Point, geometry: RectGeometry): boolean {
  return min(geometry.sx0, geometry.sx1) <= x && x <= max(geometry.sx0, geometry.sx1) &&
    min(geometry.sy0, geometry.sy1) <= y && y <= max(geometry.sy0, geometry.sy1)
}

export function segment_intersects_rect(p0: Point, p1: Point, geometry: RectGeometry): boolean {
  if (point_in_rect(p0, geometry) || point_in_rect(p1, geometry)) {
    return true
  }

  const x0 = min(geometry.sx0, geometry.sx1)
  const x1 = max(geometry.sx0, geometry.sx1)
  const y0 = min(geometry.sy0, geometry.sy1)
  const y1 = max(geometry.sy0, geometry.sy1)
  return check_2_segments_intersect(p0.x, p0.y, p1.x, p1.y, x0, y0, x1, y0, "closed").hit ||
    check_2_segments_intersect(p0.x, p0.y, p1.x, p1.y, x1, y0, x1, y1, "closed").hit ||
    check_2_segments_intersect(p0.x, p0.y, p1.x, p1.y, x1, y1, x0, y1, "closed").hit ||
    check_2_segments_intersect(p0.x, p0.y, p1.x, p1.y, x0, y1, x0, y0, "closed").hit
}

export function dist_2_pts(p0: Point, p1: Point): number {
  return (p0.x - p1.x)**2 + (p0.y - p1.y)**2
}

/** Closest screen-space point on a segment, including its endpoints. */
export function closest_point_on_segment(p: Point, v: Point, w: Point): Point {
  const l2 = dist_2_pts(v, w)
  if (l2 == 0) {
    return v
  }
  const t = max(0, min(1, ((p.x - v.x)*(w.x - v.x) + (p.y - v.y)*(w.y - v.y))/l2))
  return {x: v.x + t*(w.x - v.x), y: v.y + t*(w.y - v.y)}
}

export function dist_to_segment_squared_xy(px: number, py: number, vx: number, vy: number, wx: number, wy: number): number {
  const dx = wx - vx
  const dy = wy - vy
  const l2 = dx*dx + dy*dy
  if (l2 == 0) {
    const px0 = px - vx
    const py0 = py - vy
    return px0*px0 + py0*py0
  }
  const t = max(0, min(1, ((px - vx)*dx + (py - vy)*dy)/l2))
  const cx = vx + t*dx - px
  const cy = vy + t*dy - py
  return cx*cx + cy*cy
}

export function dist_to_segment_squared(p: Point, v: Point, w: Point): number {
  return dist_to_segment_squared_xy(p.x, p.y, v.x, v.y, w.x, w.y)
}

export function dist_to_segment(p: Point, v: Point, w: Point): number {
  return sqrt(dist_to_segment_squared(p, v, w))
}

/**
 * Distance threshold for hit testing a line of the given width. Thin lines
 * are hit within at least 2 pixels.
 */
export function line_threshold(line_width: number): number {
  return max(2, line_width/2)
}

export type SegmentIntersection =
  | {hit: false, x: null, y: null, t: null, u: null}
  | {hit: boolean, x: number, y: number, t: number, u: number}

function straddles_zero(a: number, b: number): boolean {
  return (a <= 0 && b >= 0) || (b <= 0 && a >= 0)
}

/**
 * Intersect the supporting lines. The fractions t and u measure progress
 * along the first and second segment and can fall outside [0, 1]. Hits
 * exclude endpoint contacts unless the segments are closed. Parallel
 * or degenerate segments have no unique intersection.
 */
export function check_2_segments_intersect(
  l0_x0: number, l0_y0: number, l0_x1: number, l0_y1: number,
  l1_x0: number, l1_y0: number, l1_x1: number, l1_y1: number,
  mode: "open" | "closed" = "open",
): SegmentIntersection {
  const dx0 = l0_x1 - l0_x0, dy0 = l0_y1 - l0_y0
  const dx1 = l1_x1 - l1_x0, dy1 = l1_y1 - l1_y0
  const den = dy1*dx0 - dx1*dy0
  const dx = l0_x0 - l1_x0
  const dy = l0_y0 - l1_y0

  // Signed areas at the endpoints. Both can vanish for collinear segments
  // even if the direction vectors round to slightly different slopes.
  const t0 = dx1*dy - dy1*dx
  const t1 = dx1*(l0_y1 - l1_y0) - dy1*(l0_x1 - l1_x0)
  const u0 = dx0*dy - dy0*dx
  const u1 = dx0*(l0_y0 - l1_y1) - dy0*(l0_x0 - l1_x1)
  if (den == 0 || (t0 == 0 && t1 == 0) || (u0 == 0 && u1 == 0)) {
    return {hit: false, x: null, y: null, t: null, u: null}
  }

  // Measure each fraction from the nearer endpoint to avoid losing a
  // crossing to roundoff at a shared vertex.
  const t = abs(t0) <= abs(t1) ? t0/den : 1 + t1/den
  const u = abs(u0) <= abs(u1) ? u0/den : 1 + u1/den
  const x = t == 1 ? l0_x1 : l0_x0 + t*dx0
  const y = t == 1 ? l0_y1 : l0_y0 + t*dy0

  // A fraction just outside a segment can round to 0 or 1. Check the
  // signed areas before accepting endpoint contacts.
  const hit = mode == "closed"
    ? 0 <= t && t <= 1 && 0 <= u && u <= 1 && straddles_zero(t0, t1) && straddles_zero(u0, u1)
    : 0 < t && t < 1 && 0 < u && u < 1
  return {hit, x, y, t, u}
}

// Given two polygons, is any vertex of one inside the other
export function vertex_overlap(x0: Arrayable<number>, y0: Arrayable<number>, x1: Arrayable<number>, y1: Arrayable<number>): boolean {
  // need to check "both directions" to handle total inclusion cases
  for (let i = 0, n = x0.length; i < n; i++) {
    if (point_in_poly(x0[i], y0[i], x1, y1)) {
      return true
    }
  }
  for (let i = 0, n = x1.length; i < n; i++) {
    if (point_in_poly(x1[i], y1[i], x0, y0)) {
      return true
    }
  }
  return false
}

// Given two polygons, do any pair of edges intersect
export function edge_intersection(x0: Arrayable<number>, y0: Arrayable<number>, x1: Arrayable<number>, y1: Arrayable<number>): boolean {
  for (let i = 0; i < x0.length-1; i++) {
    for (let j = 0; j < x1.length-1; j++) {
      if (check_2_segments_intersect(x0[i], y0[i], x0[i+1], y0[i+1], x1[j], y1[j], x1[j+1], y1[j+1]).hit) {
        return true
      }
    }
    // consider x1, y1 "closing" segment
    if (check_2_segments_intersect(x0[i], y0[i], x0[i+1], y0[i+1], x1[x1.length-1], y1[x1.length-1], x1[0], y1[0]).hit) {
      return true
    }
  }
  // consider x0, y0, "closing" segment
  if (check_2_segments_intersect(x0[x0.length-1], y0[x0.length-1], x0[0], y0[0], x1[x1.length-1], y1[x1.length-1], x1[0], y1[0]).hit) {
    return true
  }

  return false
}
