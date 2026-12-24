import {InputWidget, InputWidgetView} from "./input_widget"
import type * as p from "core/properties"

export abstract class TextLikeInputView extends InputWidgetView {
  declare readonly model: TextLikeInput
  declare readonly signals: p.SignalsOf<TextLikeInput.Props>
  declare readonly values: TextLikeInput.Attrs

  protected override get submitted_value(): string {
    return this.model.value
  }

  protected override get text_value(): string {
    return this.values.value
  }
}

export namespace TextLikeInput {
  export type Attrs = p.AttrsOf<Props>

  export type Props = InputWidget.Props & {
    value: p.Property<string>
    value_input: p.Property<string>
    placeholder: p.Property<string>
    max_length: p.Property<number | null>
  }
}

export interface TextLikeInput extends TextLikeInput.Attrs {}

export class TextLikeInput extends InputWidget {
  declare properties: TextLikeInput.Props
  declare __view_type__: TextLikeInputView

  static {
    this.define<TextLikeInput.Props>(({Int, Nullable, Str}) => ({
      value:       [ Str, "" ],
      value_input: [ Str, "", {readonly: true} ],
      placeholder: [ Str, "", {localized: true} ],
      max_length:  [ Nullable(Int), null ],
    }))
  }
}
