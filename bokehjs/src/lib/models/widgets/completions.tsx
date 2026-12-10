import type {VNode} from "core/vdom"
import {cls} from "core/vdom"
import {unique_id} from "core/util/string"
import {isFunction} from "core/util/types"
import {take} from "core/util/iterator"
import {clamp} from "core/util/math"
import {is_equal} from "core/util/eq"
import type {Align, Placement} from "core/util/panes"
import {DropPane} from "core/util/panes"
import {strip_diacritics} from "core/util/diacritics"
import {Enum} from "core/kinds"
import type {Infer} from "core/kinds"

import * as dropdown_css from "styles/dropdown.css"
import * as completions_css from "styles/completions.css"

import {signal, computed} from "@preact/signals"
import type {JSX, Ref, TargetedEvent, TargetedKeyboardEvent} from "preact"
import {useCallback, useLayoutEffect, useMemo, useRef} from "preact/hooks"

export const SearchStrategy = Enum("starts_with", "ends_with", "includes", "regex")
export type SearchStrategy = Infer<typeof SearchStrategy>

export type FilterOptions = {
  case_sensitive?: boolean
  /**
   * Whether letters without diacritics match letters with diacritics, e.g. "s"
   * matches "ś" and "l" matches "ł", but not vice versa.
   */
  ignore_diacritics?: boolean
  search_strategy?: SearchStrategy
  max_completions?: number | null
}

/**
 * The part of a completion matching the typed text, as `[start, end)`.
 */
export type MatchRange = [start: number, end: number]

export type Matcher = (text: string) => MatchRange | null

/**
 * Matching of completions against a term: `test()` tells whether a completion
 * matches, which is all that filtering needs, and `find()` also tells where,
 * which highlighting needs (only for completions that are shown).
 */
type Search = {
  test: (text: string) => boolean
  find: Matcher
}

/**
 * Returns a function finding the part of a completion matching `term`, or
 * `null` if the completion doesn't match. Use this to match many completions
 * against the same term.
 */
export function completion_matcher(term: string, options: FilterOptions = {}): Matcher {
  return search(term, options).find
}

function search(term: string, options: FilterOptions): Search {
  const {case_sensitive=true, ignore_diacritics=false, search_strategy="starts_with"} = options
  switch (search_strategy) {
    case "regex": {
      // A pattern that isn't valid (yet), e.g. `(a|` while typing `(a|b)`, is
      // matched literally (like in browsers' devtools), so that the list of
      // completions doesn't flicker while typing.
      return regex_search(term, case_sensitive, ignore_diacritics) ?? text_search(term, case_sensitive, ignore_diacritics, "includes")
    }
    default: {
      return text_search(term, case_sensitive, ignore_diacritics, search_strategy)
    }
  }
}

/**
 * A character of a text with its combining marks, if any (e.g. "s\u0301"),
 * and where it is in the text, as `[start, end)`.
 */
type Char = {text: string, start: number, end: number}

function* chars_of(text: string): Iterable<Char> {
  // A character followed by combining marks, or combining marks at the start.
  for (const match of text.matchAll(/[^\p{M}]\p{M}*|\p{M}+/gsu)) {
    const start = match.index
    yield {text: match[0], start, end: start + match[0].length}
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
  if (!ignore_diacritics) {
    return {test: (text) => regex.test(text), find: exec}
  }
  // A pattern can't be matched one-way, i.e. its letters without diacritics
  // matching letters with them, so a completion is matched as it is and
  // without diacritics, which positions are then mapped to the completion.
  return {
    test: (text) => regex.test(text) || regex.test(strip_diacritics(text)),
    find: (text) => {
      const direct = exec(text)
      if (direct != null) {
        return direct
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
      const text_start = starts[start] ?? text.length
      return start == end ? [text_start, text_start] : [text_start, ends[end - 1]]
    },
  }
}

type TextStrategy = "starts_with" | "ends_with" | "includes"

/**
 * Returns where `term` is in `text` given `strategy`, or -1.
 */
function find_in(strategy: TextStrategy): (text: string, term: string) => number {
  switch (strategy) {
    case "starts_with": return (text, term) => text.startsWith(term) ? 0 : -1
    case "ends_with":   return (text, term) => text.endsWith(term) ? text.length - term.length : -1
    case "includes":    return (text, term) => text.indexOf(term)
  }
}

function text_search(term: string, case_sensitive: boolean, ignore_diacritics: boolean, strategy: TextStrategy): Search {
  return ignore_diacritics ? folding_text_search(term, case_sensitive, strategy) : plain_text_search(term, case_sensitive, strategy)
}

function plain_text_search(term: string, case_sensitive: boolean, strategy: TextStrategy): Search {
  const normalize = case_sensitive ? (text: string) => text : (text: string) => text.toLowerCase()
  const find = find_in(strategy)
  const normalized_term = normalize(term)
  return {
    test: (text) => find(normalize(text), normalized_term) != -1,
    find: (text) => {
      const normalized_text = normalize(text)
      const start = find(normalized_text, normalized_term)
      if (start == -1) {
        return null
      } else if (normalized_text.length != text.length) {
        // Changing case changed the length (e.g. of "İ"), so positions in the normalized
        // text don't correspond to positions in the completion. It matches, but where
        // isn't known.
        return [0, 0]
      } else {
        return [start, start + normalized_term.length]
      }
    },
  }
}

/**
 * Matches characters one by one, so that a character of the term without
 * diacritics matches a character of a completion with diacritics, and so that
 * the positions of characters (which normalization changes) are known.
 *
 * As this is slow, completions are first matched without diacritics, which
 * they must match to match at all, and if the term has no diacritics (which is
 * usual), it is sufficient.
 */
function folding_text_search(term: string, case_sensitive: boolean, strategy: TextStrategy): Search {
  const normalize_case = case_sensitive ? (text: string) => text : (text: string) => text.toLowerCase()
  const normalize = (text: string) => normalize_case(text.normalize("NFC"))
  const strip = (text: string) => normalize_case(strip_diacritics(text))

  // A character of the term without diacritics matches a character of a completion
  // without diacritics, otherwise it matches only the same character.
  const term_chars = [...chars_of(term)].map((char) => {
    const exact = normalize(char.text)
    return {exact, base: exact == strip(char.text)}
  })
  const n = term_chars.length

  const find_stripped = find_in(strategy)
  const stripped_term = strip(term)
  const has_diacritics = term_chars.some((char) => !char.base)

  const find = (text: string): MatchRange | null => {
    const chars = [...chars_of(text)].map((char) => ({...char, exact: normalize(char.text), stripped: strip(char.text)}))
    const matches_at = (offset: number) => {
      for (let i = 0; i < n; i++) {
        const term_char = term_chars[i]
        const char = chars[offset + i]
        if (term_char.exact != (term_char.base ? char.stripped : char.exact)) {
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
      const start = chars[offset]?.start ?? text.length
      return [start, start]
    } else {
      return [chars[offset].start, chars[offset + n - 1].end]
    }
  }

  return {
    test: (text) => find_stripped(strip(text), stripped_term) != -1 && (!has_diacritics || find(text) != null),
    find,
  }
}

/**
 * Finds the part of `text` matching `term`, given the same options as
 * `filter_completions()`. Returns `null` if `text` doesn't match.
 */
export function match_completion(text: string, term: string, options: FilterOptions = {}): MatchRange | null {
  return completion_matcher(term, options)(text)
}

/**
 * Selects completions matching `term`, preserving their order.
 */
export function filter_completions(completions: Iterable<string>, term: string, options: FilterOptions = {}): string[] {
  const {max_completions=null} = options
  const {test} = search(term, options)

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
 * State of a list of completions offered by a combobox, i.e. its items, whether
 * the list is shown and which item is highlighted. This is shared between all
 * inputs offering completions, which differ only in when and which completions
 * they offer and how they handle a selected completion.
 */
export class CompletionList {
  readonly items = signal<string[]>([])
  /** Finds the part of a completion to highlight, if any. */
  readonly highlight = signal<Matcher | null>(null)
  readonly open = signal<boolean>(false)
  readonly hover_index = signal<number>(0)

  /** The highlighted completion, if the list is shown. */
  readonly active = computed<string | null>(() => {
    return this.open.value ? this.items.value[this.hover_index.value] ?? null : null
  })

  /** The ID of the highlighted option, i.e. the combobox' `aria-activedescendant`. */
  readonly active_id = computed<string | null>(() => {
    return this.active.value != null ? this.option_id(this.hover_index.value) : null
  })

  constructor(readonly menu_id: string) {}

  option_id(index: number): string {
    return `${this.menu_id}-option-${index}`
  }

  /**
   * Replaces the offered completions and shows them, unless there are none.
   * Optionally with a function finding the part of a completion to highlight,
   * e.g. the typed text.
   */
  update(items: string[], highlight: Matcher | null = null): void {
    this.highlight.value = highlight
    if (!is_equal(items, this.items.peek())) {
      this.items.value = items
      this.hover_index.value = 0 // the hovered completion may be gone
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
      this.hover_index.value = 0
    }
  }

  hide(): void {
    this.open.value = false
  }

  hover(index: number): void {
    const n = this.items.peek().length
    if (this.open.peek() && n != 0) {
      this.hover_index.value = clamp(index, 0, n - 1)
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
        this.hover(this.hover_index.peek() - 1)
        return true
      }
      case "ArrowDown": {
        this.hover(this.hover_index.peek() + 1)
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
function CompletionText({text, range}: {text: string, range: MatchRange | null}): VNode {
  if (range == null || range[0] == range[1]) {
    return <>{text}</>
  }
  const [start, end] = range
  return (
    <>
      {text.slice(0, start)}
      <mark class={completions_css.completion_match}>{text.slice(start, end)}</mark>
      {text.slice(end)}
    </>
  )
}

export type CompletionMenuProps = {
  list: CompletionList
  on_select: (text: string) => void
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
export function CompletionMenu(props: CompletionMenuProps): VNode {
  const {list, on_select} = props
  const items = list.items.value
  const hover_index = list.hover_index.value
  const open = list.open.value
  const highlight = list.highlight.value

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
      on_dismiss={() => list.hide()}
      // Keep the focus in the combobox when choosing a completion.
      on_mouse_down={(event) => event.preventDefault()}
      ignore={props.ignore}
      placement={props.placement ?? "auto"}
      align={props.align}
      top_layer={props.top_layer}
      class={cls(dropdown_css.menu, props.class)}
      id={list.menu_id}
      role="listbox"
    >
      {items.map((text, i) => (
        <div
          ref={i == hover_index ? active_ref : undefined}
          id={list.option_id(i)}
          role="option"
          aria-selected={i == hover_index}
          class={cls(i == hover_index ? dropdown_css.active : null)}
          onClick={() => on_select(text)}
          onMouseOver={() => list.hover(i)}
        ><CompletionText text={text} range={highlight?.(text) ?? null}/></div>
      ))}
    </DropPane>
  )
}

type InputAttributes = Omit<JSX.InputHTMLAttributes<HTMLInputElement>,
  "ref" | "type" | "role" | "value" | "autocomplete" | "list" | "children">

export type ComboboxProps = InputAttributes & FilterOptions & {
  /** All completions, filtered by the text of the input. */
  completions: string[]
  /** The number of characters to type before completions are offered. */
  min_characters?: number
  /**
   * The state of the list of completions, if the owner needs it, e.g. to
   * commit the highlighted completion. Otherwise the combobox has its own.
   */
  list?: CompletionList
  input_ref?: Ref<HTMLInputElement>
  /** Called after a completion was put into the input. */
  on_select?: (text: string) => void
  /** Whether to show a button that toggles the list of completions. */
  toggle?: boolean
  /** Whether to offer completions when the input gets focus. */
  open_on_focus?: boolean
  /** See `DropPaneProps`. */
  placement?: Placement | "auto"
  align?: Align | "auto"
  top_layer?: boolean
}

/**
 * A text input offering completions (an ARIA combobox), followed by an optional
 * toggle and by the list of completions. These are rendered as siblings, so
 * that the owner provides the layout (e.g. a flex box), which is also the anchor
 * of the list. The owner has to provide `styles/dropdown.css` and
 * `styles/completions.css`.
 *
 * Keys meant for the list (arrows, `Enter` when a completion is highlighted,
 * `Escape` when the list is shown) don't propagate, so the combobox can live in
 * a widget handling these keys itself, e.g. a data table. Other keys are passed
 * to `onKeyDown`.
 *
 * The input is uncontrolled, i.e. its value isn't managed by this component,
 * so that re-rendering doesn't reset what the user typed.
 */
export function Combobox(props: ComboboxProps): VNode {
  const {
    completions: _completions,
    case_sensitive: _case_sensitive,
    ignore_diacritics: _ignore_diacritics,
    search_strategy: _search_strategy,
    max_completions: _max_completions,
    min_characters: _min_characters,
    list: _list,
    input_ref,
    on_select: _on_select,
    toggle=false,
    open_on_focus: _open_on_focus,
    placement,
    align,
    top_layer,
    ...attributes
  } = props

  const own_list = useMemo(() => new CompletionList(unique_id()), [])
  const list = props.list ?? own_list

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

  const disabled = attributes.disabled == true
  useLayoutEffect(() => {
    if (disabled) {
      list.hide()
    }
  }, [disabled, list])

  /**
   * Offers completions matching the text of the input. With `force`, even
   * when fewer than `min_characters` were typed.
   */
  const refresh = (force: boolean = false) => {
    const {current: el} = el_ref
    if (el == null) {
      return
    }
    const {completions, case_sensitive, ignore_diacritics, search_strategy, max_completions, min_characters=0} = props_ref.current
    if (!force && el.value.length < min_characters) {
      list.hide()
    } else {
      const term = el.value
      const options = {case_sensitive, ignore_diacritics, search_strategy, max_completions}
      list.update(filter_completions(completions, term, options), completion_matcher(term, options))
    }
  }

  const select = (text: string) => {
    const {current: el} = el_ref
    if (el != null) {
      el.value = text
      el.focus()
    }
    list.hide()
    props_ref.current.on_select?.(text)
  }

  const on_key_down = (event: TargetedKeyboardEvent<HTMLInputElement>) => {
    const handled = (() => {
      switch (event.key) {
        case "ArrowUp":
        case "ArrowDown": {
          if (list.open.peek()) {
            return list.navigate(event.key)
          }
          refresh(true)
          return true
        }
        case "Enter": {
          const completion = list.active.peek()
          if (completion != null) {
            select(completion)
            return true
          }
          return false
        }
        case "Escape":
          return list.navigate(event.key)
        default:
          return false
      }
    })()
    if (handled) {
      event.preventDefault()
      event.stopPropagation()
    } else {
      props_ref.current.onKeyDown?.(event)
    }
  }

  const on_input = (event: TargetedEvent<HTMLInputElement, InputEvent>) => {
    refresh()
    props_ref.current.onInput?.(event)
  }

  const on_focus_in = (event: TargetedEvent<HTMLInputElement, FocusEvent>) => {
    if (props_ref.current.open_on_focus ?? false) {
      refresh()
    }
    props_ref.current.onFocusIn?.(event)
  }

  const on_blur = (event: TargetedEvent<HTMLInputElement, FocusEvent>) => {
    list.hide()
    props_ref.current.onBlur?.(event)
  }

  const on_toggle = () => {
    const was_open = list.open.peek()
    // Before toggling, because focusing may offer completions (`open_on_focus`).
    el_ref.current?.focus()
    if (was_open) {
      list.hide()
    } else {
      refresh(true)
    }
  }

  // The input, its toggle and the list share their parent.
  const ignore = (event: UIEvent) => {
    const parent = el_ref.current?.parentElement
    return parent != null && event.composedPath().includes(parent)
  }

  const open = list.open.value
  return (
    <>
      <input
        {...attributes}
        ref={set_ref}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={list.menu_id}
        aria-activedescendant={list.active_id.value ?? undefined}
        autocomplete="off"
        onKeyDown={on_key_down}
        onInput={on_input}
        onFocusIn={on_focus_in}
        onBlur={on_blur}
      />
      {toggle && (
        <button
          type="button"
          class={completions_css.completion_toggle}
          tabIndex={-1}
          aria-label="Show completions"
          aria-controls={list.menu_id}
          aria-expanded={open}
          disabled={disabled}
          // Keep the focus in the input.
          onPointerDown={(event) => event.preventDefault()}
          onClick={on_toggle}
        >{"\u25be"}</button>
      )}
      <CompletionMenu
        list={list}
        on_select={select}
        ignore={ignore}
        placement={placement}
        align={align}
        top_layer={top_layer}
        class={completions_css.completion_menu}
      />
    </>
  )
}
