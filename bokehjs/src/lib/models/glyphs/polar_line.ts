import type {BaseLineView} from "./base_line"
import {RThetaGlyph, RThetaGlyphView} from "./rtheta_glyph"
import type {BaseLine} from "./base_line"
import {line_view, define_line} from "./base_line"
import type * as p from "core/properties"

export interface PolarLineView extends PolarLine.Data {
  load_glglyph(): ReturnType<BaseLineView["load_glglyph"]>
}

export class PolarLineView extends line_view(RThetaGlyphView) {
  declare model: PolarLine
}

export namespace PolarLine {
  export type Attrs = p.AttrsOf<Props>
  export type Props = RThetaGlyph.Props & BaseLine.Props
  export type Visuals = RThetaGlyph.Visuals & BaseLine.Visuals
  export type Data = RThetaGlyph.DataOf<Props> & BaseLine.Data & RThetaGlyph.Data
}

export interface PolarLine extends PolarLine.Attrs {}

export class PolarLine extends RThetaGlyph {
  declare properties: PolarLine.Props
  declare __view_type__: PolarLineView

  static {
    this.prototype.default_view = PolarLineView
    define_line(this)
  }
}
