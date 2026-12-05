import {TextInput, TextInputView} from "./text_input"
import {
  Combobox,
  CompletionList,
  SearchStrategy,
  filter_completions,
} from "./completions"
import type {VNode} from "core/vdom"
import type {StyleSheetLike} from "core/stylesheets"
import type * as p from "core/properties"
import {bind} from "core/class"

import * as inputs_css from "styles/widgets/inputs.css"
import * as dropdown_css from "styles/dropdown.css"
import * as completions_css from "styles/completions.css"

import type {TargetedEvent, TargetedKeyboardEvent} from "preact"

export class AutocompleteInputView extends TextInputView {
  declare readonly model: AutocompleteInput
  declare readonly signals: p.SignalsOf<AutocompleteInput.Props>
  declare readonly values: AutocompleteInput.Attrs

  protected readonly _completions = new CompletionList("menu")

  override stylesheets(): StyleSheetLike[] {
    return [...super.stylesheets(), dropdown_css.default, completions_css.default]
  }

  override component(): VNode {
    const {placeholder} = this.signals
    const disabled = this.is_disabled.value
    const {
      max_length,
      completions,
      case_sensitive,
      search_strategy,
      min_characters,
      max_completions,
      dropdown_button,
    } = this.values
    const InputLayout = this._input_layout
    return (
      <InputLayout>
        <Combobox
          list={this._completions}
          input_ref={this._text_ref}
          id={this.input_id}
          aria-describedby={this.described_by}
          class={inputs_css.input}
          disabled={disabled}
          placeholder={placeholder}
          maxLength={max_length ?? undefined}
          completions={completions}
          case_sensitive={case_sensitive}
          search_strategy={search_strategy}
          min_characters={min_characters}
          max_completions={max_completions}
          toggle={dropdown_button}
          open_on_focus={true}
          on_select={this._select}
          onKeyUp={this._key_up}
          onChange={this._change}
          onInput={(event) => this.model.value_input = event.currentTarget.value}
        />
      </InputLayout>
    )
  }

  @bind
  protected _change(event: TargetedEvent<HTMLInputElement>): void {
    this._commit(event.currentTarget.value)
  }

  protected _commit(input_value: string): void {
    const completion = this._completions.active.peek()
    if (completion != null) {
      this._select(completion)
    } else if (!this.values.restrict) {
      this.model.value = input_value
    }
  }

  @bind
  protected _select(text: string): void {
    if (this.is_disabled.peek()) {
      return
    }
    this.model.value = text
    this._text_el.peek()?.focus()
    this._completions.hide()
  }

  compute_completions(value: string): string[] {
    const {completions, case_sensitive, search_strategy} = this.model
    return filter_completions(completions, value, {case_sensitive, search_strategy})
  }

  @bind
  protected override _key_up(event: TargetedKeyboardEvent<HTMLInputElement>): void {
    // A highlighted completion was already selected on `keydown` (see `Combobox`).
    if (event.key == "Enter") {
      this._commit(event.currentTarget.value)
    }
    super._key_up(event) // after committing the value
  }
}

export namespace AutocompleteInput {
  export type Attrs = p.AttrsOf<Props>

  export type Props = TextInput.Props & {
    completions: p.Property<string[]>
    min_characters: p.Property<number>
    max_completions: p.Property<number | null>
    case_sensitive: p.Property<boolean>
    restrict: p.Property<boolean>
    search_strategy: p.Property<SearchStrategy>
    dropdown_button: p.Property<boolean>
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
      min_characters: [ NonNegative(Int), 2 ],
      max_completions: [ Nullable(Positive(Int)), null ],
      case_sensitive: [ Bool, true ],
      restrict: [ Bool, true ],
      search_strategy: [ SearchStrategy, "starts_with" ],
      dropdown_button: [ Bool, false ],
    }))
  }
}
