import {Icon, cls} from "core/vdom"
import type {VNode} from "core/vdom"
import type {ButtonType} from "core/enums"
import type {IconLike} from "models/common/kinds"
import * as buttons_css from "styles/buttons.css"
import * as toggle_css from "styles/ui/toggle.css"

import {Component} from "preact"

export type ToggleControlProps = {
  /** Icon of the current state. */
  icon?: IconLike | null
  /** Visible label of the current state. */
  label?: string | null
  /** Accessible name and tooltip, required if there's no visible label. */
  title?: string
  button_type?: ButtonType
  disabled?: boolean
  on_toggle: () => void
}

/**
 * A single button that represents the current one of a cycle of states
 * with an icon and/or a label, and advances to the next state when clicked.
 *
 * Use with `styles/buttons.css` and `styles/ui/toggle.css`.
 */
export class ToggleControl extends Component<ToggleControlProps> {
  render(): VNode {
    const {icon, label, title, button_type = "default", disabled = false, on_toggle} = this.props
    return (
      <button
        type="button"
        class={cls(buttons_css.btn, buttons_css[`btn_${button_type}` as const], toggle_css.toggle)}
        disabled={disabled}
        title={title}
        aria-label={label == null ? title : undefined}
        onClick={() => on_toggle()}>
        {icon != null ? <Icon classes={toggle_css.icon} icon={icon}></Icon> : null}
        {label != null ? <span class={toggle_css.label}>{label}</span> : null}
      </button>
    )
  }
}
