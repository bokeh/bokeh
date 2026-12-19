import * as numbro from "@bokeh/numbro"

import {InputWidgetView, InputWidget} from "./input_widget"
import {TickFormatter} from "../formatters/tick_formatter"
import type {VNode} from "core/vdom"
import {isString} from "core/util/types"
import {logger} from "core/logging"
import {clamp} from "core/util/math"
import type * as p from "core/properties"
import {NumberControl} from "ui/number"
import type {NumberControlProps} from "ui/number"

export class NumericInputView extends InputWidgetView {
  declare readonly model: NumericInput
  declare readonly signals: p.SignalsOf<NumericInput.Props>
  declare readonly values: NumericInput.Attrs

  /** Props of the number control specific to a kind of numeric input. */
  protected _control_props(): Partial<NumberControlProps> {
    return {bounds: "clamp"}
  }

  override component(): VNode {
    const {placeholder, name, mode, low, high, format} = this.values
    const pretty = format != null ? (value: number) => this.model.pretty(value) : undefined
    const InputLayout = this._input_layout
    return (
      <InputLayout>
        <NumberControl
          value={this.values.value}
          on_change={(value) => this.model.value = value}
          mode={mode}
          format={pretty}
          low={low}
          high={high}
          on_key_up={(event) => this._key_up(event)}
          input_ref={this._text_ref}
          id={this.input_id}
          name={name ?? undefined}
          placeholder={placeholder}
          described_by={this.described_by}
          disabled={this.is_disabled.value}
          {...this._control_props()}
        />
      </InputLayout>
    )
  }

  protected _key_up(event: KeyboardEvent): void {
    if (this._is_submit_key(event)) {
      this.submit()
    }
  }

  protected override get submitted_value(): string {
    const {value} = this.model
    return value != null ? `${value}` : ""
  }
}

export namespace NumericInput {
  export type Attrs = p.AttrsOf<Props>

  export type Props = InputWidget.Props & {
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

    this.define<NumericInput.Props>(({Enum, Nullable, Number, Or, Ref, Str}) => ({
      value:       [ Nullable(Number), null ],
      placeholder: [ Str, "" ],
      mode:        [ Enum("int", "float"), "int" ],
      format:      [ Nullable(Or(Str, Ref(TickFormatter))), null ],
      low:         [ Nullable(Number), null ],
      high:        [ Nullable(Number), null ],
    }))
  }

  override connect_signals(): void {
    super.connect_signals()

    // Keep the value within the new bounds. This is done by the model and not
    // its views, so that it doesn't depend on the model being displayed.
    const {low, high} = this.properties
    this.on_change([low, high], () => {
      const {value, low, high} = this
      if (low != null && high != null && low > high) {
        logger.warn(`${this}: invalid bounds, low (${low}) must not be greater than high (${high})`)
        return
      }
      if (value != null) {
        this.value = clamp(value, low ?? -Infinity, high ?? Infinity)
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
