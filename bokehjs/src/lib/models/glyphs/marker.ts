import type {BaseScatterView} from "./base_scatter"
import {XYGlyph, XYGlyphView} from "./xy_glyph"
import type {BaseScatter} from "./base_scatter"
import {scatter_view, define_scatter} from "./base_scatter"
import type * as p from "core/properties"

export interface MarkerView extends Marker.Data {
  load_glglyph(): ReturnType<BaseScatterView["load_glglyph"]>
}

export abstract class MarkerView extends scatter_view(XYGlyphView) {
  declare model: Marker
}

export namespace Marker {
  export type Attrs = p.AttrsOf<Props>
  export type Props = XYGlyph.Props & BaseScatter.Props
  export type Visuals = XYGlyph.Visuals & BaseScatter.Visuals
  export type Data = p.GlyphDataOf<Props> & BaseScatter.Data
}

export interface Marker extends Marker.Attrs {}

export abstract class Marker extends XYGlyph {
  declare properties: Marker.Props
  declare __view_type__: MarkerView

  static {
    define_scatter(this)
  }
}
