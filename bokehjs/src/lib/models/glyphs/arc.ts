import {XYGlyph, XYGlyphView} from "./xy_glyph"
import {inherit, SupportsPathMarking} from "./glyph"
import {generic_line_vector_legend} from "./utils"
import {LineVector} from "core/property_mixins"
import type * as visuals from "core/visuals"
import type {Rect} from "core/types"
import {to_screen} from "core/types"
import {Direction} from "core/enums"
import * as p from "core/properties"
import type {Context2d} from "core/util/canvas"
import type {SpatialIndex} from "core/util/spatial"
import type {PointGeometry, SpanGeometry, RectGeometry} from "core/geometry"
import {dist_to_segment, segment_intersects_rect} from "core/hittest"
import type {PathSegment} from "./marked_path"
import {
  path_segments, trim_path, hit_path_marking, span_path_indices, path_marking_hits_span, path_marking_hits_rect,
} from "./marked_path"
import {Selection} from "../selections/selection"

function arc_sweep(start: number, end: number, anticlock: boolean): number {
  const delta = end - start
  const tau = 2*Math.PI
  return anticlock
    ? delta <= -tau ? -tau : -((-delta%tau + tau)%tau)
    : delta >= tau ? tau : (delta%tau + tau)%tau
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
    const step = radius <= 0.25 ? Math.PI/2 : 2*Math.acos(1 - 0.25/radius)
    const n = Math.min(Math.max(1, Math.ceil(Math.abs(sweep)/step)), 4096)
    const xs: number[] = []
    const ys: number[] = []
    for (let k = 0; k <= n; k++) {
      const angle = start + sweep*k/n
      xs.push(sx + radius*Math.cos(angle))
      ys.push(sy + radius*Math.sin(angle))
    }
    return path_segments(xs, ys)
  }

  protected override _hit_point(geometry: PointGeometry): Selection {
    const point = {x: geometry.sx, y: geometry.sy}
    const indices: number[] = []
    for (let i = 0; i < this.data_size; i++) {
      const segments = this.screen_path(i)
      const {start, end} = this._path_marking_insets(i)
      const threshold = Math.max(2, this.line_width.get(i)/2)
      const shaft = trim_path(segments, start, end).some((segment) => dist_to_segment(point,
        {x: segment.sx0, y: segment.sy0}, {x: segment.sx1, y: segment.sy1}) < threshold)
      const marking = [...this.path_markings.values()].some((path_marking) => hit_path_marking(point, path_marking, i, segments) != null)
      if (shaft || marking) {
        indices.push(i)
      }
    }
    return Selection.create({indices})
  }

  protected override _hit_span(geometry: SpanGeometry): Selection {
    const value = geometry.direction == "h" ? geometry.sx : geometry.sy
    const indices: number[] = []
    for (let i = 0; i < this.data_size; i++) {
      const segments = this.screen_path(i)
      const {start, end} = this._path_marking_insets(i)
      if (span_path_indices(trim_path(segments, start, end), geometry.direction, value).length != 0 ||
          [...this.path_markings.values()].some((path_marking) => path_marking_hits_span(path_marking, i, segments, geometry.direction, value) != null)) {
        indices.push(i)
      }
    }
    return Selection.create({indices})
  }

  protected override _hit_rect(geometry: RectGeometry): Selection {
    const indices: number[] = []
    for (let i = 0; i < this.data_size; i++) {
      const segments = this.screen_path(i)
      const {start, end} = this._path_marking_insets(i)
      if (trim_path(segments, start, end).some((segment) => segment_intersects_rect(
        {x: segment.sx0, y: segment.sy0}, {x: segment.sx1, y: segment.sy1}, geometry)) ||
          [...this.path_markings.values()].some((path_marking) => path_marking_hits_rect(path_marking, i, segments, geometry) != null)) {
        indices.push(i)
      }
    }
    return Selection.create({indices})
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
      const length = Math.abs(delta*sradius_i)
      const direction = anticlock ? -1 : 1
      const {start, end} = this._path_marking_insets(i)
      const line_start = Math.min(start, length)
      const line_end = Math.max(line_start, length - Math.min(end, length))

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
    const {sin, cos, PI} = Math
    const direction = anticlock ? -1 : 1

    for (const path_marking of this.path_markings.values()) {
      for (const placement of path_marking.placements(i)) {
        const fractional = typeof placement == "number" || placement == "middle"
        let angle: number
        let rotation: number
        if (fractional) {
          const fraction = typeof placement == "number" ? placement : 0.5
          angle = start_angle + fraction*sweep
          rotation = angle + (anticlock ? 0 : PI)
          const distance = fraction*Math.abs(sweep*sradius)
          const lookback = Math.min(Math.max(0, path_marking.marking.line_extent(i)), distance)
          if (sradius > 0 && lookback > 0) {
            const rear_angle = angle - direction*lookback/sradius
            const dx = cos(angle) - cos(rear_angle)
            const dy = sin(angle) - sin(rear_angle)
            if (Math.hypot(dx, dy) > 1e-12) {
              rotation = Math.atan2(dy, dx) + PI/2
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
        ctx.save()
        ctx.translate(sradius*cos(angle) + sx, sradius*sin(angle) + sy)
        ctx.rotate(orientation)
        path_marking.marking.paint(ctx, i)
        ctx.restore()
      }
    }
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
  } & Mixins & SupportsPathMarking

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

    this.define<Arc.Props>(({}) => ({
      direction:   [ Direction, "anticlock" ],
      radius:      [ p.DistanceSpec, {field: "radius"} ],
      start_angle: [ p.AngleSpec, {field: "start_angle"} ],
      end_angle:   [ p.AngleSpec, {field: "end_angle"} ],
    }))
  }
}
