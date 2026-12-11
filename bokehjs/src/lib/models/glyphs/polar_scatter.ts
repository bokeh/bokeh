import type {BaseScatterView} from "./base_scatter"
import {PositionedGlyphView} from "./positioned_glyph"
import type {CustomMarkerDefs} from "./base_scatter"
import {BaseScatter, scatter_view} from "./base_scatter"
import * as p from "core/properties"
import {require_polar_mapping} from "../coordinates/compatibility"
import type {PlotMapping} from "../coordinates/plot_mapping"

const polar_coordinate_props = ["radius", "theta"] as const

type PolarCoordinates = {radius: p.CoordinateSpec, theta: p.CoordinateSpec}
const PolarCoordinates: p.DefineOf<PolarCoordinates> = {
  radius: [p.XCoordinateSpec, {field: "radius"}],
  theta: [p.YCoordinateSpec, {field: "theta"}],
}

export interface PolarScatterView extends PolarScatter.Data {
  load_glglyph(): ReturnType<BaseScatterView["load_glglyph"]>
}

export class PolarScatterView extends scatter_view(PositionedGlyphView) {
  declare model: PolarScatter

  override get coordinate_props(): typeof polar_coordinate_props {
    return polar_coordinate_props
  }
}

export namespace PolarScatter {
  export type Attrs = p.AttrsOf<Props>
  export type Props = Omit<BaseScatter.Props, "defs"> & CustomMarkerDefs<PolarScatter> & PolarCoordinates
  export type Visuals = BaseScatter.Visuals
  export type Data = Omit<p.GlyphDataOf<Props>, "sradius" | "stheta" | "inherited_sradius" | "inherited_stheta"> & BaseScatter.Data
}

export interface PolarScatter extends PolarScatter.Attrs {}

export class PolarScatter extends BaseScatter {
  declare defs: PolarScatter.Attrs["defs"]
  declare properties: PolarScatter.Props
  declare __view_type__: PolarScatterView

  override coordinate_error(mapping: PlotMapping): string | null {
    return require_polar_mapping(this, mapping)
  }

  static {
    this.prototype.default_view = PolarScatterView
    this.define<PolarScatter.Props>(PolarCoordinates)
  }
}
