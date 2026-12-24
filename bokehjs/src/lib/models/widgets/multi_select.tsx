import {InputWidget, InputWidgetView} from "./input_widget"
import type {VNode} from "core/vdom"
import type * as p from "core/properties"
import {isString} from "core/util/types"
import * as inputs_css from "styles/widgets/inputs.css"

export class MultiSelectView extends InputWidgetView {
  declare readonly model: MultiSelect
  declare readonly signals: p.SignalsOf<MultiSelect.Props>
  declare readonly values: MultiSelect.Attrs

  override component(): VNode {
    const {name, options} = this.values
    const {size} = this.signals
    const disabled = this.is_disabled.value

    const selection = new Set(this.values.value)
    const children = options.map((option) => {
      const [value, label] = (() => {
        if (isString(option)) {
          return [option, option] as const
        } else {
          return option
        }
      })()
      const selected = selection.has(value)
      return <option value={value} selected={selected}>{this.tr(label)}</option>
    })

    const InputLayout = this._input_layout
    return (
      <InputLayout>
        <select
          multiple={true}
          id={this.input_id}
          aria-describedby={this.described_by}
          class={inputs_css.input}
          name={name ?? undefined}
          disabled={disabled}
          size={size}
          onChange={(event) => this.change_value(event.currentTarget)}
        >
          {children}
        </select>
      </InputLayout>
    )
  }

  change_value(select_el: HTMLSelectElement): void {
    this.model.value = [...select_el.selectedOptions].map((option) => option.value)

    // The new value may have been changed again (e.g. reverted by a callback), and then the
    // next render may not differ from the previous one, so preact wouldn't update the options.
    const selection = new Set(this.model.value)
    for (const option of select_el.options) {
      option.selected = selection.has(option.value)
    }
  }
}

export namespace MultiSelect {
  export type Attrs = p.AttrsOf<Props>

  export type Props = InputWidget.Props & {
    value: p.Property<string[]>
    options: p.Property<(string | [string, string])[]>
    size: p.Property<number>
  }
}

export interface MultiSelect extends MultiSelect.Attrs {}

export class MultiSelect extends InputWidget {
  declare properties: MultiSelect.Props
  declare __view_type__: MultiSelectView

  static {
    this.prototype.default_view = MultiSelectView

    this.define<MultiSelect.Props>(({Int, List, Or, Str, Tuple}) => ({
      value:   [ List(Str), [] ],
      options: [ List(Or(Str, Tuple(Str, Str))), [], {localized: true} ],
      size:    [ Int, 4 ], // 4 is the HTML default
    }))
  }
}
