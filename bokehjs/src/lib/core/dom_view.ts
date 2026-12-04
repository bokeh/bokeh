import {View} from "./view"
import type {SerializableState} from "./view"
import type {StyleSheet, StyleSheetLike} from "./stylesheets"
import {InlineStyleSheet} from "./stylesheets"
import {create_element, empty} from "./dom"
import {isString} from "./util/types"
import {assert} from "./util/assert"
import {clear} from "./util/array"
import type {BBox} from "./util/bbox"
import {create_root_fragment} from "./vdom"
import vars_css from "styles/vars.css"
import core_css from "styles/core.css"

import type {VNode, ContainerNode} from "preact"
import {render, h} from "preact"
import type {ReadonlySignal} from "@preact/signals"
import {effect, computed} from "@preact/signals"

export const bokeh_element = Symbol("bokeh_element")

export type RenderingTarget = HTMLElement | ShadowRoot

export interface DOMView extends View {
  constructor: Function & {tag_name: keyof HTMLElementTagNameMap}
}

export abstract class DOMView extends View {

  static tag_name: keyof HTMLElementTagNameMap = "div"

  el: HTMLElement
  shadow_el?: ShadowRoot

  get self_target(): RenderingTarget {
    return this.shadow_el ?? this.el
  }

  get bbox(): BBox | undefined {
    return undefined
  }

  override serializable_state(): SerializableState {
    const state = super.serializable_state()
    const {bbox} = this
    return bbox != null ? {...state, bbox: bbox.round()} : state
  }

  override initialize(): void {
    super.initialize()
    this.el = this._create_element()
  }

  override remove(): void {
    this.el.remove()
    super.remove()
  }

  /**
   * Whether this view is disabled by itself, regardless of its ancestors,
   * e.g. by its model's `disabled` property. Subclasses define what it means
   * for them. It's evaluated within `is_disabled`, so it should be based on
   * signals (e.g. `this.values`) to keep `is_disabled` up to date.
   */
  protected get is_self_disabled(): boolean {
    return false
  }

  /**
   * Whether the nearest DOM view ancestor (e.g. a `GroupBox`) is disabled.
   * Like `is_self_disabled`, it's tracked when evaluated within an effect.
   */
  protected get is_parent_disabled(): boolean {
    const parent = this.nearest_parent((view) => view instanceof DOMView)
    return parent?.is_disabled.value ?? false
  }

  /**
   * Whether this view is disabled, either by itself (see `is_self_disabled`)
   * or because its nearest DOM view ancestor is disabled (see `is_parent_disabled`).
   * Views should render their disabled state based on this.
   */
  readonly is_disabled: ReadonlySignal<boolean> = computed((): boolean => {
    return this.is_self_disabled || this.is_parent_disabled
  })

  private readonly _effect_disposers: (() => void)[] = []

  /**
   * Runs `fn` immediately and then whenever any (preact) signal it reads
   * changes, until signals of this view are disconnected (e.g. when this
   * view is removed). `fn` may return a cleanup function, which runs before
   * each subsequent run and on disposal.
   *
   * Use it in `connect_signals()` instead of preact's `effect()`, which
   * would keep running (and keep this view alive) after removal.
   */
  protected effect(fn: () => void | (() => void)): void {
    this._effect_disposers.push(effect(fn))
  }

  override disconnect_signals(): void {
    for (const dispose of this._effect_disposers) {
      dispose()
    }
    clear(this._effect_disposers)
    super.disconnect_signals()
  }

  stylesheets(): StyleSheetLike[] {
    return []
  }

  css_classes(): string[] {
    return []
  }

  abstract render(): void

  rerender(): void {
    this.render()
    this.r_after_render()
  }

  render_to(target: Node): void {
    this.render()
    target.appendChild(this.el)
  }

  after_render(): void {
    this.reposition()
  }

  r_after_render(): void {
    for (const child_view of this.children_views()) {
      if (child_view instanceof DOMView) {
        child_view.r_after_render()
      }
    }
    this.after_render()
    this._was_built = true
  }

  protected _create_element(): this["el"] {
    const el = create_element(this.constructor.tag_name, null)
    ;(el as any)[bokeh_element] = true
    return el
  }

  reposition(_displayed?: boolean): void {}

  protected _was_built: boolean = false

  /**
   * Build a top-level DOM view (e.g. during embedding).
   */
  build(target: Node): void {
    assert(this.is_root)
    this.render_to(target)
    this.r_after_render()
    this.notify_finished()
  }

  /**
   * Define where to render this element or let the parent decide.
   *
   * This is useful when creating "floating" components or adding
   * components to canvas' layers.
   */
  rendering_target(): RenderingTarget | null {
    return null
  }
}

export abstract class DOMComponentView extends DOMView {
  declare readonly root: DOMComponentView

  declare shadow_el: ShadowRoot

  /**
   * Indicates whether this element is the first to render to DOM,
   * which affects aspects like stylesheets/theming, etc. Note that
   * root components are typically top-level, but also non-root
   * components like tooltips, dialogs, etc. can be top-level too.
   */
  get is_top_level(): boolean {
    return this.parent == null
  }

  override initialize(): void {
    super.initialize()
    this.shadow_el = this.el.attachShadow({mode: "open"})
  }

  static readonly _vars_style = new InlineStyleSheet(vars_css, "vars.css")
  static readonly _core_style = new InlineStyleSheet(core_css, "core.css")

  readonly _css_vars = new InlineStyleSheet("", "vars")

  override stylesheets(): StyleSheetLike[] {
    const stylesheets = [...super.stylesheets()]
    if (this.is_top_level) {
      stylesheets.push(DOMComponentView._vars_style)
    }
    return [...stylesheets, DOMComponentView._core_style]
  }

  /**
   * Baseline stylesheets, e.g. imported CSS modules.
   */
  static_stylesheets(): StyleSheetLike[] {
    return this.stylesheets()
  }

  /**
   * Stylesheets computed by the component.
   */
  computed_stylesheets(): InlineStyleSheet[] {
    return [this._css_vars]
  }

  /**
   * Other stylesheets, e.g. provided by user.
   */
  user_stylesheets(): StyleSheetLike[] {
    return []
  }

  empty(): void {
    empty(this.shadow_el)
    this.el.removeAttribute("class")
    this._applied_css_classes = []
  }

  private _rendered_to: boolean = false
  override render_to(target: Node): void {
    if (this.is_vdom) {
      target.appendChild(this.el)
    }
    if (!this._rendered_to) {
      this.render()
      this._rendered_to = true
    }
    if (!this.is_vdom) {
      target.appendChild(this.el)
    }
  }

  get is_vdom(): boolean {
    return this.component != null
  }

  component?(): VNode

  /**
   * The root of the rendered vDOM tree, if any.
   */
  protected _vdom_root: ContainerNode | null = null

  /**
   * Unmounts the rendered vDOM tree, which runs cleanup of its components,
   * including disposal of their subscriptions to (preact) signals.
   */
  protected _unmount_vdom(): void {
    const {_vdom_root} = this
    if (_vdom_root != null) {
      this._vdom_root = null
      render(null, _vdom_root)
    }
  }

  override remove(): void {
    this._unmount_vdom()
    super.remove()
  }

  render(): void {
    if (this.component != null) {
      const component = h(this.component.bind(this), {})
      const parent = this.el.parentNode
      assert(parent != null, "attempted to render vDOM into a detached DOM node")
      const target = create_root_fragment(parent, this.el)
      this._vdom_root = target
      render(component, target)
    } else {
      this.empty()
      this._apply_stylesheets()
      this._apply_html_attributes()
    }
  }

  protected _applied_html_attributes: string[] = []
  protected _apply_html_attributes(): void {
    this._update_css_classes()
  }

  override reposition(_displayed?: boolean): void {
    this._update_css_variables() // TODO remove this when node invalidation is implemented
  }

  protected *_stylesheets(): Iterable<StyleSheetLike> {
    yield* this.static_stylesheets()
    yield* this.computed_stylesheets()
    yield* this.user_stylesheets()
  }

  get resolved_stylesheets(): StyleSheet[] {
    return [...this._stylesheets()].map((style) => isString(style) ? new InlineStyleSheet(style) : style)
  }

  get resolved_css_classes(): string[] {
    return [...this._css_classes()]
  }

  get resolved_style(): {[key: string]: string | null | undefined} {
    return {}
  }

  get resolved_props() {
    return {
      stylesheets: this.resolved_stylesheets,
      classes: this.resolved_css_classes,
      style: this.resolved_style,
    }
  }

  get type_class(): string {
    return `bk-${this.model.type.replace(/\./g, "-")}`
  }

  readonly component_id: string = `bk-${this.model.id}`

  readonly host_selector = ":host" // TODO `:host(.${this.component_id})`

  protected *_css_classes(): Iterable<string> {
    yield this.type_class
    yield this.component_id
    yield* this.css_classes()
  }

  protected *_css_variables(): Iterable<[string, string]> {}

  protected _applied_stylesheets: HTMLElement[] = []
  protected _apply_stylesheets(): void {
    for (const el of this._applied_stylesheets) {
      el.remove()
    }

    const adopted: CSSStyleSheet[] = []
    const links: HTMLElement[] = []
    const global: HTMLElement[] = []
    for (const stylesheet of this.resolved_stylesheets) {
      if (!stylesheet.is_global) {
        if (stylesheet.is_inline) {
          adopted.push(stylesheet.to_native())
        } else {
          links.push(stylesheet.to_element())
        }
      } else {
        global.push(stylesheet.to_element())
      }
    }

    this.shadow_el.adoptedStyleSheets = adopted
    this.shadow_el.append(...links)
    document.head.append(...global)

    this._applied_stylesheets = [...global, ...links]
  }

  protected _applied_css_classes: string[] = []
  protected _apply_css_classes(classes: string[]): void {
    this._applied_css_classes.push(...classes)
    this.el.classList.add(...classes)
  }

  protected _update_css_classes(): void {
    this.el.classList.remove(...this._applied_css_classes)
    this._applied_css_classes = []
    this._apply_css_classes([...this._css_classes()])
  }

  protected _update_css_variables(): void {
    const vars = []
    for (const [name, value] of this._css_variables()) {
      const full_name = name.startsWith("--") ? name : `--${name}`
      vars.push(`${full_name}: ${value};\n`)
    }
    if (vars.length == 0) {
      this._css_vars.clear()
    } else {
      this._css_vars.replace(`${this.host_selector} {\n${vars.join("")}}`)
    }
  }
}
