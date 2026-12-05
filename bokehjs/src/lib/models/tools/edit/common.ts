import type {MultiScatter} from "../../glyphs/multi_scatter"
import type {MultiLine} from "../../glyphs/multi_line"
import type {Patches} from "../../glyphs/patches"

export type XsYsGlyph = MultiLine | Patches
export type EditablePolyGlyph = XsYsGlyph | MultiScatter
