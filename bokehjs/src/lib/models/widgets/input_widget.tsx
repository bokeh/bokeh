import {Widget, WidgetView} from "./widget"
import {Tooltip} from "../ui/tooltip"
import {HTML} from "../dom/html"
import {build_view} from "core/build_views"
import type {StyleSheetLike} from "core/dom"
import type {ViewOf} from "core/build_views"
import {View} from "core/view"
import type {ChildView} from "core/view"
import type * as p from "core/properties"
import {bind} from "core/class"
import {isString} from "core/util/types"
import type {VNode} from "core/vdom"
import {ViewSlot, UIComponent, cls} from "core/vdom"
import {server_event, ModelEvent, ValueSubmit} from "core/bokeh_events"
import * as inputs_css from "styles/widgets/inputs.css"

import type {ComponentChildren, Ref} from "preact"
import {signal} from "@preact/signals"

@server_event("clear_input")
export class ClearInput extends ModelEvent {
  constructor(readonly model: InputWidget) {
    super()
    this.origin = model
  }

  static override from_values(values: object): ClearInput {
    const {model} = values as {model: InputWidget}
    return new ClearInput(model)
  }
}

export abstract class InputWidgetView extends WidgetView {
  declare readonly model: InputWidget
  declare readonly signals: p.SignalsOf<InputWidget.Props>
  declare readonly values: InputWidget.Attrs

  /**
   * The `id` of the primary input element, to be referenced by title's `<label for>`.
   */
  protected readonly input_id = "input"

  /**
   * The `id` of title's `<label>`.
   */
  protected readonly title_id = "title"

  /**
   * The `id` of the (hidden) text of a plain text description.
   */
  protected readonly description_id = "description"

  /**
   * The value of `aria-labelledby` of the primary input element. Only needed
   * when it isn't labelable (e.g. a `<div>`), otherwise `<label for>` names it.
   */
  protected get labelled_by(): string | undefined {
    return this.computed_title.value != null ? this.title_id : undefined
  }

  /**
   * The value of `aria-describedby` of the primary input element, i.e. the
   * plain text description, if any.
   */
  protected get described_by(): string | undefined {
    return isString(this.computed_description.value) ? this.description_id : undefined
  }

  /**
   * The text field, if any, i.e. the element rendered with `ref={this._text_ref}`.
   */
  protected readonly _text_el = signal<HTMLInputElement | HTMLTextAreaElement | null>(null)

  /**
   * A stable ref (see `_text_el`), so that preact doesn't call it on every render.
   */
  @bind
  protected _text_ref(el: HTMLInputElement | HTMLTextAreaElement | null): void {
    this._text_el.value = el
  }

  /**
   * The text of the text field (see `_text_el`), e.g. the model's `value`, or `null`
   * if there's none. It's not rendered with virtual DOM, because re-rendering (e.g.
   * when disabled) would reset the text the user is typing, but it's set when the
   * text field is mounted and when this changes.
   */
  protected get text_value(): string | null {
    return null
  }

  override _children_views(): ChildView[] {
    const title = this.computed_title.value
    const description = this.computed_description.value
    const title_view = title instanceof View ? [title] : []
    const description_view = description instanceof View ? [description] : []
    return [...super._children_views(), ...title_view, ...description_view]
  }

  readonly computed_title = signal<ViewOf<HTML> | string | null>(null)
  readonly computed_description = signal<ViewOf<Tooltip> | string | null>(null)

  /**
   * Whether description's tooltip was pinned (by clicking on description's icon).
   */
  protected readonly _description_pinned = signal<boolean>(false)

  /**
   * The element hosting description's icon, if any. Set by preact when the icon is (un)mounted.
   */
  protected readonly _description_el = signal<HTMLDivElement | null>(null)

  get desc_el(): HTMLElement | null {
    return this._description_el.peek()
  }

  private _built_title: InputWidget.Attrs["title"] | undefined = undefined
  private _built_description: InputWidget.Attrs["description"] | undefined = undefined

  override async lazy_initialize(): Promise<void> {
    await super.lazy_initialize()

    await this._build_title(this.model.title)
    await this._build_description(this.model.description)
  }

  override connect_signals(): void {
    super.connect_signals()

    this.effect(() => {
      const text_el = this._text_el.value
      const text = this.text_value
      if (text_el != null && text != null && text_el.value != text) {
        text_el.value = text
      }
    })

    this.effect(() => {
      const {title} = this.values
      if (title !== this._built_title) {
        this.schedule(() => this._build_title(title))
      }
    })

    this.effect(() => {
      const {description} = this.values
      if (description !== this._built_description) {
        this.schedule(() => this._build_description(description))
      }
    })

    this.effect(() => {
      // Let description's tooltip point at the icon, unless it was given an explicit target.
      const description = this.computed_description.value
      if (description instanceof View) {
        const auto = description.signals.target.value == "auto"
        description.target_override.value = auto ? this._description_el.value : null
      }
    })

    this.effect(() => {
      // Unpin when the tooltip was closed by other means (e.g. its close button).
      const description = this.computed_description.value
      if (description instanceof View && !description.values.visible) {
        this._description_pinned.value = false
      }
    })

    document.addEventListener("mousedown", (event) => {
      const description = this.computed_description.peek()
      if (description instanceof View) {
        const path = event.composedPath()
        const description_el = this._description_el.peek()
        if (path.includes(description.el)) {
          return
        } else if (description_el != null && path.includes(description_el)) {
          this._toggle_description(!this._description_pinned.peek(), true)
        } else {
          this._toggle_description(false, true)
        }
      }
    }, {signal: this.abort_signal})

    window.addEventListener("blur", () => {
      if (this.computed_description.peek() instanceof View) {
        this._toggle_description(false, true)
      }
    }, {signal: this.abort_signal})
  }

  override stylesheets(): StyleSheetLike[] {
    return [...super.stylesheets(), inputs_css.default]
  }

  /**
   * The value sent with `ValueSubmit`, i.e. widget's committed value converted
   * to a string. Widgets that call `submit()` define what it is.
   */
  protected get submitted_value(): string {
    return ""
  }

  /**
   * Whether the key event submits widget's value, i.e. it's `Enter` without
   * modifiers.
   */
  protected _is_submit_key(event: KeyboardEvent): boolean {
    return event.key == "Enter" && !event.shiftKey && !event.ctrlKey && !event.altKey
  }

  /**
   * Announces that the user submitted widget's value (see `submitted_value`).
   * Call this after the value was committed to the model.
   */
  protected submit(): void {
    this.model.trigger_event(new ValueSubmit(this.submitted_value))
  }

  /**
   * Shows or hides description's tooltip. If `pin` is set, then
   * the tooltip will be pinned or unpinned, respectively.
   */
  protected _toggle_description(visible: boolean, pin: boolean = false): void {
    const description = this.computed_description.peek()
    if (description instanceof View) {
      if (pin) {
        this._description_pinned.value = visible
      }
      const closable = this._description_pinned.peek()
      description.model.setv({visible, closable})
    }
  }

  @bind
  protected _on_description_enter(): void {
    this._toggle_description(true)
  }

  @bind
  protected _on_description_leave(): void {
    if (!this._description_pinned.peek()) {
      this._toggle_description(false)
    }
  }

  @bind
  protected _description_ref(el: HTMLDivElement | null): void {
    this._description_el.value = el
  }

  protected _description_icon(): VNode | null {
    // reads the locale signal, so this re-renders when the locale changes
    const description = this.tr(this.computed_description.value, {prop: this.model.properties.description})
    if (description == null) {
      return null
    } else if (isString(description)) {
      return (
        <div class={inputs_css.description} ref={this._description_ref} title={description}>
          <div class={inputs_css.icon}/>
          {/* referenced by `described_by`; hidden, so it isn't a part of title's text */}
          <span id={this.description_id} hidden>{description}</span>
        </div>
      )
    } else {
      const opaque = description.values.visible && this._description_pinned.value
      return (
        <div
          key={description.model.id}
          class={inputs_css.description}
          ref={this._description_ref}
          onMouseEnter={this._on_description_enter}
          onMouseLeave={this._on_description_leave}
        >
          <div class={cls(inputs_css.icon, opaque ? inputs_css.opaque : null)}/>
        </div>
      )
    }
  }

  @bind
  protected _title_el(): VNode | null {
    // reads the locale signal, so this re-renders when the locale changes
    const title = this.tr(this.computed_title.value, {prop: this.model.properties.title})
    const description_el = this._description_icon()
    if (title != null || description_el != null) {
      const title_el = title instanceof View ? <ViewSlot view={title}/> : title
      return <label id={this.title_id} for={this.input_id}>{title_el}{description_el}</label>
    } else {
      return null
    }
  }

  /**
   * Lays out an input widget: its title (with description's icon), followed by
   * a box with an optional prefix and suffix around the inner element(s) given
   * as `children`, followed by any `after` children (e.g. drop-down panes).
   * Prefix and suffix default to model's `prefix` and `suffix` properties.
   *
   * Use it as a component in `component()`, e.g.:
   * ```
   * const InputLayout = this._input_layout
   * return <InputLayout><input .../></InputLayout>
   * ```
   */
  @bind
  protected _input_layout(props: InputLayoutProps): VNode {
    const {prefix=this.tr(this.model.properties.prefix), suffix=this.tr(this.model.properties.suffix), outer_ref, inner_ref, after, children} = props
    const Title = this._title_el
    return (
      <UIComponent parent={this.resolved_props}>
        <Title/>
        <div ref={outer_ref} class={inputs_css.outer}>
          <Prefix text={prefix}/>
          <div ref={inner_ref} class={inputs_css.inner}>{children}</div>
          <Suffix text={suffix}/>
        </div>
        {after}
      </UIComponent>
    )
  }

  protected async _build_title(title: InputWidget.Attrs["title"]): Promise<void> {
    this._built_title = title
    const computed_title = await (async () => {
      if (title instanceof HTML) {
        return await build_view(title, {parent: this})
      } else if (title == "") {
        return null
      } else {
        return title
      }
    })()
    if (this._built_title !== title || this.abort_signal.aborted) {
      // superseded by a newer title or the view was removed while building
      if (computed_title instanceof View) {
        computed_title.remove()
      }
      return
    }
    const old_title = this.computed_title.peek()
    this.computed_title.value = computed_title
    if (old_title instanceof View) {
      old_title.remove()
    }
  }

  protected async _build_description(description: InputWidget.Attrs["description"]): Promise<void> {
    this._built_description = description
    const computed_description = await (async () => {
      if (description instanceof Tooltip) {
        return await build_view(description, {parent: this})
      } else {
        return description
      }
    })()
    if (this._built_description !== description || this.abort_signal.aborted) {
      // superseded by a newer description or the view was removed while building
      if (computed_description instanceof View) {
        computed_description.remove()
      }
      return
    }
    const old_description = this.computed_description.peek()
    this._description_pinned.value = false
    this.computed_description.value = computed_description
    if (old_description instanceof View) {
      old_description.remove()
    }
  }

  change_input(): void {}
}

export type InputLayoutProps = {
  /** Text shown before the inner element(s), if any. Defaults to model's `prefix`. */
  prefix?: string | null
  /** Text shown after the inner element(s), if any. Defaults to model's `suffix`. */
  suffix?: string | null
  /** A ref to the box around prefix, suffix and the inner element(s). */
  outer_ref?: Ref<HTMLDivElement>
  /** A ref to the element hosting the inner element(s). */
  inner_ref?: Ref<HTMLDivElement>
  /** Children rendered after the box, e.g. drop-down panes. */
  after?: ComponentChildren
  /** The inner element(s), usually an `<input>` or a `<select>`. */
  children?: ComponentChildren
}

export function Prefix({text}: {text: string | null}): VNode | null {
  return text != null ? <div class={inputs_css.prefix}>{text}</div> : null
}

export function Suffix({text}: {text: string | null}): VNode | null {
  return text != null ? <div class={inputs_css.suffix}>{text}</div> : null
}

export namespace InputWidget {
  export type Attrs = p.AttrsOf<Props>

  export type Props = Widget.Props & {
    title: p.Property<string | HTML>
    description: p.Property<string | Tooltip | null>
    prefix: p.Property<string | null>
    suffix: p.Property<string | null>
  }
}

export interface InputWidget extends InputWidget.Attrs {}

export abstract class InputWidget extends Widget {
  declare properties: InputWidget.Props
  declare __view_type__: InputWidgetView

  static {
    this.define<InputWidget.Props>(({Nullable, Or, Ref, Str}) => ({
      title: [ Or(Str, Ref(HTML)), "", {localized: true} ],
      description: [ Nullable(Or(Str, Ref(Tooltip))), null, {localized: true} ],
      prefix: [ Nullable(Str), null, {localized: true} ],
      suffix: [ Nullable(Str), null, {localized: true} ],
    }))
  }
}
