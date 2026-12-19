import type {Geometry} from "core/geometry"
import type {TextBox} from "core/graphics"
import {point_in_poly} from "core/hittest"
import type {Color} from "core/types"
import {rotate_around} from "core/util/affine"
import type {XY} from "core/util/bbox"
import {trace_rect} from "core/util/canvas"
import type {Context2d} from "core/util/canvas"
import {color2css} from "core/util/color"

const {max, min, PI} = Math

export type LabelHitGeometry = {
  index: number
  left: number
  right: number
  top: number
  bottom: number
  angle: number
  origin: XY
  xs: [number, number, number, number]
  ys: [number, number, number, number]
  min_x: number
  max_x: number
  min_y: number
  max_y: number
}

export function upright_angle(angle: number): number {
  return angle > PI/2 ? angle - PI : angle < -PI/2 ? angle + PI : angle
}

export function paint_label(ctx: Context2d, box: TextBox, color: Color | null, alpha: number, padding: number): void {
  if (color != null && alpha != 0) {
    ctx.save()
    ctx.beginPath()
    trace_rect(ctx, box.rect(padding))
    ctx.fillStyle = color2css(color, alpha)
    ctx.fill()
    ctx.restore()
  }
  box.paint(ctx)
}

export function label_hit_geometry(index: number, box: TextBox, color: Color | null, alpha: number,
    padding: number): LabelHitGeometry | null {
  const {sx, sy} = box.position
  const angle = box.angle ?? 0
  if (!Number.isFinite(sx + sy + angle)) {
    return null
  }
  const {p0: up0, p2: up2} = box._rect()
  if (!(up2.x > up0.x && up2.y > up0.y)) {
    return null
  }
  const hit_padding = color != null && alpha != 0 ? padding : 0
  const left = up0.x - hit_padding
  const right = up2.x + hit_padding
  const top = up0.y - hit_padding
  const bottom = up2.y + hit_padding
  const {p0, p1, p2, p3} = box.rect(hit_padding)
  const xs: [number, number, number, number] = [p0.x, p1.x, p2.x, p3.x]
  const ys: [number, number, number, number] = [p0.y, p1.y, p2.y, p3.y]
  const min_x = min(...xs)
  const max_x = max(...xs)
  const min_y = min(...ys)
  const max_y = max(...ys)
  if (!Number.isFinite(min_x + max_x + min_y + max_y)) {
    return null
  }
  return {index, left, right, top, bottom, angle, origin: {x: sx, y: sy}, xs, ys, min_x, max_x, min_y, max_y}
}

function point_in_unrotated_box(point: XY, hit: LabelHitGeometry): boolean {
  const {x, y} = hit.angle == 0 ? point : rotate_around(point, hit.origin, -hit.angle)
  return hit.left <= x && x <= hit.right && hit.top <= y && y <= hit.bottom
}

function cross(o: XY, a: XY, b: XY): number {
  return (a.x - o.x)*(b.y - o.y) - (a.y - o.y)*(b.x - o.x)
}

function on_segment(p: XY, a: XY, b: XY): boolean {
  return min(a.x, b.x) <= p.x && p.x <= max(a.x, b.x) &&
         min(a.y, b.y) <= p.y && p.y <= max(a.y, b.y)
}

function segments_intersect(a0: XY, a1: XY, b0: XY, b1: XY): boolean {
  if (max(a0.x, a1.x) < min(b0.x, b1.x) || max(b0.x, b1.x) < min(a0.x, a1.x) ||
      max(a0.y, a1.y) < min(b0.y, b1.y) || max(b0.y, b1.y) < min(a0.y, a1.y)) {
    return false
  }
  const d1 = cross(b0, b1, a0)
  const d2 = cross(b0, b1, a1)
  const d3 = cross(a0, a1, b0)
  const d4 = cross(a0, a1, b1)
  if (((d1 > 0 && d2 < 0) || (d1 < 0 && d2 > 0)) &&
      ((d3 > 0 && d4 < 0) || (d3 < 0 && d4 > 0))) {
    return true
  }
  return (d1 == 0 && on_segment(a0, b0, b1)) ||
         (d2 == 0 && on_segment(a1, b0, b1)) ||
         (d3 == 0 && on_segment(b0, a0, a1)) ||
         (d4 == 0 && on_segment(b1, a0, a1))
}

export function label_hits_geometry(hit: LabelHitGeometry, geometry: Geometry): boolean {
  switch (geometry.type) {
    case "point": {
      const {sx, sy} = geometry
      if (sx < hit.min_x || sx > hit.max_x || sy < hit.min_y || sy > hit.max_y) {
        return false
      }
      return hit.angle == 0 || point_in_unrotated_box({x: sx, y: sy}, hit)
    }
    case "span": {
      return geometry.direction == "h"
        ? hit.min_x <= geometry.sx && geometry.sx <= hit.max_x
        : hit.min_y <= geometry.sy && geometry.sy <= hit.max_y
    }
    case "rect": {
      const rx0 = min(geometry.sx0, geometry.sx1)
      const rx1 = max(geometry.sx0, geometry.sx1)
      const ry0 = min(geometry.sy0, geometry.sy1)
      const ry1 = max(geometry.sy0, geometry.sy1)
      if (hit.max_x < rx0 || hit.min_x > rx1 || hit.max_y < ry0 || hit.min_y > ry1) {
        return false
      }
      if (hit.angle == 0) {
        return true
      }
      let ux_min = Infinity
      let ux_max = -Infinity
      let uy_min = Infinity
      let uy_max = -Infinity
      for (const [cx, cy] of [[rx0, ry0], [rx1, ry0], [rx1, ry1], [rx0, ry1]] as const) {
        const {x, y} = rotate_around({x: cx, y: cy}, hit.origin, -hit.angle)
        ux_min = min(ux_min, x)
        ux_max = max(ux_max, x)
        uy_min = min(uy_min, y)
        uy_max = max(uy_max, y)
      }
      return ux_max >= hit.left && ux_min <= hit.right && uy_max >= hit.top && uy_min <= hit.bottom
    }
    case "poly": {
      const {sx: gsx, sy: gsy} = geometry
      const n = gsx.length
      if (n < 3 || gsy.length != n) {
        return false
      }
      let gx_min = Infinity
      let gx_max = -Infinity
      let gy_min = Infinity
      let gy_max = -Infinity
      for (let i = 0; i < n; i++) {
        const x = gsx[i]
        const y = gsy[i]
        gx_min = min(gx_min, x)
        gx_max = max(gx_max, x)
        gy_min = min(gy_min, y)
        gy_max = max(gy_max, y)
      }
      if (hit.max_x < gx_min || hit.min_x > gx_max || hit.max_y < gy_min || hit.min_y > gy_max) {
        return false
      }
      for (let k = 0; k < 4; k++) {
        if (point_in_poly(hit.xs[k], hit.ys[k], gsx, gsy)) {
          return true
        }
      }
      for (let i = 0; i < n; i++) {
        if (point_in_unrotated_box({x: gsx[i], y: gsy[i]}, hit)) {
          return true
        }
      }
      for (let k = 0; k < 4; k++) {
        const a0 = {x: hit.xs[k], y: hit.ys[k]}
        const k_next = (k + 1) % 4
        const a1 = {x: hit.xs[k_next], y: hit.ys[k_next]}
        for (let i = 0; i < n; i++) {
          const i_next = (i + 1) % n
          const b0 = {x: gsx[i], y: gsy[i]}
          const b1 = {x: gsx[i_next], y: gsy[i_next]}
          if (segments_intersect(a0, a1, b0, b1)) {
            return true
          }
        }
      }
      return false
    }
  }
}
