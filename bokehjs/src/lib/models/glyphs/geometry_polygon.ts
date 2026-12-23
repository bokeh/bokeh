import type {SpatialIndex} from "core/util/spatial"
import type {Arrayable, FloatArray} from "core/types"
import * as p from "core/properties"
import {is_NDArray, to_nested_array} from "core/util/ndarray"
import type {PathVisitor} from "core/util/polygon"
import {visit_ring_ranges} from "core/util/polygon"
import {inplace} from "core/util/projections"
import {RaggedArray} from "core/util/ragged_array"
import {isArrayable, isPlainObject} from "core/util/types"
import type {FactorLike} from "../ranges/factor_range"
import {FactorRange} from "../ranges/factor_range"
import {Patches, PatchesView} from "./patches"
import {index_paths} from "./utils"

const {min} = Math

type PolygonGeometry = {type: "Polygon" | "MultiPolygon", coordinates: Arrayable<unknown>}
class PolygonGeometrySpec extends p.DataSpec<PolygonGeometry | null> {}

type Ring<Coordinates = number[] | FloatArray> = {x: Coordinates, y: Coordinates}
type Polygon = Ring[]
// One source row can contain several parts. Each part starts with its exterior ring.
type PolygonFeature = Polygon[]

function coordinate_items(value: unknown): Arrayable<unknown> {
  if (is_NDArray(value)) {
    return to_nested_array(value)
  }
  return isArrayable(value) ? value : []
}

/** Separate the two plotted axes and ignore any altitude in the positions. */
function ring_from_positions(value: unknown): Ring<unknown[]> {
  const x: unknown[] = []
  const y: unknown[] = []
  for (const position of coordinate_items(value)) {
    if (isArrayable(position)) {
      x.push(position[0] ?? NaN)
      y.push(position[1] ?? NaN)
    }
  }
  return {x, y}
}

function finite_point(x: number, y: number): boolean {
  return isFinite(x) && isFinite(y)
}

export interface PolygonGeometryView extends PolygonGeometryGlyph.Data {}

export class PolygonGeometryView extends PatchesView {
  declare model: PolygonGeometryGlyph

  private _polygons: PolygonFeature[] = []

  private _materialize_ring({x, y}: Ring<unknown[]>): Ring {
    const {x_source, y_source} = this.renderer.coordinates
    const materialize = (range: typeof x_source, values: unknown[]) => {
      if (range instanceof FactorRange) {
        return range.v_synthetic(values as FactorLike[])
      }
      return Float64Array.from(p.convert_date_strings(values, 0), Number)
    }
    return {x: materialize(x_source, x), y: materialize(y_source, y)}
  }

  private _geometry_feature(geometry: unknown): PolygonFeature {
    if (!isPlainObject(geometry) || !("coordinates" in geometry) ||
        (geometry.type != "Polygon" && geometry.type != "MultiPolygon")) {
      return []
    }
    const coordinates = coordinate_items(geometry.coordinates)
    const parts = geometry.type == "Polygon" ? [coordinates] : coordinates
    // A part without an exterior ring cannot contribute any interior rings.
    return Array.from(parts, (part) =>
      Array.from(coordinate_items(part), (ring) => this._materialize_ring(ring_from_positions(ring))),
    ).filter((part) => part.length > 0 && part[0].x.some((x, i) => finite_point(x, part[0].y[i])))
  }

  // Geometry coordinates are projected during normalization, not through xs/ys.
  protected override _project_data(): void {}

  protected override _set_data(): void {
    if (this.base_glyph != null && this._is_inherited("geometry")) {
      this._polygons = this.base_glyph._polygons
      return
    }
    this._polygons = Array.from({length: this.data_size}, (_, i) => this._geometry_feature(this.geometry.get(i)))
    if (this.renderer.plot_view.model.use_map) {
      for (const feature of this._polygons) {
        for (const polygon of feature) {
          for (const ring of polygon) {
            inplace.project_xy(ring.x, ring.y)
          }
        }
      }
    }
  }

  protected override _map_data(): void {
    if (this.base_glyph != null && this._is_inherited("geometry")) {
      this._inherit_from<PolygonGeometryGlyph.Data>("sxs", this.base_glyph)
      this._inherit_from<PolygonGeometryGlyph.Data>("sys", this.base_glyph)
      return
    }
    const {x_scale, y_scale} = this.renderer.coordinates
    const xs: number[][] = [], ys: number[][] = []
    for (const feature of this._polygons) {
      const parts = feature.map((part) => part.map(({x, y}) => {
        const sx = x_scale.v_compute(x)
        const sy = y_scale.v_compute(y)
        const ring: Ring<number[]> = {x: [], y: []}
        for (let i = 0, n = sx.length; i < n; i++) {
          if (finite_point(sx[i], sy[i])) {
            ring.x.push(sx[i])
            ring.y.push(sy[i])
          }
        }
        return ring
      })).filter((part) => part.length > 0 && part[0].x.length > 0)
      // Patches shares its rendering and hit paths through separated subpaths.
      const x: number[] = [], y: number[] = []
      for (const part of parts) {
        for (const ring of part) {
          if (x.length != 0) {
            x.push(NaN)
            y.push(NaN)
          }
          for (let i = 0, n = ring.x.length; i < n; i++) {
            x.push(ring.x[i])
            y.push(ring.y[i])
          }
        }
      }
      xs.push(x)
      ys.push(y)
    }
    this._define_attr<PolygonGeometryGlyph.Data>("sxs", RaggedArray.from(xs, Float64Array))
    this._define_attr<PolygonGeometryGlyph.Data>("sys", RaggedArray.from(ys, Float64Array))
  }

  visit_paths(index: number, screen: boolean, visit: PathVisitor): boolean {
    if (screen) {
      const x = this.sxs.get(index)
      const y = this.sys.get(index)
      return visit_ring_ranges(x, y, (start, end) => visit(x, y, start, end))
    }
    const parts = this._polygons[index] ?? []
    for (let i = 0, n = parts.length; i < n; i++) {
      const rings = parts[i]
      for (let j = 0, n = rings.length; j < n; j++) {
        const {x, y} = rings[j]
        if (!visit(x, y, 0, min(x.length, y.length))) {
          return false
        }
      }
    }
    return true
  }

  protected override _index_data(index: SpatialIndex): void {
    for (let i = 0, n = this.data_size; i < n; i++) {
      index_paths(index, (visit) => this.visit_paths(i, false, visit))
    }
  }
}

namespace PolygonGeometryGlyph {
  export type Attrs = p.AttrsOf<Props>
  export type Props = Patches.Props & {geometry: PolygonGeometrySpec}
  export type Data = p.GlyphDataOf<Props>
}

interface PolygonGeometryGlyph extends PolygonGeometryGlyph.Attrs {}

/** Polygon and MultiPolygon features. */
class PolygonGeometryGlyph extends Patches {
  declare properties: PolygonGeometryGlyph.Props
  declare __view_type__: PolygonGeometryView

  static {
    this.prototype.default_view = PolygonGeometryView
    this.define<PolygonGeometryGlyph.Props>({
      geometry: [ PolygonGeometrySpec, {value: null} ],
    })
    this.override<PolygonGeometryGlyph.Props>({xs: {value: []}, ys: {value: []}})
  }
}

export function polygon_glyph(): PolygonGeometryGlyph {
  return PolygonGeometryGlyph.create({geometry: {field: "geometry"}})
}
