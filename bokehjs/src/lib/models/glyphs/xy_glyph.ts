import type {SpatialIndex} from "core/util/spatial"
import * as p from "core/properties"
import {Glyph, GlyphView} from "./glyph"

export interface XYGlyphView extends XYGlyph.Data {}

export abstract class XYGlyphView extends GlyphView {
  declare model: XYGlyph
  declare visuals: XYGlyph.Visuals

  protected override _map_coordinates(): void {
    this._map_coupled<XYGlyph.Data>("x", "y", "sx", "sy")
  }

  protected override _project_data(): void {
    this._project_xy<XYGlyph.Data>("x", this.x, "y", this.y)
  }

  protected _index_data(index: SpatialIndex): void {
    const {x, y, data_size} = this

    for (let i = 0; i < data_size; i++) {
      index.add_point(x[i], y[i])
    }
  }

  scenterxy(i: number): [number, number] {
    return [this.sx[i], this.sy[i]]
  }
}

export namespace XYGlyph {
  export type Attrs = p.AttrsOf<Props>

  export type Props = Glyph.Props & {
    x: p.CoordinateSpec
    y: p.CoordinateSpec
  }

  export type Visuals = Glyph.Visuals

  export type Data = p.GlyphDataOf<Props>
}

export interface XYGlyph extends XYGlyph.Attrs {}

export abstract class XYGlyph extends Glyph {
  declare properties: XYGlyph.Props
  declare __view_type__: XYGlyphView

  static {
    this.define<XYGlyph.Props>({
      x: [ p.XCoordinateSpec, {field: "x"} ],
      y: [ p.YCoordinateSpec, {field: "y"} ],
    })
  }
}
