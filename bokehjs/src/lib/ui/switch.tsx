import type {Keys} from "core/dom"
import {Icon, cls} from "core/vdom"
import type {VNode, TargetedEvent} from "core/vdom"
import type {IconLike} from "models/common/kinds"
import * as switch_css from "styles/widgets/switch.css"

import type {HTMLAttributes} from "preact"
import {Component} from "preact"

/**
 * State of a switch: `true` (on), `false` (off) or `null` (indeterminate).
 */
export type SwitchState = boolean | null

export type SwitchControlProps = {
  icon?: IconLike | null
  on_toggle: () => void
}

/**
 * The visual part of a switch, i.e. an optional icon, a bar and a knob.
 *
 * State of the switch is represented by attributes of its host element
 * (see `SwitchControl.host_attrs()`), so that stylesheets can target e.g.
 * `:host(.bk-active) .bk-knob`. Use with `styles/widgets/switch.css`.
 */
export class SwitchControl extends Component<SwitchControlProps> {
  /**
   * Attributes of a switch's host element, i.e. state classes and ARIA.
   */
  static host_attrs(state: SwitchState, disabled: boolean): HTMLAttributes<HTMLDivElement> {
    return {
      class: cls(
        state == true ? switch_css.active : null,
        state == null ? switch_css.indeterminate : null,
        disabled ? switch_css.disabled : null,
      ),
      role: "switch",
      "aria-checked": state == null ? "mixed" : state ? "true" : "false",
    }
  }

  protected _on_key_down = (event: TargetedEvent<HTMLElement, KeyboardEvent>): void => {
    switch (event.key as Keys) {
      case "Enter":
      case " ": {
        event.preventDefault()
        this.props.on_toggle()
        break
      }
      default:
    }
  }

  render(): VNode {
    const {icon, on_toggle} = this.props
    return (
      <>
        {icon != null ? <Icon classes={switch_css.icon} icon={icon}></Icon> : null}
        <div class={switch_css.body} onClick={() => on_toggle()} onKeyDown={this._on_key_down}>
          <div class={switch_css.bar}></div>
          <div class={switch_css.knob} tabIndex={0}></div>
        </div>
      </>
    )
  }
}
