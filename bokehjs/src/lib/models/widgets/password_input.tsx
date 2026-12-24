import {TextInput, TextInputView} from "./text_input"
import type {StyleSheetLike} from "core/stylesheets"
import type {VNode} from "core/vdom"
import type * as p from "core/properties"
import {bind} from "core/class"
import {InputButton} from "ui/input_button"
import type {Shortcut} from "ui/input_button"
import {InputButtonGroup} from "ui/input_button_group"
import * as password_input_css from "styles/widgets/password_input.css"
import * as inputs_css from "styles/widgets/inputs.css"

import {signal} from "@preact/signals"
import type {TargetedKeyboardEvent} from "preact"

export class PasswordInputView extends TextInputView {
  declare readonly model: PasswordInput
  declare readonly signals: p.SignalsOf<PasswordInput.Props>
  declare readonly values: PasswordInput.Attrs

  override stylesheets(): StyleSheetLike[] {
    return [...super.stylesheets(), InputButton.stylesheet, password_input_css.default]
  }

  readonly unprotected = signal(false)

  @bind
  protected _toggle_click(): void {
    this.unprotected.value = !this.unprotected.value
  }

  /** Alt+S (⌥⌘S on macOS) shows or hides the password, like clicking the toggle. */
  protected static readonly _toggle_shortcut: Shortcut = {key: "S"}

  @bind
  protected _key_down(event: TargetedKeyboardEvent<HTMLInputElement>): void {
    if (InputButton.matches(event, PasswordInputView._toggle_shortcut)) {
      event.preventDefault()
      this._toggle_click()
    } else if (InputButtonGroup.enter(event)) {
      event.preventDefault()
    }
  }

  override component(): VNode {
    const placeholder = this.tr(this.model.properties.placeholder)
    const disabled = this.is_disabled.value
    const {max_length} = this.values
    const unprotected = this.unprotected.value
    const InputLayout = this._input_layout
    return (
      <InputLayout>
        <input
          ref={this._text_ref}
          type={unprotected ? "text" : "password"}
          id={this.input_id}
          aria-describedby={this.described_by}
          class={inputs_css.input}
          disabled={disabled}
          placeholder={placeholder}
          maxLength={max_length ?? undefined}
          onKeyDown={this._key_down}
          onKeyUp={this._key_up}
          onChange={(event) => this.model.value = event.currentTarget.value}
          onInput={(event) => this.model.value_input = event.currentTarget.value}
        />
        <InputButtonGroup label={this.tr("Password options")} input={() => this._text_el.peek()}>
          <InputButton
            class={password_input_css.toggle}
            label={this.tr("Show password")}
            shortcuts={[PasswordInputView._toggle_shortcut]}
            pressed={unprotected}
            aria-controls={this.input_id}
            disabled={disabled}
            onClick={this._toggle_click}
          />
        </InputButtonGroup>
      </InputLayout>
    )
  }
}

export namespace PasswordInput {
  export type Attrs = p.AttrsOf<Props>
  export type Props = TextInput.Props
}

export interface PasswordInput extends PasswordInput.Attrs {}

export class PasswordInput extends TextInput {
  declare properties: PasswordInput.Props
  declare __view_type__: PasswordInputView

  static {
    this.prototype.default_view = PasswordInputView
  }
}
