import type {SpatialIndex} from "core/util/spatial"
import type {PointGeometry, RectGeometry, SpanGeometry} from "core/geometry"
import {LineVector} from "core/property_mixins"
import type * as visuals from "core/visuals"
import {ScreenArray} from "core/types"
import type {Rect, FloatArray} from "core/types"
import * as hittest from "core/hittest"
import type * as p from "core/properties"
import {is_equal} from "core/util/eq"
import {minmax2} from "core/util/arrayable"
import type {Context2d} from "core/util/canvas"
import {RaggedArray} from "core/util/ragged_array"
import {Glyph, GlyphView, SupportsPathMarking, SupportsStrokeHitDilation} from "./glyph"
import type {SupportsHitDilation} from "./glyph"
import {generic_line_vector_legend, line_interpolation, path_hit_threshold, clip_path_to_sector} from "./utils"
import {Selection} from "../selections/selection"
import type {MultiLineGL} from "./webgl/multi_line"

import {
  path_segments, trim_path, paint_line_path, paint_path_markings, hit_line_path,
  span_path_indices, path_marking_hits_span, path_marking_hits_rect,
} from "./marked_path"
import type {PathSegment} from "./marked_path"

export interface BaseMultiLineView extends BaseMultiLine.Data {}

export abstract class BaseMultiLineView extends GlyphView {
  declare model: BaseMultiLine
  declare visuals: BaseMultiLine.Visuals

  abstract get coordinate_props(): readonly [string, string]

  /** @internal */
  declare glglyph?: MultiLineGL

  get data_coordinates(): readonly [RaggedArray<FloatArray>, RaggedArray<FloatArray>] {
    const [x, y] = this.coordinate_props
    return [this[x as keyof this] as RaggedArray<FloatArray>, this[y as keyof this] as RaggedArray<FloatArray>]
  }

  protected override _map_coordinates(): void {
    const [x, y] = this.coordinate_props
    const {base_glyph} = this
    if (base_glyph != null && this._is_inherited(x) && this._is_inherited(y)) {
      this._inherit_from<BaseMultiLine.Data>("sxs", base_glyph)
      this._inherit_from<BaseMultiLine.Data>("sys", base_glyph)
      return
    }
    const [xs, ys] = this.data_coordinates
    const [sxs, sys] = (() => {
      if (xs.data.length == ys.data.length && is_equal(xs.offsets, ys.offsets)) {
        const [sx, sy] = this.renderer.coordinates.map_to_screen(xs.data, ys.data)
        return [new RaggedArray(xs.offsets, sx), new RaggedArray(xs.offsets, sy)]
      }
      const pairs = Array.from({length: xs.length}, (_, i) => this.renderer.coordinates.map_to_screen(xs.get(i), ys.get(i)))
      return [RaggedArray.from(pairs.map(([sx]) => sx), ScreenArray), RaggedArray.from(pairs.map(([, sy]) => sy), ScreenArray)]
    })()
    this._define_attr<BaseMultiLine.Data>("sxs", sxs)
    this._define_attr<BaseMultiLine.Data>("sys", sys)
  }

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

  protected _index_data(index: SpatialIndex): void {
    const {data_size} = this
    const [xs, ys] = this.data_coordinates

    for (let i = 0; i < data_size; i++) {
      const xsi = xs.get(i)
      const ysi = ys.get(i)

      const [x0, x1, y0, y1] = minmax2(xsi, ysi)
      index.add_rect(x0, y0, x1, y1)
    }
  }

  override paint(ctx: Context2d, indices: Int32Array, data?: Partial<BaseMultiLine.Data>): void {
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

  protected _paint(ctx: Context2d, indices: Int32Array, data?: Partial<BaseMultiLine.Data>): void {
    const {sxs, sys} = {...this, ...data}

    for (const i of indices) {
      const segments = path_segments(sxs.get(i), sys.get(i))
      paint_line_path(ctx, this.visuals.line, i, segments, this.path_markings.values(), this._path_marking_insets(i))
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
    const hit_dilation = this.model.hit_dilation

    const hits: Map<number, number[]> = new Map()
    for (let i = 0, end = this.sxs.length; i < end; i++) {
      const threshold = path_hit_threshold(this.line_width.get(i), hit_dilation)
      const hit = hit_line_path(point, i, this.screen_path(i), threshold, hit_dilation,
        this.path_markings.values(), this._path_marking_insets(i))
      if (hit != null) {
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

      const {start, end} = this._path_marking_insets(i)
      const visible = clip_path_to_sector(trim_path(segments, start, end), this.renderer.coordinates)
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

      const {start, end} = this._path_marking_insets(i)
      const visible = clip_path_to_sector(trim_path(segments, start, end), this.renderer.coordinates)
      const points = new Set<number>()

      for (const segment of visible) {
        const p0 = {x: segment.sx0, y: segment.sy0}
        const p1 = {x: segment.sx1, y: segment.sy1}
        if (hittest.segment_intersects_rect(p0, p1, geometry)) {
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
    const [xs, ys] = this.data_coordinates
    const xsi = xs.get(i)
    const ysi = ys.get(i)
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

export namespace BaseMultiLine {
  export type Attrs = p.AttrsOf<Props>

  export type Props = Glyph.Props & Mixins & SupportsPathMarking & SupportsHitDilation

  export type Mixins = LineVector

  export type Visuals = Glyph.Visuals & {line: visuals.LineVector}

  export type Data = p.GlyphDataOf<Props> & {readonly sxs: RaggedArray<FloatArray>, readonly sys: RaggedArray<FloatArray>}
}

export interface BaseMultiLine extends BaseMultiLine.Attrs {}

export abstract class BaseMultiLine extends Glyph {
  declare properties: BaseMultiLine.Props
  declare __view_type__: BaseMultiLineView

  static {
    this.mixins<BaseMultiLine.Mixins>(LineVector)
    this.define<SupportsPathMarking>(SupportsPathMarking)
    this.define<SupportsHitDilation>(SupportsStrokeHitDilation)
  }
}
