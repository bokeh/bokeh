import {BaseText, BaseTextView} from "@bokehjs/models/text/base_text"
import type {Dict} from "@bokehjs/core/types"
import type {GraphicsBox} from "@bokehjs/core/graphics"
import {TextBox} from "@bokehjs/core/graphics"
import type * as p from "@bokehjs/core/properties"
//import {I18n} from "./i18n"

export class TranslatableTextView extends BaseTextView {
  declare model: TranslatableText
  translated_text: string
  text_box: TextBox

  override connect_signals(): void {
    super.connect_signals()

    const {text, options} = this.model.properties
    this.on_change(text, async () => {
      await this._build_text()
      this.parent.request_paint()
    })
    this.on_change(options, async () => {
      await this._build_text()
      this.parent.request_paint()
    })

    const {i18n} = this.model
    if (i18n != null) {
      this.connect(i18n.change_locale_config, async () => {
        await this._build_text()
        await this.parent.request_paint()
      })
    }
  }

  override async lazy_initialize(): Promise<void> {
    await super.lazy_initialize()
    await this._build_text()
  }

  override initialize(): void {
    super.initialize()
    this.text_box = new TextBox({text: this.model.text})
    this._has_finished = true
  }

  graphics(): GraphicsBox {
    return this.text_box
  }

  protected async _build_text(): Promise<void> {
    const {text, options, i18n} = this.model
    this.translated_text = i18n ? await i18n.t(text, options) : text
    this.text_box.text = this.translated_text
  }
}

export namespace TranslatableText {
  export type Attrs = p.AttrsOf<Props>
  export type Props = BaseText.Props & {
    options: p.Property<Dict<Dict<string | any>>>
    i18n: p.Property<any | null>
  }
}

export interface TranslatableText extends TranslatableText.Attrs {}

export class TranslatableText extends BaseText {
  declare properties: TranslatableText.Props
  declare __view_type__: TranslatableTextView

  constructor(attrs?: Partial<TranslatableText.Attrs>) {
    super(attrs)
  }

  static {
    this.prototype.default_view = TranslatableTextView

    this.define<TranslatableText.Props>(({Str, Dict, Any, Or, Nullable}) => ({
      options: [ Dict(Dict(Or(Str, Any))), {} ],
      i18n: [ Nullable(Any), null ], // TODO: I18n class not being recognized?
    }))
  }
}
