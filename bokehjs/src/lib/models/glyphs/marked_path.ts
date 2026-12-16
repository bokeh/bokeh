import type {Arrayable} from "core/types"
import type {RectGeometry, SpanDirection} from "core/geometry"
import type {Context2d} from "core/util/canvas"
import type {LineVector} from "core/visuals"
import * as hittest from "core/hittest"
import {atan2} from "core/util/math"
import type {PolarCoordinateTransform} from "../coordinates/polar_mapping"
import type {PathPlacementView} from "../graphics/path_placement"
import type {MarkingGeometry} from "../graphics/marking"
import {isNumber} from "core/util/types"

const {cos, hypot, max, min, PI, sin, sqrt} = Math

export type PathSegment = {
  index: number
  sx0: number
  sy0: number
  sx1: number
  sy1: number
  length: number
  move: boolean
}

export type PathNode = {
  index: number
  sx: number
  sy: number
  angle: number
}

export function path_segments(sx: Arrayable<number>, sy: Arrayable<number>): PathSegment[] {
  const segments: PathSegment[] = []
  const n = min(sx.length, sy.length)
  let move = true
  for (let i = 0; i < n - 1; i++) {
    const sx0 = sx[i]
    const sy0 = sy[i]
    const sx1 = sx[i + 1]
    const sy1 = sy[i + 1]
    if (!isFinite(sx0 + sy0 + sx1 + sy1)) {
      move = true
      continue
    }
    const length = hypot(sx1 - sx0, sy1 - sy0)
    if (length != 0) {
      segments.push({index: i, sx0, sy0, sx1, sy1, length, move})
      move = false
    }
  }
  return segments
}

export function path_length(segments: PathSegment[]): number {
  return segments.reduce((total, segment) => total + segment.length, 0)
}

export function path_interval(segments: PathSegment[], start: number, end: number): PathSegment[] {
  const selected: PathSegment[] = []
  let distance = 0
  let previous: PathSegment | null = null
  let pen_down = false

  for (const segment of segments) {
    const segment_start = distance
    const segment_end = distance + segment.length
    distance = segment_end

    const visible_start = max(start, segment_start)
    const visible_end = min(end, segment_end)
    if (visible_start >= visible_end) {
      previous = segment
      continue
    }

    const start_fraction = (visible_start - segment_start)/segment.length
    const end_fraction = (visible_end - segment_start)/segment.length
    const sx0 = segment.sx0 + start_fraction*(segment.sx1 - segment.sx0)
    const sy0 = segment.sy0 + start_fraction*(segment.sy1 - segment.sy0)
    const sx1 = segment.sx0 + end_fraction*(segment.sx1 - segment.sx0)
    const sy1 = segment.sy0 + end_fraction*(segment.sy1 - segment.sy0)

    const disconnected = segment.move || !pen_down || previous == null ||
      previous.sx1 != segment.sx0 || previous.sy1 != segment.sy0 || visible_start != segment_start
    selected.push({
      index: segment.index,
      sx0, sy0, sx1, sy1,
      length: visible_end - visible_start,
      move: disconnected,
    })
    pen_down = true
    previous = segment
  }

  return selected
}

export function trim_path(segments: PathSegment[], start: number, end: number): PathSegment[] {
  const total_length = path_length(segments)
  const path_start = min(max(0, start), total_length)
  const path_end = max(path_start, total_length - min(max(0, end), total_length))
  return path_interval(segments, path_start, path_end)
}

export function trace_path(ctx: Context2d, segments: PathSegment[]): void {
  for (const {sx0, sy0, sx1, sy1, move} of segments) {
    if (move) {
      ctx.moveTo(sx0, sy0)
    }
    ctx.lineTo(sx1, sy1)
  }
}

export function point_on_path(segments: PathSegment[], distance: number): PathNode {
  const first = segments[0]
  if (distance <= 0) {
    const fraction = distance/first.length
    return {
      index: first.index,
      sx: first.sx0 + fraction*(first.sx1 - first.sx0),
      sy: first.sy0 + fraction*(first.sy1 - first.sy0),
      angle: atan2([first.sx0, first.sy0], [first.sx1, first.sy1]),
    }
  }

  let remaining = distance
  for (const segment of segments) {
    if (remaining <= segment.length) {
      const fraction = remaining/segment.length
      return {
        index: segment.index,
        sx: segment.sx0 + fraction*(segment.sx1 - segment.sx0),
        sy: segment.sy0 + fraction*(segment.sy1 - segment.sy0),
        angle: atan2([segment.sx0, segment.sy0], [segment.sx1, segment.sy1]),
      }
    }
    remaining -= segment.length
  }

  const last = segments[segments.length - 1]
  const fraction = remaining/last.length
  return {
    index: last.index,
    sx: last.sx1 + fraction*(last.sx1 - last.sx0),
    sy: last.sy1 + fraction*(last.sy1 - last.sy0),
    angle: atan2([last.sx0, last.sy0], [last.sx1, last.sy1]),
  }
}

export type ScreenPoint = {x: number, y: number}

export type PositionedPathMarking = {
  path_marking: PathPlacementView
  index: number
  sx: number
  sy: number
  angle: number
  placement: "start" | "middle" | "end" | number
}

export function position_path_marking(path_marking: PathPlacementView, i: number, segments: PathSegment[], total_length: number, placement = path_marking.placements(i)[0]): PositionedPathMarking {
  const inset = path_marking.inset.get(i)
  const distance = max(0, min(total_length,
    isNumber(placement) ? placement*total_length :
      placement == "start" ? inset : placement == "middle" ? total_length/2 : total_length - inset))
  const path_node = point_on_path(segments, distance)
  let path_angle = path_node.angle
  if (placement == "middle" || isNumber(placement)) {
    // Keep the chord within the tip's finite subpath, without spanning NaN gaps.
    let subpath_start = 0
    let subpath_index = 0
    let travelled = 0
    for (const [j, segment] of segments.entries()) {
      if (travelled >= distance) {
        break
      }
      if (segment.move) {
        subpath_start = travelled
        subpath_index = j
      }
      travelled += segment.length
    }
    const lookback = min(max(0, path_marking.marking.line_extent(i)), distance - subpath_start)
    if (lookback > 0) {
      const rear = point_on_path(segments.slice(subpath_index), distance - subpath_start - lookback)
      if (rear.sx != path_node.sx || rear.sy != path_node.sy) {
        path_angle = atan2([rear.sx, rear.sy], [path_node.sx, path_node.sy])
      }
    }
  }
  const angle = path_marking.resolve_angle(i, path_angle + PI/2 + (placement == "start" ? PI : 0), path_node.angle + PI/2)
  return {path_marking, index: path_node.index, sx: path_node.sx, sy: path_node.sy, angle, placement}
}

export function transform_marking_geometry(geometry: MarkingGeometry, {sx, sy, angle}: PositionedPathMarking): MarkingGeometry {
  const c = cos(angle)
  const s = sin(angle)
  const x: number[] = []
  const y: number[] = []

  for (let i = 0, n = geometry.x.length; i < n; i++) {
    const x_i = geometry.x[i]
    const y_i = geometry.y[i]
    x.push(sx + c*x_i - s*y_i)
    y.push(sy + s*x_i + c*y_i)
  }
  return {...geometry, x, y}
}

export function marking_intersects_rect(marking: MarkingGeometry, geometry: RectGeometry, polar: PolarCoordinateTransform | null = null): boolean {
  if (marking.x.length == 0 || marking.y.length == 0) {
    return false
  }

  for (let i = 0, n_i = marking.x.length; i < n_i; i++) {
    if (hittest.point_in_rect({x: marking.x[i], y: marking.y[i]}, geometry) && (polar == null || polar.contains(marking.x[i], marking.y[i]))) {
      return true
    }
  }

  const n = marking.type == "polygon" ? marking.x.length : marking.x.length - 1
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % marking.x.length
    const a = {x: marking.x[i], y: marking.y[i]}
    const b = {x: marking.x[j], y: marking.y[j]}
    if (polar != null ? polar.clip_to_sector(a, b).some(([p, q]) => hittest.segment_intersects_rect(p, q, geometry))
                      : hittest.segment_intersects_rect(a, b, geometry)) {
      return true
    }
  }

  if (marking.type == "polygon") {
    const x0 = min(geometry.sx0, geometry.sx1)
    const x1 = max(geometry.sx0, geometry.sx1)
    const y0 = min(geometry.sy0, geometry.sy1)
    const y1 = max(geometry.sy0, geometry.sy1)
    const inside = (x: number, y: number) => (polar == null || polar.contains(x, y)) && hittest.point_in_poly(x, y, marking.x, marking.y)
    return inside(x0, y0) || inside(x1, y0) || inside(x1, y1) || inside(x0, y1)
  }
  return false
}

/** Trim and place markings over the whole path, even when painting a subset of its parts. */
export function paint_line_path(ctx: Context2d, line: LineVector, i: number, segments: PathSegment[],
    markings: Iterable<PathPlacementView>, insets: {start: number, end: number}, visible?: (segment: {index: number}) => boolean): void {
  if (segments.length == 0) {
    return
  }
  if (line.doit) {
    const shaft = trim_path(segments, insets.start, insets.end)
    ctx.beginPath()
    trace_path(ctx, visible == null ? shaft : shaft.filter(visible))
    line.set_vectorize(ctx, i)
    ctx.stroke()
  }
  paint_path_markings(ctx, markings, i, segments, visible)
}

export function paint_path_markings(ctx: Context2d, path_markings: Iterable<PathPlacementView>, i: number, segments: PathSegment[],
    visible: (positioned: PositionedPathMarking) => boolean = () => true): void {
  if (segments.length == 0) {
    return
  }
  const length = path_length(segments)
  for (const path_marking of path_markings) {
    for (const placement of path_marking.placements(i)) {
      const positioned = position_path_marking(path_marking, i, segments, length, placement)
      if (!isFinite(positioned.angle) || !visible(positioned)) {
        continue
      }
      ctx.save()
      ctx.translate(positioned.sx, positioned.sy)
      ctx.rotate(positioned.angle)
      path_marking.marking.paint(ctx, i)
      ctx.restore()
    }
  }
}

export function hit_path_marking(point: ScreenPoint, path_marking: PathPlacementView, i: number, segments: PathSegment[], hit_dilation: number = 0): number | null {
  if (segments.length == 0) {
    return null
  }
  const length = path_length(segments)
  for (const placement of path_marking.placements(i)) {
    const positioned = position_path_marking(path_marking, i, segments, length, placement)
    if (marking_hits_point(positioned, i, point, hit_dilation)) {
      return positioned.index
    }
  }
  return null
}

/** Return the closest visible segment and its hover anchor, including hits on a marking. */
export function hit_line_path(point: ScreenPoint, i: number, segments: PathSegment[], threshold: number, hit_dilation: number,
    markings: Iterable<PathPlacementView>, insets: {start: number, end: number}): {index: number, distance: number, anchor: ScreenPoint} | null {
  let hit = null
  for (const {index, sx0, sy0, sx1, sy1} of trim_path(segments, insets.start, insets.end)) {
    const anchor = hittest.closest_point_on_segment(point, {x: sx0, y: sy0}, {x: sx1, y: sy1})
    const distance = sqrt(hittest.dist_2_pts(point, anchor))
    if (distance < threshold) {
      threshold = distance
      hit = {index, distance, anchor}
    }
  }
  // Markings paint over the shaft, with the last matching marking on top.
  for (const marking of markings) {
    const index = hit_path_marking(point, marking, i, segments, hit_dilation)
    if (index != null) {
      hit = {index, distance: 0, anchor: point}
    }
  }
  return hit
}

// Hit testing of a marking already positioned on a path, so that glyphs that
// position markings themselves (e.g. along exact arcs) hit what they paint.

export function marking_hits_point(positioned: PositionedPathMarking, i: number, point: ScreenPoint, hit_dilation: number = 0): boolean {
  const dx = point.x - positioned.sx
  const dy = point.y - positioned.sy
  const c = cos(positioned.angle)
  const s = sin(positioned.angle)
  return positioned.path_marking.marking.contains(c*dx + s*dy, -s*dx + c*dy, i, hit_dilation)
}

export function marking_hits_span(positioned: PositionedPathMarking, i: number, direction: SpanDirection, value: number): boolean {
  const geometry = positioned.path_marking.marking.hit_geometry(i)
  if (geometry == null) {
    return false
  }
  const marking = transform_marking_geometry(geometry, positioned)
  const polar = positioned.path_marking.parent.renderer.polar_transform
  if (polar != null) {
    const {left, right, top, bottom} = polar.frame.bbox
    const rect: RectGeometry = direction == "h" ? {type: "rect", sx0: value, sx1: value, sy0: top, sy1: bottom}
                                                 : {type: "rect", sy0: value, sy1: value, sx0: left, sx1: right}
    return marking_intersects_rect(marking, rect, polar)
  }
  const values = direction == "h" ? marking.x : marking.y
  return min(...values) <= value && value <= max(...values)
}

export function marking_hits_rect(positioned: PositionedPathMarking, i: number, rect: RectGeometry): boolean {
  const geometry = positioned.path_marking.marking.hit_geometry(i)
  if (geometry == null) {
    return false
  }
  return marking_intersects_rect(transform_marking_geometry(geometry, positioned), rect, positioned.path_marking.parent.renderer.polar_transform)
}

/** Subdivide in screen space until both controls lie within 0.25px of the chord. */
export function cubic_path(x0: number, y0: number, cx0: number, cy0: number,
    cx1: number, cy1: number, x1: number, y1: number): PathSegment[] {
  if (!isFinite(x0 + y0 + cx0 + cy0 + cx1 + cy1 + x1 + y1)) {
    return []
  }
  const xs = [x0]
  const ys = [y0]
  function subdivide(ax: number, ay: number, bx: number, by: number,
      cx: number, cy: number, dx: number, dy: number, depth: number): void {
    const p0 = {x: ax, y: ay}
    const p1 = {x: dx, y: dy}
    if (depth == 12 || max(hittest.dist_to_segment({x: bx, y: by}, p0, p1),
      hittest.dist_to_segment({x: cx, y: cy}, p0, p1)) <= 0.25) {
      xs.push(dx)
      ys.push(dy)
      return
    }
    const abx = (ax + bx)/2, aby = (ay + by)/2
    const bcx = (bx + cx)/2, bcy = (by + cy)/2
    const cdx = (cx + dx)/2, cdy = (cy + dy)/2
    const abc_x = (abx + bcx)/2, abc_y = (aby + bcy)/2
    const bcd_x = (bcx + cdx)/2, bcd_y = (bcy + cdy)/2
    const mx = (abc_x + bcd_x)/2, my = (abc_y + bcd_y)/2
    subdivide(ax, ay, abx, aby, abc_x, abc_y, mx, my, depth + 1)
    subdivide(mx, my, bcd_x, bcd_y, cdx, cdy, dx, dy, depth + 1)
  }
  subdivide(x0, y0, cx0, cy0, cx1, cy1, x1, y1, 0)
  return path_segments(xs, ys)
}

export function span_path_indices(segments: PathSegment[], direction: SpanDirection, value: number): number[] {
  return segments.filter(segment => {
    const a = direction == "h" ? segment.sx0 : segment.sy0
    const b = direction == "h" ? segment.sx1 : segment.sy1
    return min(a, b) <= value && value <= max(a, b)
  }).map(segment => segment.index)
}

export function path_marking_hits_span(path_marking: PathPlacementView, i: number, segments: PathSegment[], direction: SpanDirection, value: number): number | null {
  if (segments.length == 0) {
    return null
  }
  const length = path_length(segments)
  for (const placement of path_marking.placements(i)) {
    const positioned = position_path_marking(path_marking, i, segments, length, placement)
    if (marking_hits_span(positioned, i, direction, value)) {
      return positioned.index
    }
  }
  return null
}

export function path_marking_hits_rect(path_marking: PathPlacementView, i: number, segments: PathSegment[], rect: RectGeometry): number | null {
  if (segments.length == 0) {
    return null
  }
  const length = path_length(segments)
  for (const placement of path_marking.placements(i)) {
    const positioned = position_path_marking(path_marking, i, segments, length, placement)
    if (marking_hits_rect(positioned, i, rect)) {
      return positioned.index
    }
  }
  return null
}

// Whether any segment of a path, or any of a row's positioned markings, is
// hit. These loop directly and return on the first hit, so that hit testing
// doesn't allocate callbacks per row.

export function path_hits_point(segments: PathSegment[], point: ScreenPoint, threshold: number): boolean {
  for (const {sx0, sy0, sx1, sy1} of segments) {
    if (hittest.dist_to_segment(point, {x: sx0, y: sy0}, {x: sx1, y: sy1}) < threshold) {
      return true
    }
  }
  return false
}

export function path_hits_span(segments: PathSegment[], direction: SpanDirection, value: number): boolean {
  for (const {sx0, sy0, sx1, sy1} of segments) {
    const a = direction == "h" ? sx0 : sy0
    const b = direction == "h" ? sx1 : sy1
    if (min(a, b) <= value && value <= max(a, b)) {
      return true
    }
  }
  return false
}

export function path_hits_rect(segments: PathSegment[], rect: RectGeometry): boolean {
  for (const {sx0, sy0, sx1, sy1} of segments) {
    if (hittest.segment_intersects_rect({x: sx0, y: sy0}, {x: sx1, y: sy1}, rect)) {
      return true
    }
  }
  return false
}

export function markings_hit_point(markings: PositionedPathMarking[], i: number, point: ScreenPoint, hit_dilation: number = 0): boolean {
  for (const positioned of markings) {
    if (marking_hits_point(positioned, i, point, hit_dilation)) {
      return true
    }
  }
  return false
}

export function markings_hit_span(markings: PositionedPathMarking[], i: number, direction: SpanDirection, value: number): boolean {
  for (const positioned of markings) {
    if (marking_hits_span(positioned, i, direction, value)) {
      return true
    }
  }
  return false
}

export function markings_hit_rect(markings: PositionedPathMarking[], i: number, rect: RectGeometry): boolean {
  for (const positioned of markings) {
    if (marking_hits_rect(positioned, i, rect)) {
      return true
    }
  }
  return false
}
