import {TextLikeInput, TextLikeInputView} from "./text_like_input"
import type {VNode} from "core/vdom"
import type * as p from "core/properties"
import {InlineStyleSheet} from "core/dom"
import * as inputs_css from "styles/widgets/inputs.css"

export class TextAreaInputView extends TextLikeInputView {
  declare readonly model: TextAreaInput
  declare readonly signals: p.SignalsOf<TextAreaInput.Props>
  declare readonly values: TextAreaInput.Attrs

  /**
   * Minimum size of a (vertically) resizable widget, so that it can't be
   * shrunk below its natural size (i.e. its title and `rows` lines of text).
   */
  protected readonly _min_size = new InlineStyleSheet("", "min_size")

  override computed_stylesheets(): InlineStyleSheet[] {
    return [...super.computed_stylesheets(), this._min_size]
  }

  override connect_signals(): void {
    super.connect_signals()
    this.effect(() => {
      const {resizable, min_height} = this.values
      const vertically = resizable === true || resizable == "both" || resizable == "height"
      if (vertically && min_height == null) {
        this._min_size.replace(`${this.host_selector} { min-height: min-content; }`)
      } else {
        this._min_size.clear()
      }
    })
  }

  override component(): VNode {
    const {rows, cols} = this.signals
    const placeholder = this.tr(this.model.properties.placeholder)
    const disabled = this.is_disabled.value
    const {max_length} = this.values
    const InputLayout = this._input_layout
    return (
      <InputLayout>
        <textarea
          ref={this._text_ref}
          id={this.input_id}
          aria-describedby={this.described_by}
          class={inputs_css.input}
          disabled={disabled}
          placeholder={placeholder}
          maxLength={max_length ?? undefined}
          rows={rows}
          cols={cols}
          onChange={(event) => this.model.value = event.currentTarget.value}
          onInput={(event) => this.model.value_input = event.currentTarget.value}
        />
      </InputLayout>
    )
  }
}

export namespace TextAreaInput {
  export type Attrs = p.AttrsOf<Props>

  export type Props = TextLikeInput.Props & {
    cols: p.Property<number>
    rows: p.Property<number>
  }
}

export interface TextAreaInput extends TextAreaInput.Attrs {}

export class TextAreaInput extends TextLikeInput {
  declare properties: TextAreaInput.Props
  declare __view_type__: TextAreaInputView

  static {
    this.prototype.default_view = TextAreaInputView

    this.define<TextAreaInput.Props>(({Int}) => ({
      cols: [ Int, 20 ],
      rows: [ Int, 2 ],
    }))

    this.override<TextAreaInput.Props>({
      max_length: 500,
    })
  }
}
