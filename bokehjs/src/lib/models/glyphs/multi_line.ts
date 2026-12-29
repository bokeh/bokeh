import type {SpatialIndex} from "core/util/spatial"
import type {PointGeometry, RectGeometry, SpanGeometry} from "core/geometry"
import {LineVector} from "core/property_mixins"
import type * as visuals from "core/visuals"
import type {Rect, FloatArray} from "core/types"
import * as hittest from "core/hittest"
import * as p from "core/properties"
import {minmax2} from "core/util/arrayable"
import type {Context2d} from "core/util/canvas"
import {Glyph, GlyphView, SupportsPathMarking, SupportsStrokeHitDilation} from "./glyph"
import type {SupportsHitDilation} from "./glyph"
import {generic_line_vector_legend, line_interpolation, path_hit_threshold} from "./utils"
import {Selection} from "../selections/selection"
import type {MultiLineGL} from "./webgl/multi_line"

import {
  path_segments, trim_path, paint_line_path, paint_path_markings, hit_line_path,
  span_path_indices, path_marking_hits_span, path_marking_hits_rect,
} from "./marked_path"
import type {PathSegment} from "./marked_path"

const {min} = Math

export interface MultiLineView extends MultiLine.Data {}

export class MultiLineView extends GlyphView {
  declare model: MultiLine
  declare visuals: MultiLine.Visuals

  /** @internal */
  declare glglyph?: MultiLineGL

  override async load_glglyph() {
    const {MultiLineGL} = await import("./webgl/multi_line")
    return MultiLineGL
  }

  protected override _compute_can_use_webgl(): boolean {
    // Path markings are painted on the canvas. Until the WebGL path can shorten
    // its line geometry to matching start and end insets, keep both the shaft
    // and its path_markings on the same backend.
    return this.model.path_markings.length == 0
  }

  protected override _project_data(): void {
    this._project_xy<MultiLine.Data>("xs", this.xs.data, "ys", this.ys.data)
  }

  protected _index_data(index: SpatialIndex): void {
    const {data_size} = this

    for (let i = 0; i < data_size; i++) {
      const xsi = this.xs.get(i)
      const ysi = this.ys.get(i)

      const [x0, x1, y0, y1] = minmax2(xsi, ysi)
      index.add_rect(x0, y0, x1, y1)
    }
  }

  override paint(ctx: Context2d, indices: Int32Array, data?: Partial<MultiLine.Data>): void {
    const uses_webgl = this.has_webgl()
    super.paint(ctx, indices, data)

    if (uses_webgl) {
      const {sxs, sys} = {...this, ...data}
      for (const i of indices) {
        this._render_path_markings(ctx, i, sxs.get(i), sys.get(i))
      }
    }
  }

  screen_path(i: number): PathSegment[] {
    return path_segments(this.sxs.get(i), this.sys.get(i))
  }

  protected _paint(ctx: Context2d, indices: Int32Array, data?: Partial<MultiLine.Data>): void {
    const {sxs, sys} = {...this, ...data}

    for (const i of indices) {
      const segments = path_segments(sxs.get(i), sys.get(i))
      paint_line_path(ctx, this.visuals.line, i, segments, this.path_markings.values(), this._path_marking_insets(i, segments))
    }
  }

  protected _render_path_markings(ctx: Context2d, i: number, sx: FloatArray, sy: FloatArray): void {
    if (this.path_markings.size == 0) {
      return
    }

    paint_path_markings(ctx, this.path_markings.values(), i, path_segments(sx, sy))
  }

  protected override _hit_point(geometry: PointGeometry): Selection {
    const point = {x: geometry.sx, y: geometry.sy}
    let shortest = 9999
    const hit_dilation = this.model.hit_dilation

    const hits: Map<number, number[]> = new Map()
    for (let i = 0, end = this.sxs.length; i < end; i++) {
      const threshold = min(shortest, path_hit_threshold(this.line_width.get(i), hit_dilation))
      const segments = this.screen_path(i)
      const hit = hit_line_path(point, i, segments, threshold, hit_dilation,
        this.path_markings.values(), this._path_marking_insets(i, segments, threshold))
      if (hit != null) {
        shortest = hit.distance
        hits.set(i, [hit.index])
      }
    }

    return Selection.create({
      indices: [...hits.keys()],
      multiline_indices: hits,
    })
  }

  protected override _hit_span(geometry: SpanGeometry): Selection {
    const val = geometry.direction == "h" ? geometry.sx : geometry.sy

    const hits: Map<number, number[]> = new Map()
    for (let i = 0, end = this.sxs.length; i < end; i++) {
      const segments = this.screen_path(i)
      if (segments.length == 0) {
        continue
      }

      const {start, end} = this._path_marking_insets(i, segments)
      const visible = trim_path(segments, start, end)
      const points = new Set(span_path_indices(visible, geometry.direction, val))

      for (const path_marking of this.path_markings.values()) {
        const index = path_marking_hits_span(path_marking, i, segments, geometry.direction, val)
        if (index != null) {
          points.add(index)
        }
      }
      if (points.size > 0) {
        hits.set(i, [...points])
      }
    }

    return Selection.create({
      indices: [...hits.keys()],
      multiline_indices: hits,
    })
  }

  protected override _hit_rect(geometry: RectGeometry): Selection {
    const hits: Map<number, number[]> = new Map()
    for (let i = 0, end = this.sxs.length; i < end; i++) {
      const segments = this.screen_path(i)
      if (segments.length == 0) {
        continue
      }

      const {start, end} = this._path_marking_insets(i, segments)
      const visible = trim_path(segments, start, end)
      const points = new Set<number>()

      for (const segment of visible) {
        if (hittest.segment_intersects_rect(
          {x: segment.sx0, y: segment.sy0},
          {x: segment.sx1, y: segment.sy1},
          geometry,
        )) {
          points.add(segment.index)
        }
      }

      for (const path_marking of this.path_markings.values()) {
        const index = path_marking_hits_rect(path_marking, i, segments, geometry)
        if (index != null) {
          points.add(index)
        }
      }

      if (points.size > 0) {
        hits.set(i, [...points])
      }
    }

    return Selection.create({
      indices: [...hits.keys()],
      multiline_indices: hits,
    })
  }

  get_interpolation_hit(i: number, point_i: number, geometry: PointGeometry | SpanGeometry): [number, number] {
    const xsi = this.xs.get(i)
    const ysi = this.ys.get(i)
    const x2 = xsi[point_i]
    const y2 = ysi[point_i]
    const x3 = xsi[point_i + 1]
    const y3 = ysi[point_i + 1]
    return line_interpolation(this.renderer, geometry, x2, y2, x3, y3)
  }

  override draw_legend_for_index(ctx: Context2d, bbox: Rect, index: number): void {
    generic_line_vector_legend(this.visuals, ctx, bbox, index)
  }

  scenterxy(): [number, number] {
    throw new Error(`${this}.scenterxy() is not implemented`)
  }
}

export namespace MultiLine {
  export type Attrs = p.AttrsOf<Props>

  export type Props = Glyph.Props & {
    xs: p.CoordinateSeqSpec
    ys: p.CoordinateSeqSpec
  } & Mixins & SupportsPathMarking & SupportsHitDilation

  export type Mixins = LineVector

  export type Visuals = Glyph.Visuals & {line: visuals.LineVector}

  export type Data = p.GlyphDataOf<Props>
}

export interface MultiLine extends MultiLine.Attrs {}

export class MultiLine extends Glyph {
  declare properties: MultiLine.Props
  declare __view_type__: MultiLineView

  static {
    this.prototype.default_view = MultiLineView

    this.define<MultiLine.Props>({
      xs: [ p.XCoordinateSeqSpec, {field: "xs"} ],
      ys: [ p.YCoordinateSeqSpec, {field: "ys"} ],
    })
    this.mixins<MultiLine.Mixins>(LineVector)
    this.define<SupportsPathMarking>(SupportsPathMarking)
    this.define<SupportsHitDilation>(SupportsStrokeHitDilation)
  }
}
