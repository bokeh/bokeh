import {Marker, MarkerView} from "./marker"
import {custom_marker_defs} from "./base_scatter"
import type {CustomMarkerArgs, CustomMarkerDefs as BaseCustomMarkerDefs} from "./base_scatter"
import type * as p from "core/properties"

export type {CustomMarkerArgs} from "./base_scatter"
export type CustomMarkerDefs<Obj = Scatter, Args = CustomMarkerArgs> = BaseCustomMarkerDefs<Obj, Args>
export const CustomMarkerDefs = custom_marker_defs<Scatter>()
export {compile_custom_marker_defs, custom_marker_defs} from "./base_scatter"

export interface ScatterView extends Scatter.Data {}

export class ScatterView extends MarkerView {
  declare model: Scatter
}

export namespace Scatter {
  export type Attrs = p.AttrsOf<Props>
  export type Props = Omit<Marker.Props, "defs"> & CustomMarkerDefs
  export type Visuals = Marker.Visuals
  export type Data = p.GlyphDataOf<Props> & Marker.Data
}

export interface Scatter extends Scatter.Attrs {}

export class Scatter extends Marker {
  declare defs: Scatter.Attrs["defs"]
  declare properties: Scatter.Props
  declare __view_type__: ScatterView

  static {
    this.prototype.default_view = ScatterView
  }
}
