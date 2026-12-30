import * as p from "core/properties"
import {PositionedGlyphView} from "./positioned_glyph"
import {Glyph} from "./glyph"

const xy_coordinate_props = ["x", "y"] as const

export interface XYGlyphView extends XYGlyph.Data {}

export abstract class XYGlyphView extends PositionedGlyphView {
  declare model: XYGlyph
  declare visuals: XYGlyph.Visuals

  override get coordinate_props(): typeof xy_coordinate_props {
    return xy_coordinate_props
  }

  protected override _project_data(): void {
    this._project_xy<XYGlyph.Data>("x", this.x, "y", this.y)
  }
}

export namespace XYGlyph {
  export type Attrs = p.AttrsOf<Props>

  export type Props = Glyph.Props & {x: p.CoordinateSpec, y: p.CoordinateSpec}

  export type Visuals = Glyph.Visuals

  export type Data = p.GlyphDataOf<Props>
}

export interface XYGlyph extends XYGlyph.Attrs {}

export abstract class XYGlyph extends Glyph {
  declare properties: XYGlyph.Props
  declare __view_type__: XYGlyphView

  static {
    this.define<XYGlyph.Props>({
      x: [p.XCoordinateSpec, {field: "x"}],
      y: [p.YCoordinateSpec, {field: "y"}],
    })
  }
}
