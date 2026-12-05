import {NumericInputView, NumericInput} from "./numeric_input"
import type * as p from "core/properties"
import type {NumberControlProps} from "ui/number"

export class SpinnerView extends NumericInputView {
  declare readonly model: Spinner
  declare readonly signals: p.SignalsOf<Spinner.Props>
  declare readonly values: Spinner.Attrs

  protected override _control_props(): Partial<NumberControlProps> {
    const {step, page_step_multiplier, wheel_wait} = this.values
    return {
      // values out of bounds are rejected, not clamped
      bounds: "reject",
      step,
      page_step: page_step_multiplier*step,
      wheel_wait,
      on_begin: () => this._begin_value_change(),
      on_commit: () => this._commit_value(),
    }
  }

  override remove(): void {
    this._commit_value()
    super.remove()
  }

  protected _begin_value_change(): void {
    if (this.model.has_callback_policy("value", "committed")) {
      this.model.document?.begin_sync_deferral(this.model, "value")
    }
  }

  protected _commit_value(): void {
    this.model.document?.request_sync_flush(this.model, "value", "committed")
  }
}

export namespace Spinner {
  export type Attrs = p.AttrsOf<Props>

  export type Props = NumericInput.Props & {
    step: p.Property<number>
    page_step_multiplier: p.Property<number>
    wheel_wait: p.Property<number>
  }
}

export interface Spinner extends Spinner.Attrs {}

export class Spinner extends NumericInput {
  declare properties: Spinner.Props
  declare __view_type__: SpinnerView

  static {
    this.prototype.default_view = SpinnerView

    this.define<Spinner.Props>(({Number}) => ({
      step:                 [ Number, 1 ],
      page_step_multiplier: [ Number, 10 ],
      wheel_wait:           [ Number, 100 ],
    }))

    this.override<Spinner.Props>({
      mode: "float",
    })
  }
}
