import {InputWidget, InputWidgetView} from "./input_widget"
import type {VNode} from "core/vdom"
import {isString, isArray} from "core/util/types"
import {entries} from "core/util/object"
import {Unknown, Str, List, Tuple, Or, Dict} from "core/kinds"
import type {Infer} from "core/kinds"
import type * as p from "core/properties"
import * as inputs_css from "styles/widgets/inputs.css"

import {computed} from "@preact/signals"

const Value = Unknown
type Value = Infer<typeof Value>

const Label = Str
type Label = Infer<typeof Label>

const Options = List(Or(Label, Tuple(Value, Label)))
type Options = Infer<typeof Options>

const OptionsGroups = Dict(Options)
type OptionsGroups = Infer<typeof OptionsGroups>

const NotSelected = ""

export class SelectView extends InputWidgetView {
  declare readonly model: Select
  declare readonly signals: p.SignalsOf<Select.Props>
  declare readonly values: Select.Attrs

  /**
   * Normalizes an option to a value and its (localized) label. Labels are used
   * as values of `<option>` elements, so they are translated consistently.
   */
  protected _option(option: Options[number]): [Value, Label] {
    const [value, label] = isString(option) ? [option, option] : option
    return [value, this.tr(label)]
  }

  private _known_values = computed<Map<Value, Label>>(() => {
    const _known_values = new Map<Value, Label>()

    const _collect_values = (options: Options): void => {
      for (const option of options) {
        const [value, label] = this._option(option)
        _known_values.set(value, label)
      }
    }

    const {options} = this.values
    if (isArray(options)) {
      _collect_values(options)
    } else {
      for (const [, values] of entries(options)) {
        _collect_values(values)
      }
    }

    return _known_values
  })
  get known_values(): Map<Value, Label> {
    return this._known_values.value
  }

  private _selected_value = computed<string | undefined>(() => {
    return this.known_values.get(this.values.value)
  })
  get selected_value(): string | undefined {
    return this._selected_value.value
  }

  /**
   * A value of `<select>` that matches none of its options' labels. Setting it
   * deselects all options (`selectedIndex == -1`) when the model's value isn't
   * one of the options. Otherwise the browser would select the first option.
   */
  private _unmatched_value = computed<string>(() => {
    const labels = new Set(this.known_values.values())
    let value = ""
    while (labels.has(value)) {
      value += " "
    }
    return value
  })

  protected _build_options_or_optgroups(): VNode[] {
    const {selected_value} = this

    const build_options = (options: Options): VNode[] => {
      return options.map((option) => {
        const [value, label] = this._option(option)
        const selected = value == selected_value
        return <option value={label} selected={selected}>{label}</option>
      })
    }

    const {options} = this.values
    if (isArray(options)) {
      return build_options(options)
    } else {
      return entries(options).map(([label, values]) => <optgroup label={this.tr(label)}>{build_options(values)}</optgroup>)
    }
  }

  override component(): VNode {
    const {name} = this.values
    const disabled = this.is_disabled.value
    const {selected_value} = this

    const InputLayout = this._input_layout
    return (
      <InputLayout>
        <select
          id={this.input_id}
          aria-describedby={this.described_by}
          class={inputs_css.input}
          name={name ?? undefined}
          disabled={disabled}
          value={selected_value ?? this._unmatched_value.value}
          onChange={(event) => this.change_value(event.currentTarget)}
        >
          {this._build_options_or_optgroups()}
        </select>
      </InputLayout>
    )
  }

  change_value(select_el: HTMLSelectElement): void {
    const selected_label = select_el.value
    const found = [...this.known_values].find(([_, label]) => selected_label == label)
    const value = (() => {
      if (found == null) {
        return NotSelected
      } else {
        const [value, _] = found
        return value
      }
    })()
    this.model.value = value
  }
}

export namespace Select {
  export type Attrs = p.AttrsOf<Props>

  export type Props = InputWidget.Props & {
    value: p.Property<Value>
    options: p.Property<Options | OptionsGroups>
  }
}

export interface Select extends Select.Attrs {}

export class Select extends InputWidget {
  declare properties: Select.Props
  declare __view_type__: SelectView

  static {
    this.prototype.default_view = SelectView

    this.define<Select.Props>({
      value:   [ Value, NotSelected ],
      options: [ Or(Options, OptionsGroups), [], {localized: true} ],
    })
  }
}
