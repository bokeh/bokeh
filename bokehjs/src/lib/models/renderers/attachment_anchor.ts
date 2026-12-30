import type {AttachmentAnchor} from "../common/kinds"
import {isNumber} from "core/util/types"
import type {XY} from "core/util/bbox"
import {HBar, HBarView} from "../glyphs/hbar"
import {VBar, VBarView} from "../glyphs/vbar"
import {LRTB, LRTBView} from "../glyphs/lrtb"
import {XYGlyph} from "../glyphs/xy_glyph"
import {PositionedGlyphView} from "../glyphs/positioned_glyph"
import {RThetaGlyph} from "../glyphs/rtheta_glyph"
import {Segment, SegmentView} from "../glyphs/segment"
import {MultiLine} from "../glyphs/multi_line"
import {BaseMultiLine, BaseMultiLineView} from "../glyphs/base_multi_line"
import {Geometry, GeometryView} from "../glyphs/geometry"
import {ArcView, point_on_arc} from "../glyphs/arc"
import {Wedge, WedgeView} from "../glyphs/wedge"
import {AnnularWedge, AnnularWedgeView} from "../glyphs/annular_wedge"
import {Bezier, BezierView} from "../glyphs/bezier"
import {is_line_glyph, is_line_view} from "../glyphs/line"
import {path_length, path_segments, point_on_path} from "../glyphs/marked_path"
import {supports_path_marking} from "../glyphs/glyph"
import type {Glyph, GlyphView} from "../glyphs/glyph"
import {is_path_node} from "../graphics/path_placement"
import type {PathNode} from "../graphics/path_placement"

const {atan2, hypot} = Math

const axis_label_hosts = [LRTB, XYGlyph, Segment, MultiLine, Bezier, Geometry] as const
export type AxisLabelHost = (typeof axis_label_hosts)[number]["prototype"]

export function supports_axis_labels(glyph: Glyph): boolean {
  return axis_label_hosts.some((cls) => glyph instanceof cls)
}

const row_attachment_hosts = [...axis_label_hosts, RThetaGlyph, BaseMultiLine] as const
export type RowAttachmentHost = (typeof row_attachment_hosts)[number]["prototype"]

export function supports_attachments(glyph: Glyph): glyph is RowAttachmentHost {
  return row_attachment_hosts.some((cls) => glyph instanceof cls)
}

export function is_line_path_anchor(at: unknown): at is PathNode | number {
  return isNumber(at) || is_path_node(at)
}

type ResolvedAnchor = Exclude<AttachmentAnchor, "auto">

export function attachment_anchor(glyph: Glyph, at: AttachmentAnchor): ResolvedAnchor | null {
  if (!supports_attachments(glyph)) {
    return null
  }
  const wedge = glyph instanceof Wedge || glyph instanceof AnnularWedge
  const path = supports_path_marking(glyph) || wedge
  if (isNumber(at)) {
    return Number.isFinite(at) && at >= 0 && at <= 1 && path ? at : null
  }
  const bar = glyph instanceof HBar || glyph instanceof VBar
  switch (at) {
    case "auto":
      return bar ? "end" : "center"
    case "middle":
      return wedge ? 0.5 : is_line_glyph(glyph) ? "middle" : "center"
    case "center_center":
    case "center":
      return "center"
    case "start":
    case "end":
      return bar || path ? at : null
    default:
      if (!(glyph instanceof LRTB)) {
        return null
      }
      switch (at) {
        case "top_center": return "top"
        case "bottom_center": return "bottom"
        case "center_left": return "left"
        case "center_right": return "right"
        default: return at
      }
  }
}

function wedge_boundary_anchor(glyph: WedgeView | AnnularWedgeView, i: number, fraction: number):
    (XY & {angle: number}) | null {
  const x = glyph.sx[i]
  const y = glyph.sy[i]
  const radius = glyph instanceof WedgeView ? glyph.sradius[i] : glyph.souter_radius[i]
  const start = glyph.start_angle.get(i)
  const end = glyph.end_angle.get(i)
  return point_on_arc(x, y, radius, start, end, glyph.model.direction == "anticlock", fraction)
}

export function resolve_anchor(glyph: GlyphView, i: number, at: ResolvedAnchor): (XY & {angle?: number, index?: number}) | null {
  const point = (() => {
    if (is_line_view(glyph) && is_line_path_anchor(at)) {
      const segments = path_segments(glyph.sx, glyph.sy)
      if (segments.length == 0) {
        return null
      }
      const fraction = isNumber(at) ? at : at == "start" ? 0 : at == "end" ? 1 : 0.5
      const node = point_on_path(segments, fraction*path_length(segments))
      const first = node.index
      const last = first + 1
      const before = hypot(node.sx - glyph.sx[first], node.sy - glyph.sy[first])
      const after = hypot(node.sx - glyph.sx[last], node.sy - glyph.sy[last])
      const index = at == "end" || at === 1 || after < before ? last : first
      return {x: node.sx, y: node.sy, angle: node.angle, index}
    }
    // Rectangle edges are clamped for painting. Keep labels at the actual value endpoints.
    if (glyph instanceof HBarView && (at == "start" || at == "end")) {
      const x = glyph.renderer.xscale.compute(at == "start" ? glyph.left[i] : glyph.right[i])
      return {x, y: glyph.sy[i]}
    }
    if (glyph instanceof VBarView && (at == "start" || at == "end")) {
      const y = glyph.renderer.yscale.compute(at == "start" ? glyph.bottom[i] : glyph.top[i])
      return {x: glyph.sx[i], y}
    }
    if (glyph instanceof ArcView) {
      const fraction = isNumber(at) ? at : at == "start" ? 0 : at == "end" ? 1 : 0.5
      return glyph.point_on_path(i, fraction)
    }
    if (glyph instanceof WedgeView || glyph instanceof AnnularWedgeView) {
      if (isNumber(at) || at == "start" || at == "end") {
        const fraction = isNumber(at) ? at : at == "start" ? 0 : 1
        return wedge_boundary_anchor(glyph, i, fraction)
      }
    }
    if (glyph instanceof SegmentView || glyph instanceof BaseMultiLineView || glyph instanceof BezierView || glyph instanceof GeometryView) {
      const path = glyph.screen_path(i)
      if (path.length == 0) {
        if (glyph instanceof SegmentView && !isNumber(at)) {
          const [x, y] = glyph.scenterxy(i)
          return {x, y, angle: 0}
        }
        return null
      }
      const distance = at == "start" ? 0 : path_length(path)*(isNumber(at) ? at : at == "end" ? 1 : 0.5)
      const {sx, sy, angle} = point_on_path(path, distance)
      if (glyph instanceof BezierView) {
        const endpoint = at == "start" || at === 0 ? "start" : at == "end" || at === 1 ? "end" : null
        if (endpoint != null) {
          const dx = endpoint == "start" ? glyph.scx0[i] - glyph.sx0[i] : glyph.sx1[i] - glyph.scx1[i]
          const dy = endpoint == "start" ? glyph.scy0[i] - glyph.sy0[i] : glyph.sy1[i] - glyph.scy1[i]
          return {x: sx, y: sy, angle: dx == 0 && dy == 0 ? angle : atan2(dy, dx)}
        }
      }
      return {x: sx, y: sy, angle}
    }
    if (glyph instanceof LRTBView || glyph instanceof PositionedGlyphView) {
      return isNumber(at) || at == "start" || at == "end" || at == "middle" ? null :
        glyph.get_anchor_point(at, i, [NaN, NaN])
    }
    return null
  })()
  return point != null && Number.isFinite(point.x + point.y) ? point : null
}
