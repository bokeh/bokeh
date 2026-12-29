import {BaseMultiLine, BaseMultiLineView} from "./base_multi_line"
import {require_polar_mapping} from "../coordinates/compatibility"
import type {PlotMapping} from "../coordinates/plot_mapping"
import type {RThetaGlyph} from "./rtheta_glyph"
import * as p from "core/properties"

const coordinate_props = ["radius", "theta"] as const

export interface PolarMultiLineView extends PolarMultiLine.Data {}

export class PolarMultiLineView extends BaseMultiLineView {
  declare model: PolarMultiLine

  override get coordinate_props(): typeof coordinate_props {
    return coordinate_props
  }
}

export namespace PolarMultiLine {
  export type Attrs = p.AttrsOf<Props>
  export type Props = BaseMultiLine.Props & {radius: p.CoordinateSeqSpec, theta: p.CoordinateSeqSpec}
  export type Visuals = BaseMultiLine.Visuals
  export type Data = RThetaGlyph.DataOf<Props> & BaseMultiLine.Data
}

export interface PolarMultiLine extends PolarMultiLine.Attrs {}

export class PolarMultiLine extends BaseMultiLine {
  declare properties: PolarMultiLine.Props
  declare __view_type__: PolarMultiLineView

  override coordinate_error(mapping: PlotMapping): string | null {
    return require_polar_mapping(this, mapping)
  }

  static {
    this.prototype.default_view = PolarMultiLineView
    this.define<PolarMultiLine.Props>({
      radius: [p.XCoordinateSeqSpec, {field: "radius"}],
      theta: [p.YCoordinateSeqSpec, {field: "theta"}],
    })
  }
}
