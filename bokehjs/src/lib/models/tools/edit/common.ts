import type {Glyph} from "../../glyphs/glyph"
import type {MultiLine} from "../../glyphs/multi_line"
import type {Patches} from "../../glyphs/patches"
import type {GlyphRendererWithSource} from "../../renderers/glyph_renderer"
import type {ColumnarDataSource} from "../../sources/columnar_data_source"

export type EditableRenderer<G extends Glyph = Glyph> = GlyphRendererWithSource<G, ColumnarDataSource>
export type XsYsGlyph = MultiLine | Patches
