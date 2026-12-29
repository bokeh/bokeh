import type {Model} from "model"
import type {Document} from "document"
import {Enum, Kinds} from "core/kinds"
import {isString} from "core/util/types"
import {is_mac} from "core/util/platform"
import type {Infer} from "core/kinds"
import type {ExecutableLike, SyncExecutableLike} from "core/util/callbacks"
import type {GivenArgs} from "core/commands"

export const UpperKey = Enum(
  "A", "B", "C", "D", "E", "F", "G", "H", "I", "J", "K", "L", "M",
  "N", "O", "P", "Q", "R", "S", "T", "U", "V", "W", "X", "Y", "Z",
  "~", "!", "@", "#", "$", "%", "^", "&", "*", "(", ")", "_", "+",
  "{", "}", "|", ":", "\"", "<", ">", "?",
)
export type UpperKey = Infer<typeof UpperKey>

export const LowerKey = Enum(
  "a", "b", "c", "d", "e", "f", "g", "h", "i", "j", "k", "l", "m",
  "n", "o", "p", "q", "r", "s", "t", "u", "v", "w", "x", "y", "z",
  "`", "1", "2", "3", "4", "5", "6", "7", "8", "9", "0", "-", "=",
  "[", "]", "\\", ";", "'", ",", ".", "/",
)
export type LowerKey = Infer<typeof LowerKey>

export const PrintableKey = Enum(...UpperKey, ...LowerKey)
export type PrintableKey = Infer<typeof PrintableKey>

export const WhitespaceKey = Enum("Enter", "Tab", "Space", " ")
export type WhitespaceKey = Infer<typeof WhitespaceKey>

export const UIKey = Enum("Escape")
export type UIKey = Infer<typeof UIKey>

export const NavigationKey = Enum("ArrowDown", "ArrowLeft", "ArrowRight", "ArrowUp", "End", "Home", "PageDown", "PageUp")
export type NavigationKey = Infer<typeof NavigationKey>

export const EditingKey = Enum("Backspace", "Delete", "Insert")
export type EditingKey = Infer<typeof EditingKey>

export const FunctionKey = Enum("F1", "F2", "F3", "F4", "F5", "F6", "F7", "F8", "F9", "F10", "F11", "F12")
export type FunctionKey = Infer<typeof FunctionKey>

export const ModifierKey = Enum("Mod", "Ctrl", "Shift", "Alt", "Meta")
export type ModifierKey = Infer<typeof ModifierKey>

export const NonModifierKey = Enum(...PrintableKey, ...WhitespaceKey, ...UIKey, ...NavigationKey, ...EditingKey, ...FunctionKey)
export type NonModifierKey = Infer<typeof NonModifierKey>

export const Key = Enum(...NonModifierKey, ...ModifierKey)
export type Key = Infer<typeof Key>

/**
 * The platform whose conventions apply, e.g. what `Mod` stands for. Can be
 * changed, e.g. in tests.
 */
export const platform = {
  /** Whether running on macOS (or iOS and iPadOS). */
  mac: is_mac,
}

/**
 * A key combination, i.e. a key with optional modifiers joined with `+`,
 * e.g. `"s"`, `"Mod+s"`, `"Ctrl+Shift+ArrowLeft"` or `"Ctrl++"`. `Mod` is
 * the platform's primary modifier, i.e. Meta (Command) on macOS and Ctrl
 * elsewhere. Upper-like keys (e.g. `"S"` or `"?"`) imply Shift.
 */
export type KeyCombination = NonModifierKey | `${string}+${NonModifierKey}`

/**
 * A key combination as written, i.e. with `Mod` not resolved yet.
 */
export type KeySpec = {
  key: NonModifierKey
  modifiers: KeySpecModifiers
}

export type KeySpecModifiers = KeyStrokeModifiers & {
  mod: boolean
}

const non_modifier_keys: ReadonlySet<string> = new Set(NonModifierKey)

const modifier_names: ReadonlyMap<string, keyof KeySpecModifiers> = new Map([
  ["Mod", "mod"],
  ["Ctrl", "ctrl"],
  ["Shift", "shift"],
  ["Alt", "alt"],
  ["Meta", "meta"],
])

/**
 * Parses a key combination, or returns `null` if it isn't valid.
 */
export function try_parse(key_combination: string): KeySpec | null {
  // the last part is the key itself, e.g. "+" in "Ctrl++"
  const parts = key_combination.split("+")
  const last = parts.pop()!
  const key = (() => {
    if (last == "" && parts.at(-1) == "") {
      parts.pop()
      return "+"
    } else {
      return last == "Space" ? " " : last
    }
  })()
  if (!non_modifier_keys.has(key)) {
    return null
  }
  const modifiers = {mod: false, ctrl: false, shift: false, alt: false, meta: false}
  for (const part of parts) {
    const name = modifier_names.get(part)
    if (name == null || modifiers[name]) {
      return null
    }
    modifiers[name] = true
  }
  if (is_upper_like(key)) {
    modifiers.shift = true
  }
  return {key: key as NonModifierKey, modifiers}
}

/**
 * Parses a key combination. Throws if it isn't valid.
 */
export function parse(key_combination: string): KeySpec {
  const spec = try_parse(key_combination)
  if (spec == null) {
    throw new Error(`invalid key combination '${key_combination}'`)
  }
  return spec
}

/**
 * Resolves `Mod` to Meta on macOS and to Ctrl elsewhere.
 */
export function resolve(spec: KeySpec, mac: boolean = platform.mac): KeyState {
  const {key, modifiers: {mod, ctrl, shift, alt, meta}} = spec
  return {
    key,
    modifiers: {
      ctrl: ctrl || (mod && !mac),
      shift,
      alt,
      meta: meta || (mod && mac),
    },
  }
}

class KeyCombinationKind extends Kinds.Primitive<KeyCombination> {
  valid(value: unknown): value is KeyCombination {
    return isString(value) && try_parse(value) != null
  }

  override toString(): string {
    return "KeyCombination"
  }
}

export const KeyCombination = new KeyCombinationKind()

/**
 * Whether the given keys are a valid key sequence, i.e. either a single key
 * combination or a sequence starting with a key combination with a (non-Shift)
 * modifier, e.g. `Mod+a p`. Sequences starting with plain keys would take over
 * typing (e.g. `g g`) and are reserved for modal key bindings.
 */
export function is_valid_sequence(keys: KeyCombination[]): boolean {
  if (keys.length <= 1) {
    return true
  }
  const {mod, ctrl, alt, meta} = parse(keys[0]).modifiers
  return mod || ctrl || alt || meta
}

class KeySequenceKind extends Kinds.List<KeyCombination> {
  override valid(value: unknown): value is KeyCombination[] {
    return super.valid(value) && is_valid_sequence(value)
  }

  override toString(): string {
    return "KeySequence"
  }
}

export const KeySequence = new KeySequenceKind(KeyCombination)
export type KeySequence = Infer<typeof KeySequence>

/**
 * The owner of a key binding (e.g. a plot, a tool or a document). Callbacks
 * (`when` and `action`) are executed with the origin as their object.
 */
export type KeyBindingOrigin = Document | Model

/**
 * Associates a key sequence with either a named command (see `core/commands`),
 * optionally with arguments, or with an ad-hoc `action`. If both are given,
 * `action` takes precedence and `command` is only informative.
 */
export type InternalKeyBinding = {
  description?: string | null
  keys: KeySequence
  command?: string | null
  args?: GivenArgs | null
  when?: SyncExecutableLike<KeyBindingOrigin, [], boolean> | null
  action?: ExecutableLike<KeyBindingOrigin, [], void> | null
  priority?: number | null
  origin: KeyBindingOrigin
}

export type KeyModifiers = {
  shift: boolean
  ctrl: boolean
  alt: boolean
}

/**
 * Modifiers of a key stroke. Unlike `KeyModifiers`, which are shared with
 * pointer events (and are part of their public API), this includes `meta`.
 */
export type KeyStrokeModifiers = KeyModifiers & {
  meta: boolean
}

export type KeyState = {
  key: Key
  modifiers: KeyStrokeModifiers
}

export function is_upper_like(key: string): boolean {
  if (key.length != 1) {
    return false
  }
  if ("A" <= key && key <= "Z") {
    return true
  } else {
    switch (key) {
      case "~":
      case "!":
      case "@":
      case "#":
      case "$":
      case "%":
      case "^":
      case "&":
      case "*":
      case "(":
      case ")":
      case "_":
      case "+":
      case "{":
      case "}":
      case "|":
      case ":":
      case "\"":
      case "<":
      case ">":
      case "?":
        return true
      default:
        return false
    }
  }
}

function is_letter(key: string): boolean {
  return key.length == 1 && (("a" <= key && key <= "z") || ("A" <= key && key <= "Z"))
}

function is_digit(key: string): boolean {
  return key.length == 1 && "0" <= key && key <= "9"
}

/**
 * The key stroke of a keyboard event. Right Alt (AltGr), which is used to type
 * characters (e.g. AltGr+C types "ć" in Polish) and which is reported with Ctrl
 * and Alt on Windows, doesn't count as a modifier.
 */
export function key_state(event: KeyboardEvent): KeyState {
  const alt_graph = event.getModifierState("AltGraph")
  return {
    key: event.key as Key,
    modifiers: {
      ctrl: event.ctrlKey && !alt_graph,
      shift: event.shiftKey,
      alt: event.altKey && !alt_graph,
      meta: event.metaKey,
    },
  }
}

/**
 * Whether a keyboard event is the given key combination.
 *
 * Letters and digits are matched on the typed character if it's a Latin letter
 * or a digit, otherwise on the physical key (`code`), so that combinations work
 * with any keyboard layout and with Option on macOS, which types characters
 * (e.g. Option+C types "ç"). Other printable keys (e.g. `+` or `?`) are matched
 * on the typed character regardless of Shift, which some layouts need to type
 * them and others don't.
 */
export function matches(event: KeyboardEvent, key_combination: KeyCombination, mac: boolean = platform.mac): boolean {
  const expected = resolve(parse(key_combination), mac)
  const actual = key_state(event)
  const {ctrl, shift, alt, meta} = actual.modifiers

  if (ctrl != expected.modifiers.ctrl || alt != expected.modifiers.alt || meta != expected.modifiers.meta) {
    return false
  }

  const {key} = expected
  if (is_letter(key)) {
    const same_key = (() => {
      if (is_letter(actual.key)) {
        return actual.key.toLowerCase() == key.toLowerCase()
      } else {
        return event.code == `Key${key.toUpperCase()}`
      }
    })()
    return same_key && shift == expected.modifiers.shift
  } else if (is_digit(key)) {
    const same_key = is_digit(actual.key) ? actual.key == key : event.code == `Digit${key}`
    return same_key && shift == expected.modifiers.shift
  } else if (key.length == 1) {
    return actual.key == key
  } else {
    return actual.key == key && shift == expected.modifiers.shift
  }
}

/**
 * Whether two key combinations are the same on the given platform, e.g.
 * `Mod+s` and `Ctrl+s` elsewhere than on macOS.
 */
export function is_same(a: KeyCombination, b: KeyCombination, mac: boolean = platform.mac): boolean {
  const sa = resolve(parse(a), mac)
  const sb = resolve(parse(b), mac)
  const same_key = is_letter(sa.key) ? sa.key.toLowerCase() == sb.key.toLowerCase() : sa.key == sb.key
  const ma = sa.modifiers
  const mb = sb.modifiers
  return same_key && ma.ctrl == mb.ctrl && ma.shift == mb.shift && ma.alt == mb.alt && ma.meta == mb.meta
}

/**
 * Key combinations that browsers or operating systems don't pass to pages,
 * e.g. closing a tab or opening a new window.
 */
export function reserved_key_combinations(mac: boolean = platform.mac): KeyCombination[] {
  const common: KeyCombination[] = [
    "Mod+w", "Mod+t", "Mod+n",
    "Mod+Shift+w", "Mod+Shift+t", "Mod+Shift+n",
    "Ctrl+Tab", "Ctrl+Shift+Tab",
  ]
  const specific: KeyCombination[] = mac ? ["Mod+q", "Mod+h", "Mod+m", "Mod+Tab", "Mod+Space"] : ["Alt+F4", "Alt+Tab"]
  return [...common, ...specific]
}

/**
 * Whether a key combination can't be used in key bindings, because browsers or
 * operating systems don't pass it to pages (see `reserved_key_combinations()`).
 */
export function is_reserved(key_combination: KeyCombination, mac: boolean = platform.mac): boolean {
  return reserved_key_combinations(mac).some((reserved) => is_same(key_combination, reserved, mac))
}

/**
 * Formats a key stroke as a key combination, e.g. for messages.
 */
export function unparse(key_state: KeyState): string {
  const {key, modifiers} = key_state
  let s = ""
  if (modifiers.ctrl) {
    s += "Ctrl+"
  }
  if (modifiers.shift && !is_upper_like(key)) {
    s += "Shift+"
  }
  if (modifiers.alt) {
    s += "Alt+"
  }
  if (modifiers.meta) {
    s += "Meta+"
  }
  s += key == " " ? "Space" : key
  return s
}

export type FormatOptions = {
  /**
   * Whether to use the platform's names (Ctrl or Command in place of `Mod`),
   * and on macOS its symbols, e.g. "⌥⇧⌘S".
   */
  platform_specific?: boolean
  mac?: boolean
}

/**
 * Formats a key combination for people, as a list of keys, e.g. `["Mod",
 * "Shift", "S"]`, or `["⌥", "⇧", "⌘", "S"]` with platform specific names on
 * macOS. Letters are shown in upper case and Shift is shown explicitly, except
 * when it's implied by a symbol (e.g. "?").
 */
export function format_keys(key_combination: KeyCombination, options: FormatOptions = {}): string[] {
  const {platform_specific=false, mac=platform.mac} = options
  const spec = parse(key_combination)
  const {key} = spec
  const shift = spec.modifiers.shift && (is_letter(key) || !is_upper_like(key))
  const name = is_letter(key) ? key.toUpperCase() : key == " " ? "Space" : key

  if (!platform_specific) {
    const {mod, ctrl, alt, meta} = spec.modifiers
    return [
      ...mod   ? ["Mod"]   : [],
      ...ctrl  ? ["Ctrl"]  : [],
      ...shift ? ["Shift"] : [],
      ...alt   ? ["Alt"]   : [],
      ...meta  ? ["Meta"]  : [],
      name,
    ]
  }

  const {ctrl, alt, meta} = resolve(spec, mac).modifiers
  if (mac) {
    // in Apple's order
    return [
      ...ctrl  ? ["⌃"] : [],
      ...alt   ? ["⌥"] : [],
      ...shift ? ["⇧"] : [],
      ...meta  ? ["⌘"] : [],
      name,
    ]
  } else {
    return [
      ...ctrl  ? ["Ctrl"]  : [],
      ...shift ? ["Shift"] : [],
      ...alt   ? ["Alt"]   : [],
      ...meta  ? ["Meta"]  : [],
      name,
    ]
  }
}

/**
 * Formats a key combination for people, e.g. "Mod+Shift+S", or "⌥⇧⌘S" with
 * platform specific names on macOS.
 */
export function format(key_combination: KeyCombination, options: FormatOptions = {}): string {
  const {platform_specific=false, mac=platform.mac} = options
  const keys = format_keys(key_combination, {platform_specific, mac})
  return keys.join(platform_specific && mac ? "" : "+")
}

/**
 * Formats a key combination for the `aria-keyshortcuts` attribute, e.g.
 * "Shift+Alt+Meta+S", with `Mod` resolved for the platform.
 */
export function format_aria(key_combination: KeyCombination, mac: boolean = platform.mac): string {
  const spec = parse(key_combination)
  const {key} = spec
  const {ctrl, shift, alt, meta} = resolve(spec, mac).modifiers
  const show_shift = shift && (is_letter(key) || !is_upper_like(key))
  const name = is_letter(key) ? key.toUpperCase() : key == " " ? "Space" : key
  return [
    ...ctrl       ? ["Control"] : [],
    ...show_shift ? ["Shift"]   : [],
    ...alt        ? ["Alt"]     : [],
    ...meta       ? ["Meta"]    : [],
    name,
  ].join("+")
}
