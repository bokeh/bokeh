import {CompletionsProvider} from "./completions_provider"
import type {FilterOptions, ProvidedCompletions} from "./completions"
import {isArrayOf, isString} from "core/util/types"
import {delay} from "core/util/defer"
import type * as p from "core/properties"

export namespace URLCompletions {
  export type Attrs = p.AttrsOf<Props>
  export type Props = CompletionsProvider.Props & {
    url: p.Property<string>
    delay: p.Property<number>
  }
}

export interface URLCompletions extends URLCompletions.Attrs {}

/** Fetches already filtered completions from an HTTP endpoint. */
export class URLCompletions extends CompletionsProvider {
  declare properties: URLCompletions.Props

  static {
    this.define<URLCompletions.Props>(({Int, NonNegative, Str}) => ({
      url: [ Str ],
      delay: [ NonNegative(Int), 200 ],
    }))
  }

  override async provide(term: string, options: Required<FilterOptions>, signal: AbortSignal): Promise<ProvidedCompletions> {
    if (term != "") {
      await delay(this.delay, signal)
    }
    const endpoint = new URL(this.url, document.baseURI)
    endpoint.searchParams.set("term", term)
    endpoint.searchParams.set("case_sensitive", `${options.case_sensitive}`)
    endpoint.searchParams.set("ignore_diacritics", `${options.ignore_diacritics}`)
    endpoint.searchParams.set("search_strategy", options.search_strategy)
    if (options.max_completions != null && this.filtered !== false) {
      endpoint.searchParams.set("max_completions", `${options.max_completions}`)
    }
    const response = await fetch(endpoint, {credentials: "same-origin", signal})
    if (!response.ok) {
      throw new Error(`completion request failed: ${response.status}`)
    }
    const result: unknown = await response.json()
    if (!isArrayOf(result, isString)) {
      throw new Error("completion response must be a JSON array of strings")
    }
    return {completions: result, filtered: true}
  }
}
