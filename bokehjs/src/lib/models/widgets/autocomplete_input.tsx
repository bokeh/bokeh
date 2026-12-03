import {TextInput, TextInputView} from "./text_input"
import type {VNode} from "core/vdom"
import {cls} from "core/vdom"
import type {StyleSheetLike} from "core/stylesheets"
import type * as p from "core/properties"
import {bind} from "core/class"
import {take} from "core/util/iterator"
import {clamp} from "core/util/math"
import {is_equal} from "core/util/eq"
import {fetch_completions} from "./completions"
import {Enum} from "core/kinds"
import type {Infer} from "core/kinds"

import * as inputs_css from "styles/widgets/inputs.css"
import * as dropdown_css from "styles/dropdown.css"
import {DropPane} from "core/util/panes"

import type {TargetedEvent, TargetedKeyboardEvent} from "preact"
import {signal} from "@preact/signals"

const SearchStrategy = Enum("starts_with", "includes")
type SearchStrategy = Infer<typeof SearchStrategy>

export class AutocompleteInputView extends TextInputView {
  declare readonly model: AutocompleteInput
  declare readonly signals: p.SignalsOf<AutocompleteInput.Props>
  declare readonly values: AutocompleteInput.Attrs

  protected readonly _open = signal<boolean>(false)
  protected readonly _completions = signal<string[]>([])
  protected readonly _hover_index = signal<number>(0)
  protected _request: AbortController | null = null

  override connect_signals(): void {
    super.connect_signals()

    this.on_change(this.model.properties.completions, () => {
      if (this.model.completions_url == null && this.shadow_el.activeElement == this._text_el.peek()) {
        this._toggle_menu()
      }
    })
    this.on_change(this.model.properties.completions_url, () => {
      this._request?.abort()
      if (this.shadow_el.activeElement == this._text_el.peek()) {
        this._toggle_menu()
      }
    })

    this.effect(() => {
      if (this.is_disabled.value) {
        this._open.value = false
      }
    })

    // Set imperatively, so that the input isn't re-rendered when the menu changes.
    this.effect(() => {
      const open = this._open.value
      const active = open && this._completions.value.length != 0 ? this._option_id(this._hover_index.value) : null
      const input_el = this._text_el.value
      if (input_el != null) {
        input_el.setAttribute("aria-expanded", `${open}`)
        if (active != null) {
          input_el.setAttribute("aria-activedescendant", active)
        } else {
          input_el.removeAttribute("aria-activedescendant")
        }
      }
    })
  }

  override remove(): void {
    this._request?.abort()
    super.remove()
  }

  protected readonly _menu_id = "menu"

  protected _option_id(index: number): string {
    return `option-${index}`
  }

  override stylesheets(): StyleSheetLike[] {
    return [...super.stylesheets(), dropdown_css.default]
  }

  override component(): VNode {
    const {placeholder} = this.signals
    const disabled = this.is_disabled.value
    const {max_length} = this.values
    const InputLayout = this._input_layout
    const Menu = this._menu
    return (
      <InputLayout after={<Menu/>}>
        <input
          ref={this._text_ref}
          type="text"
          id={this.input_id}
          aria-describedby={this.described_by}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={false}
          aria-controls={this._menu_id}
          autocomplete="off"
          class={inputs_css.input}
          disabled={disabled}
          placeholder={placeholder}
          maxLength={max_length ?? undefined}
          onKeyUp={this._key_up}
          onFocusIn={this._focus_in}
          onChange={this._change}
          onInput={this._input}
        />
      </InputLayout>
    )
  }

  /**
   * The menu is a separate component, so that updating it doesn't re-render the
   * input, which would reset input's value to the last committed value.
   */
  @bind
  protected _menu(): VNode {
    const completions = this._completions.value
    const hover_index = this._hover_index.value
    return (
      <DropPane
        open={this._open.value}
        on_dismiss={this._hide_menu}
        ignore={this.el}
        placement="auto"
        class={dropdown_css.menu}
        id={this._menu_id}
        role="listbox"
      >
        {completions.map((text, i) => (
          <div
            id={this._option_id(i)}
            role="option"
            aria-selected={i == hover_index}
            class={cls(i == hover_index ? dropdown_css.active : null)}
            onClick={() => this._select(text)}
            onMouseOver={() => this._bump_hover(i)}
          >{text}</div>
        ))}
      </DropPane>
    )
  }

  @bind
  protected _input(event: TargetedEvent<HTMLInputElement>): void {
    this.model.value_input = event.currentTarget.value
    if (this.model.completions_url != null) {
      this._toggle_menu()
    }
  }

  @bind
  protected _focus_in(_event: TargetedEvent<HTMLInputElement>): void {
    this._toggle_menu()
  }

  @bind
  protected _change(event: TargetedEvent<HTMLInputElement>): void {
    this._commit(event.currentTarget.value)
  }

  protected _commit(input_value: string): void {
    const completions = this._completions.value
    const completion = completions[this._hover_index.value] as string | undefined
    if (this._open.value && completion != null) {
      this._select(completion)
    } else if (!this.values.restrict) {
      this.model.value = input_value
    }
  }

  protected _select(text: string): void {
    if (this.is_disabled.peek()) {
      return
    }
    this.model.value = text
    this._text_el.peek()?.focus()
    this._hide_menu()
  }

  compute_completions(value: string): string[] {
    const norm_function: (t: string) => string = (() => {
      const {case_sensitive} = this.model
      return case_sensitive ? (t) => t : (t) => t.toLowerCase()
    })()

    const search_function: (t: string, v: string) => boolean = (() => {
      switch (this.model.search_strategy) {
        case "starts_with": return (t, v) => t.startsWith(v)
        case "includes":    return (t, v) => t.includes(v)
      }
    })()

    const normalized_value = norm_function(value)

    const completions: string[] = []
    for (const text of this.model.completions) {
      const normalized_text = norm_function(text)
      if (search_function(normalized_text, normalized_value)) {
        completions.push(text)
      }
    }

    return completions
  }

  protected _toggle_menu(): void {
    const value = this._text_el.peek()?.value ?? ""

    this._request?.abort()
    this._request = null

    if (value.length < this.model.min_characters) {
      this._hide_menu()
      return
    }

    const {completions_url} = this.model
    if (completions_url == null) {
      this._display_completions(this.compute_completions(value))
    } else {
      const request = new AbortController()
      this._request = request
      this._hide_menu()
      void this._fetch_completions(completions_url, value, request)
    }
  }

  protected async _fetch_completions(url: string, value: string, request: AbortController): Promise<void> {
    try {
      const completions = await fetch_completions(url, value, request.signal)
      if (!request.signal.aborted && value == this._text_el.peek()?.value && this.shadow_el.activeElement == this._text_el.peek()) {
        this._display_completions(completions)
      }
    } catch (error) {
      if (!request.signal.aborted) {
        console.warn(error)
      }
    }
  }

  protected _display_completions(completions: string[]): void {
    const {max_completions} = this.model
    const selected_completions = max_completions != null ? [...take(completions, max_completions)] : completions
    if (!is_equal(selected_completions, this._completions.peek())) {
      this._completions.value = selected_completions
      this._hover_index.value = 0 // the hovered completion may be gone
    }

    if (selected_completions.length == 0) {
      this._hide_menu()
    } else {
      this._show_menu()
    }
  }

  protected _show_menu(): void {
    if (!this._open.value) {
      this._open.value = true
      this._hover_index.value = 0
    }
  }

  @bind
  protected _hide_menu(): void {
    this._open.value = false
  }

  protected _bump_hover(new_index: number): void {
    const n_completions = this._completions.value.length
    if (this._open.value && n_completions > 0) {
      this._hover_index.value = clamp(new_index, 0, n_completions-1)
    }
  }

  @bind
  protected override _key_up(event: TargetedKeyboardEvent<HTMLInputElement>): void {
    switch (event.key) {
      case "Enter": {
        this._commit(event.currentTarget.value)
        break
      }
      case "Escape": {
        this._hide_menu()
        break
      }
      case "ArrowUp": {
        this._bump_hover(this._hover_index.value - 1)
        break
      }
      case "ArrowDown": {
        this._bump_hover(this._hover_index.value + 1)
        break
      }
      default:
        if (this.model.completions_url == null) {
          this._toggle_menu()
        }
    }

    super._key_up(event) // after committing the value
  }
}

export namespace AutocompleteInput {
  export type Attrs = p.AttrsOf<Props>

  export type Props = TextInput.Props & {
    completions: p.Property<string[]>
    completions_url: p.Property<string | null>
    min_characters: p.Property<number>
    max_completions: p.Property<number | null>
    case_sensitive: p.Property<boolean>
    restrict: p.Property<boolean>
    search_strategy: p.Property<SearchStrategy>
  }
}

export interface AutocompleteInput extends AutocompleteInput.Attrs {}

export class AutocompleteInput extends TextInput {
  declare properties: AutocompleteInput.Props
  declare __view_type__: AutocompleteInputView

  static {
    this.prototype.default_view = AutocompleteInputView

    this.define<AutocompleteInput.Props>(({Bool, Int, Str, List, NonNegative, Positive, Nullable}) => ({
      completions:    [ List(Str), [] ],
      completions_url: [ Nullable(Str), null ],
      min_characters: [ NonNegative(Int), 2 ],
      max_completions: [ Nullable(Positive(Int)), null ],
      case_sensitive: [ Bool, true ],
      restrict: [ Bool, true ],
      search_strategy: [ SearchStrategy, "starts_with" ],
    }))
  }
}
