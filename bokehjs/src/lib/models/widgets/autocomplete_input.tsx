import {TextInput, TextInputView} from "./text_input"
import {
  Combobox,
  CompletionsList,
  CompletionsCommon,
  completions_of,
} from "./completions"
import type {VNode} from "core/vdom"
import type {StyleSheetLike} from "core/stylesheets"
import type * as p from "core/properties"
import {bind} from "core/class"
import {InputButton} from "ui/input_button"

import * as inputs_css from "styles/widgets/inputs.css"
import * as dropdown_css from "styles/dropdown.css"
import * as completions_css from "styles/completions.css"

import type {TargetedKeyboardEvent} from "preact"

export class AutocompleteInputView extends TextInputView {
  declare readonly model: AutocompleteInput
  declare readonly signals: p.SignalsOf<AutocompleteInput.Props>
  declare readonly values: AutocompleteInput.Attrs

  protected readonly _completions = new CompletionsList("menu")

  override stylesheets(): StyleSheetLike[] {
    return [...super.stylesheets(), dropdown_css.default, InputButton.stylesheet, completions_css.default]
  }

  override connect_signals(): void {
    super.connect_signals()

    this.effect(() => {
      // Offered completions don't apply to a new value or a new provider. This is
      // known to `Combobox` only after rendering, but it may lose focus before that.
      void this.values.value
      void this.values.completions
      this._completions.invalidate()
    })
  }

  override component(): VNode {
    const placeholder = this.tr(this.model.properties.placeholder)
    const disabled = this.is_disabled.value
    const {
      value,
      max_length,
      case_sensitive,
      ignore_diacritics,
      search_strategy,
      min_characters,
      max_completions,
      dropdown_button,
      search_buttons,
      restrict,
    } = this.values
    const InputLayout = this._input_layout
    return (
      <InputLayout>
        <Combobox
          tr={(msgid, options) => this.tr(msgid, options)}
          list={this._completions}
          preselect={restrict}
          input_ref={this._text_ref}
          id={this.input_id}
          aria-describedby={this.described_by}
          class={inputs_css.input}
          disabled={disabled}
          placeholder={placeholder}
          maxLength={max_length ?? undefined}
          completions={completions_of(this.model)}
          committed={value}
          case_sensitive={case_sensitive}
          ignore_diacritics={ignore_diacritics}
          search_strategy={search_strategy}
          min_characters={min_characters}
          max_completions={max_completions}
          toggle={dropdown_button}
          search_buttons={search_buttons}
          on_case_sensitive={(value) => this.model.case_sensitive = value}
          on_ignore_diacritics={(value) => this.model.ignore_diacritics = value}
          on_search_strategy={(value) => this.model.search_strategy = value}
          open_on_focus={true}
          on_select={this._select}
          on_change={this._commit}
          onKeyUp={this._key_up}
          onInput={(event) => this.model.value_input = event.currentTarget.value}
        />
      </InputLayout>
    )
  }

  @bind
  protected _commit(input_value: string): void {
    const completion = this._completions.choice
    if (completion != null) {
      this._select(completion)
    } else if (!this.values.restrict || input_value == "") {
      // Clearing the input clears the value, also when restricted to completions.
      this.model.value = input_value
    }
  }

  @bind
  protected _select(text: string): void {
    if (this.is_disabled.peek()) {
      return
    }
    // The input shows the selected completion, so update `value_input` as well.
    this.model.setv({value: text, value_input: text})
    // If `value` is the same as before, then the input isn't updated otherwise. Use
    // model's `value`, because its listeners may have changed it.
    const text_el = this._text_el.peek()
    if (text_el != null) {
      text_el.value = this.model.value
    }
    this._completions.hide()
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

  export type Props = TextInput.Props & CompletionsCommon.Props & {
    restrict: p.Property<boolean>
  }
}

export interface AutocompleteInput extends AutocompleteInput.Attrs {}

export class AutocompleteInput extends TextInput {
  declare properties: AutocompleteInput.Props
  declare __view_type__: AutocompleteInputView

  static {
    this.prototype.default_view = AutocompleteInputView

    this.define<AutocompleteInput.Props>(CompletionsCommon)
    this.define<AutocompleteInput.Props>(({Bool}) => ({
      restrict: [ Bool, true ],
    }))
  }
}
