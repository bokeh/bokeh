import type {Keys} from "core/dom"
import * as input_button_css from "styles/input_button.css"

import {Component} from "preact"
import type {ComponentChildren, TargetedFocusEvent, TargetedKeyboardEvent, VNode} from "preact"

export type InputButtonGroupProps = {
  /** Accessible name of the group, e.g. "Search options", if it needs one. */
  label?: string
  /** The input the buttons belong to, which has to be a sibling of the group. */
  input: () => HTMLInputElement | HTMLTextAreaElement | null
  /** Called with keys not used by the group. */
  onKeyDown?: (event: TargetedKeyboardEvent<HTMLElement>) => void
  onFocusOut?: (event: TargetedFocusEvent<HTMLElement>) => void
  /** `InputButton`s */
  children?: ComponentChildren
}

function is_modified(event: KeyboardEvent): boolean {
  return event.ctrlKey || event.shiftKey || event.altKey || event.metaKey
}

/**
 * Buttons shown inside an input box, after its input. `Tab` moves only between
 * inputs, so buttons are reached with arrow keys, as if they followed the text:
 * `ArrowRight` at the end of the text moves to the first button (the input has
 * to call `InputButtonGroup.enter()`), and `ArrowLeft` there moves back. `Tab`
 * on a button works the same as in the input.
 *
 * Keys used by the group and its buttons don't propagate, so that it can live
 * in a widget handling these keys itself, e.g. a data table.
 *
 * Use with `InputButton.stylesheet`.
 */
export class InputButtonGroup extends Component<InputButtonGroupProps> {

  /**
   * Handles `keydown` of the input. Moves the focus to the first button and
   * returns `true`, if it's `ArrowRight` at the end of the text. Doesn't when
   * the key is held, so that moving to the end of the text stops there.
   */
  static enter(event: TargetedKeyboardEvent<HTMLInputElement>): boolean {
    if (event.key != "ArrowRight" || is_modified(event) || event.repeat || event.isComposing) {
      return false
    }
    const {value, selectionStart, selectionEnd, parentElement} = event.currentTarget
    if (selectionStart != value.length || selectionEnd != value.length) {
      return false
    }
    const button_el = parentElement?.querySelector<HTMLElement>(`.${input_button_css.input_button_group} > button:not(:disabled)`)
    button_el?.focus()
    return button_el != null
  }

  protected _on_key_down = (event: TargetedKeyboardEvent<HTMLElement>): void => {
    const buttons = [...event.currentTarget.querySelectorAll("button")]
    const i = buttons.findIndex((el) => el == event.target)

    const handled = !is_modified(event) && (() => {
      switch (event.key as Keys) {
        case "ArrowLeft": {
          if (i > 0) {
            buttons[i - 1].focus()
          } else {
            const input_el = this.props.input()
            input_el?.focus()
            input_el?.setSelectionRange(input_el.value.length, input_el.value.length)
          }
          return true
        }
        case "ArrowRight": {
          if (i < buttons.length - 1) {
            buttons[i + 1].focus()
          }
          return true
        }
        case "Home": {
          buttons[0].focus()
          return true
        }
        case "End": {
          buttons[buttons.length - 1].focus()
          return true
        }
        default:
          return false
      }
    })()

    if (handled) {
      event.preventDefault()
      event.stopPropagation()
    } else if (event.key == "Enter" || event.key == " ") {
      event.stopPropagation() // activates the button
    } else if (event.key == "Tab") {
      // Let the browser move to another input from this one, instead of from the
      // button, which would move back to the input.
      this.props.input()?.focus()
    } else {
      this.props.onKeyDown?.(event)
    }
  }

  override render(): VNode {
    const {label, onFocusOut, children} = this.props
    return (
      <div
        class={input_button_css.input_button_group}
        // A toolbar, so that screen readers announce that arrow keys move between buttons.
        role={label != null ? "toolbar" : undefined}
        aria-label={label}
        onKeyDown={this._on_key_down}
        onFocusOut={onFocusOut}
      >{children}</div>
    )
  }
}
