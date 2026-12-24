import {PolarCoordinateTransform} from "../coordinates/polar_mapping"
import type {CoordinateTransform} from "../coordinates/coordinate_mapping"
import type {PathSegment} from "./marked_path"
import type * as v from "core/visuals"
import type {Context2d} from "core/util/canvas"
import type {Rect} from "core/types"
import type {PathVisitor} from "core/util/polygon"
import type {SpatialIndex} from "core/util/spatial"
import type {PointGeometry, SpanGeometry} from "core/geometry"
import * as hittest from "core/hittest"
import type {GlyphRendererView} from "../renderers/glyph_renderer"

export function path_hit_threshold(line_width: number, hit_dilation: number): number {
  return line_width/2 + hit_dilation
}

/** Maximum displacement when a screen coordinate is rounded to a pixel. */
export const screen_rounding_margin = 0.5

const {abs, fround, hypot, max, min} = Math

/** Add one feature's finite path bounds, keeping empty feature rows aligned. */
export function index_paths(index: SpatialIndex, paths: (visit: PathVisitor) => boolean): void {
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
  paths((x, y, start, end) => {
    for (let i = start; i < end; i++) {
      const xi = x[i]
      const yi = y[i]
      if (isFinite(xi) && isFinite(yi)) {
        x0 = min(x0, xi)
        y0 = min(y0, yi)
        x1 = max(x1, xi)
        y1 = max(y1, yi)
      }
    }
    return true
  })
  if (x0 <= x1 && y0 <= y1) {
    index.add_rect(x0, y0, x1, y1)
  } else {
    index.add_empty()
  }
}

export function generic_line_scalar_legend(visuals: {line: v.LineScalar},
    ctx: Context2d, {x0, x1, y0, y1}: Rect): void {
  ctx.save()
  ctx.beginPath()
  ctx.moveTo(x0, (y0 + y1) /2)
  ctx.lineTo(x1, (y0 + y1) /2)
  visuals.line.apply(ctx)
  ctx.restore()
}

export function generic_line_vector_legend(visuals: {line: v.LineVector},
    ctx: Context2d, {x0, x1, y0, y1}: Rect, i: number): void {
  ctx.save()
  ctx.beginPath()
  ctx.moveTo(x0, (y0 + y1) /2)
  ctx.lineTo(x1, (y0 + y1) /2)
  visuals.line.apply(ctx, i)
  ctx.restore()
}

export function generic_area_scalar_legend(visuals: {line?: v.LineScalar, fill: v.FillScalar, hatch?: v.HatchScalar},
    ctx: Context2d, {x0, x1, y0, y1}: Rect): void {
  const w = abs(x1 - x0)
  const dw = w*0.1
  const h = abs(y1 - y0)
  const dh = h*0.1

  const sx0 = x0 + dw
  const sx1 = x1 - dw

  const sy0 = y0 + dh
  const sy1 = y1 - dh

  ctx.beginPath()
  ctx.rect(sx0, sy0, sx1 - sx0, sy1 - sy0)

  visuals.fill.apply(ctx)
  visuals.hatch?.apply(ctx)
  visuals.line?.apply(ctx)
}

export function generic_area_vector_legend(visuals: {line?: v.LineVector, fill: v.FillVector, hatch?: v.HatchVector},
    ctx: Context2d, {x0, x1, y0, y1}: Rect, i: number): void {
  const w = abs(x1 - x0)
  const dw = w*0.1
  const h = abs(y1 - y0)
  const dh = h*0.1

  const sx0 = x0 + dw
  const sx1 = x1 - dw

  const sy0 = y0 + dh
  const sy1 = y1 - dh

  ctx.beginPath()
  ctx.rect(sx0, sy0, sx1 - sx0, sy1 - sy0)

  visuals.fill.apply(ctx, i)
  visuals.hatch?.apply(ctx, i)
  visuals.line?.apply(ctx, i)
}

export {generic_line_vector_legend as generic_line_legend}
export {generic_area_vector_legend as generic_area_legend}

export function clip_path_to_sector(segments: PathSegment[], coordinates: CoordinateTransform): PathSegment[] {
  if (!(coordinates instanceof PolarCoordinateTransform) || coordinates.full_circle) {
    return segments
  }
  return segments.flatMap((segment) => {
    const pieces = coordinates.clip_to_sector({x: segment.sx0, y: segment.sy0}, {x: segment.sx1, y: segment.sy1})
    return pieces.map(([p0, p1]) => ({
      ...segment,
      sx0: p0.x, sy0: p0.y, sx1: p1.x, sy1: p1.y,
      length: hypot(p1.x - p0.x, p1.y - p0.y),
      move: true,
    }))
  })
}

export function line_interpolation(renderer: GlyphRendererView, geometry: PointGeometry | SpanGeometry, x2: number, y2: number, x3: number, y3: number): [number, number] {
  const {sx, sy} = geometry
  const {coordinates} = renderer
  if (!coordinates.is_separable) {
    const [ax, ay] = coordinates.compute(x2, y2)
    const [bx, by] = coordinates.compute(x3, y3)
    if (geometry.type == "span") {
      // Compare at ScreenArray precision, as in span hit testing.
      if (geometry.direction == "h" && fround(ax) != fround(bx)) {
        return coordinates.invert(sx, ay + (sx - ax)/(bx - ax)*(by - ay))
      }
      if (geometry.direction == "v" && fround(ay) != fround(by)) {
        return coordinates.invert(ax + (sy - ay)/(by - ay)*(bx - ax), sy)
      }
    }
    const {x, y} = hittest.closest_point_on_segment({x: sx, y: sy}, {x: ax, y: ay}, {x: bx, y: by})
    return coordinates.invert(x, y)
  }

  let x0: number, x1: number
  let y0: number, y1: number

  if (geometry.type == "point") {
    // The +/- adjustments here are to dilate the hit point into a virtual "segment" to use below
    [y0, y1] = renderer.yscale.r_invert(sy-1, sy+1)
    ;[x0, x1] = renderer.xscale.r_invert(sx-1, sx+1)
  } else {
    // The +/- adjustments here are to handle cases such as purely horizontal or vertical lines
    if (geometry.direction == "v") {
      [y0, y1] = renderer.yscale.r_invert(sy, sy)
      ;[x0, x1] = [min(x2-1, x3-1), max(x2+1, x3+1)]
    } else {
      [x0, x1] = renderer.xscale.r_invert(sx, sx)
      ;[y0, y1] = [min(y2-1, y3-1), max(y2+1, y3+1)]
    }
  }

  const {x, y} = hittest.check_2_segments_intersect(x0, y0, x1, y1, x2, y2, x3, y3)
  return [x!, y!] // XXX: null is not handled at use sites
}
