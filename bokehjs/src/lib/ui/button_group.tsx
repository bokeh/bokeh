import type {Keys} from "core/dom"
import {Icon, cls} from "core/vdom"
import type {VNode, TargetedEvent} from "core/vdom"
import type {ButtonType, Orientation} from "core/enums"
import type {IconLike} from "models/common/kinds"
import * as buttons_css from "styles/buttons.css"
import * as button_group_css from "styles/ui/button_group.css"

import {Component} from "preact"

export type ButtonGroupOption = {
  /** Icon of the option, if shown. */
  icon?: IconLike | null
  /** Visible label of the option, if shown. */
  label?: string | null
  /** Accessible name and tooltip, required if there's no visible label. */
  title?: string
}

export type ButtonGroupControlProps = {
  options: ButtonGroupOption[]
  /** Index of the selected option, if any. */
  active: number | null
  /** Accessible name of the whole group. */
  title?: string
  button_type?: ButtonType
  orientation?: Orientation
  disabled?: boolean
  on_change: (i: number) => void
}

/**
 * A group of buttons, of which at most one is selected, i.e. a segmented
 * control. Follows the WAI-ARIA radio group pattern: there's one tab stop
 * and arrow keys (and Home/End) select and focus another option.
 *
 * Use with `styles/buttons.css` and `styles/ui/button_group.css`.
 */
export class ButtonGroupControl extends Component<ButtonGroupControlProps> {
  protected _on_key_down = (event: TargetedEvent<HTMLButtonElement, KeyboardEvent>, i: number): void => {
    const {options, on_change} = this.props
    const n = options.length

    const j = (() => {
      switch (event.key as Keys) {
        case "ArrowLeft":
        case "ArrowUp":    return (i - 1 + n) % n
        case "ArrowRight":
        case "ArrowDown":  return (i + 1) % n
        case "Home":       return 0
        case "End":        return n - 1
        default:           return null
      }
    })()

    if (j != null) {
      event.preventDefault()
      const button = event.currentTarget.parentElement?.children[j]
      if (button instanceof HTMLElement) {
        button.focus()
      }
      on_change(j)
    }
  }

  render(): VNode {
    const {options, active, title, button_type = "default", orientation = "horizontal", disabled = false, on_change} = this.props
    // The selected option is the tab stop, or the first one if none is selected.
    const tab_stop = active ?? 0

    const buttons = options.map(({icon, label, title}, i) => {
      const selected = i == active
      return (
        <button
          type="button"
          role="radio"
          aria-checked={selected ? "true" : "false"}
          class={cls(
            buttons_css.btn,
            buttons_css[`btn_${button_type}` as const],
            button_group_css.option,
            selected ? buttons_css.active : null,
          )}
          disabled={disabled}
          tabIndex={i == tab_stop ? 0 : -1}
          title={title}
          aria-label={label == null ? title : undefined}
          onClick={() => on_change(i)}
          onKeyDown={(event) => this._on_key_down(event, i)}>
          {icon != null ? <Icon classes={button_group_css.icon} icon={icon}></Icon> : null}
          {label != null ? <span class={button_group_css.label}>{label}</span> : null}
        </button>
      )
    })

    return (
      <div
        class={cls(buttons_css.btn_group, buttons_css[orientation])}
        role="radiogroup"
        aria-label={title}
        aria-disabled={disabled ? "true" : undefined}>
        {buttons}
      </div>
    )
  }
}
