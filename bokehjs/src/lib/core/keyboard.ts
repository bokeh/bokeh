import type {Model} from "model"
import type {Document} from "document"
import {Enum, Kinds} from "core/kinds"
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

export const ModifierKey = Enum("Ctrl", "Shift", "Alt", "Meta")
export type ModifierKey = Infer<typeof ModifierKey>

export const NonModifierKey = Enum(...PrintableKey, ...WhitespaceKey, ...UIKey, ...NavigationKey, ...EditingKey, ...FunctionKey)
export type NonModifierKey = Infer<typeof NonModifierKey>

export const Key = Enum(...NonModifierKey, ...ModifierKey)
export type Key = Infer<typeof Key>

export const KeyCombination = Enum(
  ...[...NonModifierKey].flatMap((key) => [
    // all subsets of modifiers, in canonical order (see `unparse()`)
    key,
    `Ctrl+${key}` as const,
    `Shift+${key}` as const,
    `Alt+${key}` as const,
    `Meta+${key}` as const,
    `Ctrl+Shift+${key}` as const,
    `Ctrl+Alt+${key}` as const,
    `Ctrl+Meta+${key}` as const,
    `Shift+Alt+${key}` as const,
    `Shift+Meta+${key}` as const,
    `Alt+Meta+${key}` as const,
    `Ctrl+Shift+Alt+${key}` as const,
    `Ctrl+Shift+Meta+${key}` as const,
    `Ctrl+Alt+Meta+${key}` as const,
    `Shift+Alt+Meta+${key}` as const,
    `Ctrl+Shift+Alt+Meta+${key}` as const,
  ]),
)
export type KeyCombination = Infer<typeof KeyCombination>

/**
 * Whether the given keys are a valid key sequence, i.e. either a single key
 * combination or a sequence starting with a key combination with a (non-Shift)
 * modifier, e.g. `Ctrl+A p`. Sequences starting with plain keys would take over
 * typing (e.g. `g g`) and are reserved for modal key bindings.
 */
export function is_valid_sequence(keys: KeyCombination[]): boolean {
  if (keys.length <= 1) {
    return true
  }
  const {ctrl, alt, meta} = parse(keys[0]).modifiers
  return ctrl || alt || meta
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
 * Associates a key sequence with either a named command (see `core/commands`),
 * optionally with arguments, or with an ad-hoc `action`. If both are given,
 * `action` takes precedence and `command` is only informative.
 */
/**
 * The owner of a key binding (e.g. a plot, a tool or a document). Callbacks
 * (`when` and `action`) are executed with the origin as their object.
 */
export type KeyBindingOrigin = Document | Model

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

export function is_upper_like(key: Key): boolean {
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

export function parse(key_combination: KeyCombination): KeyState {
  const keys = key_combination.split("+")
  const key = keys[keys.length - 1]
  // "Space" is an alias of " ", which is what `KeyboardEvent.key` reports
  const result = {
    key: key == "" ? "+" : key == "Space" ? " " : key as NonModifierKey,
    modifiers: {ctrl: false, shift: false, alt: false, meta: false},
  }
  for (const key of keys) {
    switch (key) {
      case "Ctrl": {
        result.modifiers.ctrl = true
        break
      }
      case "Shift": {
        result.modifiers.shift = true
        break
      }
      case "Alt": {
        result.modifiers.alt = true
        break
      }
      case "Meta": {
        result.modifiers.meta = true
        break
      }
    }
  }
  if (is_upper_like(result.key)) {
    result.modifiers.shift = true
  }
  return result
}

export function unparse(key_state: KeyState): KeyCombination {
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
  switch (key) {
    case " ": {
      s += "Space"
      break
    }
    default: {
      s += key
    }
  }
  return s as KeyCombination
}
