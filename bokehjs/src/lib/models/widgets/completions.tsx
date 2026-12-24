import type {VNode} from "core/vdom"
import {cls} from "core/vdom"
import {unique_id} from "core/util/string"
import {isArray, isArrayOf, isBoolean, isFunction, isIterable, isPlainObject, isString} from "core/util/types"
import {logger} from "core/logging"
import {take} from "core/util/iterator"
import {clamp} from "core/util/math"
import {is_equal} from "core/util/eq"
import type {Align, Placement} from "core/util/panes"
import {DropPane} from "core/util/panes"
import {strip_diacritics} from "core/util/diacritics"
import {delay} from "core/util/defer"
import {fuzzy_match, bonus_of} from "./fuzzy"
import {InputButton} from "ui/input_button"
import {InputButtonGroup} from "ui/input_button_group"
import type {Shortcut} from "ui/input_button"
import {Enum} from "core/kinds"
import type {Infer} from "core/kinds"
import {Bool, Int, List, NonNegative, Nullable, Or, Positive, Ref as RefOf, Str} from "core/kinds"
import type * as p from "core/properties"
import {CustomJS} from "../callbacks/customjs"
import {CompletionsProvider} from "./completions_provider"
import type {Model} from "../../model"

import * as dropdown_css from "styles/dropdown.css"
import * as completions_css from "styles/completions.css"

import {signal, computed} from "@preact/signals"
import type {JSX, Ref, TargetedEvent, TargetedKeyboardEvent} from "preact"
import {useCallback, useLayoutEffect, useMemo, useRef} from "preact/hooks"
import type {Translator} from "core/l10n"
import {verbatim} from "core/l10n"

const {max} = Math

export const SearchStrategy = Enum("includes", "starts_with", "ends_with", "regex", "fuzzy")
export type SearchStrategy = Infer<typeof SearchStrategy>

/** Buttons switching search options, named after the options they switch. */
export const SearchButton = Enum("case_sensitive", "ignore_diacritics", "search_strategy")
export type SearchButton = Infer<typeof SearchButton>

/**
 * Shortcuts of search buttons: Alt+C, Alt+D, and Alt+S and Shift+Alt+S
 * (backwards), and ⌥⌘C, ⌥⌘A, and ⌥⌘S and ⌥⇧⌘S on macOS, where ⌥⌘D shows
 * and hides the Dock.
 */
const search_shortcuts: {[button in SearchButton]: Shortcut[]} = {
  case_sensitive: [{key: "C"}],
  ignore_diacritics: [{key: "D", mac_key: "A"}],
  search_strategy: [{key: "S"}, {key: "S", shift: true}],
}

/**
 * Properties of models offering completions, e.g. `AutocompleteInput` and
 * `StringEditor`. Define them with `this.define(CompletionsCommon)`.
 */
export namespace CompletionsCommon {
  export type Props = {
    completions: p.Property<string[] | CompletionsProvider | CustomJS>
    min_characters: p.Property<number>
    max_completions: p.Property<number | null>
    case_sensitive: p.Property<boolean>
    ignore_diacritics: p.Property<boolean>
    search_strategy: p.Property<SearchStrategy>
    dropdown_button: p.Property<boolean>
    search_buttons: p.Property<SearchButton[]>
  }
}

export const CompletionsCommon: p.DefineOf<CompletionsCommon.Props> = {
  completions: [ Or(List(Str), RefOf(CompletionsProvider), RefOf(CustomJS)), [] ],
  min_characters: [ NonNegative(Int), 2 ],
  max_completions: [ Nullable(Positive(Int)), null ],
  case_sensitive: [ Bool, false ],
  ignore_diacritics: [ Bool, true ],
  search_strategy: [ SearchStrategy, "includes" ],
  dropdown_button: [ Bool, false ],
  search_buttons: [ List(SearchButton), ["case_sensitive", "search_strategy"] ],
}

export type FilterOptions = {
  case_sensitive?: boolean
  /**
   * Whether letters without diacritics match letters with diacritics, e.g. "s"
   * matches "ś" and "l" matches "ł", but not vice versa. Enabled by default.
   */
  ignore_diacritics?: boolean
  search_strategy?: SearchStrategy
  max_completions?: number | null
}

/**
 * A part of a completion matching the typed text, as `[start, end)`.
 */
export type MatchRange = [start: number, end: number]

/**
 * Finds the parts of a completion matching the typed text, or returns `null`
 * if the completion doesn't match. The parts may be empty, e.g. if a regular
 * expression matched an empty string.
 */
export type Matcher = (text: string) => MatchRange[] | null

/**
 * Matching of completions against a term: `test()` tells whether a completion
 * matches, which is all that filtering needs, and `find()` also tells where,
 * which highlighting needs (only for completions that are shown). Completions
 * are ordered by `rank()`, if given, which scores matching completions.
 */
type Search = {
  test: (text: string) => boolean
  find: Matcher
  rank?: (text: string) => number | null
}

/**
 * Returns a function finding the parts of a completion matching `term`, or
 * `null` if the completion doesn't match. Use this to match many completions
 * against the same term.
 */
export function completion_matcher(term: string, options: FilterOptions = {}): Matcher {
  return search(term, options).find
}

function search(term: string, options: FilterOptions): Search {
  const {case_sensitive=true, ignore_diacritics=true, search_strategy="includes"} = options
  const matching = char_matching(term, case_sensitive, ignore_diacritics)
  switch (search_strategy) {
    case "regex": {
      // A pattern that isn't valid (yet), e.g. `(a|` while typing `(a|b)`, is
      // matched literally (like in browsers' devtools), so that the list of
      // completions doesn't flicker while typing.
      return regex_search(term, case_sensitive, ignore_diacritics) ?? text_search(matching, "includes")
    }
    case "fuzzy": {
      return fuzzy_search(matching)
    }
    default: {
      return text_search(matching, search_strategy)
    }
  }
}

function is_ascii(text: string): boolean {
  return /^[\x00-\x7f]*$/.test(text)
}

/**
 * A character of a text with its combining marks, if any (e.g. "s\u0301"),
 * and where it is in the text, as `[start, end)`.
 */
type Char = {text: string, start: number, end: number}

function code_units_of(text: string): Char[] {
  return Array.from({length: text.length}, (_, i) => ({text: text[i], start: i, end: i + 1}))
}

function chars_of(text: string): Char[] {
  if (is_ascii(text)) {
    return code_units_of(text)
  }
  // A character followed by combining marks, or combining marks at the start.
  return Array.from(text.matchAll(/[^\p{M}]\p{M}*|\p{M}+/gsu), (match) => {
    const start = match.index
    return {text: match[0], start, end: start + match[0].length}
  })
}

/**
 * A character of a term, normalized, and whether it has no diacritics.
 */
type TermChar = {exact: string, base: boolean}

/**
 * A character of a completion, normalized, also without diacritics.
 */
type TextChar = Char & {exact: string, stripped: string}

/**
 * Matching of characters of a completion to characters of a term, respecting
 * case sensitivity and diacritics. A character of the term without diacritics
 * matches a character of a completion without diacritics, if diacritics are
 * ignored, otherwise it matches only the same character.
 *
 * As this is slow, completions are first matched as whole strings, folded (i.e.
 * normalized and possibly without diacritics), which completions must match to
 * match at all, and which is sufficient if the term has no diacritics.
 */
type CharMatching = {
  term: TermChar[]
  folded_term: string
  /** Whether the term has diacritics, which have to match exactly. */
  has_diacritics: boolean
  ignore_diacritics: boolean
  fold: (text: string) => string
  chars: (text: string) => TextChar[]
  matches: (term_char: TermChar, char: TextChar) => boolean
}

function char_matching(term: string, case_sensitive: boolean, ignore_diacritics: boolean): CharMatching {
  // "Σ" is "ς" in lower case at the end of a word, otherwise "σ", so don't
  // distinguish these, because the end of a term may be the middle of a word.
  const normalize_case = case_sensitive ? (text: string) => text : (text: string) => text.toLowerCase().replaceAll("ς", "σ")
  const normalize = (text: string) => normalize_case(text.normalize("NFC"))
  const strip = (text: string) => normalize_case(strip_diacritics(text))
  const fold = ignore_diacritics ? strip : normalize

  const term_chars = chars_of(term).map(({text}) => {
    const exact = normalize(text)
    return {exact, base: !ignore_diacritics || exact == strip(text)}
  })

  return {
    term: term_chars,
    folded_term: fold(term),
    has_diacritics: term_chars.some((char) => !char.base),
    ignore_diacritics,
    fold,
    chars: (text) => {
      return chars_of(text).map((char) => {
        // Normalization and diacritics don't apply to ASCII characters, which are
        // usual, so skip these.
        const ascii = char.text.length == 1 && char.text.charCodeAt(0) < 128
        const exact = ascii ? normalize_case(char.text) : normalize(char.text)
        const stripped = ascii || !ignore_diacritics ? exact : strip(char.text)
        return {...char, exact, stripped}
      })
    },
    matches: ignore_diacritics ?
      (term_char, char) => term_char.exact == (term_char.base ? char.stripped : char.exact) :
      (term_char, char) => term_char.exact == char.exact,
  }
}

function regex_search(pattern: string, case_sensitive: boolean, ignore_diacritics: boolean): Search | null {
  let regex: RegExp
  try {
    regex = new RegExp(pattern, case_sensitive ? "u" : "iu")
  } catch {
    return null
  }
  const exec = (text: string): MatchRange | null => {
    const match = regex.exec(text)
    return match == null ? null : [match.index, match.index + match[0].length]
  }
  const ranges = (range: MatchRange | null): MatchRange[] | null => {
    return range == null ? null : range[0] == range[1] ? [] : [range]
  }
  if (!ignore_diacritics) {
    return {test: (text) => regex.test(text), find: (text) => ranges(exec(text))}
  }
  // A pattern can't be matched one-way, i.e. its letters without diacritics
  // matching letters with them, so a completion is matched as it is and
  // without diacritics, which positions are then mapped to the completion.
  return {
    test: (text) => regex.test(text) || regex.test(strip_diacritics(text)),
    find: (text) => {
      const direct = exec(text)
      if (direct != null) {
        return ranges(direct)
      }
      let stripped = ""
      const starts: number[] = []
      const ends: number[] = []
      for (const char of chars_of(text)) {
        const base = strip_diacritics(char.text)
        for (let i = 0, n = base.length; i < n; i++) {
          starts.push(char.start)
          ends.push(char.end)
        }
        stripped += base
      }
      const range = exec(stripped)
      if (range == null) {
        return null
      }
      const [start, end] = range
      return start == end ? [] : ranges([starts[start], ends[end - 1]])
    },
  }
}

type TextStrategy = "starts_with" | "ends_with" | "includes" | "equals"

/**
 * Returns where `term` is in `text` given `strategy`, or -1.
 */
function find_in(strategy: TextStrategy): (text: string, term: string) => number {
  switch (strategy) {
    case "starts_with": return (text, term) => text.startsWith(term) ? 0 : -1
    case "ends_with":   return (text, term) => text.endsWith(term) ? text.length - term.length : -1
    case "includes":    return (text, term) => text.indexOf(term)
    case "equals":      return (text, term) => text == term ? 0 : -1
  }
}

function text_search(matching: CharMatching, strategy: TextStrategy): Search {
  const {term, folded_term, has_diacritics, fold, chars: chars_of, matches} = matching
  const n = term.length
  const find_folded = find_in(strategy)

  const find = (text: string): MatchRange[] | null => {
    const chars = chars_of(text)
    const matches_at = (offset: number) => {
      for (let i = 0; i < n; i++) {
        if (!matches(term[i], chars[offset + i])) {
          return false
        }
      }
      return true
    }
    const find_offset = () => {
      const last = chars.length - n
      switch (strategy) {
        case "starts_with": return last >= 0 && matches_at(0) ? 0 : -1
        case "ends_with":   return last >= 0 && matches_at(last) ? last : -1
        case "equals":      return last == 0 && matches_at(0) ? 0 : -1
        case "includes": {
          for (let offset = 0; offset <= last; offset++) {
            if (matches_at(offset)) {
              return offset
            }
          }
          return -1
        }
      }
    }
    const offset = find_offset()
    if (offset == -1) {
      return null
    } else if (n == 0) {
      return []
    } else {
      return [[chars[offset].start, chars[offset + n - 1].end]]
    }
  }

  return {
    test: (text) => find_folded(fold(text), folded_term) != -1 && (!has_diacritics || find(text) != null),
    find,
  }
}

/**
 * Whether characters of `term` appear in `text` in the same order.
 */
function is_subsequence(term: string, text: string): boolean {
  const n = term.length
  let i = 0
  for (let j = 0, m = text.length; i < n && j < m; j++) {
    if (text[j] == term[i]) {
      i++
    }
  }
  return i == n
}

function fuzzy_search(matching: CharMatching): Search {
  const {term, folded_term, has_diacritics, ignore_diacritics, fold, chars: chars_of, matches} = matching

  /**
   * The best match of the term in a completion, with the positions of matching
   * characters (if asked for) as ranges of the completion.
   */
  const match = (text: string, positions: boolean): {score: number, ranges: MatchRange[]} | null => {
    // Completions must match folded to match at all, which is fast to check.
    const folded = fold(text)
    if (!is_subsequence(folded_term, folded)) {
      return null
    }

    // If characters of the text are code units (i.e. it has no combining marks
    // and no surrogate pairs) and folding didn't change its length, then each
    // character of the folded text is the folded character of the text, which
    // is faster to use than to prepare characters of the text. Unless characters
    // of the term with diacritics are matched exactly, which needs these.
    let m: number
    let matches_at: (i: number, j: number) => boolean
    let char_at: (j: number) => string
    let range_of: (j: number) => MatchRange
    if ((!has_diacritics || !ignore_diacritics) && folded.length == text.length && !/[\p{M}\u{10000}-\u{10FFFF}]/u.test(text)) {
      m = text.length
      matches_at = (i, j) => term[i].exact == folded[j]
      char_at = (j) => text[j]
      range_of = (j) => [j, j + 1]
    } else {
      const chars = chars_of(text)
      m = chars.length
      matches_at = (i, j) => matches(term[i], chars[j])
      char_at = (j) => chars[j].text
      range_of = (j) => [chars[j].start, chars[j].end]
    }

    // Bonuses are needed only where characters match, which is usually rare.
    const bonuses = new Float64Array(m).fill(NaN)
    const bonus = (j: number) => {
      const value = bonuses[j]
      return !isNaN(value) ? value : bonuses[j] = bonus_of(j == 0 ? null : char_at(j - 1), char_at(j))
    }

    const result = fuzzy_match({n: term.length, m, matches: matches_at, bonus}, positions)
    if (result == null) {
      return null
    }

    // Merge consecutive matching characters into ranges.
    const ranges: MatchRange[] = []
    for (const j of result.positions) {
      const [start, end] = range_of(j)
      const last = ranges.at(-1)
      if (last != null && last[1] == start) {
        last[1] = end
      } else {
        ranges.push([start, end])
      }
    }
    return {score: result.score, ranges}
  }

  const rank = (text: string) => match(text, false)?.score ?? null

  return {
    test: (text) => rank(text) != null,
    rank,
    find: (text) => match(text, true)?.ranges ?? null,
  }
}

/**
 * Finds the parts of `text` matching `term`, given the same options as
 * `filter_completions()`. Returns `null` if `text` doesn't match.
 */
export function match_completion(text: string, term: string, options: FilterOptions = {}): MatchRange[] | null {
  return completion_matcher(term, options)(text)
}

/**
 * Selects completions matching `term`, preserving their order, unless the
 * search strategy ranks them (i.e. `"fuzzy"`), in which case the best matches
 * come first (and equally good ones in their order).
 */
export function filter_completions(completions: Iterable<string>, term: string, options: FilterOptions = {}): string[] {
  const {max_completions=null} = options
  const {test, rank} = search(term, options)

  if (rank != null) {
    const ranked: {text: string, score: number}[] = []
    for (const text of completions) {
      const score = rank(text)
      if (score != null) {
        ranked.push({text, score})
      }
    }
    // The sort is stable, so equally good matches keep their order.
    ranked.sort((a, b) => b.score - a.score)
    const selected = ranked.map(({text}) => text)
    return max_completions != null ? selected.slice(0, max_completions) : selected
  }

  const selected = function* () {
    for (const text of completions) {
      if (test(text)) {
        yield text
      }
    }
  }()

  return max_completions != null ? [...take(selected, max_completions)] : [...selected]
}

/**
 * Returns the index of the completion equal to `term`, preferably the same,
 * otherwise given the search options, or -1 if there's none.
 */
function index_of_equal(completions: string[], term: string, options: FilterOptions): number {
  const index = completions.indexOf(term)
  if (index != -1 || term == "") {
    return index
  }
  const {case_sensitive=true, ignore_diacritics=true} = options
  const {test} = text_search(char_matching(term, case_sensitive, ignore_diacritics), "equals")
  return completions.findIndex(test)
}

/**
 * State of a list of completions offered by a combobox, i.e. its items, whether
 * the list is shown and which item is highlighted. This is shared between all
 * inputs offering completions, which differ only in when and which completions
 * they offer and how they handle a selected completion.
 */
export class CompletionsList {
  readonly items = signal<string[]>([])
  /** Finds the part of a completion to highlight, if any. */
  readonly highlight = signal<Matcher | null>(null)
  readonly open = signal<boolean>(false)
  /** The index of the highlighted completion, or -1 if none is highlighted. */
  readonly hover_index = signal<number>(0)
  /**
   * Whether a completion is highlighted when the list is shown or its items
   * change, i.e. the one equal to the current text, or the first one. Otherwise
   * none is, until navigated with the keyboard.
   */
  preselect: boolean = true
  /** The index of the completion to highlight with `preselect`. */
  protected _preferred_index: number = 0
  /** Whether completions are being searched for, e.g. by a slow provider. */
  readonly searching = signal<boolean>(false)
  /** The completion to commit if the combobox loses focus, after `dismiss()`. */
  dismissed: string | null = null
  /**
   * Whether the highlighted completion was picked with arrow keys, instead of
   * being highlighted by default or with the mouse.
   */
  picked: boolean = false
  /** Matches the current text, if the offered completions are for a previous one. */
  protected _outdated: Matcher | null = null

  /** The highlighted completion, if the list is shown. */
  readonly active = computed<string | null>(() => {
    return this.open.value ? this.items.value[this.hover_index.value] ?? null : null
  })

  /** The ID of the highlighted option, i.e. the combobox' `aria-activedescendant`. */
  readonly active_id = computed<string | null>(() => {
    return this.active.value != null ? this.option_id(this.hover_index.value) : null
  })

  /**
   * The completion to commit, i.e. the highlighted one, unless it's offered for
   * a previous text and doesn't match the current one.
   */
  get choice(): string | null {
    if (!this.open.peek()) {
      return this.dismissed
    }
    const active = this.active.peek()
    if (active != null && this._outdated != null && this._outdated(active) == null) {
      return null
    }
    return active
  }

  constructor(readonly menu_id: string) {}

  /** The lowest index that can be highlighted, where -1 is the typed text. */
  protected get _min_index(): number {
    return this.preselect ? 0 : -1
  }

  /** The index highlighted by default. */
  protected get _default_index(): number {
    return this.preselect ? this._preferred_index : -1
  }

  protected _highlight_default(): void {
    this.hover_index.value = this._default_index
    this.picked = false
  }

  option_id(index: number): string {
    return `${this.menu_id}-option-${index}`
  }

  /**
   * Replaces the offered completions and shows them, unless there are none.
   * Optionally with a function finding the part of a completion to highlight,
   * e.g. the typed text, and with the index of the completion equal to it, or -1,
   * which is highlighted instead of the first one.
   */
  update(items: string[], highlight: Matcher | null = null, equal_index: number = -1): void {
    this.searching.value = false
    this._outdated = null
    this.highlight.value = highlight
    const preferred_index = max(equal_index, 0)
    const preferred_changed = preferred_index != this._preferred_index
    this._preferred_index = preferred_index
    if (!is_equal(items, this.items.peek())) {
      this.items.value = items
      this._highlight_default() // the hovered completion may be gone
    } else if (preferred_changed || this.hover_index.peek() < this._min_index) {
      this._highlight_default() // the latter if `preselect` was enabled
    }
    if (items.length == 0) {
      this.hide()
    } else {
      this.show()
    }
  }

  show(): void {
    if (!this.open.peek() && this.items.peek().length != 0) {
      this.open.value = true
      this._highlight_default()
    }
  }

  hide(): void {
    this.open.value = false
    this.searching.value = false
    this.dismissed = null
    this.picked = false
    this._outdated = null
  }

  /**
   * Hides the list when pressing the mouse outside of it. Usually the combobox
   * loses focus next, which commits the completion highlighted until now, the
   * same as when leaving with `Tab`.
   */
  dismiss(): void {
    const {choice, picked} = this
    this.hide()
    this.dismissed = choice
    this.picked = picked
  }

  /**
   * Marks that the offered completions are for a previous text, until updated.
   * They stay shown, but only these matching the current text can be committed,
   * unless highlighted with arrow keys since. See `update()` for `equal_index`.
   */
  outdate(matcher: Matcher, equal_index: number = -1): void {
    this._outdated = matcher
    const preferred_index = max(equal_index, 0)
    if (preferred_index != this._preferred_index) {
      this._preferred_index = preferred_index
      this._highlight_default()
    }
  }

  /**
   * Marks that none of the offered completions can be committed, until updated,
   * e.g. because the value has changed. Call this as soon as that happens, as
   * the combobox may lose focus before it's rendered with the changes.
   */
  invalidate(): void {
    this.dismissed = null
    if (this.open.peek()) {
      this._outdated = () => null
    }
  }

  /**
   * Updates the highlight after `preselect` changed, unless a completion was
   * picked with arrow keys.
   */
  update_preselect(): void {
    if (!this.picked) {
      this.dismissed = null
      this._highlight_default()
    }
  }

  /** Marks that completions are being searched for, until updated or hidden. */
  search(): void {
    this.searching.value = true
  }

  hover(index: number): void {
    const n = this.items.peek().length
    if (this.open.peek() && n != 0) {
      const new_index = clamp(index, this._min_index, n - 1)
      if (new_index != this.hover_index.peek()) {
        this.hover_index.value = new_index
        this.picked = false
      }
    }
  }

  /**
   * Handles navigation keys. Returns `true` if the key was consumed, so that
   * the owner can prevent its default action or further propagation.
   */
  navigate(key: string): boolean {
    if (!this.open.peek()) {
      return false
    }
    switch (key) {
      case "ArrowUp": {
        this._outdated = null
        this.hover(this.hover_index.peek() - 1)
        this.picked = true
        return true
      }
      case "ArrowDown": {
        this._outdated = null
        this.hover(this.hover_index.peek() + 1)
        this.picked = true
        return true
      }
      case "Escape": {
        this.hide()
        return true
      }
      default:
        return false
    }
  }
}

/**
 * A completion with its part matching the typed text marked.
 */
function CompletionText({text, ranges}: {text: string, ranges: MatchRange[] | null}): VNode {
  if (ranges == null || ranges.length == 0) {
    return <>{text}</>
  }
  const parts: (string | VNode)[] = []
  let end = 0
  for (const [start, range_end] of ranges) {
    parts.push(text.slice(end, start))
    parts.push(<mark class={completions_css.completion_match}>{text.slice(start, range_end)}</mark>)
    end = range_end
  }
  parts.push(text.slice(end))
  return <>{parts}</>
}

export type CompletionsMenuProps = {
  list: CompletionsList
  on_select: (text: string) => void
  /** Called after the menu was dismissed by the user (see `CompletionsList.dismiss()`). */
  on_dismiss?: () => void
  /** Element (e.g. the combobox and its toggle) or a predicate, which don't dismiss the menu. */
  ignore?: Element | ((event: UIEvent) => boolean)
  placement?: Placement | "auto"
  align?: Align | "auto"
  /** See `DropPaneProps.top_layer`. */
  top_layer?: boolean
  class?: string
}

/**
 * A listbox of completions. Its owner has to provide `styles/dropdown.css`
 * and `styles/completions.css`.
 */
export function CompletionsMenu(props: CompletionsMenuProps): VNode {
  const {list, on_select} = props
  const items = list.items.value
  const hover_index = list.hover_index.value
  const open = list.open.value
  const highlight = list.highlight.value
  const searching = list.searching.value

  // Keep the highlighted option visible when navigating with the keyboard. This
  // scrolls only the menu, unlike `scrollIntoView()`, which would also scroll its
  // ancestors (e.g. a data table).
  const active_ref = useRef<HTMLDivElement>(null)
  useLayoutEffect(() => {
    const {current: option_el} = active_ref
    const menu_el = option_el?.parentElement
    if (!open || option_el == null || menu_el == null) {
      return
    }
    const top = option_el.offsetTop
    const bottom = top + option_el.offsetHeight
    if (top < menu_el.scrollTop) {
      menu_el.scrollTop = top
    } else if (bottom > menu_el.scrollTop + menu_el.clientHeight) {
      menu_el.scrollTop = bottom - menu_el.clientHeight
    }
  }, [open, hover_index, items])

  return (
    <DropPane
      open={open}
      on_dismiss={() => {
        list.dismiss()
        props.on_dismiss?.()
      }}
      // Keep the focus in the combobox when choosing a completion.
      on_mouse_down={(event) => event.preventDefault()}
      ignore={props.ignore}
      placement={props.placement ?? "auto"}
      align={props.align}
      top_layer={props.top_layer}
      class={cls(dropdown_css.menu, props.class)}
      id={list.menu_id}
      role="listbox"
      aria-busy={searching}
    >
      {items.map((text, i) => (
        <div
          ref={i == hover_index ? active_ref : undefined}
          id={list.option_id(i)}
          role="option"
          aria-selected={i == hover_index}
          class={cls(i == hover_index ? dropdown_css.active : null)}
          onClick={() => on_select(text)}
          // Without `preselect`, only clicking picks a completion (`:hover` highlights it).
          onMouseOver={() => list.preselect && list.hover(i)}
        ><CompletionText text={text} ranges={highlight?.(text) ?? null}/></div>
      ))}
    </DropPane>
  )
}

/** Labels of the search strategy button, describing the current strategy. */
/** Messages, which are translated with `tr()` where they are used. */
const strategy_labels: {[K in SearchStrategy]: string} = {
  includes: "Includes pattern",
  starts_with: "Starts with pattern",
  ends_with: "Ends with pattern",
  regex: "Matches a regex",
  fuzzy: "Fuzzy match",
}

/**
 * The search strategy following `strategy` in the order of `SearchStrategy`,
 * or preceding it if `backwards`, wrapping around.
 */
function next_strategy(strategy: SearchStrategy, backwards: boolean = false): SearchStrategy {
  const strategies = [...SearchStrategy]
  const {length} = strategies
  const i = strategies.indexOf(strategy)
  return strategies[(i + (backwards ? length - 1 : 1)) % length]
}

/**
 * Whether a key is used by an input method editor (IME), e.g. `Enter` choosing
 * a candidate. Safari ends the composition before `keydown` of such a key, which
 * then can be recognized only by its key code.
 */
function is_composing(event: KeyboardEvent): boolean {
  return event.isComposing || event.keyCode == 229
}

/** How long to wait for a provider, before showing that completions are being searched for. */
const searching_delay = 200

/**
 * Completions given by a provider. By default, they're candidates, which are
 * filtered and ordered like a fixed list, so all search options apply. With
 * `filtered`, they're already filtered and ordered according to the options,
 * and are offered as they are. Either way, at most `max_completions` of them.
 */
export type ProvidedCompletions = Iterable<string> | {completions: Iterable<string>, filtered?: boolean}

/**
 * Provides completions for the text of an input (`term`), e.g. computed or
 * fetched from a server, given the search options, which the provider may
 * apply (see `ProvidedCompletions`). `signal` is aborted when completions are
 * no longer needed, e.g. because the text has changed since.
 */
export type ProvideCompletions = (term: string, options: Required<FilterOptions>, signal: AbortSignal) =>
  ProvidedCompletions | Promise<ProvidedCompletions>

function is_provided_completions(obj: unknown): obj is ProvidedCompletions {
  if (isArrayOf(obj, isString)) {
    return true
  } else if (isPlainObject(obj)) {
    const {completions, filtered} = obj
    return isArrayOf(completions, isString) && (filtered === undefined || isBoolean(filtered))
  } else {
    return false
  }
}

/**
 * Completions of a model, i.e. a fixed list, or a function calling a
 * `CompletionsProvider`, or a `CustomJS` callback with the model as `cb_obj`
 * and `{term, options, signal}` as `cb_data`, which returns an array of
 * strings, or `{completions, filtered}` (see `ProvidedCompletions`), or a
 * promise of either. The function is the same until `completions` are replaced,
 * which tells `Combobox` when to offer completions again.
 */
export function completions_of(model: CompletionsModel): string[] | ProvideCompletions {
  const {completions} = model
  if (isArray(completions)) {
    return completions
  }
  const cached = providers.get(model)
  if (cached?.completions == completions) {
    return cached.provide
  }
  const provide = provider_of(model, completions)
  providers.set(model, {completions, provide})
  return provide
}

type CompletionsModel = Model & {completions: string[] | CompletionsProvider | CustomJS}

const providers = new WeakMap<CompletionsModel, {completions: CompletionsProvider | CustomJS, provide: ProvideCompletions}>()

function provider_of(model: CompletionsModel, completions: CompletionsProvider | CustomJS): ProvideCompletions {
  if (completions instanceof CompletionsProvider) {
    // Whether completions are filtered can be overridden by the provider's model.
    const override = (provided: ProvidedCompletions): ProvidedCompletions => {
      const {filtered} = completions
      if (filtered == null) {
        return provided
      }
      return {completions: isIterable(provided) ? provided : provided.completions, filtered}
    }
    return (term, options, signal) => {
      const provided = completions.provide(term, options, signal)
      return provided instanceof Promise ? provided.then(override) : override(provided)
    }
  } else {
    return async (term, options, signal) => {
      const result = await completions.execute(model, {term, options, signal})
      if (!is_provided_completions(result)) {
        throw new Error(`expected an array of strings or {completions, filtered}, got ${result}`)
      }
      return result
    }
  }
}

type InputAttributes = Omit<JSX.InputHTMLAttributes<HTMLInputElement>,
  "ref" | "type" | "role" | "value" | "autocomplete" | "list" | "children">

export type ComboboxProps = InputAttributes & FilterOptions & {
  /**
   * All completions, or a provider of them, filtered by the text of the input.
   * A provider is called whenever completions are offered. When replaced,
   * completions being offered are updated, so don't create a new provider on
   * each render.
   */
  completions: string[] | ProvideCompletions
  /**
   * Whether to offer completions (default). Otherwise this is a plain text
   * input. Switching this keeps the input element, so also its text and focus.
   */
  enabled?: boolean
  /**
   * The value committed by the owner, if any. The owner puts it into the input
   * itself, but when it changes, then completions offered for the previous text
   * are dropped, so that they can't replace the new value.
   */
  committed?: string
  /** The number of characters to type before completions are offered. */
  min_characters?: number
  /**
   * The state of the list of completions, if the owner needs it, e.g. to
   * commit the highlighted completion. Otherwise the combobox has its own.
   */
  list?: CompletionsList
  /**
   * Whether to highlight the completion equal to the text, or the first one if
   * there's none, so that `Enter` selects it (default). Otherwise `Enter` keeps the typed text, unless a completion
   * was highlighted with arrow keys.
   */
  preselect?: boolean
  input_ref?: Ref<HTMLInputElement>
  /** Called after a completion was put into the input. */
  on_select?: (text: string) => void
  /**
   * Called when the combobox loses focus, if its text has changed or a completion
   * was picked with arrow keys (see `CompletionsList.choice`). Unlike with
   * `onChange`, moving between the input and its buttons doesn't count.
   */
  on_change?: (text: string) => void
  /** Whether to show a button that toggles the list of completions. */
  toggle?: boolean
  /**
   * Buttons to show, in the given order, switching `case_sensitive` and
   * `ignore_diacritics`, and cycling through search strategies, also with
   * keyboard shortcuts (see `search_shortcuts`), if any button is shown. New
   * values are reported to `on_case_sensitive`, `on_ignore_diacritics` and
   * `on_search_strategy`. The owner is expected to pass them back.
   */
  search_buttons?: SearchButton[]
  on_case_sensitive?: (case_sensitive: boolean) => void
  on_ignore_diacritics?: (ignore_diacritics: boolean) => void
  on_search_strategy?: (search_strategy: SearchStrategy) => void
  /** Whether to offer completions when the input gets focus. */
  open_on_focus?: boolean
  /** See `DropPaneProps`. */
  placement?: Placement | "auto"
  align?: Align | "auto"
  top_layer?: boolean
  /** Translates internal strings, e.g. labels of buttons (default: verbatim). */
  tr?: Translator
}

/**
 * A text input offering completions (an ARIA combobox), followed by optional
 * buttons and by the list of completions. These are rendered as siblings, so
 * that the owner provides the layout (e.g. a flex box), which is also the anchor
 * of the list. The owner has to provide `styles/dropdown.css` and
 * `styles/completions.css`.
 *
 * Keys meant for the list (arrows, `Enter` when a completion is highlighted,
 * `Escape` when the list is shown) don't propagate, so the combobox can live in
 * a widget handling these keys itself, e.g. a data table. Other keys are passed
 * to `onKeyDown`.
 *
 * Search buttons and the toggle are reachable with arrow keys from the end of the
 * text (see `InputButtonGroup`). While any of them has focus, the list stays open
 * and is still controlled with the keyboard.
 *
 * The input is uncontrolled, i.e. its value isn't managed by this component,
 * so that re-rendering doesn't reset what the user typed.
 */
export function Combobox(props: ComboboxProps): VNode {
  const {
    tr=verbatim,
    completions,
    enabled=true,
    committed,
    case_sensitive: _case_sensitive,
    ignore_diacritics: _ignore_diacritics,
    search_strategy: _search_strategy,
    max_completions: _max_completions,
    min_characters: _min_characters,
    list: _list,
    preselect=true,
    input_ref,
    on_select: _on_select,
    on_change: _on_change,
    toggle=false,
    search_buttons=[],
    on_case_sensitive: _on_case_sensitive,
    on_ignore_diacritics: _on_ignore_diacritics,
    on_search_strategy: _on_search_strategy,
    open_on_focus: _open_on_focus,
    placement,
    align,
    top_layer,
    onKeyUp: _on_key_up,
    ...attributes
  } = props

  const own_list = useMemo(() => new CompletionsList(unique_id()), [])
  const list = props.list ?? own_list
  // Whether the user has just cleared the text, which is to be committed then,
  // so no completion is highlighted until navigated with arrow keys.
  const cleared_ref = useRef(false)
  list.preselect = preselect && !cleared_ref.current

  // Keep the latest props, so that handlers don't have to be recreated.
  const props_ref = useRef(props)
  props_ref.current = props

  const el_ref = useRef<HTMLInputElement | null>(null)
  const set_ref = useCallback((el: HTMLInputElement | null) => {
    el_ref.current = el
    if (isFunction(input_ref)) {
      input_ref(el)
    } else if (input_ref != null) {
      input_ref.current = el
    }
  }, [input_ref])

  // The input, its buttons and the list share their parent.
  const is_inside = (target: EventTarget | null): boolean => {
    const parent = el_ref.current?.parentElement
    return parent != null && target instanceof Node && parent.contains(target)
  }
  const has_focus = (): boolean => {
    const root = el_ref.current?.getRootNode() as Document | ShadowRoot | undefined
    return is_inside(root?.activeElement ?? null)
  }

  // The text when the combobox got focus, or last reported to the owner.
  const reported_ref = useRef("")
  // Whether the window lost focus while the combobox had it, and still has it
  // when the window gets focus back.
  const away_ref = useRef(false)

  useLayoutEffect(() => list.update_preselect(), [preselect, list])

  const disabled = attributes.disabled == true
  useLayoutEffect(() => {
    if (disabled) {
      list.hide()
    }
  }, [disabled, list])

  // A pending call of a completions provider, which is shown as searching
  // after `searching_delay`, unless it's done by then.
  const request_ref = useRef<AbortController | null>(null)
  const cancel = () => {
    request_ref.current?.abort()
    request_ref.current = null
    list.searching.value = false
  }
  useLayoutEffect(() => cancel, [])

  /**
   * Offers completions matching the text of the input. With `force`, even
   * when fewer than `min_characters` were typed.
   */
  const refresh = (force: boolean = false) => {
    const {current: el} = el_ref
    if (el == null) {
      return
    }
    cancel()
    list.dismissed = null
    const {completions, enabled=true, min_characters=0, preselect=true} = props_ref.current
    if (!enabled) {
      list.hide()
      return
    }
    list.preselect = preselect && !cleared_ref.current
    const term = el.value
    if (!force && term.length < min_characters) {
      list.hide()
      return
    }
    const {
      case_sensitive=true,
      ignore_diacritics=true,
      search_strategy="includes",
      max_completions=null,
    } = props_ref.current
    const options = {case_sensitive, ignore_diacritics, search_strategy, max_completions}
    const show = (provided: ProvidedCompletions) => {
      const items = (() => {
        if (isIterable(provided)) {
          return filter_completions(provided, term, options)
        }
        const {completions, filtered=false} = provided
        if (filtered) {
          // Providers may ignore `max_completions`.
          return [...max_completions != null ? take(completions, max_completions) : completions]
        } else {
          return filter_completions(completions, term, options)
        }
      })()
      list.update(items, completion_matcher(term, options), index_of_equal(items, term, options))
    }
    if (!isFunction(completions)) {
      show(completions)
      return
    }
    const request = new AbortController()
    const {signal} = request
    // Ignore completions which are no longer needed, e.g. after more typing
    // (calls are also cancelled when a completion is chosen, when the combobox
    // loses focus, or by `Escape`).
    const current = () => !signal.aborted && el.value == term
    const result = (() => {
      try {
        return completions(term, {...options}, signal)
      } catch (error) {
        return Promise.reject(error)
      }
    })()
    if (!(result instanceof Promise)) {
      show(result)
      return
    }
    request_ref.current = request
    list.outdate(completion_matcher(term, options), index_of_equal(list.items.peek(), term, options))
    delay(searching_delay, signal).then(() => {
      if (request_ref.current == request) {
        list.search()
      }
    }, () => {})
    void result.then(
      (completions) => {
        if (current()) {
          show(completions)
        }
      },
      (error: unknown) => {
        if (!signal.aborted) {
          logger.error("failed to provide completions", error)
          list.update([]) // any offered ones are for a previous text
        }
      },
    ).finally(() => {
      if (request_ref.current == request) {
        request_ref.current = null
      }
    })
  }

  // Offer completions again when they or their limit are changed (if shown or being
  // searched for), or when matching changes, e.g. using search buttons. The latter also
  // when none matched before, which closed the list, if the combobox has focus and
  // text, e.g. when cycling through strategies until one matches.
  const {case_sensitive=true, ignore_diacritics=true, search_strategy="includes"} = props
  const max_completions = props.max_completions ?? null
  const completions_ref = useRef(completions)
  const max_completions_ref = useRef(max_completions)
  useLayoutEffect(() => {
    const replaced = completions_ref.current != completions
    const limit_changed = max_completions_ref.current != max_completions
    completions_ref.current = completions
    max_completions_ref.current = max_completions
    if (list.open.peek() || ((replaced || limit_changed) && request_ref.current != null)) {
      refresh(true)
      if (replaced && request_ref.current != null) {
        list.hide() // completions of the previous provider
      }
    } else if (!replaced && !limit_changed) {
      const {current: el} = el_ref
      if (el != null && el.value != "" && has_focus()) {
        refresh()
      }
    }
  }, [case_sensitive, ignore_diacritics, search_strategy, max_completions, completions, enabled])

  // Start over when the owner changes the value, e.g. from a server, so that only
  // later changes by the user are committed.
  const committed_ref = useRef(committed)
  useLayoutEffect(() => {
    if (committed_ref.current != committed) {
      committed_ref.current = committed
      reported_ref.current = el_ref.current?.value ?? ""
      cleared_ref.current = false
      cancel()
      list.hide()
    }
  }, [committed])

  const select = (text: string) => {
    const {current: el} = el_ref
    if (el != null) {
      el.value = text
      el.focus()
    }
    reported_ref.current = text
    cancel()
    list.hide()
    props_ref.current.on_select?.(text)
  }

  /**
   * Handles shortcuts of search buttons (see `search_shortcuts`), if any of
   * the buttons is shown, so that options without a button can be switched too.
   */
  const search_shortcut = (event: KeyboardEvent): boolean => {
    const {search_buttons=[], case_sensitive=true, ignore_diacritics=true, search_strategy="includes"} = props_ref.current
    if (search_buttons.length == 0) {
      return false
    }
    const matches = (shortcuts: Shortcut[]) => shortcuts.some((shortcut) => InputButton.matches(event, shortcut))
    if (matches(search_shortcuts.case_sensitive)) {
      props_ref.current.on_case_sensitive?.(!case_sensitive)
      return true
    }
    if (matches(search_shortcuts.ignore_diacritics)) {
      props_ref.current.on_ignore_diacritics?.(!ignore_diacritics)
      return true
    }
    if (matches(search_shortcuts.search_strategy)) {
      // Shift cycles backwards.
      props_ref.current.on_search_strategy?.(next_strategy(search_strategy, event.shiftKey))
      return true
    }
    return false
  }

  /** Handles keys of the list, both in the input and in its buttons. */
  const list_key = (event: KeyboardEvent): boolean => {
    switch (event.key) {
      case "ArrowUp":
      case "ArrowDown": {
        // From a button, because completions are highlighted for the input.
        el_ref.current?.focus()
        if (list.open.peek()) {
          return list.navigate(event.key)
        }
        cleared_ref.current = false // highlight the first completion
        refresh(true)
        return true
      }
      case "Escape":
        cancel()
        return list.navigate(event.key)
      default:
        return false
    }
  }

  // Whether the last pressed key was used by an IME.
  const composing_ref = useRef(false)

  const on_key_down = (event: TargetedKeyboardEvent<HTMLInputElement>) => {
    composing_ref.current = is_composing(event)
    if (composing_ref.current) {
      event.stopPropagation() // the key isn't meant for the owner either, e.g. a data table
      return
    }
    if (!enabled) {
      props_ref.current.onKeyDown?.(event)
      return
    }
    list.dismissed = null // the combobox didn't lose focus
    const handled = search_shortcut(event) || list_key(event) || InputButtonGroup.enter(event) || (() => {
      if (event.key != "Enter") {
        return false
      }
      const completion = list.choice
      if (completion != null) {
        select(completion)
        return true
      }
      const {value} = event.currentTarget
      if (!list.preselect || value == "") {
        // The typed text is final, so don't offer completions anymore. The owner
        // commits it, so changes are relative to it from now on.
        reported_ref.current = value
        cancel()
        list.hide()
      }
      return false
    })()
    if (handled) {
      event.preventDefault()
      event.stopPropagation()
    } else {
      props_ref.current.onKeyDown?.(event)
    }
  }

  const on_key_up = (event: TargetedKeyboardEvent<HTMLInputElement>) => {
    // The composition may have ended by now, so check `keydown` too.
    if (!composing_ref.current && !is_composing(event)) {
      props_ref.current.onKeyUp?.(event)
    }
  }

  const on_button_key_down = (event: KeyboardEvent) => {
    if (search_shortcut(event) || list_key(event)) {
      event.preventDefault()
      event.stopPropagation()
    }
  }

  const on_input = (event: TargetedEvent<HTMLInputElement, InputEvent>) => {
    cleared_ref.current = event.currentTarget.value == ""
    refresh()
    if (!list.preselect) {
      list.hover(-1) // the typed text replaces a highlighted completion
    }
    props_ref.current.onInput?.(event)
  }

  const on_focus_in = (event: TargetedEvent<HTMLInputElement, FocusEvent>) => {
    if (!is_inside(event.relatedTarget)) {
      if (!away_ref.current) { // otherwise the text wasn't reported yet
        reported_ref.current = event.currentTarget.value
        cleared_ref.current = false
      }
      away_ref.current = false
      if (props_ref.current.open_on_focus ?? false) {
        refresh()
      }
    }
    props_ref.current.onFocusIn?.(event)
  }

  const on_focus_out = (event: FocusEvent) => {
    if (is_inside(event.relatedTarget)) {
      return
    }
    const {current: el} = el_ref
    if (el == null) {
      return // removed while having focus, which isn't a change by the user
    }
    const text = el.value
    // The combobox still has focus if it's the window that lost it.
    away_ref.current = has_focus()
    const changed = text != reported_ref.current || (list.picked && list.choice != null)
    if (changed && !away_ref.current) {
      reported_ref.current = text
      props_ref.current.on_change?.(text) // before hiding the list, so that the owner can use it
    }
    cancel()
    list.hide()
  }

  const on_blur = (event: TargetedEvent<HTMLInputElement, FocusEvent>) => {
    on_focus_out(event)
    props_ref.current.onBlur?.(event)
  }

  const on_toggle = () => {
    const was_open = list.open.peek()
    // Before toggling, because focusing may offer completions (`open_on_focus`).
    // When a button has focus, leave it there.
    if (!has_focus()) {
      el_ref.current?.focus()
    }
    if (was_open) {
      cancel()
      list.hide()
    } else {
      refresh(true)
    }
  }

  const ignore = (event: UIEvent) => {
    const parent = el_ref.current?.parentElement
    return parent != null && event.composedPath().includes(parent)
  }

  const open = list.open.value

  const search_button = (button: SearchButton): VNode => {
    const common = {key: button, "aria-controls": list.menu_id, disabled}
    switch (button) {
      case "case_sensitive": {
        return (
          <InputButton
            {...common}
            class={completions_css.case_sensitive}
            label={tr("Match case")}
            shortcuts={search_shortcuts.case_sensitive}
            pressed={case_sensitive}
            onClick={() => props_ref.current.on_case_sensitive?.(!case_sensitive)}
          />
        )
      }
      case "ignore_diacritics": {
        return (
          <InputButton
            {...common}
            class={completions_css.ignore_diacritics}
            label={tr("Ignore diacritics")}
            shortcuts={search_shortcuts.ignore_diacritics}
            pressed={ignore_diacritics}
            onClick={() => props_ref.current.on_ignore_diacritics?.(!ignore_diacritics)}
          />
        )
      }
      case "search_strategy": {
        return (
          <InputButton
            {...common}
            data-strategy={search_strategy}
            label={tr(strategy_labels[search_strategy])}
            shortcuts={search_shortcuts.search_strategy}
            // Shift+click cycles backwards, like the shortcut with Shift.
            onClick={(event) => props_ref.current.on_search_strategy?.(next_strategy(search_strategy, event.shiftKey))}
          />
        )
      }
    }
  }

  const searching = list.searching.value

  return (
    <>
      <input
        {...attributes}
        ref={set_ref}
        type="text"
        {...enabled ? {
          role: "combobox",
          "aria-autocomplete": "list",
          "aria-expanded": open,
          "aria-controls": list.menu_id,
          "aria-activedescendant": list.active_id.value ?? undefined,
          autocomplete: "off",
        } as const : {}}
        onKeyDown={on_key_down}
        onKeyUp={on_key_up}
        onInput={on_input}
        onFocusIn={on_focus_in}
        onBlur={on_blur}
      />
      {enabled && (search_buttons.length != 0 || toggle) && (
        <InputButtonGroup
          label={tr("Search options")}
          input={() => el_ref.current}
          onKeyDown={on_button_key_down}
          onFocusOut={on_focus_out}
        >
          {[...new Set(search_buttons)].map(search_button)}
          {toggle && (
            <InputButton
              key="toggle"
              class={completions_css.completions_toggle}
              label={tr("Show completions")}
              aria-controls={list.menu_id}
              aria-expanded={open}
              disabled={disabled}
              onClick={on_toggle}
            />
          )}
        </InputButtonGroup>
      )}
      {enabled && isFunction(completions) && (
        // An indeterminate progress line along the bottom of the input box.
        <div class={cls(completions_css.searching_bar, searching ? completions_css.active : null)} aria-hidden="true"/>
      )}
      {enabled && <span role="status" class={completions_css.status}>{searching ? "Searching…" : ""}</span>}
      {enabled && (
        <CompletionsMenu
          list={list}
          on_select={select}
          on_dismiss={cancel} // otherwise the menu would be shown again
          ignore={ignore}
          placement={placement}
          align={align}
          top_layer={top_layer}
          class={completions_css.completions_menu}
        />
      )}
    </>
  )
}
