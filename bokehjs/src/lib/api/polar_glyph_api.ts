import type {HasPropsFactory} from "../core/has_props"
import type {Glyph} from "../models/glyphs/glyph"
import {PolarText} from "../models/glyphs/polar_text"
import {PolarScatter} from "../models/glyphs/polar_scatter"
import {PolarLine} from "../models/glyphs/polar_line"
import {PolarPatch} from "../models/glyphs/polar_patch"
import {PolarMultiLine} from "../models/glyphs/polar_multi_line"
import {PolarSector} from "../models/glyphs/polar_sector"
import type {ColumnDataSource} from "../models/sources/column_data_source"
import type {GlyphRenderer, GlyphRendererWithSource} from "../models/renderers/glyph_renderer"
import type {GlyphArgs, AuxLine, AuxFill, AuxHatch, AuxText, AuxTextBox,
             GlyphOptions, GlyphSource, SourceOf, NamesOf} from "./glyph_api"

type PolarScatterArgs = GlyphArgs<PolarScatter.Props> & AuxLine & AuxFill & AuxHatch
type PolarLineArgs = GlyphArgs<PolarLine.Props> & AuxLine
type PolarPatchArgs = GlyphArgs<PolarPatch.Props> & AuxLine & AuxFill & AuxHatch
type PolarMultiLineArgs = GlyphArgs<PolarMultiLine.Props> & AuxLine
type PolarTextArgs = GlyphArgs<PolarText.Props> & AuxText & AuxTextBox
type PolarSectorArgs = GlyphArgs<PolarSector.Props> & AuxLine & AuxFill & AuxHatch

/** Only supported native polar glyphs, built by the shared GlyphBuilder. */
export abstract class PolarGlyphAPI {
  abstract _build_glyph<G extends Glyph>(cls: HasPropsFactory<G>, method: string, positional: NamesOf<G>, args: unknown[],
    overrides?: object, alias?: readonly [from: string, to: string]): GlyphRenderer<G>

  scatter(): GlyphRendererWithSource<PolarScatter, ColumnDataSource>
  scatter<Source extends GlyphSource = ColumnDataSource>(args: GlyphOptions<PolarScatterArgs, Source>): GlyphRendererWithSource<PolarScatter, SourceOf<Source>>
  scatter<Source extends GlyphSource = ColumnDataSource>(radius: PolarScatterArgs["radius"], theta: PolarScatterArgs["theta"], args?: GlyphOptions<Omit<PolarScatterArgs, "radius" | "theta">, Source>): GlyphRendererWithSource<PolarScatter, SourceOf<Source>>
  scatter(...args: unknown[]): GlyphRenderer<PolarScatter> {
    return this._build_glyph(PolarScatter, "scatter", ["radius", "theta"], args)
  }

  text<Source extends GlyphSource = ColumnDataSource>(args: GlyphOptions<PolarTextArgs, Source>): GlyphRendererWithSource<PolarText, SourceOf<Source>>
  text<Source extends GlyphSource = ColumnDataSource>(radius: PolarTextArgs["radius"], theta: PolarTextArgs["theta"], text: PolarTextArgs["text"], args?: GlyphOptions<Omit<PolarTextArgs, "radius" | "theta" | "text">, Source>): GlyphRendererWithSource<PolarText, SourceOf<Source>>
  text(...args: unknown[]): GlyphRenderer<PolarText> {
    return this._build_glyph(PolarText, "text", ["radius", "theta", "text"], args)
  }

  line<Source extends GlyphSource = ColumnDataSource>(args: GlyphOptions<PolarLineArgs, Source>): GlyphRendererWithSource<PolarLine, SourceOf<Source>>
  line<Source extends GlyphSource = ColumnDataSource>(radius: PolarLineArgs["radius"], theta: PolarLineArgs["theta"], args?: GlyphOptions<Omit<PolarLineArgs, "radius" | "theta">, Source>): GlyphRendererWithSource<PolarLine, SourceOf<Source>>
  line(...args: unknown[]): GlyphRenderer<PolarLine> {
    return this._build_glyph(PolarLine, "line", ["radius", "theta"], args)
  }

  patch<Source extends GlyphSource = ColumnDataSource>(args: GlyphOptions<PolarPatchArgs, Source>): GlyphRendererWithSource<PolarPatch, SourceOf<Source>>
  patch<Source extends GlyphSource = ColumnDataSource>(radius: PolarPatchArgs["radius"], theta: PolarPatchArgs["theta"], args?: GlyphOptions<Omit<PolarPatchArgs, "radius" | "theta">, Source>): GlyphRendererWithSource<PolarPatch, SourceOf<Source>>
  patch(...args: unknown[]): GlyphRenderer<PolarPatch> {
    return this._build_glyph(PolarPatch, "patch", ["radius", "theta"], args)
  }

  multi_line<Source extends GlyphSource = ColumnDataSource>(args: GlyphOptions<PolarMultiLineArgs, Source>): GlyphRendererWithSource<PolarMultiLine, SourceOf<Source>>
  multi_line<Source extends GlyphSource = ColumnDataSource>(radius: PolarMultiLineArgs["radius"], theta: PolarMultiLineArgs["theta"], args?: GlyphOptions<Omit<PolarMultiLineArgs, "radius" | "theta">, Source>): GlyphRendererWithSource<PolarMultiLine, SourceOf<Source>>
  multi_line(...args: unknown[]): GlyphRenderer<PolarMultiLine> {
    return this._build_glyph(PolarMultiLine, "multi_line", ["radius", "theta"], args)
  }

  polar_sector<Source extends GlyphSource = ColumnDataSource>(args: GlyphOptions<PolarSectorArgs, Source>): GlyphRendererWithSource<PolarSector, SourceOf<Source>>
  polar_sector<Source extends GlyphSource = ColumnDataSource>(inner_radius: PolarSectorArgs["inner_radius"], outer_radius: PolarSectorArgs["outer_radius"],
    start_angle: PolarSectorArgs["start_angle"], end_angle: PolarSectorArgs["end_angle"], args?: GlyphOptions<Omit<PolarSectorArgs, "inner_radius" | "outer_radius" | "start_angle" | "end_angle">, Source>): GlyphRendererWithSource<PolarSector, SourceOf<Source>>
  polar_sector(...args: unknown[]): GlyphRenderer<PolarSector> {
    return this._build_glyph(PolarSector, "polar_sector", ["inner_radius", "outer_radius", "start_angle", "end_angle"], args)
  }
}
