import type {Glyph} from "../glyphs/glyph"
import {Scatter} from "../glyphs/scatter"

export function is_polar_glyph(glyph: Glyph): boolean {
  // Figure methods check the glyph prototype before constructing the model.
  return glyph instanceof Scatter || glyph == Scatter.prototype
}
