import type {Keys} from "core/dom"
import {cls} from "core/vdom"
import type {VNode, TargetedEvent} from "core/vdom"
import {clamp} from "core/util/math"
import {isFunction} from "core/util/types"
import * as inputs_css from "styles/widgets/inputs.css"
import * as number_css from "styles/ui/number.css"

import type {Ref} from "preact"
import {Component} from "preact"

const {min, max, floor} = Math

const int_regex = /^[-+]?\d*$/
const float_regex = /^[-+]?\d*\.?\d*(?:(?:\d|\d.)[eE][-+]?)*\d*$/

/**
 * How values out of bounds (i.e. `low` and `high`) are handled. Either they
 * are clamped to bounds, or rejected, i.e. the value doesn't change.
 */
export type NumberBounds = "clamp" | "reject"

/**
 * When the mouse wheel changes the value: only when the control is focused,
 * also when it's hovered over, or never.
 */
export type WheelPolicy = "focused" | "hover" | "none"

export type NumberControlProps = {
  value: number | null
  on_change: (value: number | null) => void
  /** Whether integers or floats can be typed. */
  mode?: "int" | "float"
  /** Formats the value for display. */
  format?: (value: number) => string
  low?: number | null
  high?: number | null
  bounds?: NumberBounds
  /**
   * The step of arrow keys, step buttons and the mouse wheel. If `null`, then
   * the value can only be typed in and there are no step buttons.
   */
  step?: number | null
  /** The step of `PageUp` and `PageDown` keys (10 steps by default). */
  page_step?: number
  /**
   * Handles stepping by `delta` (e.g. `-step`) instead of the control, which
   * by default steps the value within bounds. This allows e.g. wrapping around
   * or carrying over to other values (like minutes to hours).
   */
  on_step?: (delta: number) => void
  /**
   * Whether step buttons do anything, e.g. they don't when the value is at
   * its bounds. Both are enabled by default.
   */
  can_increment?: boolean
  can_decrement?: boolean
  /** When the mouse wheel steps the value (`"focused"` by default). */
  wheel?: WheelPolicy
  /** How long (in ms) after the last wheel event a change is committed. */
  wheel_wait?: number
  /**
   * Called before a continuous change (e.g. holding a step button) starts,
   * which ends with a call to `on_commit`.
   */
  on_begin?: () => void
  /** Called when a change is complete, e.g. when a step button is released. */
  on_commit?: () => void
  on_key_up?: (event: TargetedEvent<HTMLInputElement, KeyboardEvent>) => void
  input_ref?: Ref<HTMLInputElement>
  id?: string
  name?: string
  placeholder?: string
  /** Accessible name of the input, if it's not labeled otherwise. */
  title?: string
  /** The value of the input's `aria-describedby`. */
  described_by?: string
  disabled?: boolean
  /**
   * Whether to render in its own frame with chevron step buttons, or (by
   * default) as parts of an input's layout.
   */
  framed?: boolean
}

type TimeoutHandle = ReturnType<typeof setTimeout>
type IntervalHandle = ReturnType<typeof setInterval>

/**
 * A text input of numbers with optional step buttons, i.e. a spinner. A value
 * can be stepped with arrow keys (`PageUp` and `PageDown` step by pages),
 * the mouse wheel (when focused) and step buttons, which repeat stepping
 * with an increasing rate when held down.
 *
 * By default renders an input and step buttons, which are meant to be placed
 * in an input's layout. Use with `styles/widgets/inputs.css`. If `framed`,
 * renders a standalone control instead. Use with `styles/ui/number.css`. Its
 * width can be adjusted with `--number-width` CSS variable (the input's width).
 */
export class NumberControl extends Component<NumberControlProps> {
  protected _input_el: HTMLInputElement | null = null

  /** The text shown for the current value. */
  protected _text: string = ""

  /** The last valid text of the input, to restore when an invalid character is entered. */
  protected _valid_text: string = ""

  /**
   * The latest value, including changes not rendered yet (e.g. when a step
   * button repeats quickly).
   */
  protected _value: number | null = null

  protected _timeout?: TimeoutHandle
  protected _interval?: IntervalHandle
  protected _wheel_timeout?: TimeoutHandle

  protected readonly _repeat_interval = 200

  protected _input_ref = (el: HTMLInputElement | null): void => {
    this._input_el = el
    this._update_text(true)
    const {input_ref} = this.props
    if (isFunction(input_ref)) {
      input_ref(el)
    } else if (input_ref != null) {
      input_ref.current = el
    }
  }

  protected _format(value: number | null): string {
    const {format = (value) => `${value}`} = this.props
    return value != null ? format(value) : ""
  }

  /**
   * Shows the current value. The input's text isn't rendered, because re-rendering
   * (e.g. when disabled) would reset the text the user is typing. It's set when the
   * input is mounted and when the formatted value changes.
   */
  protected _update_text(force: boolean = false): void {
    const text = this._format(this.props.value)
    if (force || text != this._text) {
      this._text = text
      this._valid_text = text
      if (this._input_el != null) {
        this._input_el.value = text
      }
    }
  }

  override componentDidUpdate(): void {
    this._update_text()
  }

  override componentWillUnmount(): void {
    this._stop(false)
    clearTimeout(this._wheel_timeout)
  }

  protected _within_bounds(value: number): number | null {
    const {low = null, high = null, bounds = "clamp"} = this.props
    if (bounds == "clamp") {
      return clamp(value, low ?? -Infinity, high ?? Infinity)
    } else if ((low != null && value < low) || (high != null && value > high)) {
      return null
    } else {
      return value
    }
  }

  protected _step_value(value: number | null, delta: number): number | null {
    const {low = null, high = null} = this.props
    if (value == null) {
      if (delta > 0) {
        return low ?? (high != null ? min(0, high) : 0)
      } else {
        return high ?? (low != null ? max(low, 0) : 0)
      }
    } else {
      return this._within_bounds(value + delta) ?? value
    }
  }

  protected _change(value: number | null): void {
    if (value != this._value) {
      this._value = value
      this.props.on_change(value)
    }
  }

  /** Steps the value by `delta`, e.g. `-step`. */
  increment(delta: number): void {
    if (delta == 0) {
      return
    }
    const {on_step} = this.props
    if (on_step != null) {
      on_step(delta)
    } else {
      this._change(this._step_value(this._value, delta))
    }
  }

  protected _commit(): void {
    this.props.on_commit?.()
  }

  /** Repeats stepping with an increasing rate while a step button is held down. */
  protected _start(sign: 1 | -1): void {
    clearInterval(this._interval)
    const {step} = this.props
    if (step == null) {
      return
    }
    let counter = 0
    const repeat = (delta: number) => {
      counter += 1
      if (counter % 5 == 0) {
        const quotient = floor(counter / 5)
        if (quotient < 10) {
          clearInterval(this._interval)
          this._interval = setInterval(() => repeat(delta), this._repeat_interval/(quotient + 1))
        } else if (quotient <= 13) {
          clearInterval(this._interval)
          this._interval = setInterval(() => repeat(delta*2), this._repeat_interval/10)
        }
      }
      this.increment(delta)
    }
    this._interval = setInterval(() => repeat(sign*step), this._repeat_interval)
  }

  protected _stop(commit: boolean = true): void {
    clearTimeout(this._timeout)
    clearInterval(this._interval)
    this._timeout = undefined
    this._interval = undefined
    if (commit) {
      this._commit()
    }
  }

  protected _can_step(sign: 1 | -1): boolean {
    const {can_increment = true, can_decrement = true} = this.props
    return sign == 1 ? can_increment : can_decrement
  }

  protected _on_button_down(event: MouseEvent, sign: 1 | -1): void {
    event.preventDefault() // keep the focus in the input
    const {step} = this.props
    if (step == null || !this._can_step(sign)) {
      return
    }
    this.props.on_begin?.()
    this.increment(sign*step)
    this._input_el?.focus()
    // while a button is held down, the value is stepped repeatedly
    this._timeout = setTimeout(() => this._start(sign), this._repeat_interval)
  }

  protected _on_key_down = (event: TargetedEvent<HTMLInputElement, KeyboardEvent>): void => {
    const {step} = this.props
    if (step == null) {
      return
    }
    const {page_step = 10*step} = this.props
    const delta = (() => {
      switch (event.key as Keys) {
        case "ArrowUp":   return step
        case "ArrowDown": return -step
        case "PageUp":    return page_step
        case "PageDown":  return -page_step
        default:          return null
      }
    })()
    if (delta != null) {
      event.preventDefault()
      this.props.on_begin?.()
      this.increment(delta)
    }
  }

  protected _on_key_up = (event: TargetedEvent<HTMLInputElement, KeyboardEvent>): void => {
    this._commit() // before e.g. submitting the value
    this.props.on_key_up?.(event)
  }

  protected _on_wheel = (event: TargetedEvent<HTMLElement, WheelEvent>): void => {
    const {step, wheel = "focused", wheel_wait = 100, disabled = false} = this.props
    if (step == null || wheel == "none" || disabled || event.deltaY == 0) {
      return
    }
    const input_el = this._input_el
    const root = input_el?.getRootNode() as Document | ShadowRoot | undefined
    if (wheel == "hover" || (input_el != null && root?.activeElement === input_el)) {
      event.preventDefault()
      this.props.on_begin?.()
      this.increment(event.deltaY > 0 ? -step : step)
    }
    // commit after the last wheel event
    clearTimeout(this._wheel_timeout)
    this._wheel_timeout = setTimeout(() => this._commit(), wheel_wait)
  }

  protected _on_input = (event: TargetedEvent<HTMLInputElement>): void => {
    const input_el = event.currentTarget
    const {mode = "int"} = this.props
    const regex = mode == "int" ? int_regex : float_regex
    const {selectionStart: start, selectionEnd: end} = input_el
    if (!regex.test(input_el.value)) { // an invalid character was entered
      const difflen = this._valid_text.length - input_el.value.length
      input_el.value = this._valid_text
      if (start != null && end != null) {
        input_el.setSelectionRange(start - 1, end + difflen)
      }
    } else {
      this._valid_text = input_el.value
    }
  }

  protected _on_change = (event: TargetedEvent<HTMLInputElement>): void => {
    const {value} = event.currentTarget
    if (value == "") {
      this._change(null)
    } else {
      const number = Number(value)
      if (!Number.isNaN(number)) {
        this._change(this._within_bounds(number) ?? this._value)
      }
    }
    this._commit()
  }

  protected _on_focus_out = (event: TargetedEvent<HTMLInputElement, FocusEvent>): void => {
    // discard any text that wasn't accepted
    event.currentTarget.value = this._text
    this._valid_text = this._text
    this._commit()
  }

  protected _step_button(sign: 1 | -1): VNode {
    const {disabled = false, framed = false} = this.props
    const classes = framed
      ? cls(number_css.step, sign == 1 ? number_css.up : number_css.down)
      : cls(inputs_css.spin_btn, sign == 1 ? inputs_css.spin_btn_up : inputs_css.spin_btn_down)
    return (
      <button
        type="button"
        class={classes}
        aria-label={sign == 1 ? "Increment" : "Decrement"}
        tabIndex={-1} // the input handles arrow keys
        disabled={disabled}
        // not `disabled`, because then releasing the button wouldn't be noticed, if it happens while it's held down
        aria-disabled={!disabled && !this._can_step(sign) ? "true" : undefined}
        onMouseDown={(event) => this._on_button_down(event, sign)}
        onMouseUp={() => this._stop()}
        onMouseLeave={() => this._stop()}
      />
    )
  }

  render(): VNode {
    const {value, mode = "int", step = null, id, name, placeholder, title, described_by, disabled = false, framed = false} = this.props
    this._value = value
    const input = (
      <input
        ref={this._input_ref}
        type="text"
        inputMode={mode == "int" ? "numeric" : "decimal"}
        id={id}
        name={name}
        aria-label={title}
        aria-describedby={described_by}
        class={framed ? number_css.number_input : inputs_css.input}
        disabled={disabled}
        placeholder={placeholder}
        onKeyDown={this._on_key_down}
        onKeyUp={this._on_key_up}
        onWheel={framed ? undefined : this._on_wheel}
        onChange={this._on_change}
        onInput={this._on_input}
        onFocusOut={this._on_focus_out}
      />
    )
    const buttons = step != null ? (
      <div class={framed ? number_css.steps : inputs_css.buttons}>
        {this._step_button(1)}
        {this._step_button(-1)}
      </div>
    ) : null
    if (framed) {
      // the whole frame handles the wheel, including step buttons
      return <div class={cls(number_css.number, disabled ? number_css.disabled : null)} onWheel={this._on_wheel}>{input}{buttons}</div>
    } else {
      return <>{input}{buttons}</>
    }
  }
}
