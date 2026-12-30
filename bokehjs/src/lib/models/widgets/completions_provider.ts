import {Model} from "../../model"
import type * as p from "core/properties"
import type {FilterOptions, ProvidedCompletions} from "./completions"

export namespace CompletionsProvider {
  export type Attrs = p.AttrsOf<Props>
  export type Props = Model.Props & {
    filtered: p.Property<boolean | null>
  }
}

export interface CompletionsProvider extends CompletionsProvider.Attrs {}

/**
 * A base class for providers of completions, e.g. computed from data or fetched
 * from a server, given the typed text and the search options.
 */
export abstract class CompletionsProvider extends Model {
  declare properties: CompletionsProvider.Props

  static {
    this.define<CompletionsProvider.Props>(({Bool, Nullable}) => ({
      filtered: [ Nullable(Bool), null ],
    }))
  }

  /**
   * Provides completions for `term` (see `ProvideCompletions`). `filtered`
   * overrides whether these are already filtered, unless it's `null`.
   */
  abstract provide(term: string, options: Required<FilterOptions>, signal: AbortSignal): ProvidedCompletions | Promise<ProvidedCompletions>
}
