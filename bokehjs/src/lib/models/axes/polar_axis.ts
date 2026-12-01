import type {AngularAxis} from "./angular_axis"
import {GuideRenderer, GuideRendererView} from "../renderers/guide_renderer"
import {trace_polar_frame} from "../renderers/polar"
import {PolarCoordinateTransform} from "../coordinates/polar_mapping"
import {Ticker} from "../tickers/ticker"
import {BasicTicker} from "../tickers/basic_ticker"
import {TickFormatter} from "../formatters/tick_formatter"
import {BasicTickFormatter} from "../formatters/basic_tick_formatter"
import {LabelOverrides, init_label_overrides, apply_label_overrides} from "./axis"
import type {BaseTextView} from "../text/base_text"
import type {ChildView} from "core/build_views"
import * as mixins from "core/property_mixins"
import type * as visuals from "core/visuals"
import type * as p from "core/properties"
import type {GraphicsBox} from "core/graphics"
import type {Context2d} from "core/util/canvas"

const {abs, cos, max, PI, sin, sqrt} = Math

export function polar_ticks(axis: PolarAxis, transform: PolarCoordinateTransform): number[] {
  const range = axis.dimension == "radial" ? transform.source.radial_range : transform.source.angular_range
  const ticks = axis.ticker.get_ticks(range.start, range.end, range, 0).major as number[]
  return ticks.filter((tick) => range.start <= tick && tick <= range.end &&
    !(axis.dimension == "angular" && transform.full_circle && tick == range.end))
}

export class PolarAxisView extends GuideRendererView {
  declare model: PolarAxis
  declare visuals: PolarAxis.Visuals

  private readonly _major_label_views = new Map<string | number, BaseTextView>()

  override _children_views(): ChildView[] {
    return [...super._children_views(), ...this._major_label_views.values()]
  }

  override async lazy_initialize(): Promise<void> {
    await super.lazy_initialize()
    await init_label_overrides(this, this._major_label_views, this.model.major_label_overrides)
  }

  override get guide_dimension(): 0 | 1 {
    return this.model.dimension == "radial" ? 0 : 1
  }

  override get has_hover(): boolean {
    return false
  }

  protected override _update_hover(_sx: number, _sy: number): void {}

  protected override _clear_hover(): void {}

  override get needs_clip(): boolean {
    return true
  }

  override get uses_plot_coordinate_system(): boolean {
    return true
  }

  protected override get requires_polar_coordinates(): boolean {
    return true
  }

  override connect_signals(): void {
    super.connect_signals()
    this.connect(this.model.change, () => this.request_paint())
    this.on_change(this.model.properties.major_label_overrides, async () => {
      await init_label_overrides(this, this._major_label_views, this.model.major_label_overrides)
      this.request_paint()
    })
  }

  override has_finished(): boolean {
    if (!super.has_finished()) {
      return false
    }
    const transform = this.coordinates
    if (!this.displayed || !this.visuals.major_label_text.doit ||
        !(transform instanceof PolarCoordinateTransform) || !transform.is_valid) {
      return true
    }
    // The radial start label is suppressed when painting.
    return [...this._major_label_views].every(([tick, view]) =>
      (this.model.dimension == "radial" && tick == transform.source.radial_range.start) || view.has_finished())
  }

  compute_labels(ticks: number[]): GraphicsBox[] {
    const transform = this.coordinates
    const values = this.model.dimension == "angular" && (this.model as AngularAxis).wrap_labels && transform instanceof PolarCoordinateTransform
      ? ticks.map((tick) => transform.normalize(tick, 0)) : ticks
    const labels = this.model.formatter.format_graphics(values, {loc: 0, ticker: this.model.ticker})
    apply_label_overrides(values, labels, this._major_label_views)
    return labels
  }

  protected _paint(ctx: Context2d): void {
    const transform = this.coordinates
    if (!(transform instanceof PolarCoordinateTransform)) {
      return
    }
    if (!transform.validate()) {
      return
    }
    const ticks = polar_ticks(this.model, transform)
    const labels = this.compute_labels(ticks)

    if (this.model.dimension == "radial") {
      const {radial_range, angular_range} = transform.source
      const theta = angular_range.start
      const angle = transform.angle(theta) + PI/2

      ctx.beginPath()
      ctx.moveTo(...transform.center)
      ctx.lineTo(...transform.position(transform.radius, theta))
      this.visuals.axis_line.apply(ctx)

      for (let i = 0; i < ticks.length; i++) {
        const tick = ticks[i]
        const radius = transform.x_scale.compute(tick)*transform.radius
        const position = transform.position(radius, theta)
        const label = tick == radial_range.start ? null : labels[i]
        this._paint_tick(ctx, position, angle, label, 14, tick == radial_range.end ? transform.radius : null)
      }
    } else {
      ctx.beginPath()
      trace_polar_frame(ctx, transform)
      this.visuals.axis_line.apply(ctx)

      for (let i = 0; i < ticks.length; i++) {
        const tick = ticks[i]
        const position = transform.position(transform.radius, tick)
        const angle = transform.angle(tick)
        this._paint_tick(ctx, position, angle, labels[i], 20)
      }
    }
  }

  private _paint_tick(ctx: Context2d, [sx, sy]: [number, number], angle: number, label: GraphicsBox | null, standoff: number, boundary_radius: number | null = null): void {
    const dx = cos(angle)
    const dy = sin(angle)
    ctx.beginPath()
    ctx.moveTo(sx, sy)
    ctx.lineTo(sx + 5*dx, sy + 5*dy)
    this.visuals.axis_line.apply(ctx)
    if (label != null && this.visuals.major_label_text.doit) {
      label.base_font_size = this.plot_view.base_font_size
      label.visuals = this.visuals.major_label_text.values()
      const offset = (() => {
        if (boundary_radius == null) {
          return 0
        }
        const {width, height} = label.size()
        const perpendicular = standoff + (abs(dx)*width + abs(dy)*height)/2
        const curvature = boundary_radius - sqrt(max(boundary_radius**2 - perpendicular**2, 0))
        return curvature + (abs(dy)*width + abs(dx)*height)/2 + 2
      })()
      label.position = {sx: sx + standoff*dx - offset*dy, sy: sy + standoff*dy + offset*dx}
      label.paint(ctx)
    }
  }
}

export namespace PolarAxis {
  export type Attrs = p.AttrsOf<Props>
  export type Props = GuideRenderer.Props & {
    ticker: p.Property<Ticker>
    formatter: p.Property<TickFormatter>
    major_label_overrides: p.Property<LabelOverrides>
  } & Mixins
  export type Mixins = mixins.AxisLine & mixins.MajorLabelText
  export type Visuals = GuideRenderer.Visuals & {axis_line: visuals.Line, major_label_text: visuals.Text}
}

export interface PolarAxis extends PolarAxis.Attrs {}

export abstract class PolarAxis extends GuideRenderer {
  declare properties: PolarAxis.Props
  declare __view_type__: PolarAxisView

  abstract get dimension(): "radial" | "angular"

  override connect_signals(): void {
    super.connect_signals()
    this.on_transitive_change(this.properties.ticker, () => this.change.emit())
    this.on_transitive_change(this.properties.formatter, () => this.change.emit())
    this.on_transitive_change(this.properties.major_label_overrides, () => this.change.emit())
  }

  static {
    this.prototype.default_view = PolarAxisView
    this.mixins<PolarAxis.Mixins>([["axis_", mixins.Line], ["major_label_", mixins.Text]])
    this.define<PolarAxis.Props>(({Ref}) => ({
      ticker: [Ref(Ticker), () => BasicTicker.create()],
      formatter: [Ref(TickFormatter), () => BasicTickFormatter.create()],
      major_label_overrides: [LabelOverrides, new Map()],
    }))
    this.override<PolarAxis.Props>({
      major_label_text_font_size: "10px",
      major_label_text_align: "center",
      major_label_text_baseline: "middle",
    })
  }
}
