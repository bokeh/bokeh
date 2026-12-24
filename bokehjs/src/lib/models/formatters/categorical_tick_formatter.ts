import {TickFormatter} from "./tick_formatter"
import type {LocaleAware} from "core/l10n"
import type * as p from "core/properties"

export namespace CategoricalTickFormatter {
  export type Attrs = p.AttrsOf<Props>

  export type Props = TickFormatter.Props
}

export interface CategoricalTickFormatter extends CategoricalTickFormatter.Attrs {}

/**
 * Formats factors for display, i.e. translates them. Factors themselves are
 * identities (e.g. in ranges and data), so they are never translated.
 */
export class CategoricalTickFormatter extends TickFormatter implements LocaleAware {
  declare properties: CategoricalTickFormatter.Props

  doFormat(ticks: string[], _opts: {loc: number}): string[] {
    return ticks.map((tick) => this.tr(tick))
  }

  on_locale_change(): void {
    this.change.emit()
  }
}
