import {Renderer, RendererView} from "./renderer"
import {UIElement} from "../ui/ui_element"
import {DOMNode} from "../dom/dom_node"
import type {ViewStorage, BuildResult, ChildView, ViewOf} from "core/build_views"
import {build_views} from "core/build_views"
import type * as p from "core/properties"
import {Ref, Or} from "core/kinds"
import type {Infer} from "core/kinds"
import type {Context2d} from "core/util/canvas"

// TODO UIElement needs to inherit from DOMNode
export const ElementLike = Or(Ref(UIElement), Ref(DOMNode))
export type ElementLike = Infer<typeof ElementLike>

export abstract class CompositeRendererView extends RendererView {
  declare model: CompositeRenderer

  protected readonly _renderer_views: ViewStorage<Renderer> = new Map()
  get renderer_views(): ViewOf<Renderer>[] {
    return this.computed_renderer_views
  }

  protected _computed_renderer_views: ViewOf<Renderer>[] = []

  protected readonly _element_views: ViewStorage<ElementLike> = new Map()
  get element_views(): ViewOf<ElementLike>[] {
    return this.computed_element_views
  }

  protected _computed_element_views: ViewOf<ElementLike>[] = []

  override _children_views(): ChildView[] {
    return [...super._children_views(), ...this.renderer_views, ...this.element_views]
  }

  override async lazy_initialize(): Promise<void> {
    await super.lazy_initialize()
    await this._build_renderers()
    await this._build_elements()
  }

  protected readonly _computed_renderers: Renderer[] = []
  get computed_renderers(): Renderer[] {
    return [...this.model.renderers, ...this._computed_renderers]
  }
  get computed_renderer_views(): ViewOf<Renderer>[] {
    return this._computed_renderer_views
  }

  protected async _build_renderers(): Promise<BuildResult<Renderer>> {
    const renderers = this.computed_renderers
    const result = await build_views(this._renderer_views, renderers, {parent: this})
    this._computed_renderer_views = renderers.map((item) => this._renderer_views.get(item)).filter((rv) => rv != null)
    return result
  }

  protected readonly _computed_elements: ElementLike[] = []
  get computed_elements(): ElementLike[] {
    return [...this.model.elements, ...this._computed_elements]
  }
  get computed_element_views(): ViewOf<ElementLike>[] {
    return this._computed_element_views
  }

  protected async _build_elements(): Promise<BuildResult<ElementLike>> {
    const elements = this.computed_elements
    const result = await build_views(this._element_views, elements, {parent: this})
    this._computed_element_views = elements.map((item) => this._element_views.get(item)).filter((ev) => ev != null)
    return result
  }

  protected async _update_renderers(): Promise<void> {
    await this._build_renderers()
  }

  protected async _update_elements(): Promise<void> {
    const {created} = await this._build_elements()
    const created_views = new Set(created)

    // Since appending to a DOM node will move the node to the end if it has
    // already been added appending all the children in order will result in
    // correct ordering.
    for (const view of this.element_views) {
      const is_new = created_views.has(view)
      const target = view.rendering_target() ?? this.self_target
      if (is_new) {
        view.render_to(target)
      } else {
        target.append(view.el)
      }
    }

    this.r_after_render()
  }

  override render(): void {
    super.render()

    for (const element_view of this.element_views) {
      const target = element_view.rendering_target() ?? this.self_target
      element_view.render_to(target)
    }
  }

  override connect_signals(): void {
    super.connect_signals()
    const {renderers, elements} = this.model.properties
    this.on_change(renderers, async () => {
      await this._update_renderers()
    })
    this.on_change(elements, async () => {
      await this._update_elements()
    })
  }

  override paint(ctx: Context2d): void {
    super.paint(ctx)

    if (this.displayed && this.is_renderable) {
      for (const renderer of this.computed_renderer_views) {
        renderer.paint(ctx)
      }
    }

    const {displayed} = this
    for (const element_view of this.element_views) {
      element_view.reposition(displayed)
    }
  }

  override paint_export_overlay(ctx: Context2d): void {
    if (this.displayed && this.is_renderable) {
      for (const renderer of this.computed_renderer_views) {
        renderer.paint_export_overlay(ctx)
      }
    }
  }

  protected override _attachment_renderers(): Iterable<RendererView> {
    return this.computed_renderer_views
  }

  override has_finished(): boolean {
    if (!super.has_finished()) {
      return false
    }

    for (const renderer_view of this.renderer_views) {
      if (!renderer_view.has_finished()) {
        return false
      }
    }

    for (const element_view of this.element_views) {
      if (!element_view.has_finished()) {
        return false
      }
    }

    return true
  }
}

export namespace CompositeRenderer {
  export type Attrs = p.AttrsOf<Props>

  export type Props = Renderer.Props & {
    renderers: p.Property<Renderer[]>
    elements: p.Property<ElementLike[]>
  }

  export type Visuals = Renderer.Visuals
}

export interface CompositeRenderer extends CompositeRenderer.Attrs {}

export abstract class CompositeRenderer extends Renderer {
  declare properties: CompositeRenderer.Props
  declare __view_type__: CompositeRendererView

  static {
    this.define<CompositeRenderer.Props>(({List, Ref}) => ({
      renderers: [ List(Ref(Renderer)), [] ],
      elements: [ List(ElementLike), [] ],
    }))
  }
}
