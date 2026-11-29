import {Axis} from "../axes"
import {AxisView} from "../axes/axis"
import {GuideRenderer, GuideRendererView, line_threshold} from "../renderers/guide_renderer"
import type {TickKind} from "../renderers/guide_renderer"
import type {Range} from "../ranges/range"
import {Ticker} from "../tickers/ticker"
import type * as visuals from "core/visuals"
import * as mixins from "core/property_mixins"
import type * as p from "core/properties"
import type {Context2d} from "core/util/canvas"
import {isArray} from "core/util/types"
import {BBox} from "core/util/bbox"

/**
 * Screen positions of grid lines along the grid's dimension, and their lines.
 */
type GridLines = {
  positions: number[]
  coords: [sx: number[], sy: number[]][]
}

export class GridView extends GuideRendererView {
  declare model: Grid
  declare visuals: Grid.Visuals

  get guide_dimension(): 0 | 1 {
    return this.model.dimension
  }

  protected _paint(ctx: Context2d): void {
    ctx.save()
    this._draw_regions(ctx)
    this._draw_minor_grids(ctx)
    this._draw_grids(ctx)
    ctx.restore()
  }

  override connect_signals(): void {
    super.connect_signals()
    this.connect(this.model.change, () => this.request_paint())
  }

  // Geometry of the last paint, for hit testing.
  protected _bands: BBox[] = []
  protected _major_lines: GridLines = {positions: [], coords: []}
  protected _minor_lines: GridLines = {positions: [], coords: []}

  protected _hovered_band: number | null = null

  /**
   * The index of the band hovered over, if any.
   */
  get hovered_band(): number | null {
    return this._hovered_band
  }

  protected _compute_bands(): BBox[] {
    const bands = []
    const [xs, ys] = this.grid_coords("major", false)
    for (let i = 0; i < xs.length-1; i++) {
      if (i % 2 != 1) {
        continue
      }

      const [sx0, sy0] = this.coordinates.map_to_screen(xs[i],   ys[i])
      const [sx1, sy1] = this.coordinates.map_to_screen(xs[i+1], ys[i+1])
      bands.push(BBox.from_lrtb({
        left: Math.min(sx0[0], sx1[1]), right: Math.max(sx0[0], sx1[1]),
        top: Math.min(sy0[0], sy1[1]), bottom: Math.max(sy0[0], sy1[1]),
      }))
    }
    return bands
  }

  protected _compute_lines(location: TickKind): GridLines {
    const [xs, ys] = this.grid_coords(location)
    const positions = []
    const coords: [number[], number[]][] = []
    for (let i = 0; i < xs.length; i++) {
      const [sx, sy] = this.coordinates.map_to_screen(xs[i], ys[i])
      coords.push([[...sx].map(Math.round), [...sy].map(Math.round)])
      positions.push(this.guide_dimension == 0 ? sx[0] : sy[0])
    }
    return {positions, coords}
  }

  protected _draw_regions(ctx: Context2d): void {
    this._bands = this._compute_bands()

    const {band_fill, band_hatch, hover_band_fill, hover_band_hatch} = this.visuals
    for (const [bbox, i] of this._bands.map((bbox, i) => [bbox, i] as const)) {
      const hovered = i == this._hovered_band
      const fill = hovered && hover_band_fill.doit ? hover_band_fill : band_fill
      const hatch = hovered && hover_band_hatch.doit ? hover_band_hatch : band_hatch
      if (!fill.doit && !hatch.doit) {
        continue
      }

      ctx.beginPath()
      ctx.rect(bbox.x, bbox.y, bbox.width, bbox.height)

      fill.apply(ctx)
      hatch.apply(ctx)
    }
  }

  protected _draw_grids(ctx: Context2d): void {
    this._major_lines = this._compute_lines("major")
    const {grid_line, hover_grid_line} = this.visuals
    this._draw_grid_helper(ctx, "major", this._major_lines, grid_line, hover_grid_line)
  }

  protected _draw_minor_grids(ctx: Context2d): void {
    this._minor_lines = this._compute_lines("minor")
    const {minor_grid_line, hover_minor_grid_line} = this.visuals
    this._draw_grid_helper(ctx, "minor", this._minor_lines, minor_grid_line, hover_minor_grid_line)
  }

  protected _draw_grid_helper(ctx: Context2d, location: TickKind, lines: GridLines,
      visuals: visuals.Line, hover_visuals: visuals.Line): void {
    const hovered = lines.positions.map((position) => {
      return hover_visuals.doit && this._is_tick_hovered(location, position)
    })

    const draw = (line: visuals.Line, which: boolean) => {
      if (!line.doit || !hovered.includes(which)) {
        return
      }
      line.set_value(ctx)
      ctx.beginPath()
      for (let i = 0; i < lines.coords.length; i++) {
        if (hovered[i] != which) {
          continue
        }
        const [sx, sy] = lines.coords[i]
        ctx.moveTo(sx[0], sy[0])
        for (let j = 1; j < sx.length; j++) {
          ctx.lineTo(sx[j], sy[j])
        }
      }
      ctx.stroke()
    }

    draw(visuals, false)
    draw(hover_visuals, true)
  }

  // hover -------------------------------------------------------------------

  get has_hover(): boolean {
    const {hover_grid_line, hover_minor_grid_line, hover_band_fill, hover_band_hatch} = this.visuals
    return hover_grid_line.doit || hover_minor_grid_line.doit || hover_band_fill.doit || hover_band_hatch.doit
  }

  protected _hit_lines(sx: number, sy: number, lines: GridLines, visuals: visuals.Line, hover_visuals: visuals.Line): number[] {
    if (!visuals.doit && !hover_visuals.doit) {
      return []
    }
    const threshold = line_threshold(visuals.line_width.get_value())
    const [along, across] = this.guide_dimension == 0 ? [sx, sy] : [sy, sx]
    const hit = []
    for (let i = 0; i < lines.positions.length; i++) {
      const [line_sx, line_sy] = lines.coords[i]
      const [line_along, line_across] = this.guide_dimension == 0 ? [line_sx, line_sy] : [line_sy, line_sx]
      const start = Math.min(...line_across)
      const end = Math.max(...line_across)
      if (Math.abs(along - line_along[0]) <= threshold && start <= across && across <= end) {
        hit.push(lines.positions[i])
      }
    }
    return hit
  }

  protected _hit_band(sx: number, sy: number): number | null {
    const {hover_band_fill, hover_band_hatch} = this.visuals
    if (!hover_band_fill.doit && !hover_band_hatch.doit) {
      return null
    }
    const i = this._bands.findIndex((bbox) => bbox.contains(sx, sy))
    return i != -1 ? i : null
  }

  protected _hit_test(sx: number, sy: number): {major: number[], minor: number[], band: number | null} {
    const {grid_line, minor_grid_line, hover_grid_line, hover_minor_grid_line} = this.visuals
    return {
      major: this._hit_lines(sx, sy, this._major_lines, grid_line, hover_grid_line),
      minor: this._hit_lines(sx, sy, this._minor_lines, minor_grid_line, hover_minor_grid_line),
      band: this._hit_band(sx, sy),
    }
  }

  override interactive_hit(sx: number, sy: number): boolean {
    if (!this.is_hoverable) {
      return false
    }
    const {major, minor, band} = this._hit_test(sx, sy)
    return major.length != 0 || minor.length != 0 || band != null
  }

  protected _update_hover(sx: number, sy: number): void {
    const {major, minor, band} = this._hit_test(sx, sy)
    if (band != this._hovered_band) {
      this._hovered_band = band
      this.request_paint()
    }
    this._set_hovered_ticks({major, minor})
  }

  protected _clear_hover(): void {
    if (this._hovered_band != null) {
      this._hovered_band = null
      this.request_paint()
    }
    this._set_hovered_ticks({major: [], minor: []})
  }

  // {{{ TODO: state
  ranges(): [Range, Range] {
    const i = this.model.dimension
    const j = 1 - i
    const {ranges} = this.coordinates
    return [ranges[i], ranges[j]]
  }

  computed_bounds(): [number, number] {
    const [range] = this.ranges()

    const user_bounds = this.model.bounds
    const range_bounds = [range.min, range.max]

    let start: number
    let end: number
    if (isArray(user_bounds)) {
      start = Math.min(user_bounds[0], user_bounds[1])
      end = Math.max(user_bounds[0], user_bounds[1])

      if (start < range_bounds[0]) {
        start = range_bounds[0]
      }
      // XXX:
      //else if (start > range_bounds[1])
      //  start = null

      if (end > range_bounds[1]) {
        end = range_bounds[1]
      }
      // XXX:
      //else if (end < range_bounds[0])
      //  end = null
    } else {
      [start, end] = range_bounds
      for (const view of this.linked_guides) {
        if (view instanceof AxisView) {
          [start, end] = view.computed_bounds
        }
      }
    }

    return [start, end]
  }

  grid_coords(location: TickKind, exclude_ends: boolean = true): [number[][], number[][]] {
    const i = this.model.dimension
    const j = 1 - i
    const [range, cross_range] = this.ranges()

    const [start, end] = (() => {
      const [start, end] = this.computed_bounds()
      return [Math.min(start, end), Math.max(start, end)]
    })()

    const coords: [number[][], number[][]] = [[], []]

    // TODO: (bev) using cross_range.min for cross_loc is a bit of a cheat. Since we
    // currently only support "straight line" grids, this should be OK for now. If
    // we ever want to support "curved" grids, e.g. for some projections, we may
    // have to communicate more than just a single cross location.
    const ticker = this.model.get_ticker()
    if (ticker == null) {
      return coords
    }

    const ticks = ticker.get_ticks(start, end, range, cross_range.min)[location]

    const min = range.min
    const max = range.max

    const [cmin, cmax] = (() => {
      const {cross_bounds} = this.model
      if (cross_bounds == "auto") {
        return [cross_range.min, cross_range.max]
      } else {
        return cross_bounds
      }
    })()

    if (!exclude_ends) {
      if (ticks[0] != min) {
        ticks.splice(0, 0, min)
      }
      if (ticks[ticks.length-1] != max) {
        ticks.push(max)
      }
    }

    for (let ii = 0; ii < ticks.length; ii++) {
      if ((ticks[ii] == min || ticks[ii] == max) && exclude_ends) {
        continue
      }
      const dim_i: number[] = []
      const dim_j: number[] = []
      const N = 2
      for (let n = 0; n < N; n++) {
        const loc = cmin + (cmax-cmin)/(N-1)*n
        dim_i.push(ticks[ii])
        dim_j.push(loc)
      }
      coords[i].push(dim_i)
      coords[j].push(dim_j)
    }

    return coords
  }
  // }}}
}

export namespace Grid {
  export type Attrs = p.AttrsOf<Props>

  export type Props = GuideRenderer.Props & {
    bounds: p.Property<[number, number] | "auto">
    cross_bounds: p.Property<[number, number] | "auto">
    dimension: p.Property<0 | 1>
    axis: p.Property<Axis | null>
    ticker: p.Property<Ticker | null>
  } & Mixins

  export type Mixins =
    mixins.GridLine           &
    mixins.MinorGridLine      &
    mixins.BandFill           &
    mixins.BandHatch          &
    mixins.HoverGridLine      &
    mixins.HoverMinorGridLine &
    mixins.HoverBandFill      &
    mixins.HoverBandHatch

  export type Visuals = GuideRenderer.Visuals & {
    grid_line: visuals.Line
    minor_grid_line: visuals.Line
    band_fill: visuals.Fill
    band_hatch: visuals.Hatch
    hover_grid_line: visuals.Line
    hover_minor_grid_line: visuals.Line
    hover_band_fill: visuals.Fill
    hover_band_hatch: visuals.Hatch
  }
}

export interface Grid extends Grid.Attrs {}

export class Grid extends GuideRenderer {
  declare properties: Grid.Props
  declare __view_type__: GridView

  static {
    this.prototype.default_view = GridView

    this.mixins<Grid.Mixins>([
      ["grid_",       mixins.Line],
      ["minor_grid_", mixins.Line],
      ["band_",       mixins.Fill],
      ["band_",       mixins.Hatch],
      ["hover_grid_",       mixins.Line],
      ["hover_minor_grid_", mixins.Line],
      ["hover_band_",       mixins.Fill],
      ["hover_band_",       mixins.Hatch],
    ])

    this.define<Grid.Props>(({Float, Auto, Enum, Ref, Tuple, Or, Nullable}) => ({
      bounds:    [ Or(Tuple(Float, Float), Auto), "auto" ],
      cross_bounds: [ Or(Tuple(Float, Float), Auto), "auto" ],
      dimension: [ Enum(0, 1), 0 ],
      axis:      [ Nullable(Ref(Axis)), null ],
      ticker:    [ Nullable(Ref(Ticker)), null ],
    }))

    this.override<Grid.Props>({
      level: "underlay",
      band_fill_color: null,
      band_fill_alpha: 0,
      grid_line_color: "#e5e5e5",
      minor_grid_line_color: null,
      hover_grid_line_color: null,
      hover_minor_grid_line_color: null,
      hover_band_fill_color: null,
    })
  }

  get_ticker(): Ticker | null {
    if (this.ticker != null) {
      return this.ticker
    }
    if (this.axis != null) {
      return this.axis.ticker
    }
    return null
  }
}
