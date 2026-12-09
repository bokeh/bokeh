import type {HasPropsFactory} from "../core/has_props"
import {isPlainObject} from "../core/util/types"
import type {Glyph} from "../models/glyphs/glyph"
import {Text} from "../models/glyphs/text"
import {Scatter} from "../models/glyphs/scatter"
import {Line} from "../models/glyphs/line"
import {Patch} from "../models/glyphs/patch"
import {MultiLine} from "../models/glyphs/multi_line"
import {PolarSector} from "../models/glyphs/polar_sector"
import type {ColumnDataSource} from "../models/sources/column_data_source"
import type {GlyphRenderer, GlyphRendererWithSource} from "../models/renderers/glyph_renderer"
import type {ScatterArgs, TextArgs, MarkerArgs, LineArgs, PatchArgs, MultiLineArgs, GlyphArgs, AuxLine, AuxFill, AuxHatch,
             GlyphOptions, GlyphSource, SourceOf, NamesOf} from "./glyph_api"
import type {PolarMapping} from "../models/coordinates/polar_mapping"
import type {CoordinateContext} from "../models/coordinates/coordinate_context"
import type {Plot} from "../models/plots/plot"
import {RadialAxis} from "../models/axes/radial_axis"
import {AngularAxis} from "../models/axes/angular_axis"
import {PolarGrid} from "../models/grids/polar_grid"
import {FactorRange} from "../models/ranges/factor_range"
import type {Range} from "../models/ranges/range"
import {CategoricalTicker} from "../models/tickers/categorical_ticker"
import {CategoricalTickFormatter} from "../models/formatters/categorical_tick_formatter"
import {AdaptiveTicker} from "../models/tickers/adaptive_ticker"

type PolarScatterArgs = ScatterArgs & {radius: MarkerArgs["x"], theta: MarkerArgs["y"]}
type PolarPathArgs<Args> = Args & {radius: MarkerArgs["x"], theta: MarkerArgs["y"]}
type PolarTextArgs = TextArgs & {radius: TextArgs["x"], theta: TextArgs["y"]}
type PolarSectorArgs = GlyphArgs<PolarSector.Props> & AuxLine & AuxFill & AuxHatch

export function add_polar_guides(plot: Plot, mapping: PolarMapping, coordinates: CoordinateContext | null = null, angular_range?: Range): void {
  for (const dimension of ["radial", "angular"] as const) {
    const axis = dimension == "radial" ? RadialAxis.create({coordinates}) : AngularAxis.create({coordinates})
    if (dimension == "angular") {
      if (angular_range instanceof FactorRange) {
        axis.ticker = CategoricalTicker.create()
        axis.formatter = CategoricalTickFormatter.create()
      } else if (mapping.angle_units == "deg") {
        axis.ticker = AdaptiveTicker.create({mantissas: [1, 1.5, 3, 4.5]})
      }
    }
    plot.add_renderers(PolarGrid.create({axis, coordinates}), axis)
  }
}

function polar_args(args: unknown[], positional_count = 2): unknown[] {
  const positional = args.length > 1
  const options = positional ? args[positional_count] : args[0]
  if (!isPlainObject(options)) {
    return args
  }
  const attrs = {...options}
  if ("radius" in attrs || "theta" in attrs) {
    if (positional || "x" in attrs || "y" in attrs) {
      throw new Error("Use either radius and theta or x and y for polar coordinates")
    }
    if (!("radius" in attrs && "theta" in attrs)) {
      throw new Error("Polar glyph requires radius and theta together")
    }
    attrs.x = attrs.radius
    attrs.y = attrs.theta
    delete attrs.radius
    delete attrs.theta
  }
  return positional ? [...args.slice(0, positional_count), attrs] : [attrs]
}

/** Only supported native polar glyphs, built by the shared GlyphBuilder. */
export abstract class PolarGlyphAPI {
  abstract _build_glyph<G extends Glyph>(cls: HasPropsFactory<G>, method: string, positional: NamesOf<G>, args: unknown[],
    overrides?: object, alias?: readonly [from: string, to: string]): GlyphRenderer<G>

  scatter(): GlyphRendererWithSource<Scatter, ColumnDataSource>
  scatter<Source extends GlyphSource = ColumnDataSource>(args: GlyphOptions<PolarScatterArgs, Source>): GlyphRendererWithSource<Scatter, SourceOf<Source>>
  scatter<Source extends GlyphSource = ColumnDataSource>(radius: MarkerArgs["x"], theta: MarkerArgs["y"], args?: GlyphOptions<ScatterArgs, Source>): GlyphRendererWithSource<Scatter, SourceOf<Source>>
  scatter(...args: unknown[]): GlyphRenderer<Scatter> {
    return this._build_glyph(Scatter, "scatter", ["x", "y"], polar_args(args))
  }

  text<Source extends GlyphSource = ColumnDataSource>(args: GlyphOptions<PolarTextArgs, Source>): GlyphRendererWithSource<Text, SourceOf<Source>>
  text<Source extends GlyphSource = ColumnDataSource>(radius: TextArgs["x"], theta: TextArgs["y"], text: TextArgs["text"], args?: GlyphOptions<TextArgs, Source>): GlyphRendererWithSource<Text, SourceOf<Source>>
  text(...args: unknown[]): GlyphRenderer<Text> {
    return this._build_glyph(Text, "text", ["x", "y", "text"], polar_args(args, 3))
  }

  line<Source extends GlyphSource = ColumnDataSource>(args: GlyphOptions<PolarPathArgs<LineArgs>, Source>): GlyphRendererWithSource<Line, SourceOf<Source>>
  line<Source extends GlyphSource = ColumnDataSource>(radius: LineArgs["x"], angle: LineArgs["y"], args?: GlyphOptions<LineArgs, Source>): GlyphRendererWithSource<Line, SourceOf<Source>>
  line(...args: unknown[]): GlyphRenderer<Line> {
    return this._build_glyph(Line, "line", ["x", "y"], polar_args(args))
  }

  patch<Source extends GlyphSource = ColumnDataSource>(args: GlyphOptions<PolarPathArgs<PatchArgs>, Source>): GlyphRendererWithSource<Patch, SourceOf<Source>>
  patch<Source extends GlyphSource = ColumnDataSource>(radius: PatchArgs["x"], angle: PatchArgs["y"], args?: GlyphOptions<PatchArgs, Source>): GlyphRendererWithSource<Patch, SourceOf<Source>>
  patch(...args: unknown[]): GlyphRenderer<Patch> {
    return this._build_glyph(Patch, "patch", ["x", "y"], polar_args(args))
  }

  multi_line<Source extends GlyphSource = ColumnDataSource>(args: GlyphOptions<MultiLineArgs, Source>): GlyphRendererWithSource<MultiLine, SourceOf<Source>>
  multi_line<Source extends GlyphSource = ColumnDataSource>(xs: MultiLineArgs["xs"], ys: MultiLineArgs["ys"], args?: GlyphOptions<MultiLineArgs, Source>): GlyphRendererWithSource<MultiLine, SourceOf<Source>>
  multi_line(...args: unknown[]): GlyphRenderer<MultiLine> {
    return this._build_glyph(MultiLine, "multi_line", ["xs", "ys"], args)
  }

  polar_sector<Source extends GlyphSource = ColumnDataSource>(args: GlyphOptions<PolarSectorArgs, Source>): GlyphRendererWithSource<PolarSector, SourceOf<Source>>
  polar_sector<Source extends GlyphSource = ColumnDataSource>(inner_radius: PolarSectorArgs["inner_radius"], outer_radius: PolarSectorArgs["outer_radius"],
    start_angle: PolarSectorArgs["start_angle"], end_angle: PolarSectorArgs["end_angle"], args?: GlyphOptions<PolarSectorArgs, Source>): GlyphRendererWithSource<PolarSector, SourceOf<Source>>
  polar_sector(...args: unknown[]): GlyphRenderer<PolarSector> {
    return this._build_glyph(PolarSector, "polar_sector", ["inner_radius", "outer_radius", "start_angle", "end_angle"], args)
  }
}
