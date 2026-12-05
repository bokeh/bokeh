import {isArrayOf, isString} from "core/util/types"

export async function fetch_completions(url: string, term: string, signal: AbortSignal): Promise<string[]> {
  const endpoint = new URL(url, document.baseURI)
  endpoint.searchParams.set("term", term)
  const response = await fetch(endpoint, {credentials: "same-origin", signal})
  if (!response.ok) {
    throw new Error(`completion request failed: ${response.status}`)
  }
  const result: unknown = await response.json()
  if (!isArrayOf(result, isString)) {
    throw new Error("completion response must be a JSON array of strings")
  }
  return result
}
