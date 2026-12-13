import {cls} from "core/vdom"
import * as input_button_css from "styles/input_button.css"

import {Component} from "preact"
import type {JSX, VNode} from "preact"

type ButtonAttributes = Omit<JSX.ButtonHTMLAttributes<HTMLButtonElement>,
  "type" | "tabIndex" | "title" | "aria-label" | "aria-keyshortcuts" | "aria-pressed" | "onPointerDown" | "children">

export type InputButtonProps = ButtonAttributes & {
  /** Describes what the button does, e.g. "Match case". */
  label: string
  /**
   * Keyboard shortcuts, e.g. `["Alt+S", "Alt+Shift+S"]`, which the owner
   * handles. The first one is shown in the tooltip.
   */
  shortcuts?: string[]
  /** The state of a toggle button, or `undefined` for other buttons. */
  pressed?: boolean
}

/**
 * A small icon button shown inside an input box, e.g. the show/hide button of
 * a password input or the search buttons of a combobox. It isn't reachable
 * with Tab, so that it doesn't get in the way of moving between inputs, and
 * it keeps the focus in the input when clicked. Keyboard access is provided
 * with shortcuts (see `InputButton.is_alt_only()`), handled by the owner while
 * the input has focus. Its icon is set with CSS on `.bk-icon`.
 */
export class InputButton extends Component<InputButtonProps> {
  static readonly stylesheet = input_button_css.default

  /**
   * Whether only (left) Alt is held, possibly with Shift, e.g. for Alt+C or
   * Alt+Shift+S. Right Alt (AltGr) doesn't count, because it's used to type
   * characters, e.g. AltGr+C types "ć" in Polish. It's reported as `AltGraph`,
   * on Windows also with Ctrl and Alt. Match shortcuts on physical keys
   * (`code`), so that they work with any keyboard layout.
   */
  static is_alt_only(event: KeyboardEvent): boolean {
    return event.altKey && !event.ctrlKey && !event.metaKey && !event.getModifierState("AltGraph")
  }

  override render(): VNode {
    const {label, shortcuts=[], pressed, class: classes, ...attrs} = this.props
    return (
      <button
        {...attrs}
        type="button"
        class={cls(input_button_css.input_button, classes)}
        tabIndex={-1}
        title={shortcuts.length != 0 ? `${label} (${shortcuts[0]})` : label}
        aria-label={label}
        aria-keyshortcuts={shortcuts.length != 0 ? shortcuts.join(" ") : undefined}
        aria-pressed={pressed}
        // Keep the focus in the input.
        onPointerDown={(event) => event.preventDefault()}
      ><div class={input_button_css.icon}/></button>
    )
  }
}
