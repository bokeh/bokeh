import {GlyphView} from "./glyph"
import type {Arrayable} from "core/types"
import type {SpatialIndex} from "core/util/spatial"

export type PositionedGlyphData = {
  readonly sx: Arrayable<number>
  readonly sy: Arrayable<number>
  readonly inherited_sx: boolean
  readonly inherited_sy: boolean
}

export interface PositionedGlyphView extends PositionedGlyphData {}

/** Shared scalar-coordinate mechanics, independent of public property names. */
export abstract class PositionedGlyphView extends GlyphView {
  abstract get coordinate_props(): readonly [string, string]

  get data_coordinates(): readonly [Arrayable<number>, Arrayable<number>] {
    const [x, y] = this.coordinate_props
    return [this[x as keyof this] as Arrayable<number>, this[y as keyof this] as Arrayable<number>]
  }

  protected override _map_coordinates(): void {
    const [x, y] = this.coordinate_props
    const {base_glyph} = this
    if (base_glyph != null && this._is_inherited(x) && this._is_inherited(y)) {
      this._inherit_from<PositionedGlyphData>("sx", base_glyph)
      this._inherit_from<PositionedGlyphData>("sy", base_glyph)
    } else {
      const [sx, sy] = this.renderer.coordinates.map_to_screen(...this.data_coordinates)
      this._define_attr<PositionedGlyphData>("sx", sx)
      this._define_attr<PositionedGlyphData>("sy", sy)
    }
  }

  protected _index_data(index: SpatialIndex): void {
    const [x, y] = this.data_coordinates
    const {data_size} = this
    for (let i = 0; i < data_size; i++) {
      index.add_point(x[i], y[i])
    }
  }

  scenterxy(i: number): [number, number] {
    return [this.sx[i], this.sy[i]]
  }
}
