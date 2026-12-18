import type {PlotMapping} from "../coordinates/plot_mapping"
import {require_polar_mapping} from "../coordinates/compatibility"
import {FactorRange} from "../ranges/factor_range"
import {trace_annular_wedge} from "./annular_wedge"
import {Glyph, GlyphView} from "./glyph"
import {generic_area_vector_legend} from "./utils"
import {PolarCoordinateTransform} from "../coordinates/polar_mapping"
import {Selection} from "../selections/selection"
import type {SpatialIndex} from "core/util/spatial"
import {max_by} from "core/util/arrayable"
import type {Context2d} from "core/util/canvas"
import type {PointGeometry} from "core/geometry"
import type {Rect} from "core/types"
import * as p from "core/properties"
import * as mixins from "core/property_mixins"
import type * as visuals from "core/visuals"

const {max, min} = Math

export interface PolarSectorView extends PolarSector.Data {}

export class PolarSectorView extends GlyphView {
  declare model: PolarSector
  declare visuals: PolarSector.Visuals

  private _index_period: number | null = null

  protected override _map_data(): void {
    const transform = this.renderer.coordinates
    if (transform instanceof PolarCoordinateTransform && transform.source.angular_range instanceof FactorRange) {
      throw new Error("PolarSector requires numeric angular ranges")
    }
  }

  override get index(): SpatialIndex {
    const transform = this.renderer.coordinates
    // Angular index bounds depend on units even when the data stays unchanged.
    if (this.base_glyph == null && transform instanceof PolarCoordinateTransform && this._index_period != transform.period) {
      this.index_data()
    }
    return super.index
  }

  protected _index_data(index: SpatialIndex): void {
    const t = this.renderer.coordinates
    this._index_period = t instanceof PolarCoordinateTransform ? t.period : null
    if (!(t instanceof PolarCoordinateTransform)) {
      for (let i = 0; i < this.data_size; i++) {
        index.add_empty()
      }
      return
    }
    const period = t.period
    for (let i = 0; i < this.data_size; i++) {
      const bounds = this._cell_bounds(i, t)
      if (bounds == null) {
        index.add_empty()
      } else {
        const [inner, outer, start, end] = bounds
        const a = t.normalize(start, 0)
        const b = a + end - start
        // Seam-crossing cells get a conservative angular box.
        index.add_rect(inner, b >= period ? 0 : a, outer, b >= period ? period : b)
      }
    }
  }

  private _cell_bounds(i: number, t: PolarCoordinateTransform): [number, number, number, number] | null {
    const inner = this.inner_radius.get(i)
    const outer = this.outer_radius.get(i)
    const start = this.start_angle.get(i)
    const end = this.end_angle.get(i)
    return [inner, outer, start, end].every(isFinite) && inner >= 0 && outer > inner && end > start && end - start <= t.period*(1 + 1e-10)
      ? [inner, outer, start, end] : null
  }

  private _angular_intersection(t: PolarCoordinateTransform, start: number, end: number): [number, number][] {
    const range = t.source.angular_range
    const a = t.normalize(start)
    return [a, a - t.period]
      .map((a): [number, number] => [max(range.start, a), min(range.end, a + end - start)])
      .filter(([lo, hi]) => hi > lo)
  }

  private _cell(i: number): [number, number, number, number] | null {
    const t = this.renderer.coordinates
    if (!(t instanceof PolarCoordinateTransform) || !t.validate()) {
      return null
    }
    const bounds = this._cell_bounds(i, t)
    if (bounds == null) {
      return null
    }
    const [inner, outer, start, end] = bounds
    if (this._angular_intersection(t, start, end).length == 0) {
      return null
    }
    const r0 = max(inner, t.source.radial_range.start)
    const r1 = min(outer, t.source.radial_range.end)
    return r1 > r0 ? [r0, r1, start, end] : null
  }

  protected _paint(ctx: Context2d, indices: Int32Array): void {
    const t = this.renderer.coordinates
    if (!(t instanceof PolarCoordinateTransform)) {
      return
    }
    const [cx, cy] = t.center
    const anticlock = t.mapping.direction == "anticlock"
    for (const i of indices) {
      const cell = this._cell(i)
      if (cell == null) {
        continue
      }
      const [inner, outer, start, end] = cell
      const r0 = t.x_scale.compute(inner)*t.radius
      const r1 = t.x_scale.compute(outer)*t.radius
      ctx.save()
      ctx.translate(cx, cy)
      ctx.rotate(t.angle(start))
      ctx.beginPath()
      trace_annular_wedge(ctx, r0, r1, t.angle(end) - t.angle(start), anticlock)
      this.visuals.fill.apply(ctx, i)
      this.visuals.hatch.apply(ctx, i)
      this.visuals.line.apply(ctx, i)
      ctx.restore()
    }
  }

  protected override _hit_point({sx, sy}: PointGeometry): Selection {
    const t = this.renderer.coordinates
    const indices: number[] = []
    if (t instanceof PolarCoordinateTransform) {
      const [radius, angle] = t.invert(sx, sy)
      const theta = t.normalize(angle, 0)
      const candidates = this.index.indices({x0: radius, x1: radius, y0: isNaN(theta) ? 0 : theta, y1: isNaN(theta) ? t.period : theta})
      for (const i of candidates) {
        const cell = this._cell(i)
        if (cell != null) {
          const [inner, outer, start, end] = cell
          if (inner <= radius && radius <= outer && (isNaN(angle) || t.normalize(angle, start) <= end)) {
            indices.push(i)
          }
        }
      }
    }
    return Selection.create({indices})
  }

  scenterxy(i: number, sx: number, sy: number): [number, number] {
    const t = this.renderer.coordinates
    const cell = this._cell(i)
    if (!(t instanceof PolarCoordinateTransform) || cell == null) {
      return [NaN, NaN]
    }
    const intervals = this._angular_intersection(t, cell[2], cell[3])
    const visible = intervals.length != 0 ? max_by(intervals, ([lo, hi]) => hi - lo) : null
    if (visible == null) {
      return [NaN, NaN]
    }
    const center = t.position(t.x_scale.compute((cell[0] + cell[1])/2)*t.radius, (visible[0] + visible[1])/2)
    return this.renderer.plot_view.frame.bbox.contains(...center) ? center : [sx, sy]
  }

  override draw_legend_for_index(ctx: Context2d, bbox: Rect, index: number): void {
    generic_area_vector_legend(this.visuals, ctx, bbox, index)
  }
}

export namespace PolarSector {
  export type Attrs = p.AttrsOf<Props>
  export type Props = Glyph.Props & {
    inner_radius: p.NumberSpec
    outer_radius: p.NumberSpec
    start_angle: p.NumberSpec
    end_angle: p.NumberSpec
  } & Mixins
  export type Mixins = mixins.LineVector & mixins.FillVector & mixins.HatchVector
  export type Visuals = Glyph.Visuals & {line: visuals.LineVector, fill: visuals.FillVector, hatch: visuals.HatchVector}
  export type Data = p.GlyphDataOf<Props>
}

export interface PolarSector extends PolarSector.Attrs {}

export class PolarSector extends Glyph {
  declare properties: PolarSector.Props
  declare __view_type__: PolarSectorView

  override coordinate_error(mapping: PlotMapping): string | null {
    return require_polar_mapping(this, mapping)
  }

  static {
    this.prototype.default_view = PolarSectorView
    this.define<PolarSector.Props>({
      inner_radius: [p.NumberSpec, 0],
      outer_radius: [p.NumberSpec, {field: "outer_radius"}],
      start_angle: [p.NumberSpec, {field: "start_angle"}],
      end_angle: [p.NumberSpec, {field: "end_angle"}],
    })
    this.mixins<PolarSector.Mixins>([mixins.LineVector, mixins.FillVector, mixins.HatchVector])
  }
}
