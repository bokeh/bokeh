import {RadialAxis} from "../models/axes/radial_axis"
import {AngularAxis} from "../models/axes/angular_axis"
import {construct} from "../core/has_props"
import type {HasProps, HasPropsClass, ModelAttrs} from "../core/has_props"
import type {Attrs} from "../core/types"
import {extend} from "../core/class"
import {isArray, isPlainObject, isString} from "../core/util/types"
import {PolarFigure as BasePolarFigure} from "../models/plots/polar_figure"
import {PolarAxis} from "../models/axes/polar_axis"
import {PolarGrid} from "../models/grids/polar_grid"
import {AdaptiveTicker} from "../models/tickers/adaptive_ticker"
import {HoverTool} from "../models/tools/inspectors/hover_tool"
import {Tool} from "../models/tools/tool"
import {Range1d} from "../models/ranges/range1d"
import {FactorRange} from "../models/ranges/factor_range"
import {CategoricalTicker} from "../models/tickers/categorical_ticker"
import {CategoricalTickFormatter} from "../models/formatters/categorical_tick_formatter"
import type {ScatterArgs, GlyphOptions, GlyphSource, SourceOf, MarkerArgs} from "./glyph_api"
import type {GlyphRendererWithSource} from "../models/renderers/glyph_renderer"
import {Scatter} from "../models/glyphs/scatter"
import type {ColumnDataSource, GlyphRenderer} from "./models"
import type {Figure, ToolName} from "./figure"
import type {GlyphBuilderAPI} from "./glyph_builder"
import {GlyphBuilder} from "./glyph_builder"
import type {Many} from "../core/collections"
import {many} from "../core/collections"
import type {ModelSelector} from "../model"

type ActiveTools = Pick<Figure.Attrs, "active_drag" | "active_inspect" | "active_scroll" | "active_tap" | "active_multi">
type PolarScatterArgs = ScatterArgs & {radius: MarkerArgs["x"], theta: MarkerArgs["y"]}

/* oxlint-disable bokeh/model-structure */
export namespace PolarFigure {
  export type Attrs = Omit<BasePolarFigure.Attrs, "radial_range" | "angular_range"> & ActiveTools & {
    radial_range: Range1d | [number, number]
    angular_range: Range1d | FactorRange | [number, number]
    tools: (Tool | ToolName)[] | string | null
    tooltips: HoverTool["tooltips"]
  }
}

export interface PolarFigure extends GlyphBuilderAPI {
  scatter(): GlyphRendererWithSource<Scatter, ColumnDataSource>
  scatter<Source extends GlyphSource = ColumnDataSource>(args: GlyphOptions<PolarScatterArgs, Source>): GlyphRendererWithSource<Scatter, SourceOf<Source>>
  scatter<Source extends GlyphSource = ColumnDataSource>(radius: MarkerArgs["x"], theta: MarkerArgs["y"], args?: GlyphOptions<ScatterArgs, Source>): GlyphRendererWithSource<Scatter, SourceOf<Source>>
}

export class PolarFigure extends BasePolarFigure {
/* oxlint-enable bokeh/model-structure */
  private readonly _tools: (Tool | ToolName)[] | string | null
  private readonly _tooltips: HoverTool["tooltips"] | undefined
  private readonly _active: Partial<ActiveTools>

  override select<T extends HasProps>(selector: ModelSelector<T>): Many<T> {
    return many(super.select(selector))
  }

  get axis(): PolarAxis {
    return this._first(this.axes, "axis", "axes")
  }

  get axes(): Many<PolarAxis> {
    return this._guides(PolarAxis)
  }

  get grid(): PolarGrid {
    return this._first(this.grids, "grid", "grids")
  }

  get grids(): Many<PolarGrid> {
    return this._guides(PolarGrid)
  }

  get radial_axis(): RadialAxis {
    return this._first(this.radial_axes, "radial axis", "radial_axes")
  }

  get radial_axes(): Many<RadialAxis> {
    return many(this.axes.filter((axis): axis is RadialAxis => axis instanceof RadialAxis))
  }

  get angular_axis(): AngularAxis {
    return this._first(this.angular_axes, "angular axis", "angular_axes")
  }

  get angular_axes(): Many<AngularAxis> {
    return many(this.axes.filter((axis): axis is AngularAxis => axis instanceof AngularAxis))
  }

  get radial_grid(): PolarGrid {
    return this._first(this.radial_grids, "radial grid", "radial_grids")
  }

  get radial_grids(): Many<PolarGrid> {
    return many(this.grids.filter((grid) => grid.axis instanceof RadialAxis))
  }

  get angular_grid(): PolarGrid {
    return this._first(this.angular_grids, "angular grid", "angular_grids")
  }

  get angular_grids(): Many<PolarGrid> {
    return many(this.grids.filter((grid) => grid.axis instanceof AngularAxis))
  }

  static {
    extend(this, GlyphBuilder)
  }

  static override create<T extends PolarFigure>(this: HasPropsClass<T>, attrs?: Partial<PolarFigure.Attrs>): T
  static override create<T extends HasProps>(this: HasPropsClass<T>, attrs?: ModelAttrs<T>): T
  static override create<T extends HasProps>(this: HasPropsClass<T>, attrs: Partial<PolarFigure.Attrs> | ModelAttrs<T> = {}): T {
    return construct(this, attrs as Attrs)
  }

  protected constructor(attrs: Partial<PolarFigure.Attrs> = {}) {
    const {tools = "pan,wheel_zoom,hover,save,reset,help", tooltips, radial_range, angular_range,
           active_drag, active_inspect, active_scroll, active_tap, active_multi, ...rest} = attrs
    super({
      ...rest,
      ...(tools == null && rest.toolbar_location === undefined ? {toolbar_location: null} : {}),
      ...(rest.outline_line_color === undefined ? {outline_line_color: null} : {}),
      ...(radial_range == null ? {} : {radial_range: radial_range instanceof Range1d ? radial_range : Range1d.create({start: radial_range[0], end: radial_range[1]})}),
      ...(angular_range == null ? {} : {angular_range: angular_range instanceof Range1d || angular_range instanceof FactorRange ? angular_range : Range1d.create({start: angular_range[0], end: angular_range[1]})}),
    })
    this._tools = tools
    this._tooltips = tooltips
    this._active = {active_drag, active_inspect, active_scroll, active_tap, active_multi}
  }

  scatter(...args: unknown[]): GlyphRenderer<Scatter> {
    const positional = args.length > 1
    const options = positional ? args[2] : args[0]
    if (!isPlainObject(options)) {
      return this._build_glyph(Scatter, "scatter", ["x", "y"], args)
    }
    const attrs = {...options}
    if ("radius" in attrs || "theta" in attrs) {
      if (positional || "x" in attrs || "y" in attrs) {
        throw new Error("Use either radius and theta or x and y for polar coordinates")
      }
      if (!("radius" in attrs && "theta" in attrs)) {
        throw new Error("Polar scatter requires radius and theta together")
      }
      attrs.x = attrs.radius
      attrs.y = attrs.theta
      delete attrs.radius
      delete attrs.theta
    }
    const normalized = positional ? [args[0], args[1], attrs] : [attrs]
    return this._build_glyph(Scatter, "scatter", ["x", "y"], normalized)
  }

  override initialize(): void {
    super.initialize()
    for (const axis of [RadialAxis.create(), AngularAxis.create()]) {
      if (axis instanceof AngularAxis) {
        if (this.angular_range instanceof FactorRange) {
          axis.ticker = CategoricalTicker.create()
          axis.formatter = CategoricalTickFormatter.create()
        } else if (this.coordinate_system.angle_units == "deg") {
          axis.ticker = AdaptiveTicker.create({mantissas: [1, 1.5, 3, 4.5]})
        }
      }
      this.add_renderers(PolarGrid.create({axis}), axis)
    }
    const tools = isString(this._tools) ? this._tools.split(",").map((name) => name.trim()).filter((name) => name != "") : this._tools ?? []
    const tool_map = new Map<string, Tool>()
    const computed = tools.map((tool) => {
      if (tool instanceof Tool) {
        return tool
      }
      const resolved = Tool.from_string(tool)
      tool_map.set(tool, resolved)
      if (resolved instanceof HoverTool) {
        resolved.tooltips = this._tooltips ?? [["radius", "$x"], ["theta", "$y"]]
      }
      return resolved
    })
    this.add_tools(...computed)
    const active = Object.fromEntries(Object.entries(this._active).flatMap(([name, value]) => {
      const resolve = (item: unknown) => isString(item) && item != "auto" ? tool_map.get(item) : item
      const resolved = isArray(value) ? value.map(resolve) : resolve(value)
      return resolved === undefined ? [] : [[name, resolved]]
    }))
    this.toolbar.setv(active)
  }
}

export function polar_figure(attrs?: Partial<PolarFigure.Attrs>): PolarFigure {
  return PolarFigure.create(attrs)
}
