import type {BaseLine, BaseLineView} from "./base_line"
import {PolarLine, PolarLineView} from "./polar_line"
import {XYGlyph, XYGlyphView} from "./xy_glyph"
import {define_line, line_view} from "./base_line"
import type {Glyph, GlyphView} from "./glyph"
import type * as p from "core/properties"

export interface LineView extends Line.Data {
  load_glglyph(): ReturnType<BaseLineView["load_glglyph"]>
}

export class LineView extends line_view(XYGlyphView) {
  declare model: Line
}

export namespace Line {
  export type Attrs = p.AttrsOf<Props>
  export type Props = XYGlyph.Props & BaseLine.Props
  export type Mixins = BaseLine.Mixins
  export type Visuals = XYGlyph.Visuals & BaseLine.Visuals
  export type Data = p.GlyphDataOf<Props> & BaseLine.Data
}

export interface Line extends Line.Attrs {}

export class Line extends XYGlyph {
  declare properties: Line.Props
  declare __view_type__: LineView

  static {
    this.prototype.default_view = LineView
    define_line(this)
  }
}

export function is_line_glyph(glyph: Glyph): glyph is Line | PolarLine {
  return glyph instanceof Line || glyph instanceof PolarLine
}

export function is_line_view(view: GlyphView): view is LineView | PolarLineView {
  return view instanceof LineView || view instanceof PolarLineView
}
