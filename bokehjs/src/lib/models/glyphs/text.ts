import {XYGlyph, XYGlyphView} from "./xy_glyph"
import type {BaseTextGlyph} from "./base_text_glyph"
import {text_view, define_text} from "./base_text_glyph"
import type * as p from "core/properties"

export interface TextView extends Text.Data {
  _set_lazy_data(): Promise<void>
}

export class TextView extends text_view(XYGlyphView) {
  declare model: Text
}

export namespace Text {
  export type Attrs = p.AttrsOf<Props>
  export type Props = XYGlyph.Props & BaseTextGlyph.Props
  export type Mixins = BaseTextGlyph.Mixins
  export type Visuals = XYGlyph.Visuals & BaseTextGlyph.Visuals
  export type Data = p.GlyphDataOf<Props> & BaseTextGlyph.Data
}

export interface Text extends Text.Attrs {}

export class Text extends XYGlyph {
  declare properties: Text.Props
  declare __view_type__: TextView

  static {
    this.prototype.default_view = TextView
    define_text(this)
  }
}
