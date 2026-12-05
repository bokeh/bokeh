import {BaseGLGlyph} from "./base"
import type {Transform} from "./base"
import type {ReglWrapper} from "./regl_wrap"
import type {GeometryView} from "../geometry"
import type {GlyphView} from "../glyph"

/** Existing marker, line, and polygon shaders retain their own buffers. */
export class GeometryGL extends BaseGLGlyph {
  constructor(regl: ReglWrapper, override readonly glyph: GeometryView) {
    super(regl, glyph)
  }

  draw(indices: Int32Array, _main: GlyphView, transform: Transform): void {
    // Component renderers resolve their own base glyphs and GPU buffers.
    this.glyph.draw_geometry(indices, transform)
  }
}
