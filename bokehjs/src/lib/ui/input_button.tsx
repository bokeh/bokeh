import {cls} from "core/vdom"
import {format, format_aria, matches, platform} from "core/keyboard"
import type {KeyCombination} from "core/keyboard"
import * as input_button_css from "styles/input_button.css"

import {Component} from "preact"
import type {JSX, VNode} from "preact"

type ButtonAttributes = Omit<JSX.ButtonHTMLAttributes<HTMLButtonElement>,
  "type" | "tabIndex" | "title" | "aria-label" | "aria-keyshortcuts" | "aria-pressed" | "onPointerDown" | "children">

/**
 * A keyboard shortcut of an input button, i.e. a letter pressed with the
 * platform's shortcut modifiers (see `InputButton.matches()`).
 */
export type Shortcut = {
  /** A letter, e.g. "S", matched on the physical key (`code`). */
  key: string
  /** A letter used on macOS instead, if `key` is taken there by the system. */
  mac_key?: string
  /** Whether Shift is held too. */
  shift?: boolean
}

export type InputButtonProps = ButtonAttributes & {
  /** Describes what the button does, e.g. "Match case". */
  label: string
  /**
   * Keyboard shortcuts, which the owner handles (see `InputButton.matches()`).
   * The first one is shown in the tooltip.
   */
  shortcuts?: Shortcut[]
  /** The state of a toggle button, or `undefined` for other buttons. */
  pressed?: boolean
}

/**
 * A small icon button shown inside an input box, e.g. the show/hide button of
 * a password input or the search buttons of a combobox. It isn't
 * reachable with `Tab`, so that it doesn't get in the way of moving between
 * inputs, but with arrow keys, if it's in an `InputButtonGroup`. It keeps the
 * focus in the input when clicked. Shortcuts (see `InputButton.matches()`) are
 * handled by the owner while the input has focus. Its icon is set with CSS on
 * `.bk-icon`.
 */
export class InputButton extends Component<InputButtonProps> {
  static readonly stylesheet = input_button_css.default

  /**
   * The key combination of a shortcut on the current platform. Shortcuts use
   * left Alt elsewhere, e.g. Alt+C or Shift+Alt+S, and Option+Command on
   * macOS, e.g. ⌥⌘C or ⌥⇧⌘S, because Option alone types characters there.
   */
  static key_combination(shortcut: Shortcut): KeyCombination {
    const {key, mac_key=key, shift=false} = shortcut
    const {mac} = platform
    const letter = (mac ? mac_key : key).toLowerCase()
    return `${shift ? "Shift+" : ""}Alt+${mac ? "Meta+" : ""}${letter}` as KeyCombination
  }

  /**
   * Whether the event is the given shortcut (see `key_combination()`). Keys
   * used to type characters are left alone: right Alt (AltGr), e.g. AltGr+C
   * types "ć" in Polish, and Option alone on macOS, e.g. ⌥C types "ć" in
   * Polish Pro. Physical keys are matched for other than Latin letters, so
   * that shortcuts work with any keyboard layout (see `core/keyboard`).
   */
  static matches(event: KeyboardEvent, shortcut: Shortcut): boolean {
    return matches(event, InputButton.key_combination(shortcut))
  }

  /**
   * Formats a shortcut for the platform, for people, e.g. "Shift+Alt+S" or
   * "⌥⇧⌘S" (in Apple's order), and for `aria-keyshortcuts`, e.g. "Shift+Alt+S"
   * or "Shift+Alt+Meta+S".
   */
  static format(shortcut: Shortcut): {text: string, aria: string} {
    const key_combination = InputButton.key_combination(shortcut)
    return {
      text: format(key_combination, {platform_specific: true}),
      aria: format_aria(key_combination),
    }
  }

  override render(): VNode {
    const {label, shortcuts=[], pressed, class: classes, ...attrs} = this.props
    const formatted = shortcuts.map((shortcut) => InputButton.format(shortcut))
    return (
      <button
        {...attrs}
        type="button"
        class={cls(input_button_css.input_button, classes)}
        tabIndex={-1}
        title={formatted.length != 0 ? `${label} (${formatted[0].text})` : label}
        aria-label={label}
        aria-keyshortcuts={formatted.length != 0 ? formatted.map(({aria}) => aria).join(" ") : undefined}
        aria-pressed={pressed}
        // Keep the focus in the input.
        onPointerDown={(event) => event.preventDefault()}
      >
        <div class={input_button_css.face}><div class={input_button_css.icon}/></div>
      </button>
    )
  }
}
