import {Transform} from "./transform"
import type * as p from "core/properties"
import type {Arrayable} from "core/types"
import type {LocaleAware} from "core/l10n"
import {isString} from "core/util/types"
import {map} from "core/util/arrayable"

export namespace Localize {
  export type Attrs = p.AttrsOf<Props>
  export type Props = Transform.Props & {
    context: p.Property<string | null>
  }
}

export interface Localize extends Localize.Attrs {}

/**
 * Translates data values (e.g. `Text` glyph's text or legend fields) using
 * the document's localization. Data isn't translated by default, because
 * data values often coincide with messages (e.g. `"May"` or names).
 */
export class Localize extends Transform<unknown, unknown> implements LocaleAware {
  declare properties: Localize.Props

  constructor(attrs?: Partial<Localize.Attrs>) {
    super(attrs)
  }

  static {
    this.define<Localize.Props>(({Nullable, Str}) => ({
      context: [ Nullable(Str), null ],
    }))
  }

  on_locale_change(): void {
    // Dependent glyphs observe this via `transformchange` and recompute.
    this.change.emit()
  }

  compute(x: unknown): unknown {
    if (isString(x)) {
      const {context} = this
      return this.tr(x, {key: context != null ? `${context}.${x}` : undefined})
    } else {
      return x
    }
  }

  v_compute(xs: Arrayable<unknown>): Arrayable<unknown> {
    return map(xs, (x) => this.compute(x))
  }
}
