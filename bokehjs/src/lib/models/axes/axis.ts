import {GuideRenderer, GuideRendererView} from "../renderers/guide_renderer"
import type {TickKind} from "../renderers/guide_renderer"
import {Ticker} from "../tickers/ticker"
import {TickFormatter} from "../formatters/tick_formatter"
import type {DistanceMeasure} from "../policies/labeling"
import {LabelingPolicy, AllLabels} from "../policies/labeling"
import type {Range} from "../ranges/range"
import {AxisClick} from "core/bokeh_events"
import type * as visuals from "core/visuals"
import * as mixins from "core/property_mixins"
import type * as p from "core/properties"
import type {HAlign, VAlign} from "core/enums"
import {Align, CorrectionPolicy, Face, LabelOrientation, AxisLabelStandoffMode} from "core/enums"
import type {Size} from "core/layout"
import {Indices} from "core/types"
import type {Orient, Normal, Dimension} from "core/layout/side_panel"
import {SidePanel, SideLayout} from "core/layout/side_panel"
import type {Context2d} from "core/util/canvas"
import {sum, repeat} from "core/util/array"
import {dict} from "core/util/object"
import {isNumber} from "core/util/types"
import type {GraphicsBox} from "core/graphics"
import {GraphicsBoxes, TextBox} from "core/graphics"
import type {Factor} from "models/ranges/factor_range"
import {FactorRange} from "models/ranges/factor_range"
import type {BaseTextView} from "../text/base_text"
import {BaseText} from "../text/base_text"
import type {ChildView} from "core/build_views"
import type {View} from "core/view"
import {build_view} from "core/build_views"
import {logger} from "core/logging"
import {isString} from "core/util/types"
import {BBox} from "core/util/bbox"
import type {LRTB, Corners} from "core/util/bbox"
import {AffineTransform} from "core/util/affine"
import {dist_to_segment, line_threshold} from "core/hittest"
import {Padding, BorderRadius} from "../common/kinds"
import * as resolve from "../common/resolve"
import {round_rect} from "../common/painting"
import {parse_delimited_string} from "models/text/utils"
import {Str, Float, Ref, Or, Dict, Mapping} from "core/kinds"
import type {Infer} from "core/kinds"

export const LabelOverrides =
  Or(
    Dict(Or(Str, Ref(BaseText))),
    Mapping(Or(Str, Float), Or(Str, Ref(BaseText))),
  )
export type LabelOverrides = Infer<typeof LabelOverrides>

type LabelViews = Map<string | number, BaseTextView>

/**
 * Translates string labels of overrides, e.g. when they are passed on to
 * internal models, which aren't refreshed on locale change by the document.
 */
export function localize_label_overrides(view: View, overrides: LabelOverrides): LabelOverrides {
  return new Map([...dict(overrides)].map(([label, text]) => [label, view.tr(text)]))
}

export async function init_label_overrides(parent: GuideRendererView, views: LabelViews, overrides: LabelOverrides): Promise<void> {
  for (const view of views.values()) {
    view.remove()
  }
  views.clear()
  for (const [label, label_text] of dict(overrides)) {
    const text = parent.tr(label_text)
    const _label_text = isString(text) ? parse_delimited_string(text) : text
    views.set(label, await build_view(_label_text, {parent}))
  }
}

export function apply_label_overrides(ticks: string[] | number[], labels: GraphicsBox[], views: LabelViews): void {
  const visited = new Set()
  for (let i = 0, n = ticks.length; i < n; i++) {
    const override = views.get(ticks[i])
    if (override != null) {
      visited.add(override)
      labels[i] = override.graphics()
    }
  }

  // XXX: make sure unused overrides don't prevent document idle
  for (const label_view of views.values()) {
    if (!visited.has(label_view)) {
      (label_view as any)._has_finished = true
    }
  }
}

const {abs, cos, max, min, round, PI, sin} = Math

export type Extents = {
  tick: number
  tick_labels: number[]
  tick_label: number
  axis_label: number
}

export type Coords = [number[], number[]]

export type TickCoords = {
  major: Coords
  minor: Coords
}

/**
 * Visuals of a label and its box.
 */
export type LabelVisuals = {
  text: visuals.Text
  background_fill: visuals.Fill
  background_hatch: visuals.Hatch
  border_line: visuals.Line
}

/**
 * How to draw labels: their visuals (normal and hovered), and the padding and
 * border radius of their boxes. Labels with ``hover_visuals`` are linked with
 * major ticks, i.e. they are hovered together.
 */
export type LabelStyle = {
  visuals: LabelVisuals
  hover_visuals?: LabelVisuals
  padding: LRTB<number>
  border_radius: Corners<number>
}

/**
 * The box of a label (including padding), unrotated, and the point and angle
 * of rotation.
 */
type LabelBox = {
  bbox: BBox
  sx: number
  sy: number
  angle: number
}

function rotation(box: {sx: number, sy: number, angle: number}): AffineTransform {
  const {sx, sy, angle} = box
  return new AffineTransform().translate(sx, sy).rotate(angle).translate(-sx, -sy)
}

/**
 * Axis-aligned bounds of a (possibly rotated) label box.
 */
function box_bounds(box: LabelBox): BBox {
  if (box.angle == 0) {
    return box.bbox
  }
  return BBox.from_rect(rotation(box).apply_rect(box.bbox.rect))
}

function box_contains(box: LabelBox, sx: number, sy: number): boolean {
  if (box.angle == 0) {
    return box.bbox.contains(sx, sy)
  }
  const [x, y] = rotation({...box, angle: -box.angle}).apply(sx, sy)
  return box.bbox.contains(x, y)
}

function has_padding(padding: LRTB<number>): boolean {
  const {left, right, top, bottom} = padding
  return left != 0 || right != 0 || top != 0 || bottom != 0
}

/**
 * Move a label, so that its box including padding is anchored at its position.
 */
function apply_padding(label: GraphicsBox, padding: LRTB<number>): void {
  if (!has_padding(padding)) {
    return
  }

  const {left, right, top, bottom} = padding
  const {sx, sy, x_anchor = label._x_anchor, y_anchor = label._y_anchor} = label.position

  const ax = (() => {
    switch (x_anchor) {
      case "left":   return 0
      case "center": return 0.5
      case "right":  return 1
      default:       return x_anchor
    }
  })()
  const ay = (() => {
    switch (y_anchor) {
      case "top":      return 0
      case "center":   return 0.5
      case "baseline": return 0.5
      case "bottom":   return 1
      default:         return y_anchor
    }
  })()

  const dx = left*(1 - ax) - right*ax
  const dy = top*(1 - ay) - bottom*ay

  const angle = label.angle ?? 0
  const [rdx, rdy] = new AffineTransform().rotate(angle).apply(dx, dy)
  label.position = {...label.position, sx: sx + rdx, sy: sy + rdy}
}

/**
 * Text visuals of a label, given whether it is hovered over. A label whose
 * regular text is disabled is measured with its hover text (if enabled), so
 * that its box exists (and can be hovered over), even though it is not shown.
 */
function label_text(style: LabelStyle, hovered: boolean): visuals.Text {
  const {text} = style.visuals
  const hover_text = style.hover_visuals?.text
  return hover_text != null && hover_text.doit && (hovered || !text.doit) ? hover_text : text
}

/**
 * Text visuals of labels that are enabled, i.e. the regular one and/or the hover one.
 */
function enabled_texts(style: LabelStyle): visuals.Text[] {
  const {text} = style.visuals
  const hover_text = style.hover_visuals?.text
  return [text, hover_text].filter((v): v is visuals.Text => v != null && v.doit)
}

function label_box(label: GraphicsBox, padding: LRTB<number>): LabelBox {
  const {p0, p2} = label._rect()
  const {left, right, top, bottom} = padding
  const bbox = new BBox({x0: p0.x - left, y0: p0.y - top, x1: p2.x + right, y1: p2.y + bottom})
  const {sx, sy} = label.position
  return {bbox, sx, sy, angle: label.angle ?? 0}
}

/**
 * Size of a label's box including padding, after rotation.
 */
function padded_size(label: GraphicsBox, padding: LRTB<number>): Size {
  const size = label._size()
  const width = size.width + padding.left + padding.right
  const height = size.height + padding.top + padding.bottom
  const {angle} = label
  if (angle == null || angle == 0) {
    return {width, height}
  } else {
    const c = cos(abs(angle))
    const s = sin(abs(angle))
    return {
      width: abs(width*c + height*s),
      height: abs(width*s + height*c),
    }
  }
}

/**
 * Screen positions of ticks along the axis' dimension, and their lines.
 */
type TickGeometry = {
  positions: number[]
  coords: [sx0: number, sy0: number, sx1: number, sy1: number][]
}

/**
 * Geometry of the last paint, for hit testing.
 */
type HitGeometry = {
  major_ticks: TickGeometry
  minor_ticks: TickGeometry
  major_labels: {position: number, box: LabelBox}[]
  axis_label: LabelBox | null
}

function empty_geometry(): HitGeometry {
  return {
    major_ticks: {positions: [], coords: []},
    minor_ticks: {positions: [], coords: []},
    major_labels: [],
    axis_label: null,
  }
}

export type HoverState = {
  rule: boolean
  background: boolean
  axis_label: boolean
}

export abstract class AxisView extends GuideRendererView {
  declare model: Axis
  declare visuals: Axis.Visuals

  declare readonly RangeType: Range

  override get panel(): SidePanel {
    return this._panel!
  }
  override set panel(panel: SidePanel) {
    this._panel = new SidePanel(panel.side, this.model.face)
  }

  get ticker(): Ticker {
    return this.model.ticker
  }

  /*private*/ _axis_label_view: BaseTextView | null = null
  /*private*/ _major_label_views: Map<string | number, BaseTextView> = new Map()
  /*private*/ _formatter_text_views: Map<BaseText, BaseTextView> = new Map()
  /*private*/ _formatter_text_views_used: Set<BaseTextView> = new Set()
  /*private*/ _formatter_text_views_pending: Map<BaseText, Promise<BaseTextView>> = new Map()
  /*private*/ _formatter_text_views_initializing = Promise.resolve()

  override get bbox(): BBox {
    if (this.model.fixed_location == null && this.layout != null) {
      return this.layout.bbox
    } else if (this.is_renderable) {
      const {extents} = this
      const depth = round(extents.tick + extents.tick_label + extents.axis_label)

      let {sx0, sy0, sx1, sy1} = this.rule_scoords
      const {dimension, face} = this
      if (dimension == 0) {
        if (face == "front") {
          sy0 -= depth
        } else {
          sy1 += depth
        }
      } else {
        if (face == "front") {
          sx0 -= depth
        } else {
          sx1 += depth
        }
      }

      return BBox.from_lrtb({left: sx0, top: sy0, right: sx1, bottom: sy1})
    } else {
      return new BBox()
    }
  }

  override _children_views(): ChildView[] {
    return [
      ...super._children_views(),
      this._axis_label_view,
      ...this._major_label_views.values(),
      ...this._formatter_text_views.values(),
    ]
  }

  override async lazy_initialize(): Promise<void> {
    await super.lazy_initialize()
    await this._init_axis_label()
    await this._init_major_labels()
    await this._init_formatter_text()
  }

  protected async _init_axis_label(): Promise<void> {
    const axis_label = this.tr(this.model.properties.axis_label)
    if (axis_label != null) {
      const _axis_label = isString(axis_label) ? parse_delimited_string(axis_label) : axis_label
      this._axis_label_view = await build_view(_axis_label, {parent: this})
    } else {
      this._axis_label_view = null
    }
  }

  protected async _init_major_labels(): Promise<void> {
    await init_label_overrides(this, this._major_label_views, this.model.major_label_overrides)
  }

  protected _build_formatter_text_view(text: BaseText): Promise<BaseTextView> {
    const existing = this._formatter_text_views.get(text)
    if (existing != null) {
      return Promise.resolve(existing)
    }

    const pending = this._formatter_text_views_pending.get(text)
    if (pending != null) {
      return pending
    }

    const building = build_view(text, {parent: this}).then((view) => {
      this._formatter_text_views.set(text, view)
      return view
    }).finally(() => {
      this._formatter_text_views_pending.delete(text)
    })
    this._formatter_text_views_pending.set(text, building)
    return building
  }

  protected async _init_formatter_text(): Promise<void> {
    const initialize = async () => {
      const current = new Set(this.model.formatter.get_text_models(this))
      await Promise.all([...current].map(async (text) => await this._build_formatter_text_view(text)))

      for (const [text, view] of this._formatter_text_views) {
        if (!current.has(text)) {
          view.remove()
          this._formatter_text_views.delete(text)
        }
      }
    }

    this._formatter_text_views_initializing = this._formatter_text_views_initializing.then(initialize, initialize)
    await this._formatter_text_views_initializing
  }

  resolve_text(text: BaseText): GraphicsBox | null {
    const view = this._formatter_text_views.get(text)
    if (view == null) {
      if (!this._formatter_text_views_pending.has(text)) {
        const building = this._build_formatter_text_view(text).then(() => {
          this.plot_view.request_layout()
        }).catch((error) => {
          logger.error(`failed to build formatted axis text: ${error}`)
        })
        this.schedule(() => building)
      }
      return null
    }
    this._formatter_text_views_used.add(view)
    return view.clone_graphics()
  }

  update_layout(): void {
    this.layout = new SideLayout(this.panel, () => this.get_size(), true)
    this.layout.on_resize(() => {
      this._coordinates = undefined
    })
  }

  get_size(): Size {
    const {visible, fixed_location} = this.model
    if (visible && fixed_location == null && this.is_renderable) {
      const {extents} = this
      const height = round(extents.tick + extents.tick_label + extents.axis_label)
      return {width: 0, height}
    } else {
      return {width: 0, height: 0}
    }
  }

  override get is_renderable(): boolean {
    const [range, cross_range] = this.ranges
    return super.is_renderable && range.is_valid && cross_range.is_valid && range.span > 0 && cross_range.span > 0 && !isNaN(this.loc)
  }

  protected abstract _hit_value(sx: number, sy: number): number | Factor | null

  override interactive_hit(sx: number, sy: number): boolean {
    if (this.bbox.contains(sx, sy)) {
      return true
    }
    if (!this.is_hoverable) {
      return false
    }
    const {rule, axis_label, major, minor} = this._hit_test(sx, sy)
    return rule || axis_label || major.length != 0 || minor.length != 0
  }

  override on_hit(sx: number, sy: number): boolean {
    const value = this._hit_value(sx, sy)

    if (value != null) {
      this.model.trigger_event(new AxisClick(this.model, value))
      return true
    }

    return false
  }

  protected _paint(ctx: Context2d): void {
    const {tick_coords, extents} = this
    this._geometry = empty_geometry()
    this._draw_background(ctx, extents)
    this._draw_rule(ctx, extents)
    // minor ticks include locations of major ticks, so paint them first
    this._draw_minor_ticks(ctx, extents, tick_coords)
    this._draw_major_ticks(ctx, extents, tick_coords)
    this._draw_major_labels(ctx, extents, tick_coords)
    this._draw_axis_label(ctx, extents, tick_coords)
  }

  override connect_signals(): void {
    super.connect_signals()

    const {axis_label, formatter: formatter_prop, major_label_overrides} = this.model.properties

    this.on_change(axis_label, async () => {
      this._axis_label_view?.remove()
      await this._init_axis_label()
    })

    this.on_change(major_label_overrides, async () => {
      await this._init_major_labels()
    })

    let formatter = this.model.formatter
    const formatter_changed = async () => {
      await this._init_formatter_text()
      this.plot_view.request_layout()
    }
    this.connect(formatter.change, formatter_changed)
    this.on_change(formatter_prop, async () => {
      this.disconnect(formatter.change, formatter_changed)
      formatter = this.model.formatter
      this.connect(formatter.change, formatter_changed)
      await formatter_changed()
    })

    this.connect(this.model.change, () => this.plot_view.request_layout())
    this.connect(this.model.ticker.change, () => this.plot_view.request_layout())
  }

  override get needs_clip(): boolean {
    return this.model.fixed_location != null
  }

  override update_position(): void {
    if (this.model.fixed_location != null && this._panel != null) {
      // The axis is drawn inside the frame, so it doesn't take space in its side panel.
      this.position.replace(`
      ${this.host_selector} {
        position: relative;
        width:    0px;
        height:   0px;
      }
      `)
    } else {
      super.update_position()
    }
  }

  // drawing sub functions -----------------------------------------------------

  protected _draw_background(ctx: Context2d, _extents: Extents): void {
    const {background_fill, background_hatch} = this.visuals
    const {hover_background_fill, hover_background_hatch} = this.visuals
    const hovered = this._hover.background
    const fill = hovered && hover_background_fill.doit ? hover_background_fill : background_fill
    const hatch = hovered && hover_background_hatch.doit ? hover_background_hatch : background_hatch

    if (!fill.doit && !hatch.doit) {
      return
    }

    ctx.beginPath()
    const {x, y, width, height} = this.bbox
    ctx.rect(x, y, width, height)
    fill.apply(ctx)
    hatch.apply(ctx)
  }

  protected _draw_rule(ctx: Context2d, _extents: Extents): void {
    const {axis_line, hover_axis_line} = this.visuals
    const line = this._hover.rule && hover_axis_line.doit ? hover_axis_line : axis_line

    if (!line.doit) {
      return
    }

    const {sx0, sy0, sx1, sy1} = this.rule_scoords

    ctx.beginPath()
    ctx.moveTo(sx0, sy0)
    ctx.lineTo(sx1, sy1)
    line.apply(ctx)
  }

  protected _draw_major_ticks(ctx: Context2d, _extents: Extents, tick_coords: TickCoords): void {
    const tin     = this.model.major_tick_in
    const tout    = this.model.major_tick_out
    const visuals = this.visuals.major_tick_line
    const hover   = {location: "major" as const, visuals: this.visuals.hover_major_tick_line}

    this._draw_ticks(ctx, tick_coords.major, tin, tout, visuals, hover)
  }

  protected _draw_minor_ticks(ctx: Context2d, _extents: Extents, tick_coords: TickCoords): void {
    const tin     = this.model.minor_tick_in
    const tout    = this.model.minor_tick_out
    const visuals = this.visuals.minor_tick_line
    const hover   = {location: "minor" as const, visuals: this.visuals.hover_minor_tick_line}

    this._draw_ticks(ctx, tick_coords.minor, tin, tout, visuals, hover)
  }

  /**
   * Style of major tick labels.
   */
  get major_label_style(): LabelStyle {
    const {visuals, model} = this
    return {
      visuals: {
        text: visuals.major_label_text,
        background_fill: visuals.major_label_background_fill,
        background_hatch: visuals.major_label_background_hatch,
        border_line: visuals.major_label_border_line,
      },
      hover_visuals: {
        text: visuals.hover_major_label_text,
        background_fill: visuals.hover_major_label_background_fill,
        background_hatch: visuals.hover_major_label_background_hatch,
        border_line: visuals.hover_major_label_border_line,
      },
      padding: resolve.padding(model.major_label_padding),
      border_radius: resolve.border_radius(model.major_label_border_radius),
    }
  }

  /**
   * Style of the axis label.
   */
  get axis_label_style(): LabelStyle {
    const {visuals, model} = this
    return {
      visuals: {
        text: visuals.axis_label_text,
        background_fill: visuals.axis_label_background_fill,
        background_hatch: visuals.axis_label_background_hatch,
        border_line: visuals.axis_label_border_line,
      },
      hover_visuals: {
        text: visuals.hover_axis_label_text,
        background_fill: visuals.hover_axis_label_background_fill,
        background_hatch: visuals.hover_axis_label_background_hatch,
        border_line: visuals.hover_axis_label_border_line,
      },
      padding: resolve.padding(model.axis_label_padding),
      border_radius: resolve.border_radius(model.axis_label_border_radius),
    }
  }

  protected _draw_major_labels(ctx: Context2d, extents: Extents, tick_coords: TickCoords): void {
    const coords            = tick_coords.major
    const labels            = this.compute_labels(coords[this.dimension])
    const orient            = this.model.major_label_orientation
    const standoff          = extents.tick + this.model.major_label_standoff
    const correction_policy = this.model.axis_label_correction_policy

    this._draw_oriented_labels(ctx, labels, coords, orient, standoff, this.major_label_style, correction_policy)
  }

  /**
   * Paint a label and its box, using hover visuals where enabled if ``hovered``.
   * Returns the box, measured with the text visuals the label is shown with.
   */
  protected _paint_label(ctx: Context2d, label: GraphicsBox, style: LabelStyle, hovered: boolean): LabelBox {
    const {visuals, hover_visuals} = style

    const base_text = label_text(style, false)
    const measure_text = label_text(style, hovered)
    if (measure_text != base_text) {
      label.visuals = measure_text.values()
    }
    const box = label_box(label, style.padding)

    const pick = <T extends visuals.VisualProperties>(normal: T, hover?: T): T => {
      return hovered && hover != null && hover.doit ? hover : normal
    }

    const text = pick(visuals.text, hover_visuals?.text)
    const background_fill = pick(visuals.background_fill, hover_visuals?.background_fill)
    const background_hatch = pick(visuals.background_hatch, hover_visuals?.background_hatch)
    const border_line = pick(visuals.border_line, hover_visuals?.border_line)

    if (background_fill.doit || background_hatch.doit || border_line.doit) {
      ctx.save()
      const {sx, sy, angle} = box
      ctx.translate(sx, sy)
      ctx.rotate(angle)
      ctx.translate(-sx, -sy)
      ctx.beginPath()
      round_rect(ctx, box.bbox, style.border_radius)
      background_fill.apply(ctx)
      background_hatch.apply(ctx)
      border_line.apply(ctx)
      ctx.restore()
    }

    if (text.doit) {
      label.paint(ctx)
    }

    if (measure_text != base_text) {
      label.visuals = base_text.values()
    }

    return box
  }

  /**
   * Axis labels are suppressed when axes are positioned at fixed locations.
   */
  get has_axis_label(): boolean {
    return this._axis_label_view != null && this.model.fixed_location == null
  }

  protected _axis_label_extent(): number {
    if (this._axis_label_view == null || !this.has_axis_label) {
      return 0
    }

    const axis_label_graphics = this._axis_label_view.graphics()

    const padding = 3
    const orient = this.model.axis_label_orientation

    const style = this.axis_label_style
    axis_label_graphics.angle = this.panel.get_label_angle_heuristic(orient)

    // reserve space for the larger of regular and hover text; visuals are set
    // before base font size, the same order as when painting
    const texts = [style.visuals.text, ...enabled_texts(style)]
    const extent = max(...texts.map((text) => {
      axis_label_graphics.visuals = text.values()
      axis_label_graphics.base_font_size = this.plot_view.base_font_size
      const size = padded_size(axis_label_graphics, style.padding)
      return this.dimension == 0 ? size.height : size.width
    }))
    const standoff_offset = (() => {
      switch (this.model.axis_label_standoff_mode) {
        case "tick_labels":
          return 0
        case "axis":
          return sum(this._tick_label_extents()) + this._tick_extent()
      }
    })()
    const standoff = this.model.axis_label_standoff - standoff_offset

    return extent > 0 ? standoff + extent + padding : 0
  }

  protected _draw_axis_label(ctx: Context2d, extents: Extents, _tick_coords: TickCoords): void {
    if (this._axis_label_view == null || !this.has_axis_label) {
      return
    }

    const [sx, sy/* TODO, x_anchor, y_anchor*/] = (() => {
      const {bbox} = this
      const {side, face} = this.panel
      const [range] = this.ranges
      const {axis_label_align} = this.model

      switch (side) {
        case "above":
        case "below": {
          const [sx, x_anchor]: [number, HAlign] = (() => {
            switch (axis_label_align) {
              case "start":  return !range.is_reversed ? [bbox.left, "left"] : [bbox.right, "right"]
              case "center": return [bbox.hcenter, "center"]
              case "end":    return !range.is_reversed ? [bbox.right, "right"] : [bbox.left, "left"]
            }
          })()
          const [sy, y_anchor]: [number, VAlign] = face == "front" ? [bbox.bottom, "bottom"] : [bbox.top, "top"]
          return [sx, sy, x_anchor, y_anchor]
        }
        case "left":
        case "right": {
          const [sy, y_anchor]: [number, VAlign] = (() => {
            switch (axis_label_align) {
              case "start":  return !range.is_reversed ? [bbox.bottom, "bottom"] : [bbox.top, "top"]
              case "center": return [bbox.vcenter, "center"]
              case "end":    return !range.is_reversed ? [bbox.top, "top"] : [bbox.bottom, "bottom"]
            }
          })()
          const [sx, x_anchor]: [number, HAlign] = face == "front" ? [bbox.right, "right"] : [bbox.left, "left"]
          return [sx, sy, x_anchor, y_anchor]
        }
      }
    })()

    const [nx, ny] = this.normals
    const orient = this.model.axis_label_orientation
    const standoff_mode = this.model.axis_label_standoff_mode
    const standoff_offset = (() => {
      switch (standoff_mode) {
        case "tick_labels":
          return extents.tick + extents.tick_label
        case "axis":
          return 0
      }
    })()
    const standoff = this.model.axis_label_standoff + standoff_offset
    const {vertical_align, align} = this.panel.get_label_text_heuristics(orient)

    const position = {
      sx: sx + nx*standoff,
      sy: sy + ny*standoff,
      x_anchor: align,
      y_anchor: vertical_align,
    }

    const style = this.axis_label_style
    const axis_label_graphics = this._axis_label_view.graphics()

    axis_label_graphics.visuals = label_text(style, false).values()
    axis_label_graphics.angle = this.panel.get_label_angle_heuristic(orient)
    axis_label_graphics.base_font_size = this.plot_view.base_font_size
    axis_label_graphics.position = position
    axis_label_graphics.align = align

    apply_padding(axis_label_graphics, style.padding)
    this._geometry.axis_label = this._paint_label(ctx, axis_label_graphics, style, this._hover.axis_label)
  }

  protected _draw_ticks(ctx: Context2d, coords: Coords, tin: number, tout: number, visuals: visuals.Line,
      hover?: {location: TickKind, visuals: visuals.Line}): void {
    const [sxs, sys]   = this.scoords(coords)
    const [nx, ny]     = this.normals

    const [nxin,  nyin]  = [nx * -tin, ny * -tin]
    const [nxout, nyout] = [nx * tout, ny * tout]

    const ticks: TickGeometry = {positions: [], coords: []}
    for (let i = 0, n = sxs.length; i < n; i++) {
      const sx = sxs[i]
      const sy = sys[i]
      const sx0 = round(sx + nxout)
      const sy0 = round(sy + nyout)
      const sx1 = round(sx + nxin)
      const sy1 = round(sy + nyin)
      ticks.positions.push(this.dimension == 0 ? sx : sy)
      ticks.coords.push([sx0, sy0, sx1, sy1])
    }

    if (hover != null) {
      this._geometry[`${hover.location}_ticks`] = ticks
    }

    const hovered = ticks.positions.map((position) => {
      return hover != null && hover.visuals.doit && this._is_tick_hovered(hover.location, position)
    })

    const draw = (line: visuals.Line, which: boolean) => {
      if (!line.doit || !hovered.includes(which)) {
        return
      }
      line.set_value(ctx)
      ctx.beginPath()
      for (let i = 0, n = ticks.coords.length; i < n; i++) {
        if (hovered[i] == which) {
          const [sx0, sy0, sx1, sy1] = ticks.coords[i]
          ctx.moveTo(sx0, sy0)
          ctx.lineTo(sx1, sy1)
        }
      }
      ctx.stroke()
    }

    draw(visuals, false)
    if (hover != null) {
      draw(hover.visuals, true)
    }
  }

  protected _draw_oriented_labels(
      ctx: Context2d, labels: GraphicsBoxes, coords: Coords,
      orient: Orient | number, standoff: number, style: LabelStyle,
      correction_policy: CorrectionPolicy = "auto",
  ): void {
    if (enabled_texts(style).length == 0 || labels.length == 0) {
      return
    }

    const [sxs, sys] = this.scoords(coords)

    const [nx, ny] = this.normals

    const nxd = nx*standoff
    const nyd = ny*standoff

    const {vertical_align, align} = this.panel.get_label_text_heuristics(orient)
    const angle = this.panel.get_label_angle_heuristic(orient)

    labels.visuals = label_text(style, false).values()
    labels.angle = angle
    labels.base_font_size = this.plot_view.base_font_size

    for (let i = 0, n_i = labels.length; i < n_i; i++) {
      const label = labels.items[i]
      label.position = {
        sx: sxs[i] + nxd,
        sy: sys[i] + nyd,
        x_anchor: align,
        y_anchor: vertical_align,
      }
      if (label instanceof TextBox) {
        label.align = align
      }
      apply_padding(label, style.padding)
    }

    const n = labels.length
    const indices = Indices.all_set(n)

    const {items} = labels
    const bboxes = items.map((l) => box_bounds(label_box(l, style.padding)))
    const dist = ((): DistanceMeasure => {
      const [range] = this.ranges
      if (!range.is_reversed) {
        return this.dimension == 0 ? (i, j) => bboxes[j].left - bboxes[i].right
                                   : (i, j) => bboxes[i].top - bboxes[j].bottom
      } else {
        return this.dimension == 0 ? (i, j) => bboxes[i].left - bboxes[j].right
                                   : (i, j) => bboxes[j].top - bboxes[i].bottom
      }
    })()

    const {major_label_policy} = this.model
    const selected = major_label_policy.filter(indices, bboxes, dist)

    const ids = [...selected]
    if (ids.length != 0) {
      const cbox = this.canvas.bbox

      const correct_x = (k: number) => {
        const bbox = bboxes[k]

        if (bbox.left < 0) {
          const offset = -bbox.left
          const {position} = items[k]
          items[k].position = {...position, sx: position.sx + offset}
        } else if (bbox.right > cbox.width) {
          const offset = bbox.right - cbox.width
          const {position} = items[k]
          items[k].position = {...position, sx: position.sx - offset}
        }
      }

      const correct_y = (k: number) => {
        const bbox = bboxes[k]

        if (bbox.top < 0) {
          const offset = -bbox.top
          const {position} = items[k]
          items[k].position = {...position, sy: position.sy + offset}
        } else if (bbox.bottom > cbox.height) {
          const offset = bbox.bottom - cbox.height
          const {position} = items[k]
          items[k].position = {...position, sy: position.sy - offset}
        }
      }

      const i = ids[0]
      const j = ids[ids.length - 1]

      const active_correction = (correction_policy == "always") || (correction_policy == "auto" && angle % (PI / 2) == 0)

      if (this.dimension == 0 && active_correction) {
        correct_x(i)
        correct_x(j)
      } else if (this.dimension == 1 && active_correction) {
        correct_y(i)
        correct_y(j)
      }
    }

    const is_major = style.hover_visuals != null
    for (const i of selected) {
      const position = this.dimension == 0 ? sxs[i] : sys[i]
      const hovered = is_major && this._is_tick_hovered("major", position)
      const box = this._paint_label(ctx, items[i], style, hovered)
      if (is_major) {
        this._geometry.major_labels.push({position, box})
      }
    }
  }

  // extents sub functions -----------------------------------------------------

  /*protected*/ _tick_extent(): number {
    const {major, minor} = this.tick_coords
    const i = this.dimension
    return max(
      major[i].length == 0 ? 0 : this.model.major_tick_out,
      minor[i].length == 0 ? 0 : this.model.minor_tick_out,
    )
  }

  protected _tick_label_extents(): number[] {
    const coords = this.tick_coords.major
    const labels = this.compute_labels(coords[this.dimension])

    const orient = this.model.major_label_orientation
    const standoff = this.model.major_label_standoff

    return [this._oriented_labels_extent(labels, orient, standoff, this.major_label_style)]
  }

  get extents(): Extents {
    const tick_labels = this._tick_label_extents()
    return {
      tick: this._tick_extent(),
      tick_labels,
      tick_label: sum(tick_labels),
      axis_label: this._axis_label_extent(),
    }
  }

  protected _oriented_labels_extent(labels: GraphicsBoxes, orient: Orient | number, standoff: number, style: LabelStyle): number {
    const texts = enabled_texts(style)
    if (labels.length == 0 || texts.length == 0) {
      return 0
    }

    const angle = this.panel.get_label_angle_heuristic(orient)
    labels.angle = angle

    // reserve space for the larger of regular and hover text; visuals are set
    // before base font size, the same order as when painting
    const max_size = (text: visuals.Text): Size => {
      labels.visuals = text.values()
      labels.base_font_size = this.plot_view.base_font_size
      const {padding} = style
      if (!has_padding(padding)) {
        return labels.max_size()
      }
      let width = 0
      let height = 0
      for (const label of labels.items) {
        const size = padded_size(label, padding)
        width = max(width, size.width)
        height = max(height, size.height)
      }
      return {width, height}
    }
    const extent = max(...texts.map((text) => {
      const size = max_size(text)
      return this.dimension == 0 ? size.height : size.width
    }))
    const padding = 3
    return extent > 0 ? standoff + extent + padding : 0
  }

  // hover --------------------------------------------------------------------

  get guide_dimension(): 0 | 1 {
    return this.dimension
  }

  protected _geometry: HitGeometry = empty_geometry()

  protected _hover: HoverState = {rule: false, background: false, axis_label: false}

  /**
   * Components of this axis that are hovered over, apart from ticks and their
   * labels (see ``hovered_ticks``).
   */
  get hovered(): Readonly<HoverState> {
    return this._hover
  }

  get has_hover(): boolean {
    const {visuals} = this
    const {hover_visuals: major_label} = this.major_label_style
    const {hover_visuals: axis_label} = this.axis_label_style
    const any = (v?: LabelVisuals) => v != null && (
      v.text.doit || v.background_fill.doit || v.background_hatch.doit || v.border_line.doit
    )
    return visuals.hover_axis_line.doit ||
      visuals.hover_major_tick_line.doit ||
      visuals.hover_minor_tick_line.doit ||
      visuals.hover_background_fill.doit ||
      visuals.hover_background_hatch.doit ||
      any(major_label) || any(axis_label)
  }

  protected _hit_ticks(sx: number, sy: number, ticks: TickGeometry, visuals: visuals.Line, hover_visuals: visuals.Line): number[] {
    if (!visuals.doit && !hover_visuals.doit) {
      return []
    }
    const threshold = line_threshold(visuals.line_width.get_value())
    const pt = {x: sx, y: sy}
    const hit = []
    for (let i = 0, n = ticks.positions.length; i < n; i++) {
      const [sx0, sy0, sx1, sy1] = ticks.coords[i]
      if (dist_to_segment(pt, {x: sx0, y: sy0}, {x: sx1, y: sy1}) <= threshold) {
        hit.push(ticks.positions[i])
      }
    }
    return hit
  }

  protected _hit_test(sx: number, sy: number): HoverState & {major: number[], minor: number[]} {
    const {visuals, _geometry: geometry} = this

    const rule = (() => {
      const {axis_line, hover_axis_line} = visuals
      if (!axis_line.doit && !hover_axis_line.doit) {
        return false
      }
      const {sx0, sy0, sx1, sy1} = this.rule_scoords
      const threshold = line_threshold(axis_line.line_width.get_value())
      return dist_to_segment({x: sx, y: sy}, {x: sx0, y: sy0}, {x: sx1, y: sy1}) <= threshold
    })()

    const {major_tick_line, minor_tick_line, hover_major_tick_line, hover_minor_tick_line} = visuals
    const major_ticks = this._hit_ticks(sx, sy, geometry.major_ticks, major_tick_line, hover_major_tick_line)
    const minor_ticks = this._hit_ticks(sx, sy, geometry.minor_ticks, minor_tick_line, hover_minor_tick_line)
    const major_labels = geometry.major_labels
      .filter(({box}) => box_contains(box, sx, sy))
      .map(({position}) => position)

    const axis_label = geometry.axis_label != null && box_contains(geometry.axis_label, sx, sy)
    const {hover_background_fill, hover_background_hatch} = visuals
    const has_background = hover_background_fill.doit || hover_background_hatch.doit
    const background = has_background && this.bbox.contains(sx, sy)

    const major = [...new Set([...major_ticks, ...major_labels])]
    return {rule, background, axis_label, major, minor: minor_ticks}
  }

  protected _set_hover(hover: HoverState): void {
    const {rule, background, axis_label} = this._hover
    if (rule != hover.rule || background != hover.background || axis_label != hover.axis_label) {
      this._hover = hover
      this.request_paint()
    }
  }

  protected _update_hover(sx: number, sy: number): void {
    const {rule, background, axis_label, major, minor} = this._hit_test(sx, sy)
    this._set_hover({rule, background, axis_label})
    this._set_hovered_ticks({major, minor})
  }

  protected _clear_hover(): void {
    this._set_hover({rule: false, background: false, axis_label: false})
    this._set_hovered_ticks({major: [], minor: []})
  }

  // {{{ TODO: state
  get normals(): [Normal, Normal] {
    return this.panel.normals
  }

  get dimension(): Dimension {
    return this.panel.dimension
  }

  compute_labels(ticks: number[]): GraphicsBoxes {
    this._formatter_text_views_used.clear()
    const labels = this.model.formatter.format_graphics(ticks, this)
    const persistent = new Set(this.model.formatter.get_text_models(this))

    for (const [text, view] of this._formatter_text_views) {
      if (!persistent.has(text) && !this._formatter_text_views_used.has(view)) {
        view.remove()
        this._formatter_text_views.delete(text)
      }
    }
    apply_label_overrides(ticks, labels, this._major_label_views)

    return new GraphicsBoxes(labels)
  }

  scoords(coords: Coords): Coords {
    /**
     * Compute screen coordinates with respect to the bbox.
     */
    const [x, y] = coords
    const [sxs, sys] = this.coordinates.map_to_screen(x, y)
    if (this.model.fixed_location != null) {
      return [[...sxs], [...sys]]
    } else {
      const {bbox} = this
      const {face} = this.panel
      if (this.panel.is_vertical) {
        const sx = face == "front" ? bbox.right : bbox.left
        return [repeat(sx, sxs.length), [...sys]]
      } else {
        const sy = face == "front" ? bbox.bottom : bbox.top
        return [[...sxs], repeat(sy, sys.length)]
      }
    }
  }

  get ranges(): [typeof this["RangeType"], typeof this["RangeType"]] {
    const i = this.dimension
    const j = 1 - i
    const {ranges} = this.coordinates
    return [ranges[i], ranges[j]]
  }

  get computed_bounds(): [number, number] {
    const [range] = this.ranges

    const user_bounds = this.model.bounds
    const range_bounds = [range.min, range.max]

    if (user_bounds == "auto") {
      return [range.min, range.max]
    } else {
      let start: number
      let end: number

      const [user_start, user_end] = user_bounds
      const [range_start, range_end] = range_bounds

      if (abs(user_start - user_end) > abs(range_start - range_end)) {
        start = max(min(user_start, user_end), range_start)
        end = min(max(user_start, user_end), range_end)
      } else {
        start = min(user_start, user_end)
        end = max(user_start, user_end)
      }

      return [start, end]
    }
  }

  get rule_coords(): Coords {
    const i = this.dimension
    const j = 1 - i
    const [range] = this.ranges
    const [start, end] = this.computed_bounds

    const xs: number[] = new Array(2)
    const ys: number[] = new Array(2)
    const coords: Coords = [xs, ys]

    coords[i][0] = max(start, range.min)
    coords[i][1] = min(end, range.max)
    if (coords[i][0] > coords[i][1]) {
      coords[i][0] = coords[i][1] = NaN
    }

    coords[j][0] = this.loc
    coords[j][1] = this.loc

    return coords
  }

  get rule_scoords(): {sx0: number, sy0: number, sx1: number, sy1: number} {
    const [[sx0, sx1], [sy0, sy1]] = this.scoords(this.rule_coords)
    return {
      sx0: round(sx0),
      sy0: round(sy0),
      sx1: round(sx1),
      sy1: round(sy1),
    }
  }

  get tick_coords(): TickCoords {
    const i = this.dimension
    const j = 1 - i
    const [range] = this.ranges
    const [start, end] = this.computed_bounds

    const ticks = this.model.ticker.get_ticks(start, end, range, this.loc)
    const majors = ticks.major
    const minors = ticks.minor

    const xs: number[] = []
    const ys: number[] = []
    const coords: Coords = [xs, ys]

    const minor_xs: number[] = []
    const minor_ys: number[] = []
    const minor_coords: Coords = [minor_xs, minor_ys]

    const [range_min, range_max] = [range.min, range.max]

    for (let ii = 0, n = majors.length; ii < n; ii++) {
      const major = majors[ii]
      if (major < range_min || major > range_max) {
        continue
      }
      coords[i].push(major)
      coords[j].push(this.loc)
    }

    for (let ii = 0, n = minors.length; ii < n; ii++) {
      const minor = minors[ii]
      if (minor < range_min || minor > range_max) {
        continue
      }
      minor_coords[i].push(minor)
      minor_coords[j].push(this.loc)
    }

    return {
      major: coords,
      minor: minor_coords,
    }
  }

  private _warned_bad_loc = false
  get loc(): number {
    const {fixed_location} = this.model
    if (fixed_location != null) {
      if (isNumber(fixed_location)) {
        return fixed_location
      }

      const [, cross_range] = this.ranges
      if (cross_range instanceof FactorRange) {
        return cross_range.synthetic(fixed_location)
      }

      if (!this._warned_bad_loc) {
        this._warned_bad_loc = true
        logger.warn("cannot determine location of axis based on its fixed_location")
      }
      return NaN
    }

    const [, cross_range] = this.ranges

    switch (this.panel.side) {
      case "left":
      case "below":
        return cross_range.start
      case "right":
      case "above":
        return cross_range.end
    }
  }

  get face(): Face {
    return this.panel.face
  }

  // }}}

  override has_finished(): boolean {
    if (!super.has_finished()) {
      return false
    }

    if (this._formatter_text_views_pending.size != 0) {
      return false
    }

    if (this._axis_label_view != null) {
      if (!this._axis_label_view.has_finished()) {
        return false
      }
    }

    for (const label_view of this._major_label_views.values()) {
      if (!label_view.has_finished()) {
        return false
      }
    }

    for (const text_view of this._formatter_text_views_used) {
      if (!text_view.has_finished()) {
        return false
      }
    }

    return true
  }
}

export namespace Axis {
  export type Attrs = p.AttrsOf<Props>

  export type Props = GuideRenderer.Props & {
    dimension: p.Property<0 | 1 | "auto">
    face:  p.Property<Face | "auto">
    bounds: p.Property<[number, number] | "auto">
    ticker: p.Property<Ticker>
    formatter: p.Property<TickFormatter>
    axis_label: p.Property<string | BaseText | null>
    axis_label_standoff: p.Property<number>
    axis_label_standoff_mode: p.Property<AxisLabelStandoffMode>
    axis_label_orientation: p.Property<LabelOrientation | number>
    axis_label_align: p.Property<Align>
    axis_label_correction_policy: p.Property<CorrectionPolicy | "auto">
    major_label_standoff: p.Property<number>
    major_label_orientation: p.Property<LabelOrientation | number>
    major_label_overrides: p.Property<LabelOverrides>
    major_label_policy: p.Property<LabelingPolicy>
    major_tick_in: p.Property<number>
    major_tick_out: p.Property<number>
    minor_tick_in: p.Property<number>
    minor_tick_out: p.Property<number>
    fixed_location: p.Property<number | Factor | null>
    major_label_padding: p.Property<Padding>
    major_label_border_radius: p.Property<BorderRadius>
    axis_label_padding: p.Property<Padding>
    axis_label_border_radius: p.Property<BorderRadius>
  } & Mixins

  export type Mixins =
    mixins.AxisLine                       &
    mixins.MajorTickLine                  &
    mixins.MinorTickLine                  &
    mixins.MajorLabelText                 &
    mixins.MajorLabelBackgroundFill       &
    mixins.MajorLabelBackgroundHatch      &
    mixins.MajorLabelBorderLine           &
    mixins.AxisLabelText                  &
    mixins.AxisLabelBackgroundFill        &
    mixins.AxisLabelBackgroundHatch       &
    mixins.AxisLabelBorderLine            &
    mixins.BackgroundFill                 &
    mixins.BackgroundHatch                &
    mixins.HoverAxisLine                  &
    mixins.HoverMajorTickLine             &
    mixins.HoverMinorTickLine             &
    mixins.HoverMajorLabelText            &
    mixins.HoverMajorLabelBackgroundFill  &
    mixins.HoverMajorLabelBackgroundHatch &
    mixins.HoverMajorLabelBorderLine      &
    mixins.HoverAxisLabelText             &
    mixins.HoverAxisLabelBackgroundFill   &
    mixins.HoverAxisLabelBackgroundHatch  &
    mixins.HoverAxisLabelBorderLine       &
    mixins.HoverBackgroundFill            &
    mixins.HoverBackgroundHatch

  export type Visuals = GuideRenderer.Visuals & {
    axis_line: visuals.Line
    major_tick_line: visuals.Line
    minor_tick_line: visuals.Line
    major_label_text: visuals.Text
    major_label_background_fill: visuals.Fill
    major_label_background_hatch: visuals.Hatch
    major_label_border_line: visuals.Line
    axis_label_text: visuals.Text
    axis_label_background_fill: visuals.Fill
    axis_label_background_hatch: visuals.Hatch
    axis_label_border_line: visuals.Line
    background_fill: visuals.Fill
    background_hatch: visuals.Hatch
    hover_axis_line: visuals.Line
    hover_major_tick_line: visuals.Line
    hover_minor_tick_line: visuals.Line
    hover_major_label_text: visuals.Text
    hover_major_label_background_fill: visuals.Fill
    hover_major_label_background_hatch: visuals.Hatch
    hover_major_label_border_line: visuals.Line
    hover_axis_label_text: visuals.Text
    hover_axis_label_background_fill: visuals.Fill
    hover_axis_label_background_hatch: visuals.Hatch
    hover_axis_label_border_line: visuals.Line
    hover_background_fill: visuals.Fill
    hover_background_hatch: visuals.Hatch
  }
}

export interface Axis extends Axis.Attrs {}

export abstract class Axis extends GuideRenderer {
  declare properties: Axis.Props
  declare __view_type__: AxisView

  static {
    this.mixins<Axis.Mixins>([
      ["axis_",                         mixins.Line],
      ["major_tick_",                   mixins.Line],
      ["minor_tick_",                   mixins.Line],
      ["major_label_",                  mixins.Text],
      ["major_label_background_",       mixins.Fill],
      ["major_label_background_",       mixins.Hatch],
      ["major_label_border_",           mixins.Line],
      ["axis_label_",                   mixins.Text],
      ["axis_label_background_",        mixins.Fill],
      ["axis_label_background_",        mixins.Hatch],
      ["axis_label_border_",            mixins.Line],
      ["background_",                   mixins.Fill],
      ["background_",                   mixins.Hatch],
      ["hover_axis_",                   mixins.Line],
      ["hover_major_tick_",             mixins.Line],
      ["hover_minor_tick_",             mixins.Line],
      ["hover_major_label_",            mixins.Text],
      ["hover_major_label_background_", mixins.Fill],
      ["hover_major_label_background_", mixins.Hatch],
      ["hover_major_label_border_",     mixins.Line],
      ["hover_axis_label_",             mixins.Text],
      ["hover_axis_label_background_",  mixins.Fill],
      ["hover_axis_label_background_",  mixins.Hatch],
      ["hover_axis_label_border_",      mixins.Line],
      ["hover_background_",             mixins.Fill],
      ["hover_background_",             mixins.Hatch],
    ])

    this.define<Axis.Props>(({Any, Auto, Enum, Int, Nullable, Num, Or, Ref, Str, Tuple}) => ({
      dimension:                [ Or(Enum(0, 1), Auto), "auto" ],
      face:                     [ Or(Face, Auto), "auto" ],
      bounds:                   [ Or(Tuple(Float, Float), Auto), "auto" ],
      ticker:                   [ Ref(Ticker) ],
      formatter:                [ Ref(TickFormatter) ],
      axis_label:               [ Nullable(Or(Str, Ref(BaseText))), null, {localized: true} ],
      axis_label_standoff:      [ Int, 5 ],
      axis_label_standoff_mode: [ AxisLabelStandoffMode, "tick_labels"],
      axis_label_orientation:   [ Or(LabelOrientation, Num), "parallel" ],
      axis_label_align:         [ Align, "center" ],
      axis_label_correction_policy: [ Or(CorrectionPolicy, Auto), "auto"],
      major_label_standoff:     [ Int, 5 ],
      major_label_orientation:  [ Or(LabelOrientation, Num), "horizontal" ],
      major_label_overrides:    [ LabelOverrides, new Map(), {localized: true} ],
      major_label_policy:       [ Ref(LabelingPolicy), () => AllLabels.create() ],
      major_tick_in:            [ Float, 2 ],
      major_tick_out:           [ Float, 6 ],
      minor_tick_in:            [ Float, 0 ],
      minor_tick_out:           [ Float, 4 ],
      fixed_location:           [ Nullable(Or(Float, Any)), null ],
      major_label_padding:      [ Padding, 0 ],
      major_label_border_radius: [ BorderRadius, 0 ],
      axis_label_padding:       [ Padding, 0 ],
      axis_label_border_radius: [ BorderRadius, 0 ],
    }))

    this.override<Axis.Props>({
      axis_line_color: "black",

      major_tick_line_color: "black",
      minor_tick_line_color: "black",

      major_label_text_font_size: "11px",
      major_label_text_align: "center",        // XXX: remove
      major_label_text_baseline: "alphabetic", // XXX: remove

      axis_label_text_font_size: "13px",
      axis_label_text_font_style: "italic",

      background_fill_color: null,

      major_label_background_fill_color: null,
      major_label_border_line_color: null,

      axis_label_background_fill_color: null,
      axis_label_border_line_color: null,

      hover_axis_line_color: null,

      hover_major_tick_line_color: null,
      hover_minor_tick_line_color: null,

      hover_major_label_text_color: null,
      hover_major_label_text_font_size: "11px",
      hover_major_label_text_align: "center",
      hover_major_label_text_baseline: "alphabetic",
      hover_major_label_background_fill_color: null,
      hover_major_label_border_line_color: null,

      hover_axis_label_text_color: null,
      hover_axis_label_text_font_size: "13px",
      hover_axis_label_text_font_style: "italic",
      hover_axis_label_background_fill_color: null,
      hover_axis_label_border_line_color: null,

      hover_background_fill_color: null,
    })
  }
}
