import {PolarMarker, PolarMarkerView} from "./polar_marker"
import type {RThetaGlyph} from "./rtheta_glyph"
import type {CustomMarkerDefs} from "./base_scatter"
import type * as p from "core/properties"

export interface PolarScatterView extends PolarScatter.Data {}

export class PolarScatterView extends PolarMarkerView {
  declare model: PolarScatter
}

export namespace PolarScatter {
  export type Attrs = p.AttrsOf<Props>
  export type Props = Omit<PolarMarker.Props, "defs"> & CustomMarkerDefs<PolarScatter>
  export type Visuals = PolarMarker.Visuals
  export type Data = RThetaGlyph.DataOf<Props> & PolarMarker.Data
}

export interface PolarScatter extends PolarScatter.Attrs {}

export class PolarScatter extends PolarMarker {
  declare defs: PolarScatter.Attrs["defs"]
  declare properties: PolarScatter.Props
  declare __view_type__: PolarScatterView

  static {
    this.prototype.default_view = PolarScatterView
  }
}
