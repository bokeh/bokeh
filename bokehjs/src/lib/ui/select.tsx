import type {Keys} from "core/dom"
import {Icon, cls} from "core/vdom"
import type {VNode, TargetedEvent} from "core/vdom"
import type {ButtonType} from "core/enums"
import type {IconLike} from "models/common/kinds"
import {DropPane} from "core/util/panes"
import {unique_id} from "core/util/string"
import * as buttons_css from "styles/buttons.css"
import * as panes_css from "styles/panes.css"
import * as select_css from "styles/ui/select.css"

import {Component, createRef} from "preact"

export type SelectOption = {
  /** Icon of the option, if shown. */
  icon?: IconLike | null
  /** Visible label of the option, if shown. */
  label?: string | null
  /** Accessible name and tooltip, required if there's no visible label. */
  title?: string
  /** Whether the option is shown, but can't be selected. */
  disabled?: boolean
}

/**
 * When the mouse wheel selects the previous or the next option (when the list
 * is closed): only when the control is focused, also when it's hovered over,
 * or never.
 */
export type SelectWheelPolicy = "focused" | "hover" | "none"

export type SelectControlProps = {
  options: SelectOption[]
  /** Index of the selected option, if any. */
  active: number | null
  /** Accessible name of the control. */
  title?: string
  button_type?: ButtonType
  disabled?: boolean
  /** When the mouse wheel changes the selection (`"focused"` by default). */
  wheel?: SelectWheelPolicy
  on_change: (i: number) => void
}

type SelectControlState = {
  open: boolean
  /** Index of the option highlighted with the keyboard or the pointer. */
  highlighted: number | null
}

/**
 * A non-native `<select>`-like control: a button showing the selected option,
 * which opens a list of options in a drop pane. Follows the WAI-ARIA
 * select-only combobox pattern: the focus stays on the button and options
 * are highlighted with the keyboard via `aria-activedescendant`.
 *
 * Use with `styles/buttons.css`, `styles/panes.css` and `styles/ui/select.css`.
 */
export class SelectControl extends Component<SelectControlProps, SelectControlState> {
  override state: SelectControlState = {open: false, highlighted: null}

  /** Ids must be unique within the shadow root, which may host other controls. */
  protected readonly _id = unique_id("select")

  protected readonly _button_ref = createRef<HTMLButtonElement>()

  protected _option_id(i: number): string {
    return `${this._id}-option-${i}`
  }

  get is_disabled(): boolean {
    return this.props.disabled ?? false
  }

  get is_open(): boolean {
    return this.state.open
  }

  open(highlighted: number | null = this.props.active): void {
    if (!this.is_disabled) {
      this.setState({open: true, highlighted})
    }
  }

  close = (): void => {
    this.setState({open: false, highlighted: null})
  }

  /**
   * The index of the first enabled option, starting from `i` in the given
   * direction, or `null` if there's none.
   */
  protected _find_enabled(i: number, direction: 1 | -1): number | null {
    const {options} = this.props
    for (; 0 <= i && i < options.length; i += direction) {
      if (!(options[i].disabled ?? false)) {
        return i
      }
    }
    return null
  }

  select(i: number): void {
    if (this.props.options[i].disabled ?? false) {
      return
    }
    this.close()
    if (!this.is_disabled) {
      this.props.on_change(i)
    }
  }

  override componentDidUpdate(): void {
    if (this.is_disabled && this.state.open) {
      this.close()
    }
  }

  protected _on_key_down = (event: TargetedEvent<HTMLButtonElement, KeyboardEvent>): void => {
    const {options, active} = this.props
    const {open, highlighted} = this.state
    const last = options.length - 1

    const key = event.key as Keys
    if (!open) {
      switch (key) {
        case "Enter":
        case " ":
        case "ArrowDown":
        case "ArrowUp": {
          event.preventDefault()
          this.open()
          break
        }
        case "Home": {
          event.preventDefault()
          this.open(this._find_enabled(0, 1))
          break
        }
        case "End": {
          event.preventDefault()
          this.open(this._find_enabled(last, -1))
          break
        }
        default:
      }
    } else {
      const current = highlighted ?? active
      // skips disabled options, or stays, if there's no enabled one in the given direction
      const move = (i: number, direction: 1 | -1) => {
        event.preventDefault()
        this.setState({highlighted: this._find_enabled(i, direction) ?? current})
      }
      switch (key) {
        case "ArrowDown": move(current == null ? 0 : current + 1, 1); break
        case "ArrowUp":   move(current == null ? last : current - 1, -1); break
        case "Home":      move(0, 1); break
        case "End":       move(last, -1); break
        case "Enter":
        case " ": {
          event.preventDefault()
          if (current != null) {
            this.select(current)
          } else {
            this.close()
          }
          break
        }
        case "Tab": {
          this.close()
          break
        }
        // Escape is handled by the drop pane
        default:
      }
    }
  }

  protected _on_wheel = (event: TargetedEvent<HTMLButtonElement, WheelEvent>): void => {
    const {options, active, wheel = "focused"} = this.props
    if (this.is_open || this.is_disabled || wheel == "none" || event.deltaY == 0 || options.length == 0) {
      return
    }
    const button = event.currentTarget
    const root = button.getRootNode() as Document | ShadowRoot
    if (wheel == "hover" || root.activeElement === button) {
      event.preventDefault()
      const direction = event.deltaY > 0 ? 1 : -1
      const start = direction == 1 ? 0 : options.length - 1
      const i = this._find_enabled(active == null ? start : active + direction, direction)
      if (i != null) {
        this.props.on_change(i)
      }
    }
  }

  protected _content(option: SelectOption): VNode {
    const {icon, label} = option
    return (
      <>
        {icon != null ? <Icon classes={select_css.icon} icon={icon}></Icon> : null}
        {label != null ? <span class={select_css.label}>{label}</span> : null}
      </>
    )
  }

  render(): VNode {
    const {options, active, title, button_type = "default", disabled = false} = this.props
    const {open, highlighted} = this.state
    const selected = active != null ? options[active] : null
    const listbox_id = `${this._id}-listbox`

    return (
      <div class={select_css.select}>
        <button
          ref={this._button_ref}
          type="button"
          class={cls(buttons_css.btn, buttons_css[`btn_${button_type}` as const], select_css.trigger)}
          role="combobox"
          aria-haspopup="listbox"
          aria-expanded={open ? "true" : "false"}
          aria-controls={listbox_id}
          aria-activedescendant={open && highlighted != null ? this._option_id(highlighted) : undefined}
          aria-label={title}
          title={selected?.title ?? title}
          disabled={disabled}
          onClick={() => open ? this.close() : this.open()}
          onKeyDown={this._on_key_down}
          onWheel={this._on_wheel}>
          <span class={select_css.values}>
            <span class={select_css.value}>
              {selected != null ? this._content(selected) : null}
            </span>
            {options.map((option) => (
              <span class={select_css.sizer} aria-hidden="true">{this._content(option)}</span>
            ))}
          </span>
          <span class={select_css.chevron}></span>
        </button>
        <DropPane
          open={open}
          on_dismiss={this.close}
          ignore={(event) => {
            const {current: button} = this._button_ref
            return button != null && event.composedPath().includes(button)
          }}
          on_mouse_down={(event) => event.preventDefault() /* keep the focus on the button */}
          placement="auto"
          class={cls(panes_css.drop_pane, select_css.listbox)}
          id={listbox_id}
          role="listbox"
          aria-label={title}>
          {options.map((option, i) => (
            <div
              id={this._option_id(i)}
              class={cls(select_css.option, i == highlighted ? select_css.highlighted : null)}
              role="option"
              aria-selected={i == active ? "true" : "false"}
              aria-disabled={option.disabled ?? false ? "true" : undefined}
              aria-label={option.label == null ? option.title : undefined}
              title={option.title}
              onPointerEnter={() => !(option.disabled ?? false) && this.setState({highlighted: i})}
              onClick={() => this.select(i)}>
              {this._content(option)}
            </div>
          ))}
        </DropPane>
      </div>
    )
  }
}
