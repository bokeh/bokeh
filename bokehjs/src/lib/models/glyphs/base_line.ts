import type {AbstractConstructor, ViewMixin} from "core/class"
import {SupportsPathMarking, SupportsStrokeHitDilation} from "./glyph"
import type {SupportsHitDilation} from "./glyph"
import {path_segments, trim_path, trace_path, paint_path_markings, hit_path_marking,
        span_path_indices, path_marking_hits_span} from "./marked_path"
import type {Glyph} from "./glyph"
import type {PositionedGlyphView} from "./positioned_glyph"
import type {PositionedGlyphData} from "./positioned_glyph"
import {generic_line_scalar_legend, line_interpolation, path_hit_threshold, clip_path_to_sector} from "./utils"
import type {PointGeometry, SpanGeometry} from "core/geometry"
import type {Arrayable, Rect} from "core/types"
import type * as p from "core/properties"
import * as mixins from "core/property_mixins"
import type * as visuals from "core/visuals"
import * as hittest from "core/hittest"
import type {Context2d} from "core/util/canvas"
import {Selection} from "../selections/selection"
import type {LineGL} from "./webgl/line_gl"

const {max, min} = Math

/** A named surface preserves protected hooks in emitted declarations. */
declare abstract class BaseLineViewSurface extends PositionedGlyphView {
  model: BaseLine
  visuals: BaseLine.Visuals
  /** @internal */
  glglyph?: LineGL
  protected _paint(ctx: Context2d, indices: Int32Array, data?: Partial<BaseLine.Data>): void
  protected _hit_point(geometry: PointGeometry): Selection
  protected _hit_span(geometry: SpanGeometry): Selection
  protected _compute_can_use_webgl(): boolean
  load_glglyph(): Promise<typeof LineGL>
  get_interpolation_hit(i: number, geometry: PointGeometry | SpanGeometry): [number, number]
}
interface BaseLineViewSurface extends BaseLine.Data {}
export type {BaseLineViewSurface as BaseLineView}

export function line_view<Base extends AbstractConstructor<PositionedGlyphView>>(
  Base: Base,
): ViewMixin<Base, BaseLineViewSurface> {
  interface BaseLineView extends BaseLine.Data {}

  abstract class BaseLineView extends Base {
    declare model: BaseLine
    declare visuals: BaseLine.Visuals

    /** @internal */
    declare glglyph?: LineGL

    override async load_glglyph() {
      const {LineGL} = await import("./webgl/line_gl")
      return LineGL
    }

    protected override _compute_can_use_webgl(): boolean {
      return this.model.path_markings.length == 0
    }

    protected _paint(ctx: Context2d, indices: Int32Array, data?: Partial<BaseLine.Data>): void {
      const {sx, sy} = {...this, ...data}
      const nonselection = this.parent.nonselection_glyph == this

      if (this.path_markings.size != 0) {
        const segments = path_segments(sx, sy)
        if (segments.length == 0) {
          return
        }
        const selected = new Set(indices)
        const segment_is_visible = (index: number) => nonselection
          ? selected.has(index) || selected.has(index + 1)
          : selected.has(index) && selected.has(index + 1)
        const {start, end} = this._path_marking_insets(0)
        const visible = trim_path(segments, start, end).filter(({index}) => segment_is_visible(index))
        if (this.visuals.line.doit) {
          ctx.beginPath()
          trace_path(ctx, visible)
          this.visuals.line.set_value(ctx)
          ctx.stroke()
        }
        paint_path_markings(ctx, this.path_markings.values(), 0, segments, ({index, placement}) => {
          if (placement == "start" || placement == "end") {
            return selected.has(placement == "start" ? segments[0].index : segments[segments.length - 1].index + 1)
          }
          return segment_is_visible(index)
        })
        return
      }

      let iprev: number | null = null
      const gap = (i: number) => iprev != null && i - iprev != 1

      let move = true
      ctx.beginPath()

      for (const i of indices) {
        const sx_i = sx[i]
        const sy_i = sy[i]

        if (nonselection && !move && iprev != null && i-iprev > 1 && isFinite(sx[iprev+1] + sy[iprev+1])) {
          ctx.lineTo(sx[iprev+1], sy[iprev+1]) // End of previous line
        }

        if (!isFinite(sx_i + sy_i)) {
          move = true
        } else {
          if (move || gap(i)) {
            if (nonselection && i > 0 && isFinite(sx[i-1] + sy[i-1])) {
              ctx.moveTo(sx[i-1], sy[i-1]) // Start of new line
              ctx.lineTo(sx_i, sy_i)
            } else {
              ctx.moveTo(sx_i, sy_i)
            }
            move = false
          } else {
            ctx.lineTo(sx_i, sy_i)
          }

          iprev = i
        }
      }

      if (nonselection && !move && iprev != null) {
        const n = sx.length
        if (iprev < n-1 && isFinite(sx[iprev+1] + sy[iprev+1])) {
          ctx.lineTo(sx[iprev+1], sy[iprev+1]) // End of final line
        }
      }

      this.visuals.line.set_value(ctx)
      ctx.stroke()
    }

    protected override _hit_point(geometry: PointGeometry): Selection {
      /* Check if the point geometry hits this line glyph and return an object
      that describes the hit result:
        Args:
          * geometry (object): object with the following keys
            * sx (float): screen x coordinate of the point
            * sy (float): screen y coordinate of the point
            * type (str): type of geometry (in this case it's a point)
      */
      const result = Selection.create()
      const point = {x: geometry.sx, y: geometry.sy}
      let shortest = 9999
      const threshold = path_hit_threshold(this.line_width.value, this.model.hit_dilation)

      if (this.path_markings.size != 0) {
        const segments = path_segments(this.sx, this.sy)
        const {start, end} = this._path_marking_insets(0)
        for (const segment of trim_path(segments, start, end)) {
          const dist = hittest.dist_to_segment(point,
            {x: segment.sx0, y: segment.sy0}, {x: segment.sx1, y: segment.sy1})
          if (dist < threshold && dist < shortest) {
            shortest = dist
            result.line_indices = [segment.index]
          }
        }
        for (const path_marking of this.path_markings.values()) {
          const index = hit_path_marking(point, path_marking, 0, segments, this.model.hit_dilation)
          if (index != null) {
            result.line_indices = [index]
          }
        }
        if (result.line_indices.length != 0) {
          result.add_to_selected_glyphs(this.model)
          result.view = this
        }
        return result
      }

      const {sx, sy} = this
      if (sx.length < 2) {
        return result
      }

      const {sx: px, sy: py} = geometry
      // For separable coordinates, skip the linear segment scan if the point lies outside
      // the line's screen-space bounding box padded by the hit threshold.
      if (this.renderer.coordinates.is_separable) {
        const {x0, y0, x1, y1} = this.index.bbox
        const {x_scale, y_scale} = this.renderer.coordinates
        const [sx0, sx1] = x_scale.r_compute(x0, x1)
        const [sy0, sy1] = y_scale.r_compute(y0, y1)
        if ((isFinite(sx0 + sx1) && (px < min(sx0, sx1) - threshold || px > max(sx0, sx1) + threshold)) ||
            (isFinite(sy0 + sy1) && (py < min(sy0, sy1) - threshold || py > max(sy0, sy1) + threshold))) {
          return result
        }
      }

      const threshold2 = threshold*threshold
      let shortest2 = shortest*shortest
      let hit_index = -1

      for (let i = 0, end = sx.length - 1; i < end; i++) {
        const dist2 = hittest.dist_to_segment_squared_xy(px, py, sx[i], sy[i], sx[i + 1], sy[i + 1])

        if (dist2 < threshold2 && dist2 < shortest2) {
          shortest2 = dist2
          hit_index = i
        }
      }

      if (hit_index != -1) {
        result.add_to_selected_glyphs(this.model)
        result.view = this
        result.line_indices = [hit_index]
      }

      return result
    }

    protected override _hit_span(geometry: SpanGeometry): Selection {
      const {sx, sy} = geometry

      if (!this.renderer.coordinates.is_separable || this.path_markings.size != 0) {
        const segments = path_segments(this.sx, this.sy)
        const {start, end} = this._path_marking_insets(0)
        const {direction} = geometry
        const value = direction == "h" ? sx : sy
        const visible = clip_path_to_sector(trim_path(segments, start, end), this.renderer.coordinates)
        const indices = new Set(span_path_indices(visible, direction, value))
        for (const path_marking of this.path_markings.values()) {
          const index = path_marking_hits_span(path_marking, 0, segments, direction, value)
          if (index != null) {
            indices.add(index)
          }
        }
        const result = Selection.create({line_indices: [...indices]})
        if (indices.size != 0) {
          result.add_to_selected_glyphs(this.model)
          result.view = this
        }
        return result
      }

      const [x, y] = this.data_coordinates
      const {x0, y0, x1, y1} = this.index.bbox
      let val: number
      let values: Arrayable<number>
      if (geometry.direction == "v") {
        val = this.renderer.yscale.invert(sy)
        if (!(val >= y0 && val <= y1)) {
          return Selection.create()
        }
        values = y
      } else {
        val = this.renderer.xscale.invert(sx)
        if (!(val >= x0 && val <= x1)) {
          return Selection.create()
        }
        values = x
      }

      const indices = []
      for (let i = 0, end = values.length-1; i < end; i++) {
        const curr = values[i]
        const next = values[i + 1]

        if ((curr <= val && val <= next) || (next <= val && val <= curr)) {
          indices.push(i)
        }
      }

      const result = Selection.create()
      if (indices.length != 0) {
        result.add_to_selected_glyphs(this.model)
        result.view = this
        result.line_indices = indices
      }
      return result
    }

    get_interpolation_hit(i: number, geometry: PointGeometry | SpanGeometry): [number, number] {
      const [x, y] = this.data_coordinates
      const [x2, y2, x3, y3] = [x[i], y[i], x[i+1], y[i+1]]
      return line_interpolation(this.renderer, geometry, x2, y2, x3, y3)
    }

    override draw_legend_for_index(ctx: Context2d, bbox: Rect, _index: number): void {
      generic_line_scalar_legend(this.visuals, ctx, bbox)
    }
  }

  return BaseLineView as unknown as ViewMixin<Base, BaseLineViewSurface>
}

export namespace BaseLine {
  export type Attrs = p.AttrsOf<Props>

  export type Props = Glyph.Props & Mixins & SupportsPathMarking & SupportsHitDilation

  export type Mixins = mixins.LineScalar

  export type Visuals = Glyph.Visuals & {line: visuals.LineScalar}

  export type Data = p.GlyphDataOf<Props> & PositionedGlyphData
}

export interface BaseLine extends Glyph, BaseLine.Attrs {
  properties: BaseLine.Props
  __view_type__: BaseLineViewSurface
}

export function define_line(cls: typeof Glyph): void {
  cls.mixins<BaseLine.Mixins>(mixins.LineScalar)
  cls.define<SupportsPathMarking>(SupportsPathMarking)
  cls.define<SupportsHitDilation>(SupportsStrokeHitDilation)
}
