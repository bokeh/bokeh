import {XYGlyph, XYGlyphView} from "./xy_glyph"
import {inherit, SupportsPathMarking, SupportsStrokeHitDilation} from "./glyph"
import type {SupportsHitDilation} from "./glyph"
import {generic_line_vector_legend, path_hit_threshold} from "./utils"
import {LineVector} from "core/property_mixins"
import type * as visuals from "core/visuals"
import type {Rect} from "core/types"
import {to_screen} from "core/types"
import {Direction} from "core/enums"
import * as p from "core/properties"
import type {Context2d} from "core/util/canvas"
import type {SpatialIndex} from "core/util/spatial"
import type {PointGeometry, SpanGeometry, RectGeometry} from "core/geometry"
import type {PathSegment, PositionedPathMarking} from "./marked_path"
import {
  path_segments,
  trim_path,
  path_hits_point,
  path_hits_span,
  path_hits_rect,
  markings_hit_point,
  markings_hit_span,
  markings_hit_rect,
} from "./marked_path"
import {Selection} from "../selections/selection"
import {arc_sweep} from "core/util/math"
import {isNumber} from "core/util/types"

const {PI, abs, acos, atan2, ceil, cos, hypot, max, min, sin} = Math

export function point_on_arc(x: number, y: number, radius: number, start: number, end: number,
    anticlock: boolean, fraction: number): {x: number, y: number, angle: number} | null {
  if (radius < 0 || !isFinite(x + y + radius + start + end)) {
    return null
  }
  const angle = start + fraction*arc_sweep(start, end, anticlock)
  const direction = anticlock ? -1 : 1
  return {
    x: x + radius*cos(angle),
    y: y + radius*sin(angle),
    angle: atan2(direction*cos(angle), -direction*sin(angle)),
  }
}

export interface ArcView extends Arc.Data {}

export class ArcView extends XYGlyphView {
  declare model: Arc
  declare visuals: Arc.Visuals

  /** Flatten in screen space, staying within 0.25px of the arc. */
  screen_path(i: number): PathSegment[] {
    const sx = this.sx[i]
    const sy = this.sy[i]
    const radius = this.sradius[i]
    const start = this.start_angle.get(i)
    const end = this.end_angle.get(i)
    if (!(radius > 0) || !isFinite(sx + sy + radius + start + end)) {
      return []
    }
    const sweep = arc_sweep(start, end, this.model.direction == "anticlock")
    const step = radius <= 0.25 ? PI/2 : 2*acos(1 - 0.25/radius)
    const n = min(max(1, ceil(abs(sweep)/step)), 4096)
    const xs: number[] = []
    const ys: number[] = []
    for (let k = 0; k <= n; k++) {
      const angle = start + sweep*k/n
      xs.push(sx + radius*cos(angle))
      ys.push(sy + radius*sin(angle))
    }
    return path_segments(xs, ys)
  }

  /**
   * Path markings of row `i`, positioned the same way for painting and hit
   * testing, i.e. on the exact arc and not on its flattened path.
   */
  protected _row_path_markings(i: number): PositionedPathMarking[] {
    if (this.path_markings.size == 0) {
      return []
    }
    const sx = this.sx[i]
    const sy = this.sy[i]
    const sradius = this.sradius[i]
    const start_angle = this.start_angle.get(i)
    const end_angle = this.end_angle.get(i)
    if (!isFinite(sx + sy + sradius + start_angle + end_angle)) {
      return []
    }
    const anticlock = this.model.direction == "anticlock"
    const sweep = arc_sweep(start_angle, end_angle, anticlock)
    return this._position_path_markings(i, sx, sy, sradius, start_angle, sweep, anticlock)
  }

  protected override _hit_point(geometry: PointGeometry): Selection {
    const point = {x: geometry.sx, y: geometry.sy}
    const indices: number[] = []
    const {hit_dilation} = this.model
    for (let i = 0; i < this.data_size; i++) {
      const {start, end} = this._path_marking_insets(i)
      const shaft = trim_path(this.screen_path(i), start, end)
      const threshold = path_hit_threshold(this.line_width.get(i), hit_dilation)
      if (path_hits_point(shaft, point, threshold) || markings_hit_point(this._row_path_markings(i), i, point, hit_dilation)) {
        indices.push(i)
      }
    }
    return Selection.create({indices})
  }

  protected override _hit_span(geometry: SpanGeometry): Selection {
    const {direction} = geometry
    const value = direction == "h" ? geometry.sx : geometry.sy
    const indices: number[] = []
    for (let i = 0; i < this.data_size; i++) {
      const {start, end} = this._path_marking_insets(i)
      const shaft = trim_path(this.screen_path(i), start, end)
      if (path_hits_span(shaft, direction, value) || markings_hit_span(this._row_path_markings(i), i, direction, value)) {
        indices.push(i)
      }
    }
    return Selection.create({indices})
  }

  protected override _hit_rect(geometry: RectGeometry): Selection {
    const indices: number[] = []
    for (let i = 0; i < this.data_size; i++) {
      const {start, end} = this._path_marking_insets(i)
      const shaft = trim_path(this.screen_path(i), start, end)
      if (path_hits_rect(shaft, geometry) || markings_hit_rect(this._row_path_markings(i), i, geometry)) {
        indices.push(i)
      }
    }
    return Selection.create({indices})
  }

  point_on_path(i: number, fraction: number): {x: number, y: number, angle: number} | null {
    return point_on_arc(this.sx[i], this.sy[i], this.sradius[i], this.start_angle.get(i),
      this.end_angle.get(i), this.model.direction == "anticlock", fraction)
  }

  protected override _index_data(index: SpatialIndex): void {
    if (this.model.properties.radius.units == "screen") {
      super._index_data(index)
      return
    }

    const {x, y, radius, data_size} = this
    for (let i = 0; i < data_size; i++) {
      const x_i = x[i]
      const y_i = y[i]
      const r_i = radius.get(i)
      index.add_rect(x_i - r_i, y_i - r_i, x_i + r_i, y_i + r_i)
    }
  }

  protected override _map_data(): void {
    this._define_or_inherit_attr<Arc.Data>("sradius", () => {
      if (this.model.properties.radius.units == "data") {
        if (this.inherited_x && this.inherited_radius) {
          return inherit
        } else {
          return this.sdist(this.renderer.xscale, this.x, this.radius)
        }
      } else {
        return this.inherited_radius ? inherit : to_screen(this.radius)
      }
    })
  }

  protected _paint(ctx: Context2d, indices: Int32Array, data?: Partial<Arc.Data>): void {
    const {sx, sy, sradius, start_angle, end_angle} = {...this, ...data}
    const anticlock = this.model.direction == "anticlock"

    for (const i of indices) {
      const sx_i = sx[i]
      const sy_i = sy[i]
      const sradius_i = sradius[i]
      const start_angle_i = start_angle.get(i)
      const end_angle_i = end_angle.get(i)

      if (!isFinite(sx_i + sy_i + sradius_i + start_angle_i + end_angle_i)) {
        continue
      }

      const delta = arc_sweep(start_angle_i, end_angle_i, anticlock)
      const length = abs(delta*sradius_i)
      const direction = anticlock ? -1 : 1
      const {start, end} = this._path_marking_insets(i)
      const line_start = min(start, length)
      const line_end = max(line_start, length - min(end, length))

      if (this.visuals.line.doit && line_start < line_end) {
        ctx.beginPath()
        ctx.arc(
          sx_i, sy_i, sradius_i,
          start_angle_i + direction*line_start/sradius_i,
          start_angle_i + direction*line_end/sradius_i,
          anticlock,
        )
        this.visuals.line.apply(ctx, i)
      }

      this._render_path_markings(ctx, i, sx_i, sy_i, sradius_i, start_angle_i, delta, anticlock)
    }
  }

  protected _render_path_markings(ctx: Context2d, i: number, sx: number, sy: number, sradius: number,
      start_angle: number, sweep: number, anticlock: boolean): void {
    for (const positioned of this._position_path_markings(i, sx, sy, sradius, start_angle, sweep, anticlock)) {
      ctx.save()
      ctx.translate(positioned.sx, positioned.sy)
      ctx.rotate(positioned.angle)
      positioned.path_marking.marking.paint(ctx, i)
      ctx.restore()
    }
  }

  protected _position_path_markings(i: number, sx: number, sy: number, sradius: number,
      start_angle: number, sweep: number, anticlock: boolean): PositionedPathMarking[] {
    const direction = anticlock ? -1 : 1
    const result: PositionedPathMarking[] = []

    for (const path_marking of this.path_markings.values()) {
      for (const placement of path_marking.placements(i)) {
        const fractional = isNumber(placement) || placement == "middle"
        let angle: number
        let rotation: number
        if (fractional) {
          const fraction = isNumber(placement) ? placement : 0.5
          angle = start_angle + fraction*sweep
          rotation = angle + (anticlock ? 0 : PI)
          const distance = fraction*abs(sweep*sradius)
          const lookback = min(max(0, path_marking.marking.line_extent(i)), distance)
          if (sradius > 0 && lookback > 0) {
            const rear_angle = angle - direction*lookback/sradius
            const dx = cos(angle) - cos(rear_angle)
            const dy = sin(angle) - sin(rear_angle)
            if (hypot(dx, dy) > 1e-12) {
              rotation = atan2(dy, dx) + PI/2
            }
          }
        } else {
          const inset_angle = sradius == 0 ? 0 : path_marking.inset.get(i)/sradius
          angle = placement == "start"
          ? start_angle + direction*inset_angle
          : start_angle + sweep - direction*inset_angle
          rotation = angle + ((placement == "start") != anticlock ? 0 : PI)
        }
        const orientation = path_marking.resolve_angle(i, rotation, angle + (anticlock ? 0 : PI))
        if (!isFinite(orientation)) {
          continue
        }
        result.push({
          path_marking,
          index: i,
          sx: sradius*cos(angle) + sx,
          sy: sradius*sin(angle) + sy,
          angle: orientation,
          placement,
        })
      }
    }

    return result
  }

  override draw_legend_for_index(ctx: Context2d, bbox: Rect, index: number): void {
    generic_line_vector_legend(this.visuals, ctx, bbox, index)
  }
}

export namespace Arc {
  export type Attrs = p.AttrsOf<Props>

  export type Props = XYGlyph.Props & {
    direction: p.Property<Direction>
    radius: p.DistanceSpec
    start_angle: p.AngleSpec
    end_angle: p.AngleSpec
  } & Mixins & SupportsPathMarking & SupportsHitDilation

  export type Mixins = LineVector

  export type Visuals = XYGlyph.Visuals & {line: visuals.LineVector}

  export type Data = p.GlyphDataOf<Props>
}

export interface Arc extends Arc.Attrs {}

export class Arc extends XYGlyph {
  declare properties: Arc.Props
  declare __view_type__: ArcView

  static {
    this.prototype.default_view = ArcView

    this.mixins<Arc.Mixins>(LineVector)
    this.define<SupportsPathMarking>(SupportsPathMarking)
    this.define<SupportsHitDilation>(SupportsStrokeHitDilation)

    this.define<Arc.Props>({
      direction:   [ Direction, "anticlock" ],
      radius:      [ p.DistanceSpec, {field: "radius"} ],
      start_angle: [ p.AngleSpec, {field: "start_angle"} ],
      end_angle:   [ p.AngleSpec, {field: "end_angle"} ],
    })
  }
}
