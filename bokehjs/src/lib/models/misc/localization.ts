import {Model} from "../../model"
import type * as p from "core/properties"
import type {Catalogs, Catalog, Message} from "core/l10n"
import {Localizer} from "core/l10n"
import type {Dict as DictT} from "core/types"
import {Str, Dict, Or, PartialStruct} from "core/kinds"
import {dict} from "core/util/object"

const PluralForms = PartialStruct({
  zero: Str,
  one: Str,
  two: Str,
  few: Str,
  many: Str,
  other: Str,
})

const Message = Or(Str, PluralForms)

export namespace Localization {
  export type Attrs = p.AttrsOf<Props>
  export type Props = Model.Props & {
    locale: p.Property<string | null>
    fallback: p.Property<string[]>
    catalogs: p.Property<DictT<DictT<Message>>>
  }
}

export interface Localization extends Localization.Attrs {}

/**
 * Configures the locale and user-provided translations of a document.
 */
export class Localization extends Model {
  declare properties: Localization.Props

  constructor(attrs?: Partial<Localization.Attrs>) {
    super(attrs)
  }

  static {
    this.define<Localization.Props>(({List, Nullable}) => ({
      locale: [ Nullable(Str), null ],
      fallback: [ List(Str), [] ],
      catalogs: [ Dict(Dict(Message)), {} ],
    }))
  }

  localizer(): Localizer {
    const catalogs: Catalogs = {}
    for (const [locale, messages] of dict(this.catalogs)) {
      const catalog: Catalog = {}
      for (const [msgid, message] of dict(messages)) {
        catalog[msgid] = message
      }
      catalogs[locale] = catalog
    }
    return new Localizer(this.locale, this.fallback, catalogs)
  }
}
