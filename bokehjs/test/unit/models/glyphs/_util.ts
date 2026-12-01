import {display} from "#framework/layouts"

import type {Arrayable} from "@bokehjs/core/types"
import {Range1d} from "@bokehjs/models/ranges/range1d"
import {XYPlot} from "@bokehjs/models/plots/xy_plot"
import type {Glyph} from "@bokehjs/models/glyphs/glyph"
import type {GlyphRendererView} from "@bokehjs/models/renderers/glyph_renderer"
import {GlyphRenderer} from "@bokehjs/models/renderers/glyph_renderer"
import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import type {Scale} from "@bokehjs/models/scales/scale"
import type {Range} from "@bokehjs/models/ranges/range"
import {LinearScale} from "@bokehjs/models/scales/linear_scale"
import {LogScale} from "@bokehjs/models/scales/log_scale"
import {CategoricalScale} from "@bokehjs/models/scales/categorical_scale"
import {FactorRange} from "@bokehjs/models/ranges/factor_range"
import type {ViewOf} from "@bokehjs/core/view"
import type * as p from "@bokehjs/core/properties"

type FilteredKeys<T, U> = {[P in keyof T]: T[P] extends U ? P : never}[keyof T]

type SpecsOf<P> = {[K in FilteredKeys<P, p.VectorSpec<any, any>>]: P[K] extends p.VectorSpec<infer T, any> ? Arrayable<T> : never}
export type DataOf<G extends Glyph> = Partial<SpecsOf<G["properties"]>>

export type Options = {
  axis_type?: AxisType
  reversed?: boolean
  x_range?: Range
  y_range?: Range
}

type GlyphRendererViewOf<G extends Glyph> = GlyphRendererView & {
  readonly model: GlyphRenderer<G>
  glyph: ViewOf<G>
}

export async function create_glyph_renderer_view<G extends Glyph>(
    glyph: G, data: DataOf<G> = {}, options: Options = {}): Promise<GlyphRendererViewOf<G>> {
  const axis_type = options.axis_type ?? "linear"

  const data_source = ColumnDataSource.create({data: data as {[key: string]: Arrayable}}) // TODO: exactOptionalPropertyTypes
  const glyph_renderer = GlyphRenderer.create<GlyphRenderer<G>>({glyph, data_source})

  const [x_range, x_scale] = make_scale("x", axis_type, options.x_range)
  const [y_range, y_scale] = make_scale("y", axis_type, options.y_range)

  const plot = XYPlot.create({
    width: 200, height: 200,
    x_range, y_range,
    x_scale, y_scale,
    min_border: 0,
    toolbar_location: null,
    title: null,
    renderers: [glyph_renderer],
  })

  const {view} = await display(plot)
  return view.owner.get_one(glyph_renderer) as GlyphRendererViewOf<G>
}

export async function create_glyph_view<G extends Glyph>(glyph: G, data: DataOf<G> = {}, options?: Options): Promise<ViewOf<G>> {
  return (await create_glyph_renderer_view(glyph, data, options)).glyph
}

export type AxisType = "linear" | "log" | "categorical"

function make_scale(_axis: "x" | "y", axis_type: AxisType, range?: Range): [Range, Scale] {
  switch (axis_type) {
    case "linear":
      return [range ?? Range1d.create({start: 0, end: 100}), LinearScale.create()]
    case "log":
      return [range ?? Range1d.create({start: 1, end: 1000}), LogScale.create()]
    case "categorical":
      return [range ?? FactorRange.create({factors: ["a", "b"], range_padding: 0}), CategoricalScale.create()]
  }
}
