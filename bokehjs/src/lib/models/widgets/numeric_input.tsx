import * as numbro from "@bokeh/numbro"

import {InputWidgetView, InputWidget, PrefixSuffixCommon} from "./input_widget"
import {TickFormatter} from "../formatters/tick_formatter"
import type {VNode} from "core/vdom"
import {ValueSubmit} from "core/bokeh_events"
import {isString} from "core/util/types"
import {assert} from "core/util/assert"
import type * as p from "core/properties"
import * as inputs_css from "styles/widgets/inputs.css"

import type {TargetedKeyboardEvent, TargetedWheelEvent, TargetedFocusEvent} from "preact"
import {createRef} from "preact"
import {computed, effect} from "@preact/signals"

const {max, min} = Math

const int_regex = /^[-+]?\d*$/
const float_regex = /^[-+]?\d*\.?\d*(?:(?:\d|\d.)[eE][-+]?)*\d*$/

export class NumericInputView extends InputWidgetView {
  declare readonly model: NumericInput
  declare readonly signals: p.SignalsOf<NumericInput.Props>
  declare readonly values: NumericInput.Attrs

  /**
   * The last valid text of the input, to restore when an invalid character is entered.
   */
  protected old_value: string = ""

  protected readonly input_ref = createRef<HTMLInputElement>()

  override connect_signals(): void {
    super.connect_signals()

    // Rendering resets the input's text to the formatted value, so keep track of it.
    this._disposers.push(effect(() => {
      this.old_value = this.format_value
    }))
  }

  private _format_value = computed<string>(() => {
    const {value} = this.values
    return value != null ? this.model.pretty(value) : ""
  })
  get format_value(): string {
    return this._format_value.value
  }

  protected _buttons?(): VNode

  override component(): VNode {
    const {disabled, placeholder} = this.signals
    const {prefix, suffix, name, mode} = this.values
    const {format_value} = this

    const input_filter = (() => {
      const regex = mode == "int" ? int_regex : float_regex
      return (value: string) => regex.test(value)
    })()

    const InputLayout = this._input_layout
    return (
      <InputLayout prefix={prefix} suffix={suffix}>
        <input
          ref={this.input_ref}
          type="text"
          id={this.input_id}
          class={inputs_css.input}
          name={name ?? undefined}
          disabled={disabled}
          value={format_value}
          placeholder={placeholder}
          onKeyDown={(event) => this._key_down(event)}
          onKeyUp={(event) => this._key_up(event)}
          onWheel={(event) => this._wheel(event)}
          onChange={(event) => this.change_value(event.currentTarget)}
          onInput={(event) => this.filter_value(event.currentTarget, input_filter)}
          onFocusOut={(event) => this._focus_out(event)}
        />
        {this._buttons != null ? <div class={inputs_css.buttons}>{this._buttons()}</div> : null}
      </InputLayout>
    )
  }

  protected _key_down(_event: TargetedKeyboardEvent<HTMLInputElement>): void {}

  protected _wheel(_event: TargetedWheelEvent<HTMLInputElement>): void {}

  protected _focus_out(event: TargetedFocusEvent<HTMLInputElement>): void {
    event.currentTarget.value = this.format_value
  }

  protected _key_up(event: TargetedKeyboardEvent<HTMLInputElement>): void {
    if (event.key == "Enter" && !event.shiftKey && !event.ctrlKey && !event.altKey) {
      this.model.trigger_event(new ValueSubmit(event.currentTarget.value))
    }
  }

  bound_value(value: number): number {
    const {low, high} = this.model
    value = low != null ? max(low, value) : value
    value = high != null ? min(high, value) : value
    return value
  }

  change_value(input_el: HTMLInputElement): void {
    const {value} = input_el
    const num = value != "" ? this.bound_value(Number(value)) : null

    if (num == null) {
      this.model.value = null
    } else if (!Number.isNaN(num)) {
      this.model.value = num
    }
  }

  filter_value(input_el: HTMLInputElement, input_filter: (value: string) => boolean): void {
    const {selectionStart: start, selectionEnd: end} = input_el
    if (!input_filter(input_el.value)) { // an invalid character is entered
      const difflen = this.old_value.length - input_el.value.length
      input_el.value = this.old_value
      if (start != null && end != null) {
        input_el.setSelectionRange(start-1, end + difflen)
      }
    } else {
      this.old_value = input_el.value
    }
  }
}

export namespace NumericInput {
  export type Attrs = p.AttrsOf<Props>

  export type Props = InputWidget.Props & PrefixSuffixCommon.Props & {
    value: p.Property<number | null>
    placeholder: p.Property<string>
    mode: p.Property<"int" | "float">
    format: p.Property<string | TickFormatter | null>
    low: p.Property<number | null>
    high: p.Property<number | null>
  }
}

export interface NumericInput extends NumericInput.Attrs {}

export class NumericInput extends InputWidget {
  declare properties: NumericInput.Props
  declare __view_type__: NumericInputView

  static {
    this.prototype.default_view = NumericInputView

    this.define<PrefixSuffixCommon.Props>(PrefixSuffixCommon.define)
    this.define<NumericInput.Props>(({Float, Str, Enum, Ref, Or, Nullable}) => ({
      value:       [ Nullable(Float), null ],
      placeholder: [ Str, "" ],
      mode:        [ Enum("int", "float"), "int" ],
      format:      [ Nullable(Or(Str, Ref(TickFormatter))), null ],
      low:         [ Nullable(Float), null ],
      high:        [ Nullable(Float), null ],
    }))
  }

  override connect_signals(): void {
    super.connect_signals()

    // Keep the value within the new bounds. This is done by the model and not
    // its views, so that it doesn't depend on the model being displayed.
    this.connect(this.properties.low.change, () => {
      const {value, low, high} = this
      if (low != null && high != null) {
        assert(low <= high, "Invalid bounds, low must be inferior to high")
      }
      if (value != null && low != null && value < low) {
        this.value = low
      }
    })
    this.connect(this.properties.high.change, () => {
      const {value, low, high} = this
      if (low != null && high != null) {
        assert(high >= low, "Invalid bounds, high must be superior to low")
      }
      if (value != null && high != null && value > high) {
        this.value = high
      }
    })
  }

  protected _formatter(value: number, format: string | TickFormatter): string {
    if (isString(format)) {
      return numbro.format(value, format)
    } else {
      return format.doFormat([value], {loc: 0})[0]
    }
  }

  pretty(value: number): string {
    const format = this.properties.format.signal.value
    if (format != null) {
      return this._formatter(value, format)
    } else {
      return `${value}`
    }
  }
}
