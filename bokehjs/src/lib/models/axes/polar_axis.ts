import {PolarGuideView} from "../renderers/polar_guide"
import {GuideRenderer} from "../renderers/guide_renderer"
import {trace_polar_frame} from "../renderers/polar"
import {PolarCoordinateTransform} from "../coordinates/polar_mapping"
import {Ticker} from "../tickers/ticker"
import {BasicTicker} from "../tickers/basic_ticker"
import {TickFormatter} from "../formatters/tick_formatter"
import {BasicTickFormatter} from "../formatters/basic_tick_formatter"
import {FactorRange} from "../ranges/factor_range"
import {LabelOverrides, init_label_overrides, apply_label_overrides} from "./axis"
import type {BaseTextView} from "../text/base_text"
import type {ChildView} from "core/build_views"
import * as mixins from "core/property_mixins"
import type * as visuals from "core/visuals"
import type * as p from "core/properties"
import type {GraphicsBox} from "core/graphics"
import type {Context2d} from "core/util/canvas"

const {cos, PI, sin} = Math

export function polar_ticks(axis: PolarAxis, transform: PolarCoordinateTransform): number[] {
  const range = axis.dimension == "radial" ? transform.source.radial_range : transform.source.angular_range
  const ticks = axis.ticker.get_ticks(range.start, range.end, range, 0).major
  if (range instanceof FactorRange) {
    return ticks.map((tick) => range.synthetic(tick)).filter((tick) => isFinite(tick))
  }
  return (ticks as number[]).filter((tick) => range.start <= tick && tick <= range.end &&
    !(axis.dimension == "angular" && transform.full_circle && tick == range.end))
}

export class PolarAxisView extends PolarGuideView {
  declare model: PolarAxis
  declare visuals: PolarAxis.Visuals

  private readonly _major_label_override_views = new Map<string | number, BaseTextView>()

  override _children_views(): ChildView[] {
    return [...super._children_views(), ...this._major_label_override_views.values()]
  }

  override async lazy_initialize(): Promise<void> {
    await super.lazy_initialize()
    await init_label_overrides(this, this._major_label_override_views, this.model.major_label_overrides)
  }

  override get guide_dimension(): 0 | 1 {
    return this.model.dimension == "radial" ? 0 : 1
  }

  override connect_signals(): void {
    super.connect_signals()
    this.on_change(this.model.properties.major_label_overrides, async () => {
      await init_label_overrides(this, this._major_label_override_views, this.model.major_label_overrides)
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
    return [...this._major_label_override_views].every(([tick, view]) =>
      (this.model.dimension == "radial" && tick == transform.source.radial_range.start) || view.has_finished())
  }

  protected label_values(ticks: number[], _transform: PolarCoordinateTransform): number[] {
    return ticks
  }

  compute_labels(ticks: number[], transform = this.coordinates): GraphicsBox[] {
    const values = transform instanceof PolarCoordinateTransform ? this.label_values(ticks, transform) : ticks
    const range = transform instanceof PolarCoordinateTransform ? transform.source.angular_range : null
    const labels_values = this.model.dimension == "angular" && range instanceof FactorRange
      ? values.map((tick) => range.factor(tick) as string) : values
    const labels = this.model.formatter.format_graphics(labels_values, {loc: 0, ticker: this.model.ticker})
    apply_label_overrides(labels_values, labels, this._major_label_override_views)
    return labels
  }

  protected _paint_polar(ctx: Context2d, transform: PolarCoordinateTransform): void {
    const ticks = polar_ticks(this.model, transform)
    const labels = this.compute_labels(ticks, transform)

    switch (this.model.dimension) {
      case "radial": {
        this._paint_radial(ctx, transform, ticks, labels)
        break
      }
      case "angular": {
        this._paint_angular(ctx, transform, ticks, labels)
        break
      }
    }
  }

  private _paint_radial(ctx: Context2d, transform: PolarCoordinateTransform, ticks: number[], labels: GraphicsBox[]): void {
    const {radial_range, angular_range} = transform.source
    const theta = angular_range.start
    const side = transform.mapping.direction == "anticlock" ? 1 : -1
    const angle = transform.angle(theta) + side*PI/2

    ctx.beginPath()
    ctx.moveTo(...transform.center)
    ctx.lineTo(...transform.position(transform.radius, theta))
    this.visuals.axis_line.apply(ctx)

    for (let i = 0, n = ticks.length; i < n; i++) {
      const tick = ticks[i]
      const radius = transform.x_scale.compute(tick)*transform.radius
      const position = transform.position(radius, theta)
      const label = tick == radial_range.start ? null : labels[i]
      this._paint_tick(ctx, position, angle, label, 14)
    }
  }

  private _paint_angular(ctx: Context2d, transform: PolarCoordinateTransform, ticks: number[], labels: GraphicsBox[]): void {
    ctx.beginPath()
    trace_polar_frame(ctx, transform)
    this.visuals.axis_line.apply(ctx)

    for (let i = 0, n = ticks.length; i < n; i++) {
      const tick = ticks[i]
      const position = transform.position(transform.radius, tick)
      const angle = transform.angle(tick)
      this._paint_tick(ctx, position, angle, labels[i], 20)
    }
  }

  private _paint_tick(ctx: Context2d, [sx, sy]: [number, number], angle: number, label: GraphicsBox | null, standoff: number): void {
    const dx = cos(angle)
    const dy = sin(angle)
    ctx.beginPath()
    ctx.moveTo(sx, sy)
    ctx.lineTo(sx + 5*dx, sy + 5*dy)
    this.visuals.axis_line.apply(ctx)
    if (label != null && this.visuals.major_label_text.doit) {
      label.base_font_size = this.plot_view.base_font_size
      label.visuals = this.visuals.major_label_text.values()
      label.position = {sx: sx + standoff*dx, sy: sy + standoff*dy}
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
      major_label_overrides: [LabelOverrides, new Map(), {localized: true}],
    }))
    this.override<PolarAxis.Props>({
      major_label_text_font_size: "10px",
      major_label_text_align: "center",
      major_label_text_baseline: "middle",
    })
  }
}
