import type {BBox} from "core/util/bbox"
import type {SpatialIndex} from "core/util/spatial"
import * as p from "core/properties"
import {Glyph, GlyphView} from "./glyph"

export interface XYGlyphView extends XYGlyph.Data {}

export abstract class XYGlyphView extends GlyphView {
  declare model: XYGlyph
  declare visuals: XYGlyph.Visuals

  override get bbox(): BBox | undefined {
    if (this.base_glyph != null) {
      return undefined
    }
    return this.renderer.coordinates.is_separable ? super.bbox : this.renderer.plot_view.frame.bbox
  }

  protected override _map_data(): void {
    if (!this.renderer.coordinates.is_separable) {
      const {base_glyph} = this
      if (base_glyph != null && this._is_inherited("x") && this._is_inherited("y")) {
        this._inherit_from<XYGlyph.Data>("sx", base_glyph)
        this._inherit_from<XYGlyph.Data>("sy", base_glyph)
      } else {
        const [sx, sy] = this.renderer.coordinates.map_to_screen(this.x, this.y)
        this._define_attr<XYGlyph.Data>("sx", sx)
        this._define_attr<XYGlyph.Data>("sy", sy)
      }
    }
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
