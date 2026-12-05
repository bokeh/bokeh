import {BaseMarkerGL} from "./base_marker"
import {BaseMultiMarkerGL} from "./multi_marker"
import type {GroupedMarkerView} from "../grouped_marker"
import type {Uniform} from "core/uniforms"
import {ColorUniformVector, UniformVector} from "core/uniforms"
import type {uint32} from "core/types"

const {min} = Math

export class GroupedMarkerGL extends BaseMultiMarkerGL<GroupedMarkerView> {
  private _feature_indices = new Uint32Array(0)
  private _point_offsets = new Uint32Array(1)

  override set_data_changed(): void {
    const nfeatures = this.glyph.data_size
    let nvertices = 0
    for (let i = 0; i < nfeatures; i++) {
      nvertices += min(this.glyph.xs.get(i).length, this.glyph.ys.get(i).length)
    }
    if (nvertices != this.nvertices) {
      this.nvertices = nvertices
      this.size_changed = true
    }
    this.data_changed = true
    this.visuals_changed = true
  }

  protected override _map_uniform<T>(uniform: Uniform<T>): Uniform<T> {
    if (uniform.is_scalar) {
      return uniform
    }
    return new UniformVector(Array.from(this._feature_indices, (i) => uniform.get(i)))
  }

  protected override _map_color_uniform(uniform: Uniform<uint32>): Uniform<uint32> {
    if (uniform.is_scalar) {
      return uniform
    }
    if (!(uniform instanceof ColorUniformVector)) {
      throw new Error("expected a vector color uniform")
    }
    const {array} = uniform
    return new ColorUniformVector(Uint32Array.from(this._feature_indices, (i) => array[i]))
  }

  protected override _marker_indices(indices: Int32Array): Uint32Array {
    let length = 0
    for (const feature_index of indices) {
      length += this._point_offsets[feature_index + 1] - this._point_offsets[feature_index]
    }

    const marker_indices = new Uint32Array(length)
    let offset = 0
    for (const feature_index of indices) {
      const start = this._point_offsets[feature_index]
      const end = this._point_offsets[feature_index + 1]
      for (let point_index = start; point_index < end; point_index++) {
        marker_indices[offset++] = point_index
      }
    }
    return marker_indices
  }

  protected override _set_centers(nmarkers: number, data_changed: boolean): void {
    const nfeatures = this.glyph.data_size
    const rebuild_mapping = data_changed || this._feature_indices.length != nmarkers ||
      this._point_offsets.length != nfeatures + 1
    const feature_indices = rebuild_mapping ? new Uint32Array(nmarkers) : this._feature_indices
    const point_offsets = rebuild_mapping ? new Uint32Array(nfeatures + 1) : this._point_offsets
    const centers = this._centers.get_sized_array(2*nmarkers)

    let point_index = 0
    for (let feature_index = 0; feature_index < nfeatures; feature_index++) {
      if (rebuild_mapping) {
        point_offsets[feature_index] = point_index
      }
      const sx = this.glyph.sxs.get(feature_index)
      const sy = this.glyph.sys.get(feature_index)
      const n = min(sx.length, sy.length)
      for (let j = 0; j < n; j++) {
        const x = sx[j]
        const y = sy[j]
        centers[2*point_index] = isFinite(x + y) ? x : BaseMarkerGL.missing_point
        centers[2*point_index + 1] = isFinite(x + y) ? y : BaseMarkerGL.missing_point
        if (rebuild_mapping) {
          feature_indices[point_index] = feature_index
        }
        point_index++
      }
    }
    if (rebuild_mapping) {
      point_offsets[nfeatures] = point_index
      this._feature_indices = feature_indices
      this._point_offsets = point_offsets
    }
    this._centers.update()
  }
}
