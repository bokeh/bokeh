import type {BaseScatterView} from "./base_scatter"
import type {BaseScatter} from "./base_scatter"
import {scatter_view, define_scatter} from "./base_scatter"
import {RThetaGlyph, RThetaGlyphView} from "./rtheta_glyph"
import type * as p from "core/properties"
import {Indices} from "core/types"
import type {Arrayable, Rect} from "core/types"
import type {PointGeometry, SpanGeometry} from "core/geometry"
import {is_equal} from "core/util/eq"
import {SpatialIndex} from "core/util/spatial"
import {Selection} from "../selections/selection"
import {PolarCoordinateTransform} from "../coordinates/polar_mapping"

export interface PolarMarkerView extends PolarMarker.Data {
  load_glglyph(): ReturnType<BaseScatterView["load_glglyph"]>
}

export abstract class PolarMarkerView extends scatter_view(RThetaGlyphView) {
  declare model: PolarMarker

  private _screen_index?: {index?: SpatialIndex, valid: Indices, sx: Arrayable<number>, sy: Arrayable<number>}

  protected override _map_data(): void {
    const {base_glyph} = this
    const [radius, theta] = this.coordinate_props
    if (base_glyph != null && this._is_inherited(radius) && this._is_inherited(theta)) {
      this._screen_index = base_glyph._screen_index
      return
    }
    const {sx, sy} = this
    const cached = this._screen_index
    if (cached != null && is_equal(sx, cached.sx) && is_equal(sy, cached.sy)) {
      return
    }
    const valid = new Indices(this.data_size)
    for (let i = 0; i < this.data_size; i++) {
      valid.set(i, isFinite(sx[i]) && isFinite(sy[i]))
    }
    this._screen_index = {valid, sx, sy}
  }

  protected override _candidates(rect: Rect): Indices {
    const data = this._screen_index
    if (data == null) {
      return Indices.all_set(this.data_size)
    }
    if (data.index == null) {
      const index = new SpatialIndex(this.data_size)
      for (let i = 0; i < this.data_size; i++) {
        index.add_point(this.sx[i], this.sy[i])
      }
      index.finish()
      data.index = index
    }
    const {index, valid} = data
    // Whole-node spatial queries can include empty leaves.
    return index.indices(rect).intersection(valid)
  }

  protected override _mask_data(): Indices {
    return this._screen_index?.valid ?? Indices.all_set(this.data_size)
  }

  protected override _hit_point(geometry: PointGeometry): Selection {
    const {sx, sy} = geometry
    const {coordinates} = this.renderer
    if (coordinates instanceof PolarCoordinateTransform && !coordinates.contains(sx, sy)) {
      return Selection.create()
    }
    return super._hit_point(geometry)
  }

  protected override _hit_span(geometry: SpanGeometry): Selection {
    const {sx, sy} = geometry
    const half_size = this.max_size/2
    const {left, right, top, bottom} = this.renderer.plot_view.frame.bbox
    const rect = geometry.direction == "h"
      ? {x0: sx - half_size, x1: sx + half_size, y0: top, y1: bottom}
      : {x0: left, x1: right, y0: sy - half_size, y1: sy + half_size}
    return Selection.create({indices: [...this._candidates(rect)]})
  }
}

export namespace PolarMarker {
  export type Attrs = p.AttrsOf<Props>
  export type Props = RThetaGlyph.Props & BaseScatter.Props
  export type Visuals = RThetaGlyph.Visuals & BaseScatter.Visuals
  export type Data = RThetaGlyph.DataOf<Props> & BaseScatter.Data & RThetaGlyph.Data
}

export interface PolarMarker extends PolarMarker.Attrs {}

export abstract class PolarMarker extends RThetaGlyph {
  declare properties: PolarMarker.Props
  declare __view_type__: PolarMarkerView

  static {
    define_scatter(this)
  }
}
