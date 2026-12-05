import type {IndexedDataSource} from "../sources/indexed_data_source"
import type {SpatialIndex} from "core/util/spatial"
import type {PointGeometry, SpanGeometry, RectGeometry, PolyGeometry} from "core/geometry"
import {LineVector, FillVector, HatchVector} from "core/property_mixins"
import type * as visuals from "core/visuals"
import type {Rect, Indices} from "core/types"
import * as hittest from "core/hittest"
import * as p from "core/properties"
import * as u from "core/uniforms"
import {minmax2} from "core/util/arrayable"
import type {Context2d} from "core/util/canvas"
import {is_MarkerType, marker_funcs} from "./defs"
import {Glyph, GlyphView} from "./glyph"
import {Selection} from "../selections/selection"
import type {GroupedMarkerGL} from "./webgl/grouped_marker"

export interface GroupedMarkerView extends GroupedMarker.Data {}

export abstract class GroupedMarkerView extends GlyphView {
  declare model: GroupedMarker
  declare visuals: GroupedMarker.Visuals

  /** @internal */
  declare glglyph?: GroupedMarkerGL

  override async load_glglyph() {
    const {GroupedMarkerGL} = await import("./webgl/grouped_marker")
    return GroupedMarkerGL
  }

  override async set_data(source: IndexedDataSource, indices: Indices, indices_to_update?: number[]): Promise<void> {
    this.model.check_source(source)
    await super.set_data(source, indices, indices_to_update)
  }

  protected override _compute_can_use_webgl(): boolean {
    return u.every(this.marker, is_MarkerType)
  }

  protected override _project_data(): void {
    this._project_xy<GroupedMarker.Data>("xs", this.xs.data, "ys", this.ys.data)
  }

  protected _index_data(index: SpatialIndex): void {
    const {data_size} = this
    for (let i = 0; i < data_size; i++) {
      const [x0, x1, y0, y1] = minmax2(this.xs.get(i), this.ys.get(i))
      index.add_rect(x0, y0, x1, y1)
    }
  }

  protected override _mask_data(): Indices {
    const {x_target, y_target} = this.renderer.plot_view.frame
    const hr = x_target.widen(this.max_size).map((x) => this.renderer.xscale.invert(x))
    const vr = y_target.widen(this.max_size).map((y) => this.renderer.yscale.invert(y))
    return this.index.indices({x0: hr.start, x1: hr.end, y0: vr.start, y1: vr.end})
  }

  protected _paint(ctx: Context2d, indices: Int32Array, data?: Partial<GroupedMarker.Data>): void {
    const {sxs, sys, size, angle, marker} = {...this, ...data}

    for (const i of indices) {
      const size_i = size.get(i)
      const angle_i = angle.get(i)
      const marker_i = marker.get(i)
      if (!isFinite(size_i + angle_i) || !is_MarkerType(marker_i)) {
        continue
      }

      const sx_i = sxs.get(i)
      const sy_i = sys.get(i)
      const r = size_i/2
      const n = Math.min(sx_i.length, sy_i.length)
      for (let j = 0; j < n; j++) {
        const sx = sx_i[j]
        const sy = sy_i[j]
        if (!isFinite(sx + sy)) {
          continue
        }

        ctx.save()
        ctx.beginPath()
        ctx.translate(sx, sy)
        if (angle_i != 0) {
          ctx.rotate(angle_i)
        }
        marker_funcs[marker_i](ctx, i, r, this.visuals)
        ctx.restore()
      }
    }
  }

  private _hit_features(candidates: Iterable<number>, hit: (i: number, sx: number, sy: number) => boolean): Selection {
    const indices: number[] = []
    for (const i of candidates) {
      const sx_i = this.sxs.get(i)
      const sy_i = this.sys.get(i)
      const n = Math.min(sx_i.length, sy_i.length)
      for (let j = 0; j < n; j++) {
        if (hit(i, sx_i[j], sy_i[j])) {
          indices.push(i)
          break
        }
      }
    }
    return Selection.create({indices})
  }

  protected override _hit_point(geometry: PointGeometry): Selection {
    const {sx, sy} = geometry
    const radius = this.max_size*this.model.hit_dilation
    const [x0, x1] = this.renderer.xscale.r_invert(sx - radius, sx + radius)
    const [y0, y1] = this.renderer.yscale.r_invert(sy - radius, sy + radius)
    const candidates = this.index.indices({x0, x1, y0, y1})
    return this._hit_features(candidates, (i, px, py) => {
      const hit_radius = this.size.get(i)*this.model.hit_dilation/2
      return Math.abs(px - sx) <= hit_radius && Math.abs(py - sy) <= hit_radius
    })
  }

  protected override _hit_span(geometry: SpanGeometry): Selection {
    const {sx, sy} = geometry
    const bounds = this.bounds()
    const half_size = this.max_size/2
    const [x0, x1, y0, y1] = geometry.direction == "h"
      ? [...this.renderer.xscale.r_invert(sx - half_size, sx + half_size), bounds.y0, bounds.y1]
      : [bounds.x0, bounds.x1, ...this.renderer.yscale.r_invert(sy - half_size, sy + half_size)]
    const candidates = this.index.indices({x0, x1, y0, y1})
    return this._hit_features(candidates, (i, px, py) => {
      const radius = this.size.get(i)/2
      const value = geometry.direction == "h" ? px : py
      const target = geometry.direction == "h" ? sx : sy
      return Math.abs(value - target) <= radius
    })
  }

  protected override _hit_rect(geometry: RectGeometry): Selection {
    const sx0 = Math.min(geometry.sx0, geometry.sx1)
    const sx1 = Math.max(geometry.sx0, geometry.sx1)
    const sy0 = Math.min(geometry.sy0, geometry.sy1)
    const sy1 = Math.max(geometry.sy0, geometry.sy1)
    const [x0, x1] = this.renderer.xscale.r_invert(sx0, sx1)
    const [y0, y1] = this.renderer.yscale.r_invert(sy0, sy1)
    const candidates = this.index.indices({x0, x1, y0, y1})
    return this._hit_features(candidates, (_i, px, py) =>
      sx0 <= px && px <= sx1 && sy0 <= py && py <= sy1,
    )
  }

  protected override _hit_poly(geometry: PolyGeometry): Selection {
    const {sx, sy} = geometry
    const xs = this.renderer.xscale.v_invert(sx)
    const ys = this.renderer.yscale.v_invert(sy)
    const [x0, x1, y0, y1] = minmax2(xs, ys)
    const candidates = this.index.indices({x0, x1, y0, y1})
    return this._hit_features(candidates, (_i, px, py) => hittest.point_in_poly(px, py, sx, sy))
  }

  scenterxy(i: number, sx: number, sy: number): [number, number] {
    const sx_i = this.sxs.get(i)
    const sy_i = this.sys.get(i)
    let nearest: [number, number] = [sx, sy]
    let shortest = Infinity
    const n = Math.min(sx_i.length, sy_i.length)
    for (let j = 0; j < n; j++) {
      if (!isFinite(sx_i[j] + sy_i[j])) {
        continue
      }
      if (!isFinite(sx + sy)) {
        return [sx_i[j], sy_i[j]]
      }
      const distance = Math.hypot(sx_i[j] - sx, sy_i[j] - sy)
      if (distance < shortest) {
        nearest = [sx_i[j], sy_i[j]]
        shortest = distance
      }
    }
    return nearest
  }

  override draw_legend_for_index(ctx: Context2d, {x0, x1, y0, y1}: Rect, index: number): void {
    const marker = this.marker.get(index)
    if (!is_MarkerType(marker)) {
      return
    }
    const sx = (x0 + x1)/2
    const sy = (y0 + y1)/2
    const r = Math.min(Math.abs(x1 - x0), Math.abs(y1 - y0))*0.2
    ctx.save()
    ctx.beginPath()
    ctx.translate(sx, sy)
    marker_funcs[marker](ctx, index, r, this.visuals)
    ctx.restore()
  }
}

export namespace GroupedMarker {
  export type Attrs = p.AttrsOf<Props>

  export type Props = Glyph.Props & {
    size: p.DistanceSpec
    angle: p.AngleSpec
    marker: p.MarkerSpec
    hit_dilation: p.Property<number>
  } & Mixins

  export type Mixins = LineVector & FillVector & HatchVector
  export type Visuals = Glyph.Visuals & {line: visuals.LineVector, fill: visuals.FillVector, hatch: visuals.HatchVector}
  export type Data = p.GlyphDataOf<Props & {xs: p.CoordinateSeqSpec, ys: p.CoordinateSeqSpec}>
}

export interface GroupedMarker extends GroupedMarker.Attrs {}

/** Render one or more marker coordinates as a single feature-indexed item. */
export abstract class GroupedMarker extends Glyph {
  abstract check_source(source: IndexedDataSource): void

  declare properties: GroupedMarker.Props
  declare __view_type__: GroupedMarkerView

  static {
    this.define<GroupedMarker.Props>(({Float}) => ({
      size:         [ p.ScreenSizeSpec, {value: 4} ],
      angle:        [ p.AngleSpec, 0 ],
      marker:       [ p.MarkerSpec, {value: "circle"} ],
      hit_dilation: [ Float, 1.0 ],
    }))
    this.mixins<GroupedMarker.Mixins>([LineVector, FillVector, HatchVector])
  }
}
