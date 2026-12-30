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
    this.connect(i18n.change_locale_config, async () => {
      await this._build_text()
      await this.parent.request_paint()
    })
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
    this.translated_text = await i18n.t(text, options)
    this.text_box.text = this.translated_text
  }
}

export namespace TranslatableText {
  export type Attrs = p.AttrsOf<Props>
  export type Props = BaseText.Props & {
    options: p.Property<Dict<Dict<string | any>>>
    i18n: p.Property<any>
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

    this.define<TranslatableText.Props>(({Str, Dict, Any, Or}) => ({
      options: [ Dict(Dict(Or(Str, Any))), {} ],
      i18n: [ Any ], // TODO: `Ref(I18n)` fails with Failed to mount Bokeh embed BokehMountError: failed to decode standalone Bokeh embed payload: Error: TranslatableText(B835469F88F74950A01CE44766887BB0).i18n given invalid value: I18n(p1006)
    }))
  }
}
