import {LayoutDOM, LayoutDOMView} from "../layouts/layout_dom"
import {toggle_attribute} from "core/dom"
import type {MathJaxProvider} from "models/text/providers"
import {default_provider} from "models/text/providers"

import type * as p from "core/properties"

export abstract class WidgetView extends LayoutDOMView {
  declare readonly model: Widget
  declare readonly signals: p.SignalsOf<Widget.Props>
  declare readonly values: Widget.Attrs

  /**
   * Controls (not rendered with virtual DOM) to be disabled when this view is
   * disabled (see `is_disabled`). This is first queried after the view was
   * rendered, and then after each render and on each change of `is_disabled`.
   * Controls that weren't rendered (are `undefined`) are skipped.
   */
  protected *disabled_controls(): Iterable<(HTMLElement & {disabled: boolean}) | undefined> {}

  protected _update_disabled_controls(disabled: boolean): void {
    for (const el of this.disabled_controls()) {
      if (el != null) {
        toggle_attribute(el, "disabled", disabled)
      }
    }
  }

  override connect_signals(): void {
    super.connect_signals()
    this.effect(() => {
      const disabled = this.is_disabled.value
      if (this._was_built) {
        this._update_disabled_controls(disabled)
      }
    })
  }

  override after_render(): void {
    super.after_render()
    this._update_disabled_controls(this.is_disabled.peek())
  }

  get child_models(): LayoutDOM[] {
    return []
  }

  get provider(): MathJaxProvider {
    return default_provider
  }

  override async lazy_initialize() {
    await super.lazy_initialize()

    if (this.provider.status == "not_started") {
      await this.provider.fetch()
    }
  }

  override _after_layout(): void {
    super._after_layout()

    if (this.provider.status == "loading") {
      this._has_finished = false
    }
  }

  process_tex(text: string): string {
    if (this.provider.MathJax == null) {
      return text
    }

    const tex_parts = this.provider.MathJax.find_tex(text)
    const processed_text: string[] = []

    let last_index: number | undefined = 0
    for (const part of tex_parts) {
      processed_text.push(text.slice(last_index, part.start.n))
      processed_text.push(this.provider.MathJax.tex2svg(part.math, {display: part.display}).outerHTML)

      last_index = part.end.n
    }

    if (last_index! < text.length) {
      processed_text.push(text.slice(last_index))
    }

    return processed_text.join("")
  }

  protected contains_tex_string(text: string): boolean {
    if (this.provider.MathJax == null) {
      return false
    }

    return this.provider.MathJax.find_tex(text).length > 0
  }
}

export namespace Widget {
  export type Attrs = p.AttrsOf<Props>
  export type Props = LayoutDOM.Props
}

export interface Widget extends Widget.Attrs {}

export abstract class Widget extends LayoutDOM {
  declare properties: Widget.Props
  declare __view_type__: WidgetView

  static {
    this.override<Widget.Props>({
      margin: 5,
    })
  }
}
