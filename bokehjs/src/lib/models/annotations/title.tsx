import {Annotation, AnnotationView} from "./annotation"
import type {Side} from "core/enums"
import {VerticalAlign, TextAlign} from "core/enums"
import type {Size, Layoutable} from "core/layout"
import type * as p from "core/properties"
import type {LRTB, Corners} from "core/util/bbox"
import type * as visuals from "core/visuals"
import * as resolve from "../common/resolve"
import * as mixins from "core/property_mixins"
import {Padding, BorderRadius} from "../common/kinds"
import type {TextBlockStyle, TextFlow} from "../common/text_block"
import {TextBlock, apply_text_block, paint_text_block} from "../common/text_block"
import type {Context2d} from "core/util/canvas"
import type {StyleSheetLike} from "core/dom"
import {bounding_box} from "core/dom"
import {UIComponent} from "core/vdom"
import type {VNode} from "core/vdom"
import * as text_block_css from "styles/text_block.css"
import title_css from "styles/title.css"
import {SideLayout} from "core/layout/side_panel"
import {isString} from "core/util/types"
import {parse_delimited_string} from "models/text/utils"
import type {ChildView} from "core/view"
import type {BaseTextView} from "models/text/base_text"
import {BaseText} from "models/text/base_text"
import {MathTextView} from "models/text/math_text"
import {build_view} from "core/build_views"
import type {RendererView} from "../renderers/renderer"
import {signal, untracked} from "@preact/signals"

const {max} = Math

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

  /**
   * Where this title is located in relation to the titled component. By default
   * it's the side of the panel. `ColorBar` sets it, because there the panel only
   * defines the direction of text.
   */
  location: Side | null = null

  protected _text_view: BaseTextView

  protected readonly _flow = signal<TextFlow>("horizontal")
  protected readonly _side = signal<Side>("above")

  /**
   * Bumped when the rendered contents of the text box need to be recomputed,
   * but no property of this model changed (e.g. when MathJax becomes ready).
   */
  protected readonly _contents_version = signal(0)

  protected _text_el: HTMLElement | null = null

  /**
   * The size of the text box, which was used to compute the last layout.
   */
  protected _text_size: Size | null = null

  protected readonly _resize_observer = new ResizeObserver(() => {
    if (this._text_size_changed()) {
      this.request_layout()
    }
  })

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

    this.effect(() => {
      this._track_properties()
      void this._side.value
      untracked(() => this._apply_visuals())
    })

    let initial = true
    this.effect(() => {
      this._track_properties()
      if (!initial) {
        untracked(() => this.request_layout())
      }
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
    return [...super.stylesheets(), text_block_css.default, title_css]
  }

  protected readonly _text_ref = (el: HTMLElement | null): void => {
    if (this._text_el != null) {
      this._resize_observer.unobserve(this._text_el)
    }
    this._text_el = el
    if (el != null) {
      this._resize_observer.observe(el)
    }
  }

  protected readonly _contents = (): Node => {
    this._track_properties()
    void this._contents_version.value
    const vertical = this._flow.value != "horizontal"

    return untracked(() => {
      const {_text_view} = this
      _text_view.graphics().visuals = this.visuals.text.values()
      return _text_view.html({vertical})
    })
  }

  override component(): VNode {
    return (
      <UIComponent parent={this.resolved_props}>
        <TextBlock flow={this._flow} contents={this._contents} text_ref={this._text_ref}/>
      </UIComponent>
    )
  }

  override update_layout(): void {
    const panel = this.panel!
    this._side.value = this.location ?? panel.side
    this._flow.value = (() => {
      switch (panel.face_adjusted_side) {
        case "above":
        case "below": return "horizontal"
        case "left":  return "upward"
        case "right": return "downward"
      }
    })()
    this.layout = new SideLayout(panel, () => this.get_size())
  }

  /**
   * The size of the text box, as computed by CSS.
   */
  protected _measure_text(): Size {
    const {_text_el} = this
    if (_text_el == null || !this.displayed) {
      return {width: 0, height: 0}
    } else {
      return {width: _text_el.offsetWidth, height: _text_el.offsetHeight}
    }
  }

  protected _text_size_changed(): boolean {
    const {_text_size} = this
    if (_text_size == null) {
      return false
    }
    const {width, height} = this._measure_text()
    return width != _text_size.width || height != _text_size.height
  }

  // TODO Remove this when plots use CSS layout.
  protected override _get_size(): Size {
    const {width, height} = this._text_size = this._measure_text()
    if (width == 0 && height == 0) {
      return {width, height}
    }
    const {standoff} = this.model
    switch (this._side.value) {
      case "above":
      case "below": return {width, height: max(height + standoff, 0)}
      case "left":
      case "right": return {width: max(width + standoff, 0), height}
    }
  }

  get padding(): LRTB<number> {
    return resolve.padding(this.model.padding)
  }

  get border_radius(): Corners<number> {
    return resolve.border_radius(this.model.border_radius)
  }

  protected get _block_style(): TextBlockStyle {
    const {visuals, padding, border_radius} = this
    return {visuals, padding, border_radius}
  }

  protected _apply_visuals(): void {
    const {align, vertical_align, offset, standoff} = this.model

    // Separate from the titled component, i.e. on the opposite side.
    const margin = (() => {
      switch (this._side.value) {
        case "above": return "margin-bottom"
        case "below": return "margin-top"
        case "left":  return "margin-right"
        case "right": return "margin-left"
      }
    })()

    this.self_style.replace(`
    .${text_block_css.text_block} {
      ${margin}: ${standoff}px;
    }
    `)
    apply_text_block(this.self_style, {...this._block_style, align, vertical_align, offset})
  }

  override update_position(): void {
    const {bbox} = this
    if (bbox == null || !bbox.is_valid || !this.displayed) {
      // Keep the text measurable, so don't use `display: none`.
      this.position.replace(`
      ${this.host_selector} {
        visibility: hidden;
        width: 0;
        height: 0;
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
  }

  protected _paint(ctx: Context2d): void {
    if (!this.plot_view.is_forcing_paint) {
      this._text_view.graphics().visuals = this.visuals.text.values()
      void this._text_view.fetch_assets?.()
      return
    }

    const {_text_el} = this
    if (_text_el == null) {
      return
    }

    const bbox = bounding_box(_text_el).relative_to(bounding_box(this.canvas.el))
    const geometry = {el: _text_el, bbox, flow: this._flow.value}
    paint_text_block(ctx, this._text_view, geometry, this._block_style)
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

    this.define<Title.Props>(({Num, Or, Ref, Str}) => ({
      text:           [ Or(Str, Ref(BaseText)), "" ],
      padding:        [ Padding, 0 ],
      border_radius:  [ BorderRadius, 0 ],
      vertical_align: [ VerticalAlign, "bottom" ],
      align:          [ TextAlign, "left" ],
      offset:         [ Num, 0 ],
      standoff:       [ Num, 10 ],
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
