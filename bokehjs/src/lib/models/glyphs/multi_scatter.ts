import {ColumnarDataSource} from "../sources/columnar_data_source"
import type {IndexedDataSource} from "../sources/indexed_data_source"
import type {SpatialIndex} from "core/util/spatial"
import type {PointGeometry, SpanGeometry, HitTestRect, HitTestPoly} from "core/geometry"
import {LineVector, FillVector, HatchVector} from "core/property_mixins"
import type * as visuals from "core/visuals"
import type {Arrayable, Rect, Indices} from "core/types"
import * as hittest from "core/hittest"
import * as p from "core/properties"
import {minmax2} from "core/util/arrayable"
import type {Context2d} from "core/util/canvas"
import {is_MarkerType, marker_funcs} from "./defs"
import {Glyph, GlyphView, SupportsHitDilation} from "./glyph"
import {Selection} from "../selections/selection"
import type {MultiScatterGL} from "./webgl/multi_scatter"

const {abs, hypot, min} = Math

function num_points(xs: Arrayable<number>, ys: Arrayable<number>): number {
  return min(xs.length, ys.length)
}

export interface MultiScatterView extends MultiScatter.Data {}

export class MultiScatterView extends GlyphView {
  declare model: MultiScatter
  declare visuals: MultiScatter.Visuals

  /** @internal */
  declare glglyph?: MultiScatterGL

  override async load_glglyph() {
    const {MultiScatterGL} = await import("./webgl/multi_scatter")
    return MultiScatterGL
  }

  override async set_data(source: IndexedDataSource, indices: Indices, indices_to_update?: number[]): Promise<void> {
    this.model.check_source(source)
    await super.set_data(source, indices, indices_to_update)
  }

  protected override _project_data(): void {
    this._project_xy<MultiScatter.Data>("xs", this.xs.data, "ys", this.ys.data)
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

  protected _paint(ctx: Context2d, indices: Int32Array, data?: Partial<MultiScatter.Data>): void {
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
      const n = num_points(sx_i, sy_i)
      for (let j = 0; j < n; j++) {
        const sx = sx_i[j]
        const sy = sy_i[j]
        if (!isFinite(sx + sy)) {
          continue
        }

        ctx.beginPath()
        ctx.translate(sx, sy)
        if (angle_i != 0) {
          ctx.rotate(angle_i)
        }
        marker_funcs[marker_i](ctx, i, r, this.visuals)
        if (angle_i != 0) {
          ctx.rotate(-angle_i)
        }
        ctx.translate(-sx, -sy)
      }
    }
  }

  private _hit_features(candidates: Iterable<number>, hit: (i: number, sx: number, sy: number) => boolean): Selection {
    const indices: number[] = []
    for (const i of candidates) {
      const sx_i = this.sxs.get(i)
      const sy_i = this.sys.get(i)
      const n = num_points(sx_i, sy_i)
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
    const radius = this.max_size/2 + this.model.hit_dilation
    const [x0, x1] = this.renderer.xscale.r_invert(sx - radius, sx + radius)
    const [y0, y1] = this.renderer.yscale.r_invert(sy - radius, sy + radius)
    const candidates = this.index.indices({x0, x1, y0, y1})
    return this._hit_features(candidates, (i, px, py) => {
      const hit_radius = this.size.get(i)/2 + this.model.hit_dilation
      return abs(px - sx) <= hit_radius && abs(py - sy) <= hit_radius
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
      return abs(value - target) <= radius
    })
  }

  protected override _hit_rect(geometry: HitTestRect): Selection {
    return this._hit_poly(hittest.rect_to_poly(geometry))
  }

  protected override _hit_poly(geometry: HitTestPoly): Selection {
    const xs = this.renderer.xscale.v_invert(geometry.sx)
    const ys = this.renderer.yscale.v_invert(geometry.sy)
    const [x0, x1, y0, y1] = minmax2(xs, ys)
    const indices = hittest.hit_test_polygon_vertices(
      this.index.indices({x0, x1, y0, y1}), geometry,
      (i, visit) => {
        const sx = this.sxs.get(i)
        const sy = this.sys.get(i)
        return visit(sx, sy, 0, num_points(sx, sy))
      },
    )
    return Selection.create({indices})
  }

  scenterxy(i: number, sx: number, sy: number): [number, number] {
    const sx_i = this.sxs.get(i)
    const sy_i = this.sys.get(i)
    let nearest: [number, number] = [sx, sy]
    let shortest = Infinity
    const n = num_points(sx_i, sy_i)
    for (let j = 0; j < n; j++) {
      const px = sx_i[j]
      const py = sy_i[j]
      if (!isFinite(px + py)) {
        continue
      }
      if (!isFinite(sx + sy)) {
        return [px, py]
      }
      const distance = hypot(px - sx, py - sy)
      if (distance < shortest) {
        nearest = [px, py]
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
    const r = min(abs(x1 - x0), abs(y1 - y0))*0.2
    ctx.save()
    ctx.beginPath()
    ctx.translate(sx, sy)
    marker_funcs[marker](ctx, index, r, this.visuals)
    ctx.restore()
  }
}

export namespace MultiScatter {
  export type Attrs = p.AttrsOf<Props>

  export type Props = Glyph.Props & {
    xs: p.CoordinateSeqSpec
    ys: p.CoordinateSeqSpec
    size: p.DistanceSpec
    angle: p.AngleSpec
    marker: p.MarkerSpec
  } & Mixins & SupportsHitDilation

  export type Mixins = LineVector & FillVector & HatchVector
  export type Visuals = Glyph.Visuals & {line: visuals.LineVector, fill: visuals.FillVector, hatch: visuals.HatchVector}
  export type Data = p.GlyphDataOf<Props>
}

export interface MultiScatter extends MultiScatter.Attrs {}

/** Render one or more marker coordinates as a single feature-indexed item. */
export class MultiScatter extends Glyph {
  declare properties: MultiScatter.Props
  declare __view_type__: MultiScatterView

  override check_source(source: IndexedDataSource): void {
    if (!(source instanceof ColumnarDataSource)) {
      throw new Error("MultiScatter requires a ColumnarDataSource")
    }
  }

  static {
    this.prototype.default_view = MultiScatterView
    this.define<SupportsHitDilation>(SupportsHitDilation)
    this.define<MultiScatter.Props>({
      xs:           [ p.XCoordinateSeqSpec, {field: "xs"} ],
      ys:           [ p.YCoordinateSeqSpec, {field: "ys"} ],
      size:         [ p.ScreenSizeSpec, {value: 4} ],
      angle:        [ p.AngleSpec, 0 ],
      marker:       [ p.MarkerSpec, {value: "circle"} ],
    })
    this.mixins<MultiScatter.Mixins>([LineVector, FillVector, HatchVector])
  }
}
