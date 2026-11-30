import type {GlyphBuilderAPI} from "./glyph_builder"
import {GlyphBuilder} from "./glyph_builder"
import {construct} from "../core/has_props"
import type {HasProps, HasPropsClass, HasPropsFactory, ModelAttrs} from "../core/has_props"
import type {Attrs} from "../core/types"
import type {Many} from "../core/collections"
import {many} from "../core/collections"
import {extend} from "../core/class"
import type {Location, Side} from "../core/enums"
import {isNumber, isString, isArray, isArrayOf} from "../core/util/types"

import type {Glyph, GlyphRenderer, Scale, Toolbar, XYPlot} from "./models"
import {
  Axis,
  CategoricalAxis,
  CategoricalScale,
  ContinuousTicker,
  CoordinateMapping,
  DataRange1d,
  DatetimeAxis,
  FactorRange,
  Grid,
  LinearAxis,
  LinearScale,
  LogAxis,
  LogScale,
  MercatorAxis,
  Range,
  Range1d,
  TimedeltaAxis,
  Tool,
  ToolProxy,
} from "./models"

import type {ToolAliases} from "../models/tools/tool"
import {Figure as BaseFigure} from "../models/plots/figure"
import {GestureTool} from "../models/tools/gestures/gesture_tool"

import type {NamesOf} from "./glyph_api"
import {GlyphAPI} from "./glyph_api"
import type {ModelSelector} from "../model"

export type ToolName = keyof ToolAliases

export const DEFAULT_TOOLS: ToolName[] = ["pan", "wheel_zoom", "auto_box_zoom", "save", "reset", "help"]

// export type ExtMarkerType = MarkerType | "*" | "+" | "o" | "ox" | "o+"

export type AxisType = "auto" | "linear" | "datetime" | "timedelta" | "log" | "mercator" | null
export type AxisLocation = Location | null

// The plotting API's `Figure` takes construction options, which aren't model properties.
/* oxlint-disable bokeh/model-structure */
export namespace Figure {
  export type Attrs = Omit<XYPlot.Attrs, "x_range" | "y_range"> & {
    x_range: Range | [number, number] | ArrayLike<string>
    y_range: Range | [number, number] | ArrayLike<string>
    x_axis_type: AxisType
    y_axis_type: AxisType
    x_axis_location: AxisLocation
    y_axis_location: AxisLocation
    x_axis_label: Axis["axis_label"]
    y_axis_label: Axis["axis_label"]
    x_minor_ticks: number | "auto"
    y_minor_ticks: number | "auto"
    tools: (Tool | ToolName)[] | string | null
    active_drag: Toolbar.Attrs["active_drag"] | string
    active_inspect: Toolbar.Attrs["active_inspect"] | string
    active_scroll: Toolbar.Attrs["active_scroll"] | string
    active_tap: Toolbar.Attrs["active_tap"] | string
    active_multi: Toolbar.Attrs["active_multi"] | string
  }
}

// TODO: derive this from CoordinateMapping
export type ICoordinateMapping = {
  x_source?: Range
  y_source?: Range
  x_scale?: Scale
  y_scale?: Scale
  x_target: Range
  y_target: Range
}

export class SubFigure extends GlyphAPI {

  constructor(readonly coordinates: CoordinateMapping, readonly parent: Figure) {
    super()
  }

  _glyph<G extends Glyph>(cls: HasPropsFactory<G>, method: string, positional: NamesOf<G>, args: unknown[],
    overrides?: object, alias?: readonly [from: string, to: string]): GlyphRenderer<G> {
    const {coordinates} = this
    return this.parent._glyph(cls, method, positional, args, {coordinates, ...overrides}, alias)
  }
}

export interface Figure extends GlyphAPI, GlyphBuilderAPI {}
export class Figure extends BaseFigure {
/* oxlint-enable bokeh/model-structure */
  private readonly _figure_options: {
    x_axis_type: AxisType
    y_axis_type: AxisType
    x_axis_location: AxisLocation
    y_axis_location: AxisLocation
    x_axis_label: Axis["axis_label"]
    y_axis_label: Axis["axis_label"]
    x_minor_ticks: number | "auto"
    y_minor_ticks: number | "auto"
    tools: (Tool | ToolName)[] | null
    active_drag: Toolbar.Attrs["active_drag"] | string | undefined
    active_inspect: Toolbar.Attrs["active_inspect"] | string | undefined
    active_scroll: Toolbar.Attrs["active_scroll"] | string | undefined
    active_tap: Toolbar.Attrs["active_tap"] | string | undefined
    active_multi: Toolbar.Attrs["active_multi"] | string | undefined
  } | null

  override select<T extends HasProps>(selector: ModelSelector<T>): Many<T> {
    return many(super.select(selector))
  }

  protected _axes(...sides: Side[]): Many<Axis> {
    return this._guides(Axis, ...sides)
  }

  get xaxis(): Axis {
    return this._first(this.xaxes, "x-axis", "xaxes")
  }
  get xaxes(): Many<Axis> {
    return this._axes("above", "below")
  }
  get yaxis(): Axis {
    return this._first(this.yaxes, "y-axis", "yaxes")
  }
  get yaxes(): Many<Axis> {
    return this._axes("left", "right")
  }
  get axis(): Axis {
    return this._first(this.axes, "axis", "axes")
  }
  get axes(): Many<Axis> {
    return this._axes("above", "below", "left", "right")
  }

  protected _grids(...dimensions: (0 | 1)[]): Many<Grid> {
    return many(dimensions.flatMap((dimension) => {
      return this._guides(Grid, "center").filter((renderer) => renderer.dimension == dimension)
    }))
  }

  get xgrid(): Grid {
    return this._first(this.xgrids, "x-grid", "xgrids")
  }
  get xgrids(): Many<Grid> {
    return this._grids(0)
  }
  get ygrid(): Grid {
    return this._first(this.ygrids, "y-grid", "ygrids")
  }
  get ygrids(): Many<Grid> {
    return this._grids(1)
  }
  get grid(): Grid {
    return this._first(this.grids, "grid", "grids")
  }
  get grids(): Many<Grid> {
    return this._grids(0, 1)
  }

  static {
    extend(this, GlyphAPI)
    extend(this, GlyphBuilder)
  }

  static override create<T extends Figure>(
    this: HasPropsClass<T>,
    attrs?: Partial<Figure.Attrs>,
  ): T
  static override create<T extends HasProps>(
    this: HasPropsClass<T>,
    attrs?: ModelAttrs<T>,
  ): T
  static override create<T extends HasProps>(
    this: HasPropsClass<T>,
    attrs: Partial<Figure.Attrs> | ModelAttrs<T> = {},
  ): T {
    return construct(this, attrs as Attrs)
  }

  protected constructor(attrs: Partial<Figure.Attrs> = {}) {
    attrs = {...attrs}

    const x_axis_type = attrs.x_axis_type === undefined ? "auto" : attrs.x_axis_type
    const y_axis_type = attrs.y_axis_type === undefined ? "auto" : attrs.y_axis_type
    delete attrs.x_axis_type
    delete attrs.y_axis_type

    const x_minor_ticks = attrs.x_minor_ticks ?? "auto"
    const y_minor_ticks = attrs.y_minor_ticks ?? "auto"
    delete attrs.x_minor_ticks
    delete attrs.y_minor_ticks

    const x_axis_location = attrs.x_axis_location === undefined ? "below" : attrs.x_axis_location
    const y_axis_location = attrs.y_axis_location === undefined ? "left"  : attrs.y_axis_location
    delete attrs.x_axis_location
    delete attrs.y_axis_location

    const x_axis_label = attrs.x_axis_label ?? ""
    const y_axis_label = attrs.y_axis_label ?? ""
    delete attrs.x_axis_label
    delete attrs.y_axis_label

    const x_range = Figure._get_range(attrs.x_range)
    const y_range = Figure._get_range(attrs.y_range)
    delete attrs.x_range
    delete attrs.y_range

    const x_scale = attrs.x_scale ?? Figure._get_scale(x_range, x_axis_type)
    const y_scale = attrs.y_scale ?? Figure._get_scale(y_range, y_axis_type)
    delete attrs.x_scale
    delete attrs.y_scale

    const {
      active_drag,
      active_inspect,
      active_scroll,
      active_tap,
      active_multi,
    } = attrs

    delete attrs.active_drag
    delete attrs.active_inspect
    delete attrs.active_scroll
    delete attrs.active_tap
    delete attrs.active_multi

    const tools = (() => {
      const {tools, toolbar} = attrs
      if (tools === null) {
        // `tools: null` means no tools and no toolbar
        if (toolbar != null) {
          throw new Error("'toolbar' cannot be used when 'tools' is set to null")
        } else {
          delete attrs.tools
          if (attrs.toolbar_location === undefined) {
            attrs.toolbar_location = null
          }
          return null
        }
      } else if (tools !== undefined) {
        if (toolbar != null) {
          throw new Error("'tools' and 'toolbar' can't be used together")
        } else {
          delete attrs.tools

          if (isString(tools)) {
            return tools.split(",").map((s) => s.trim()).filter((s) => s.length > 0) as (keyof ToolAliases)[]
          } else {
            return tools
          }
        }
      } else {
        return toolbar != null ? null : DEFAULT_TOOLS
      }
    })()

    super({...attrs, x_range, y_range, x_scale, y_scale})

    this._figure_options = this.is_deferred ? null : {
      x_axis_type,
      y_axis_type,
      x_axis_location,
      y_axis_location,
      x_axis_label,
      y_axis_label,
      x_minor_ticks,
      y_minor_ticks,
      tools,
      active_drag,
      active_inspect,
      active_scroll,
      active_tap,
      active_multi,
    }
  }

  override initialize(): void {
    super.initialize()

    if (this._figure_options == null) {
      return
    }

    const {
      x_axis_type,
      y_axis_type,
      x_axis_location,
      y_axis_location,
      x_axis_label,
      y_axis_label,
      x_minor_ticks,
      y_minor_ticks,
      tools,
      active_drag,
      active_inspect,
      active_scroll,
      active_tap,
      active_multi,
    } = this._figure_options
    const {x_range, y_range} = this

    this._process_axis_and_grid(x_axis_type, x_axis_location, x_minor_ticks, x_axis_label, x_range, 0)
    this._process_axis_and_grid(y_axis_type, y_axis_location, y_minor_ticks, y_axis_label, y_range, 1)

    const tool_map = new Map<string, Tool>()
    if (tools != null) {
      const resolved_tools = tools.map((tool) => {
        if (tool instanceof Tool) {
          return tool
        } else {
          const resolved_tool = Tool.from_string(tool)
          tool_map.set(tool, resolved_tool)
          return resolved_tool
        }
      })
      this.add_tools(...resolved_tools)
    }

    if (isString(active_drag) && active_drag != "auto") {
      const tool = tool_map.get(active_drag)
      if (tool instanceof GestureTool || tool instanceof ToolProxy) {
        this.toolbar.active_drag = tool
      }
    } else if (active_drag !== undefined) {
      this.toolbar.active_drag = active_drag
    }

    if (isString(active_inspect) && active_inspect != "auto") {
      const tool = tool_map.get(active_inspect)
      if (tool != null) {
        this.toolbar.active_inspect = tool
      }
    } else if (active_inspect !== undefined) {
      this.toolbar.active_inspect = active_inspect
    }

    if (isString(active_scroll) && active_scroll != "auto") {
      const tool = tool_map.get(active_scroll)
      if (tool instanceof GestureTool || tool instanceof ToolProxy) {
        this.toolbar.active_scroll = tool
      }
    } else if (active_scroll !== undefined) {
      this.toolbar.active_scroll = active_scroll
    }

    if (isString(active_tap) && active_tap != "auto") {
      const tool = tool_map.get(active_tap)
      if (tool instanceof GestureTool || tool instanceof ToolProxy) {
        this.toolbar.active_tap = tool
      }
    } else if (active_tap !== undefined) {
      this.toolbar.active_tap = active_tap
    }

    if (isString(active_multi) && active_multi != "auto") {
      const tool = tool_map.get(active_multi)
      if (tool instanceof GestureTool || tool instanceof ToolProxy) {
        this.toolbar.active_multi = tool
      }
    } else if (active_multi !== undefined) {
      this.toolbar.active_multi = active_multi
    }
  }

  get coordinates(): CoordinateMapping | null {
    return null
  }

  _glyph<G extends Glyph>(cls: HasPropsFactory<G>, method: string, positional: NamesOf<G>, args: unknown[],
    overrides: object = {}, alias?: readonly [from: string, to: string]): GlyphRenderer<G> {
    return this._build_glyph(cls, method, positional, args, overrides, alias)
  }

  subplot(coordinates: ICoordinateMapping): SubFigure {
    const mapping = CoordinateMapping.create(coordinates)
    return new SubFigure(mapping, this)
  }

  static _get_range(range?: Range | [number, number] | ArrayLike<string>): Range {
    if (range == null) {
      return DataRange1d.create()
    }
    if (range instanceof Range) {
      return range
    }
    if (isArray(range)) {
      if (isArrayOf(range, isString)) {
        const factors = range
        return FactorRange.create({factors})
      } else {
        const [start, end] = range
        return Range1d.create({start, end})
      }
    }
    throw new Error(`unable to determine proper range for: '${range}'`)
  }

  static _get_scale(range_input: Range, axis_type: AxisType): Scale {
    if (range_input instanceof DataRange1d ||
        range_input instanceof Range1d) {
      switch (axis_type) {
        case null:
        case "auto":
        case "linear":
        case "datetime":
        case "timedelta":
        case "mercator":
          return LinearScale.create()
        case "log":
          return LogScale.create()
      }
    }

    if (range_input instanceof FactorRange) {
      return CategoricalScale.create()
    }

    throw new Error(`unable to determine proper scale for: '${range_input}'`)
  }

  _process_axis_and_grid(axis_type: AxisType, axis_location: AxisLocation, minor_ticks: number | "auto" | undefined,
      axis_label: Axis["axis_label"], rng: Range, dim: 0 | 1): void {
    const axis = this._get_axis(axis_type, rng, dim)
    if (axis != null) {
      if (axis instanceof LogAxis) {
        if (dim == 0) {
          this.x_scale = LogScale.create()
        } else {
          this.y_scale = LogScale.create()
        }
      }

      if (axis.ticker instanceof ContinuousTicker) {
        axis.ticker.num_minor_ticks = this._get_num_minor_ticks(axis, minor_ticks)
      }

      axis.axis_label = axis_label
      if (axis_location != null) {
        this.add_layout(axis, axis_location)
      }

      const grid = Grid.create({dimension: dim, ticker: axis.ticker})
      this.add_layout(grid)
    }
  }

  _get_axis(axis_type: AxisType, range: Range, dim: 0 | 1): Axis | null {
    switch (axis_type) {
      case null:
        return null
      case "linear":
        return LinearAxis.create()
      case "log":
        return LogAxis.create()
      case "datetime":
        return DatetimeAxis.create()
      case "timedelta":
        return TimedeltaAxis.create()
      case "mercator": {
        const axis = MercatorAxis.create()
        const dimension = dim == 0 ? "lon" : "lat"
        axis.ticker.dimension = dimension
        axis.formatter.dimension = dimension
        return axis
      }
      case "auto":
        if (range instanceof FactorRange) {
          return CategoricalAxis.create()
        } else {
          return LinearAxis.create()
        } // TODO: return DatetimeAxis (Date type)
      default:
        throw new Error("shouldn't have happened")
    }
  }

  _get_num_minor_ticks(axis: Axis, num_minor_ticks?: number | "auto"): number {
    if (isNumber(num_minor_ticks)) {
      if (num_minor_ticks <= 1) {
        throw new Error("num_minor_ticks must be > 1")
      } else {
        return num_minor_ticks
      }
    } else if (num_minor_ticks == null) {
      return 0
    } else {
      return axis instanceof LogAxis ? 10 : 5
    }
  }

}

export function figure(attributes?: Partial<Figure.Attrs>): Figure {
  return Figure.create(attributes)
}
