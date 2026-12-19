import {Annotation, AnnotationView} from "./annotation"
import {VerticalAlign, TextAlign} from "core/enums"
import type {Size, Layoutable} from "core/layout"
import type * as p from "core/properties"
import type {LRTB, Corners, BBox} from "core/util/bbox"
import type * as visuals from "core/visuals"
import * as resolve from "../common/resolve"
import * as mixins from "core/property_mixins"
import {Padding, BorderRadius} from "../common/kinds"
import type {Context2d} from "core/util/canvas"
import type {StyleSheetLike} from "core/dom"
import {InlineStyleSheet, bounding_box, extents} from "core/dom"
import {UIComponent} from "core/vdom"
import type {VNode} from "core/vdom"
import * as title_css from "styles/title.css"
import {SideLayout} from "core/layout/side_panel"
import {isString} from "core/util/types"
import {parse_delimited_string} from "models/text/utils"
import type {ChildView} from "core/view"
import type {BaseTextView} from "models/text/base_text"
import {BaseText} from "models/text/base_text"
import {MathTextView} from "models/text/math_text"
import {build_view} from "core/build_views"
import {round_rect} from "../common/painting"
import * as styles from "core/styles"
import type {RendererView} from "../renderers/renderer"
import {signal, untracked} from "@preact/signals"

type FlexAlign = "flex-start" | "center" | "flex-end"

const {PI} = Math

export class TitleView extends AnnotationView {
  declare model: Title
  declare visuals: Title.Visuals
  declare layout: Layoutable

  override get is_dual_renderer(): boolean {
    return true
  }

  /**
   * A renderer that hosts this title's element in its own element, instead of
   * a canvas panel. This is a stopgap for `ColorBar`, which lays out and paints
   * its title by itself.
   */
  host_view: RendererView | null = null

  protected _text_view: BaseTextView

  /**
   * Bumped when the rendered contents of the label need to be recomputed,
   * but no property of this model changed (e.g. when MathJax becomes ready).
   */
  protected readonly _contents_version = signal(0)

  protected _label_el: HTMLElement | null = null

  /**
   * The size of the label, which was used to compute the last layout.
   */
  protected _label_size: Size | null = null

  protected readonly _resize_observer = new ResizeObserver(() => {
    if (this._label_size_changed()) {
      this.request_layout()
    }
  })

  protected readonly _frame_style = new InlineStyleSheet("", "frame")

  override _children_views(): ChildView[] {
    return [...super._children_views(), this._text_view]
  }

  override async lazy_initialize(): Promise<void> {
    await super.lazy_initialize()
    await this._init_text()
  }

  override has_finished(): boolean {
    return super.has_finished() && this._text_view.has_finished()
  }

  /**
   * A title without any visible text (empty, or with neither fill nor outline)
   * is treated as not displayed, so that it doesn't take up space in the layout
   * and its background and border aren't painted.
   */
  override get displayed(): boolean {
    return super.displayed && !this._text_view.is_empty && this.visuals.text.doit
  }

  override remove(): void {
    this._resize_observer.disconnect()
    this._text_view.remove()
    super.remove()
  }

  protected async _init_text(): Promise<void> {
    const {text} = this.model
    const text_model = isString(text) ? parse_delimited_string(text) : text
    this._text_view = await build_view(text_model, {parent: this})

    const {_text_view} = this
    if (_text_view instanceof MathTextView) {
      const {provider} = _text_view
      if (provider.status == "not_started" || provider.status == "loading") {
        this.connect(provider.ready, () => this._contents_version.value++)
      }
    }
  }

  override connect_signals(): void {
    super.connect_signals()

    const {text} = this.model.properties
    this.on_transitive_change(text, async () => {
      this._text_view.remove()
      await this._init_text()
      this._contents_version.value++
    })

    let initial = true
    this.effect(() => {
      this._track_properties()
      untracked(() => {
        this._apply_visuals()
        if (!initial) {
          this.request_layout()
        }
      })
      initial = false
    })
  }

  /**
   * Subscribe to all properties of this model within the current effect.
   */
  protected _track_properties(): void {
    for (const prop of this.model) {
      void prop.signal.value
    }
  }

  override stylesheets(): StyleSheetLike[] {
    return [...super.stylesheets(), title_css.default]
  }

  override computed_stylesheets(): InlineStyleSheet[] {
    return [...super.computed_stylesheets(), this._frame_style]
  }

  protected readonly _label_ref = (el: HTMLDivElement | null): void => {
    if (this._label_el != null) {
      this._resize_observer.unobserve(this._label_el)
    }
    this._label_el = el
    if (el != null) {
      this._resize_observer.observe(el)
    }
  }

  protected _contents(): Node {
    this._track_properties()
    void this._contents_version.value

    return untracked(() => {
      const {_text_view} = this
      _text_view.graphics().visuals = this.visuals.text.values()
      return _text_view.html()
    })
  }

  override component(): VNode {
    const contents = this._contents()
    const set_contents = (el: HTMLDivElement | null) => {
      el?.replaceChildren(contents)
    }
    return (
      <UIComponent parent={this.resolved_props}>
        <div class={title_css.frame}>
          <div class={title_css.label} ref={(el) => { this._label_ref(el); set_contents(el) }}></div>
        </div>
      </UIComponent>
    )
  }

  override update_layout(): void {
    this.layout = new SideLayout(this.panel!, () => this.get_size())
  }

  /**
   * The unrotated size of the label, i.e. along and across the text.
   */
  protected _measure_label(): Size {
    const {_label_el} = this
    if (_label_el == null || this._text_view.is_empty) {
      return {width: 0, height: 0}
    } else {
      // offset{Width,Height} aren't affected by transforms
      return {width: _label_el.offsetWidth, height: _label_el.offsetHeight}
    }
  }

  protected _label_size_changed(): boolean {
    const {_label_size} = this
    if (_label_size == null) {
      return false
    }
    const {width, height} = this._measure_label()
    return width != _label_size.width || height != _label_size.height
  }

  protected override _get_size(): Size {
    const label = this._label_size = this._measure_label()
    if (label.width == 0 && label.height == 0) {
      return {width: 0, height: 0}
    }
    const {along, across} = this.margin
    const width = label.width + 2*along
    const height = label.height + 2*across
    return this.panel!.is_horizontal ? {width, height} : {width: height, height: width}
  }

  /**
   * Margins in text coordinates, i.e. along and across the text.
   */
  get margin(): {along: number, across: number} {
    return {along: this.model.offset, across: this.model.standoff/2}
  }

  get padding(): LRTB<number> {
    return resolve.padding(this.model.padding)
  }

  get border_radius(): Corners<number> {
    return resolve.border_radius(this.model.border_radius)
  }

  get justify_content(): FlexAlign {
    switch (this.model.align) {
      case "left":   return "flex-start"
      case "center": return "center"
      case "right":  return "flex-end"
    }
  }

  get align_items(): FlexAlign {
    switch (this.model.vertical_align) {
      case "top":    return "flex-start"
      case "middle": return "center"
      case "bottom": return "flex-end"
    }
  }

  /**
   * Rotation of the text (in radians, clockwise), based on its side.
   */
  get rotation(): number {
    switch (this.panel?.face_adjusted_side) {
      case "left":  return -PI/2
      case "right": return PI/2
      default:      return 0
    }
  }

  protected _apply_visuals(): void {
    const label = `.${title_css.label}`
    this.self_style.clear()
    styles.apply_text(this.self_style, label, this.visuals.text)
    styles.apply_padding(this.self_style, label, this.padding)
    styles.apply_border_radius(this.self_style, label, this.border_radius)
    styles.apply_box_styles(this.self_style, label, this.visuals)
  }

  override update_position(): void {
    const {bbox} = this
    if (bbox == null || !bbox.is_valid || !this.displayed) {
      // Keep the label measurable, so don't use `display: none`.
      this.position.replace(`
      ${this.host_selector} {
        visibility: hidden;
      }
      `)
      return
    }

    const {host_view} = this
    if (host_view != null) {
      const origin = host_view.bbox ?? {x: 0, y: 0}
      this.position.replace(`
      ${this.host_selector} {
        position: absolute;
        left:     ${bbox.left - origin.x}px;
        top:      ${bbox.top - origin.y}px;
        width:    ${bbox.width}px;
        height:   ${bbox.height}px;
      }
      `)
    } else {
      super.update_position()
    }

    const horizontal = this.panel?.is_horizontal ?? true
    const along = horizontal ? bbox.width : bbox.height
    const across = horizontal ? bbox.height : bbox.width
    const {margin} = this
    this._frame_style.replace(`
    .${title_css.frame} {
      width: ${along}px;
      height: ${across}px;
      padding: ${margin.across}px ${margin.along}px;
      rotate: ${this.rotation}rad;
      justify-content: ${this.justify_content};
      align-items: ${this.align_items};
    }
    `)
  }

  protected _paint(ctx: Context2d): void {
    if (!this.plot_view.is_forcing_paint) {
      this._text_view.graphics().visuals = this.visuals.text.values()
      void this._text_view.fetch_assets?.()
      return
    }

    const {_label_el} = this
    if (_label_el == null || this._text_view.is_empty) {
      return
    }

    const canvas_bbox = bounding_box(this.canvas.el)
    const label_bbox = bounding_box(_label_el).relative_to(canvas_bbox)
    this._paint_box(ctx, label_bbox)
    this._paint_text(ctx, _label_el, label_bbox)
  }

  protected _paint_box(ctx: Context2d, bbox: BBox): void {
    const {background_fill, background_hatch, border_line} = this.visuals
    if (!(background_fill.doit || background_hatch.doit || border_line.doit)) {
      return
    }

    // The label's bbox is axis aligned, so swap corners of vertical labels.
    const {top_left, top_right, bottom_right, bottom_left} = this.border_radius
    const border_radius = (() => {
      switch (this.panel?.face_adjusted_side) {
        case "left":  return {top_left: top_right, top_right: bottom_right, bottom_right: bottom_left, bottom_left: top_left}
        case "right": return {top_left: bottom_left, top_right: top_left, bottom_right: top_right, bottom_left: bottom_right}
        default:      return this.border_radius
      }
    })()

    ctx.beginPath()
    round_rect(ctx, bbox, border_radius)

    background_fill.apply(ctx)
    background_hatch.apply(ctx)
    border_line.apply(ctx)
  }

  protected _paint_text(ctx: Context2d, label_el: HTMLElement, bbox: BBox): void {
    if (!this.visuals.text.doit) {
      return
    }

    // Offset of the text from the top-left corner of the unrotated label.
    const {padding, border} = extents(label_el)
    const dx = padding.left + border.left
    const dy = padding.top + border.top

    const {rotation} = this
    const {sx, sy} = (() => {
      switch (this.panel?.face_adjusted_side) {
        case "left":  return {sx: bbox.left + dy, sy: bbox.bottom - dx}
        case "right": return {sx: bbox.right - dy, sy: bbox.top + dx}
        default:      return {sx: bbox.left + dx, sy: bbox.top + dy}
      }
    })()

    const text_box = this._text_view.graphics()
    text_box.position = {sx, sy, x_anchor: "left", y_anchor: "top"}
    text_box.visuals = this.visuals.text.values()
    text_box.angle = rotation
    text_box.paint(ctx)
  }
}

export namespace Title {
  export type Attrs = p.AttrsOf<Props>

  export type Props = Annotation.Props & {
    text: p.Property<string | BaseText>
    padding: p.Property<Padding>
    border_radius: p.Property<BorderRadius>
    vertical_align: p.Property<VerticalAlign>
    align: p.Property<TextAlign>
    offset: p.Property<number>
    standoff: p.Property<number>
  } & Mixins

  export type Mixins =
    mixins.Text &
    mixins.BorderLine &
    mixins.BackgroundFill &
    mixins.BackgroundHatch

  export type Visuals = Annotation.Visuals & {
    text: visuals.Text
    border_line: visuals.Line
    background_fill: visuals.Fill
    background_hatch: visuals.Hatch
  }
}

export interface Title extends Title.Attrs {}

export class Title extends Annotation {
  declare properties: Title.Props
  declare __view_type__: TitleView

  static {
    this.prototype.default_view = TitleView

    this.mixins<Title.Mixins>([
      mixins.Text,
      ["border_",     mixins.Line],
      ["background_", mixins.Fill],
      ["background_", mixins.Hatch],
    ])

    this.define<Title.Props>(({Number, Or, Ref, Str}) => ({
      text:           [ Or(Str, Ref(BaseText)), "" ],
      padding:        [ Padding, 0 ],
      border_radius:  [ BorderRadius, 0 ],
      vertical_align: [ VerticalAlign, "bottom" ],
      align:          [ TextAlign, "left" ],
      offset:         [ Number, 0 ],
      standoff:       [ Number, 10 ],
    }))

    this.override<Title.Props>({
      border_line_color: null,
      background_fill_color: null,
      text_font_size: "13px",
      text_font_style: "bold",
      text_line_height: 1.0,
    })
  }
}
