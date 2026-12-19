import * as p from "core/properties"
import {PositionedGlyphView} from "./positioned_glyph"
import type {PositionedGlyphData} from "./positioned_glyph"
import {Glyph} from "./glyph"
import {require_polar_mapping} from "../coordinates/compatibility"
import type {PlotMapping} from "../coordinates/plot_mapping"

const rtheta_coordinate_props = ["radius", "theta"] as const

export interface RThetaGlyphView extends RThetaGlyph.Data {}

export abstract class RThetaGlyphView extends PositionedGlyphView {
  declare model: RThetaGlyph
  declare visuals: RThetaGlyph.Visuals

  override get coordinate_props(): typeof rtheta_coordinate_props {
    return rtheta_coordinate_props
  }
}

export namespace RThetaGlyph {
  export type DataOf<Props extends Glyph.Props> = Omit<p.GlyphDataOf<Props>, "sradius" | "stheta" | "inherited_sradius" | "inherited_stheta">
  export type Attrs = p.AttrsOf<Props>

  export type Props = Glyph.Props & {radius: p.CoordinateSpec, theta: p.CoordinateSpec}

  export type Visuals = Glyph.Visuals

  export type Data = DataOf<Props> & PositionedGlyphData
}

export interface RThetaGlyph extends RThetaGlyph.Attrs {}

export abstract class RThetaGlyph extends Glyph {
  declare properties: RThetaGlyph.Props
  declare __view_type__: RThetaGlyphView

  override coordinate_error(mapping: PlotMapping): string | null {
    return require_polar_mapping(this, mapping)
  }

  static {
    this.define<RThetaGlyph.Props>({
      radius: [p.XCoordinateSpec, {field: "radius"}],
      theta: [p.YCoordinateSpec, {field: "theta"}],
    })
  }
}
