import {selected_attachment_indices} from "./row_attachment"
import {attachment_anchor, is_line_path_anchor, resolve_anchor} from "./attachment_anchor"
import {GlyphAttachment, GlyphAttachmentView} from "./glyph_attachment"
import {Renderer} from "./renderer"
import {paint_label} from "./label_layout"
import type {PreparedAttachment} from "./glyph_attachment"
import type {GlyphView} from "../glyphs/glyph"
import {LineView} from "../glyphs/line"
import type {GlyphRendererView} from "./glyph_renderer"
import {RendererView} from "./renderer"
import type {IndexedDataSource} from "../sources/indexed_data_source"
import type {XYPlotView} from "../plots/xy_plot_canvas"
import {Axis} from "../axes/axis"
import type {Scale} from "../scales/scale"
import {LogScale} from "../scales/log_scale"
import {FactorRange} from "../ranges/factor_range"
import type {TickFormatter} from "../formatters/tick_formatter"
import {BasicTickFormatter} from "../formatters/basic_tick_formatter"
import {TextBox} from "core/graphics"
import {div} from "core/dom"
import {AttachmentAnchor} from "../common/kinds"
import * as mixins from "core/property_mixins"
import * as visuals from "core/visuals"
import type {XY} from "core/util/bbox"
import type {Context2d} from "core/util/canvas"
import type {Indices} from "core/types"
import type {Arrayable, Color, Dict as DictType} from "core/types"
import {BuiltinFormatter, Side} from "core/enums"
import {format_placeholder, get_value, process_placeholders, MISSING} from "core/util/templating"
import {isArray, isArrayable, isNumber, isString} from "core/util/types"
import {color2css} from "core/util/color"
import {logger} from "core/logging"
import * as p from "core/properties"
import type * as kinds from "core/kinds"
import {Dict, List, Nullable, Ref, Str} from "core/kinds"

export type AxisLabelSide = Side
const {abs, cos, max, min, sin} = Math

type GlyphAxisLabelAt = AttachmentAnchor | Arrayable<number>

type AxisLabelCommonProps = {
  axis: p.Property<Axis | null>
  side: p.Property<AxisLabelSide | null>
  template: p.Property<string>
  formatters: p.Property<DictType<BuiltinFormatter>>
  avoid_overlap: p.Property<boolean>
  inside: p.Property<boolean>
  angle: p.Property<number>
  padding: p.Property<number>
}

function axis_label_properties({Bool, Number, NonNegative}: typeof kinds): p.DefineOf<AxisLabelCommonProps> {
  return {
    axis: [Nullable(Ref(Axis)), null],
    side: [Nullable(Side), null],
    template: [Str, "$value"],
    formatters: [Dict(BuiltinFormatter), {}],
    avoid_overlap: [Bool, false],
    inside: [Bool, false],
    angle: [Number, 0],
    padding: [NonNegative(Number), 3],
  }
}

const axis_label_defaults = {
  background_fill_color: "white",
  text_font_size: "10pt",
  text_align: "center",
  text_baseline: "middle",
} as const

class GlyphAxisLabelAtSpec extends p.DataSpec<GlyphAxisLabelAt> {
  override valid(value: unknown): boolean {
    return AttachmentAnchor.valid(value) || isArrayable(value) &&
      Array.from(value).every((fraction) => isNumber(fraction) && Number.isFinite(fraction) && fraction >= 0 && fraction <= 1)
  }
}

type AxisLabelRecord = {anchor: XY, row: number | null, source: IndexedDataSource | null, color?: Color | null}
type PreparedLabel = {anchor: XY, coordinate: number, text: string, color: Color | null, el: HTMLDivElement}
type PlacedLabel = {text: string, center: XY, color: Color | null}
type Placement = {center: XY, reserve: number}

type AxisLabelModel = GlyphAxisLabel | CrosshairAxisLabel

function validate_target(model: AxisLabelModel): void {
  if (model.axis != null && model.side != null) {
    throw new Error("axis and side are mutually exclusive")
  }
}

function warn_invalid_target(model: AxisLabelModel): void {
  if (model.axis != null && model.side != null) {
    logger.warn(`${model}: axis and side are mutually exclusive`)
  }
}

function has_source_field(template: string): boolean {
  let found = false
  process_placeholders(template, (type, _name, _format, _i, spec) => {
    found ||= type == "@"
    return spec
  }, true)
  return found
}

type Target = {
  side: AxisLabelSide
  dimension: 0 | 1
  rule: number
  scale: Scale
  formatter: TickFormatter
  tick_step: number | null
}

const default_formatter = BasicTickFormatter.create()

function target_for(model: AxisLabelModel, plot: XYPlotView, renderer: GlyphRendererView | null): Target | null {
  const {frame} = plot
  const {axis} = model
  const explicit_view = axis == null ? null : plot.axis_views.find((view) => view.model == axis)
  if (axis != null && explicit_view == null) {
    return null
  }
  if (axis != null && model.side != null) {
    return null
  }
  const view = explicit_view ?? (renderer == null && model.side == null ?
    plot.axis_views.find((candidate) => candidate.dimension == 1 && candidate.model.visible) : null)
  const side = view?.panel.side ?? model.side ?? (renderer == null ? "left" : "right")
  const dimension = side == "left" || side == "right" ? 1 : 0
  if (view != null && view.dimension != dimension) {
    return null
  }
  const scale = view != null ? (dimension == 0 ? view.coordinates.x_scale : view.coordinates.y_scale) :
    renderer != null ? (dimension == 0 ? renderer.coordinates.x_scale : renderer.coordinates.y_scale) :
    dimension == 0 ? frame.x_scale : frame.y_scale
  const matching_axis = view ?? plot.axis_views.find((candidate) => candidate.panel.side == side &&
    (dimension == 0 ? candidate.coordinates.x_scale : candidate.coordinates.y_scale).source_range == scale.source_range)
  const ticks = matching_axis?.tick_coords.major[dimension] ?? []
  const tick_step = ticks.length > 1 ? abs(ticks[ticks.length - 1] - ticks[0])/(ticks.length - 1) : null
  const rule = (() => {
    if (view == null) {
      const edge = side == "above" ? "top" : side == "below" ? "bottom" : side
      return frame.bbox[edge]
    }
    const {sx0, sx1, sy0, sy1} = view.rule_scoords
    return dimension == 0 ? (sy0 + sy1)/2 : (sx0 + sx1)/2
  })()
  return {side, dimension, rule, scale, formatter: matching_axis?.model.formatter ?? default_formatter, tick_step}
}

function format_axis_value(value: unknown, target: Target): string {
  if (isNumber(value) && !(target.scale instanceof LogScale) && target.tick_step != null && target.tick_step > 0) {
    return target.formatter.v_compute([value, value + target.tick_step])[0]
  }
  return isNumber(value) || isString(value) ? target.formatter.compute(value) : `${value}`
}

function format_axis_label(model: AxisLabelModel, target: Target, coordinate: number,
    source: IndexedDataSource | null, row: number | null): string {
  const inverted = target.scale.invert(coordinate)
  const range = target.scale.source_range
  const value = range instanceof FactorRange ? range.factor(inverted) : inverted
  const axis_formatter = (item: unknown) => format_axis_value(item, target)
  return process_placeholders(model.template, (type, name, format, _i, spec) => {
    const field = type == "@"
    if (!field && (type != "$" || name != "value")) {
      return MISSING
    }
    if (field && (source == null || row == null)) {
      return MISSING
    }
    const item = field ? get_value(type, name, source!, row, {}) : value
    if (!field && range instanceof FactorRange && item != null) {
      return isArray(item) ? item.join(" / ") : `${item}`
    }
    return format_placeholder(item, spec, format, model.formatters, {}, field ? undefined : axis_formatter)
  }, true)
}

/** DOM rendering shared by glyph attachments and crosshair readouts. */
export class AxisLabelController {
  private readonly _els: HTMLDivElement[] = []
  private readonly _occupied: [number, number][] = []
  private readonly _placed: PlacedLabel[] = []
  private _destroyed = false

  constructor(readonly model: AxisLabelModel, readonly plot: XYPlotView, readonly renderer: GlyphRendererView | null) {}

  remove(): void {
    this._destroyed = true
    for (const el of this._els) {
      el.remove()
    }
    this._els.length = 0
    this._placed.length = 0
    this.plot.clear_axis_label_margin(this)
  }

  get placed(): readonly PlacedLabel[] {
    return this._placed
  }

  render(records: AxisLabelRecord[], transient = false, reserve_margin = true): void {
    if (this._destroyed) {
      return
    }
    const target = this.model.visible ? target_for(this.model, this.plot, this.renderer) : null
    this._occupied.length = 0
    this._placed.length = 0
    let reserve = 0
    const prepared: PreparedLabel[] = []
    if (target != null) {
      for (const record of records) {
        const label = this._prepare_record(record, target, prepared.length, transient)
        if (label != null) {
          prepared.push(label)
        }
      }
      const sizes = prepared.map(({el}) => ({width: el.offsetWidth, height: el.offsetHeight}))
      const {bbox} = this.plot.frame
      const low = target.dimension == 0 ? bbox.left : bbox.top
      const high = target.dimension == 0 ? bbox.right : bbox.bottom
      for (let i = 0, n = prepared.length; i < n; i++) {
        const {anchor, coordinate, text, color, el} = prepared[i]
        const {width, height} = sizes[i]
        const placement = this._place(el, width, height, anchor, coordinate, target, low, high, transient)
        if (placement == null) {
          el.style.display = "none"
        } else {
          this._placed.push({text, center: placement.center, color})
          reserve = max(reserve, placement.reserve)
        }
      }
    }
    for (let i = prepared.length, n = this._els.length; i < n; i++) {
      this._els[i].style.display = "none"
    }
    if (reserve_margin) {
      this._update_margin(target, reserve, transient)
    }
  }

  private _prepare_record({anchor, source, row, color: record_color}: AxisLabelRecord,
      target: Target, index: number, transient: boolean): PreparedLabel | null {
    const {bbox} = this.plot.frame
    if (source != null && !bbox.contains(anchor.x, anchor.y)) {
      return null
    }
    const coordinate = target.dimension == 0 ? anchor.x : anchor.y
    const extent = target.dimension == 0 ? [bbox.left, bbox.right] : [bbox.top, bbox.bottom]
    if (!Number.isFinite(coordinate) || coordinate < extent[0] || coordinate > extent[1]) {
      return null
    }
    const value = format_axis_label(this.model, target, coordinate, source, row)
    if (value == "") {
      return null
    }

    const color = record_color ?? this.model.text_color
    const el = this._element(index)
    el.textContent = value
    this._style_element(el, color, transient)
    return {anchor, coordinate, text: value, color, el}
  }

  private _update_margin(target: Target | null, reserve: number, transient: boolean): void {
    if (target != null && !transient && !this.model.inside && this.model.visible &&
        this.renderer?.displayed != false && this.model.axis?.fixed_location == null) {
      this.plot.set_axis_label_margin(this, target.side, max(0, reserve))
    } else {
      this.plot.clear_axis_label_margin(this)
    }
  }

  private _element(index: number): HTMLDivElement {
    const el = this._els[index] ?? div({
      style: {
        position: "absolute",
        boxSizing: "border-box",
        width: "max-content",
        whiteSpace: "pre",
        pointerEvents: "none",
        zIndex: "2",
      },
    })
    if (index == this._els.length) {
      this._els.push(el)
      this.plot.canvas_view.overlays_el.append(el)
    }
    return el
  }

  private _style_element(el: HTMLDivElement, color: Color | null, transient: boolean): void {
    const {model} = this
    const {text_font_style, text_font_size, text_font} = model
    const font = TextBox.font_value(text_font_style, text_font_size, text_font, 1,
      this.plot.base_font_size ?? TextBox.default_base_font_size)
    const style = el.style
    style.display = "block"
    style.padding = `${model.padding}px`
    style.font = font
    style.lineHeight = `${model.text_line_height}`
    style.color = color == null ? "transparent" : color2css(color, model.text_alpha)
    const outline = model.text_outline_color == null ? "transparent" :
      color2css(model.text_outline_color, model.text_alpha)
    style.setProperty("-webkit-text-stroke", `${model.text_outline_width}px ${outline}`)
    style.background = model.background_fill_color == null ? "transparent" :
      color2css(model.background_fill_color, model.background_fill_alpha)
    style.borderRadius = transient ? "3px" : "0"
  }

  private _along(coordinate: number, extent: number, low: number, high: number): number | null {
    const preferred = coordinate - extent/2
    const along = max(low, min(high - extent, preferred))
    if (!this.model.avoid_overlap) {
      return along
    }

    const candidates = [along, low, high - extent, ...this._occupied.flatMap(([a, b]) => [a - extent, b])]
    const free = candidates.filter((candidate) => candidate >= low && candidate + extent <= high &&
      !this._occupied.some(([a, b]) => candidate < b && a < candidate + extent))
    free.sort((a, b) => {
      const distance = abs(a - preferred) - abs(b - preferred)
      return distance != 0 ? distance : a - b
    })
    if (free.length == 0) {
      return null
    }
    this._occupied.push([free[0], free[0] + extent])
    return free[0]
  }

  private _place(el: HTMLDivElement, width: number, height: number, anchor: XY, coordinate: number, target: Target,
      low: number, high: number, transient: boolean): Placement | null {
    const {angle, inside} = this.model
    const rotated_width = abs(width*cos(angle)) + abs(height*sin(angle))
    const rotated_height = abs(width*sin(angle)) + abs(height*cos(angle))
    const extent = target.dimension == 0 ? rotated_width : rotated_height
    const along = this._along(coordinate, extent, low, high)
    if (along == null) {
      return null
    }

    const {side, rule} = target
    const gap = 5
    const wanted_x = side == "left" ? rule + (inside ? gap : -gap - rotated_width) :
      side == "right" ? rule + (inside ? -gap - rotated_width : gap) : along
    const wanted_y = side == "above" ? rule + (inside ? gap : -gap - rotated_height) :
      side == "below" ? rule + (inside ? -gap - rotated_height : gap) : along
    const {width: canvas_width, height: canvas_height} = this.plot.canvas_view.bbox
    const x = transient ? max(0, min(canvas_width - rotated_width, wanted_x)) : wanted_x
    const y = transient ? max(0, min(canvas_height - rotated_height, wanted_y)) : wanted_y
    el.style.left = `${x + (rotated_width - width)/2}px`
    el.style.top = `${y + (rotated_height - height)/2}px`
    el.style.transform = `rotate(${-angle}rad)`
    el.dataset.axisLabelAnchor = `${anchor.x},${anchor.y}`
    el.dataset.axisLabelProjected = `${coordinate},${rule}`
    el.dataset.axisLabelPlaced = `${x},${y},${rotated_width},${rotated_height}`

    const {left, right, top, bottom} = this.plot.frame.bbox
    const rule_distance = side == "left" ? left - rule : side == "right" ? rule - right :
      side == "above" ? top - rule : rule - bottom
    const reserve = rule_distance + gap + (target.dimension == 0 ? rotated_height : rotated_width)
    return {center: {x: x + rotated_width/2, y: y + rotated_height/2}, reserve}
  }
}

function paint_axis_labels(ctx: Context2d, model: AxisLabelModel, controller: AxisLabelController,
    text: visuals.Text, base_font_size: number | null): void {
  const {background_fill_color, background_fill_alpha, padding, angle} = model
  const values = text.values()
  for (const {text: value, center, color} of controller.placed) {
    const box = new TextBox({text: value})
    box.base_font_size = base_font_size
    box.position = {sx: center.x, sy: center.y}
    box.angle = -angle
    box.visuals = {...values, color, align: "center", baseline: "middle"}
    paint_label(ctx, box, background_fill_color, background_fill_alpha, padding)
  }
}

export class GlyphAxisLabelView extends GlyphAttachmentView {
  declare model: GlyphAxisLabel
  private _controller: AxisLabelController
  private _pending: AxisLabelRecord[] = []
  private _scheduled = false
  private _line_prepared = false
  private _text: visuals.Text

  override initialize(): void {
    super.initialize()
    this._controller = new AxisLabelController(this.model, this.parent.plot_view as XYPlotView, this.parent)
    this._text = new visuals.Text(this)
  }

  override connect_signals(): void {
    super.connect_signals()
    this._text.update()
    this.connect(this.model.change, () => {
      this._text.update()
      this._controller.plot.clear_axis_label_margin(this._controller)
    })
    const {transformchange, exprchange} = this.model
    this.connect(transformchange, () => this.request_paint())
    this.connect(exprchange, () => this.request_paint())
    const connect_visibility = (renderer: RendererView): void => {
      this.on_change(renderer.model.properties.visible, () => {
        if (!this.parent.displayed) {
          this._controller.render([])
        } else {
          this.request_paint()
        }
      })
      if (renderer.parent instanceof RendererView) {
        connect_visibility(renderer.parent)
      }
    }
    connect_visibility(this.parent)
  }

  override remove(): void {
    this._controller.remove()
    super.remove()
  }

  override paint_candidates(glyph: GlyphView, masked: Indices): Indices {
    this._line_prepared = false
    this._pending = []
    if (this.parent.plot_view.is_forcing_paint) {
      this._controller.render(this._collect_records(glyph, masked.ones()), false, false)
    }
    return masked
  }

  private _collect_records(glyph: GlyphView, indices: Int32Array): AxisLabelRecord[] {
    if (!this.model.visible) {
      return []
    }

    const {data_source, view} = this.parent.model
    const colors = this.model.properties.color.array(data_source) as Arrayable<Color | null>
    const at = this.model.properties.at.uniform(data_source)
    const line_at = at.get(0)
    const line_path = glyph instanceof LineView && (is_line_path_anchor(line_at) || isArrayable(line_at))
    if (line_path) {
      if (this._line_prepared) {
        return []
      }
      this._line_prepared = true
    }

    const records: AxisLabelRecord[] = []
    const selected = line_path ? [0] : selected_attachment_indices(this.parent, this.model.rows, indices)
    for (const i of selected) {
      const positions = at.get(line_path ? 0 : view.indices_array[i])
      const choices = isArrayable(positions) ? positions : [positions]
      for (const choice of choices) {
        const anchor_kind = attachment_anchor(glyph.model, choice)
        const anchor = anchor_kind == null ? null : resolve_anchor(glyph, i, anchor_kind)
        if (anchor == null || line_path && anchor.index == null) {
          continue
        }
        const row = view.indices_array[line_path ? anchor.index! : i]
        if (!line_path || this.model.rows == null || this.model.rows.includes(row)) {
          records.push({anchor, row, source: data_source, color: colors[row]})
        }
      }
    }
    return records
  }

  override paint_export_overlay(ctx: Context2d): void {
    paint_axis_labels(ctx, this.model, this._controller, this._text, this.parent.plot_view.base_font_size)
  }

  override prepare_attachment(glyph: GlyphView, indices: Int32Array): PreparedAttachment | null {
    if (this.parent.plot_view.is_forcing_paint) {
      return null
    }
    this._pending.push(...this._collect_records(glyph, indices))
    return null
  }

  override finish_paint(): void {
    if (this.parent.plot_view.is_forcing_paint) {
      return
    }
    if (!this._scheduled) {
      this._scheduled = true
      queueMicrotask(() => {
        this._scheduled = false
        const records = this._pending
        this._pending = []
        this._controller.render(records)
      })
    }
  }
}

export class CrosshairAxisLabelView extends RendererView {
  declare model: CrosshairAxisLabel
  private _controller: AxisLabelController
  private _text: visuals.Text
  private _cursor: XY = {x: NaN, y: NaN}

  override get is_dual_renderer(): boolean {
    return true
  }

  override initialize(): void {
    super.initialize()
    this._controller = new AxisLabelController(this.model, this.plot_view as XYPlotView, null)
    this._text = new visuals.Text(this)
  }

  override connect_signals(): void {
    super.connect_signals()
    this._text.update()
    this.connect(this.model.change, () => {
      this._text.update()
      this._render_dom()
      this.request_paint()
    })
  }

  override remove(): void {
    this._controller.remove()
    super.remove()
  }

  set_cursor(cursor: XY): void {
    this._cursor = cursor
    this._render_dom()
    this.request_paint()
  }

  private _render_dom(): void {
    const {x, y} = this._cursor
    const records = Number.isFinite(x) || Number.isFinite(y) ?
      [{anchor: {x, y}, row: null, source: null}] : []
    this._controller.render(records, true, false)
  }

  protected override _paint(ctx: Context2d): void {
    this._render_dom()
    if (this.plot_view.is_forcing_paint) {
      paint_axis_labels(ctx, this.model, this._controller, this._text, this.plot_view.base_font_size)
    }
  }
}

export namespace GlyphAxisLabel {
  export type Mixins = mixins.Text & mixins.Prefixed<"background", mixins.Fill>
  export type Props = GlyphAttachment.Props & Mixins & AxisLabelCommonProps & {
    at: GlyphAxisLabelAtSpec
    rows: p.Property<number[] | null>
    visible: p.Property<boolean>
    color: p.ColorSpec
  }
  export type Attrs = p.AttrsOf<Props>
}
export interface GlyphAxisLabel extends GlyphAxisLabel.Attrs {}
export class GlyphAxisLabel extends GlyphAttachment {
  declare properties: GlyphAxisLabel.Props
  declare __view_type__: GlyphAxisLabelView

  static {
    this.prototype.default_view = GlyphAxisLabelView
    this.mixins<GlyphAxisLabel.Mixins>([mixins.Text, ["background_", mixins.Fill]])
    this.define<GlyphAxisLabel.Props>((types) => ({
      ...axis_label_properties(types),
      at: [GlyphAxisLabelAtSpec, "auto"],
      rows: [Nullable(List(types.NonNegative(types.Int))), null],
      visible: [types.Bool, true],
      color: [p.ColorSpec, null],
    }))
    this.override<GlyphAxisLabel.Props>(axis_label_defaults)
  }

  override initialize(): void {
    super.initialize()
    validate_target(this)
    this.on_change([this.properties.axis, this.properties.side], () => warn_invalid_target(this))
  }
}

export namespace CrosshairAxisLabel {
  export type Mixins = mixins.Text & mixins.Prefixed<"background", mixins.Fill>
  export type Props = Renderer.Props & Mixins & AxisLabelCommonProps
  export type Attrs = p.AttrsOf<Props>
}
export interface CrosshairAxisLabel extends CrosshairAxisLabel.Attrs {}
export class CrosshairAxisLabel extends Renderer {
  declare properties: CrosshairAxisLabel.Props
  declare __view_type__: CrosshairAxisLabelView

  static {
    this.prototype.default_view = CrosshairAxisLabelView
    this.mixins<CrosshairAxisLabel.Mixins>([mixins.Text, ["background_", mixins.Fill]])
    this.define<CrosshairAxisLabel.Props>(axis_label_properties)
    this.override<CrosshairAxisLabel.Props>({
      ...axis_label_defaults,
      level: "overlay",
    })
  }

  override initialize(): void {
    super.initialize()
    validate_target(this)
    this.on_change([this.properties.axis, this.properties.side], () => warn_invalid_target(this))
    if (has_source_field(this.template)) {
      throw new Error("crosshair axis labels cannot use @field placeholders")
    }
    this.on_change(this.properties.template, () => {
      if (has_source_field(this.template)) {
        logger.warn(`${this}: crosshair axis labels cannot use @field placeholders`)
      }
    })
  }
}
