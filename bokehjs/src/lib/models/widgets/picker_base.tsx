import {InputWidget, InputWidgetView} from "./input_widget"
import type {StyleSheetLike} from "core/dom"
import type {VNode} from "core/vdom"
import {cls} from "core/vdom"
import {bind} from "core/class"
import {CalendarPosition} from "core/enums"
import {DropPane} from "core/util/panes"
import * as pickers_css from "styles/widgets/pickers.css"
import * as calendar_css from "styles/ui/calendar.css"
import * as time_css from "styles/ui/time.css"
import type * as p from "core/properties"

import * as inputs_css from "styles/widgets/inputs.css"
import * as panes_css from "styles/panes.css"
import * as buttons_css from "styles/buttons.css"
import * as select_css from "styles/ui/select.css"
import * as number_css from "styles/ui/number.css"

import type {TargetedEvent, TargetedKeyboardEvent} from "preact"
import {createRef} from "preact"
import {signal} from "@preact/signals"

/**
 * Base view of date and time pickers: a text input showing the picked value,
 * which can also be typed in, and a pane with the picker's controls (e.g. a
 * calendar), which drops down from the input or is shown inline.
 */
export abstract class PickerBaseView extends InputWidgetView {
  declare readonly model: PickerBase
  declare readonly signals: p.SignalsOf<PickerBase.Props>
  declare readonly values: PickerBase.Attrs

  protected readonly _input_ref = createRef<HTMLInputElement>()
  protected readonly _pane_ref = createRef<HTMLDivElement>()

  /**
   * Whether picker's pane is open (always shown when inline).
   */
  readonly is_open = signal<boolean>(false)

  override stylesheets(): StyleSheetLike[] {
    // calendar's controls are buttons, selects and inputs (included by input widgets)
    return [...super.stylesheets(), panes_css.default, buttons_css.default, select_css.default, number_css.default, calendar_css.default, time_css.default, pickers_css.default]
  }

  override connect_signals(): void {
    super.connect_signals()
    this.effect(() => {
      if (this.is_disabled.value) {
        this.close()
      }
    })
  }

  /**
   * The picked value formatted for display, e.g. using `date_format`.
   */
  protected abstract _format_value(): string

  /**
   * Updates the value from text typed by the user. Returns `false` if the
   * text isn't valid.
   */
  protected abstract _parse_value(text: string): boolean

  /**
   * Picker's controls, e.g. a calendar.
   */
  protected abstract _controls(): VNode

  /**
   * Called when the pane is closed, e.g. to discard an incomplete selection.
   */
  protected _on_close(): void {}

  open(): void {
    if (!this.model.inline && !this.is_disabled.peek() && !this.is_open.peek()) {
      this.is_open.value = true
    }
  }

  @bind
  close(): void {
    if (this.is_open.peek()) {
      this.is_open.value = false
      this._on_close()
    }
  }

  /**
   * Moves the focus to picker's controls, e.g. to the focused day of a calendar.
   */
  focus_controls(): void {
    this.open()
    // wait for the pane to be shown
    requestAnimationFrame(() => {
      this._pane_ref.current?.querySelector<HTMLElement>("[tabindex='0'], input")?.focus()
    })
  }

  /**
   * Controls are a separate component, so that interacting with them doesn't
   * re-render the input, which would reset any text typed in it.
   */
  @bind
  protected _controls_component(): VNode {
    return this._controls()
  }

  override component(): VNode {
    const {inline, position} = this.values
    const disabled = this.is_disabled.value
    const text = this._format_value()

    const Controls = this._controls_component
    const after = inline ? (
      <div ref={this._pane_ref} class={pickers_css.inline}>
        <Controls/>
      </div>
    ) : (
      <DropPane
        open={this.is_open.value}
        on_dismiss={this.close}
        ignore={this.el}
        placement={position}
        align="auto"
        class={cls(panes_css.drop_pane, pickers_css.pane)}
      >
        <div ref={this._pane_ref}>
          <Controls/>
        </div>
      </DropPane>
    )

    const InputLayout = this._input_layout
    return (
      <InputLayout after={after}>
        <input
          ref={this._input_ref}
          type="text"
          id={this.input_id}
          class={inputs_css.input}
          value={text}
          disabled={disabled}
          autocomplete="off"
          aria-haspopup="dialog"
          aria-expanded={inline ? undefined : this.is_open.value}
          onClick={() => this.open()}
          onFocus={() => this.open()}
          onKeyDown={this._key_down}
          onChange={this._change}
        />
      </InputLayout>
    )
  }

  @bind
  protected _key_down(event: TargetedKeyboardEvent<HTMLInputElement>): void {
    switch (event.key) {
      case "ArrowDown": {
        event.preventDefault()
        this.focus_controls()
        break
      }
      case "Enter": {
        this._commit_text(event.currentTarget)
        break
      }
      case "Tab": {
        this.close()
        break
      }
    }
  }

  @bind
  protected _change(event: TargetedEvent<HTMLInputElement>): void {
    this._commit_text(event.currentTarget)
  }

  /**
   * Applies typed text, or reverts it if it isn't valid.
   */
  protected _commit_text(input_el: HTMLInputElement): void {
    const text = input_el.value.trim()
    if (!this._parse_value(text)) {
      input_el.value = this._format_value()
    }
  }
}

export namespace PickerBase {
  export type Attrs = p.AttrsOf<Props>

  export type Props = InputWidget.Props & {
    position: p.Property<CalendarPosition>
    inline:   p.Property<boolean>
  }
}

export interface PickerBase extends PickerBase.Attrs {}

export abstract class PickerBase extends InputWidget {
  declare properties: PickerBase.Props
  declare __view_type__: PickerBaseView

  static {
    this.define<PickerBase.Props>(({Bool}) => {
      return {
        position: [ CalendarPosition, "auto" ],
        inline:   [ Bool, false ],
      }
    })
  }
}
