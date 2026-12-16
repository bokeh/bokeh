import {RThetaGlyph, RThetaGlyphView} from "./rtheta_glyph"
import type {BaseTextGlyph} from "./base_text_glyph"
import {text_view, define_text} from "./base_text_glyph"
import type * as p from "core/properties"

export interface PolarTextView extends PolarText.Data {
  _set_lazy_data(): Promise<void>
}

export class PolarTextView extends text_view(RThetaGlyphView) {
  declare model: PolarText
}

export namespace PolarText {
  export type Attrs = p.AttrsOf<Props>
  export type Props = RThetaGlyph.Props & BaseTextGlyph.Props
  export type Visuals = RThetaGlyph.Visuals & BaseTextGlyph.Visuals
  export type Data = RThetaGlyph.DataOf<Props> & BaseTextGlyph.Data & RThetaGlyph.Data
}

export interface PolarText extends PolarText.Attrs {}

export class PolarText extends RThetaGlyph {
  declare properties: PolarText.Props
  declare __view_type__: PolarTextView

  static {
    this.prototype.default_view = PolarTextView
    define_text(this)
  }
}
