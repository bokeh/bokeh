import type {Document} from "document"
import type {InternalKeyBinding, KeyCombination, KeyState} from "./keyboard"
import {key_state, matches, platform, unparse} from "./keyboard"
import type {CommandRegistry, GivenArgs} from "./commands"
import {execute, execute_sync} from "./util/callbacks"
import {sort_by} from "./util/array"
import {logger} from "./logging"

/**
 * Receives feedback about key strokes dispatched within a scope.
 */
export interface KeyFeedback {
  /**
   * Called with key strokes of a pending key sequence, or with an empty
   * string when it is finished or abandoned.
   */
  key_strokes(keys: string): void

  /**
   * Called with a message (e.g. an unknown key sequence or a failed command).
   */
  notify(message: string): void
}

/**
 * A source of key bindings and commands, e.g. a plot or a document.
 *
 * Scopes with an element are active when a key event originates from
 * within that element (including shadow DOM). Scopes without an element
 * (i.e. documents' scopes) are always active.
 */
export interface KeyScope {
  readonly el: Element | null
  readonly document: Document | null
  readonly commands: CommandRegistry | null
  readonly feedback?: KeyFeedback | null
  key_bindings(): InternalKeyBinding[]

  /**
   * Receives key strokes (`keydown` and `keyup`) originating from within the
   * scope's element that weren't consumed by key bindings, e.g. for tools.
   */
  on_key?(event: KeyboardEvent): void
}

type Candidate = {
  binding: InternalKeyBinding
  scope: KeyScope
}

type State =
  {type: "none"} |
  {type: "seq", index: number, candidates: Candidate[], scopes: KeyScope[], keys: string}

function is_modifier(key: string): boolean {
  switch (key) {
    case "Control":
    case "Shift":
    case "Alt":
    case "AltGraph":
    case "Meta":
    case "OS":
      return true
    default:
      return false
  }
}

const non_text_inputs = new Set(["button", "checkbox", "color", "file", "image", "radio", "range", "reset", "submit"])

/**
 * Whether key strokes in the given element are used for editing text (see
 * `is_dispatched_in_editable()`).
 */
export function is_editable(target: EventTarget | null): boolean {
  if (target instanceof HTMLInputElement) {
    return !non_text_inputs.has(target.type)
  } else if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) {
    return true
  } else if (target instanceof HTMLElement) {
    return target.isContentEditable
  } else {
    return false
  }
}

/**
 * Text editing shortcuts, which are never dispatched in editable elements.
 */
const editing_shortcuts: KeyCombination[] = ["Mod+a", "Mod+c", "Mod+v", "Mod+x", "Mod+z", "Mod+Shift+z", "Mod+y"]

/**
 * Whether a key stroke in an editable element is dispatched to key bindings.
 * It isn't if it can be used for editing text, i.e. if it:
 *
 * - has no (non-Shift) modifier, e.g. `g` or `Shift+G`
 * - is a text editing shortcut, e.g. `Mod+c` or `Mod+z`
 * - on macOS, has only Option (Alt), which types characters (e.g. Option+C
 *   types "ç"), or Control without Command, which moves the cursor in text
 *   fields (e.g. Control+A and Control+E)
 */
export function is_dispatched_in_editable(event: KeyboardEvent, mac: boolean = platform.mac): boolean {
  const {ctrl, alt, meta} = key_state(event).modifiers
  if (!(ctrl || alt || meta)) {
    return false
  }
  if (mac && !meta) {
    return false
  }
  return !editing_shortcuts.some((shortcut) => matches(event, shortcut, mac))
}

/**
 * Dispatches key strokes to key bindings of all registered scopes on a page.
 *
 * Bindings of scopes containing the event's target are considered first
 * (innermost first), followed by bindings of their documents, followed by
 * bindings of all other documents. Among matching bindings, the one with
 * the highest priority wins, with ties resolved in the order given above.
 * Only one binding is executed per key stroke.
 *
 * Key sequences start with a key combination with a (non-Shift) modifier,
 * e.g. `Mod+a p`. A key stroke that doesn't continue a pending sequence
 * abandons it and is then dispatched as if no sequence was pending.
 *
 * Key strokes are dispatched in the bubble phase on the window, so that
 * components that handle keys themselves (e.g. a combobox handling arrow
 * keys or Escape) take precedence. Key strokes whose default action was
 * prevented are ignored. Key strokes that match a binding (or start or
 * continue a key sequence) are consumed, i.e. their default action is
 * prevented, including the corresponding `keyup` events. Other key strokes
 * are passed to the innermost scope that handles them (see `KeyScope.on_key`).
 */
export class KeyDispatcher {
  protected readonly _scopes: KeyScope[] = []
  protected _state: State = {type: "none"}
  protected readonly _consumed: Set<string> = new Set()

  constructor(readonly target: Window = window) {
    this._on_keydown = this._on_keydown.bind(this)
    this._on_keyup = this._on_keyup.bind(this)
    this._on_blur = this._on_blur.bind(this)
  }

  get scopes(): KeyScope[] {
    return [...this._scopes]
  }

  /**
   * Registers a scope. Returns a function that unregisters it.
   */
  register(scope: KeyScope): () => void {
    if (this._scopes.length == 0) {
      this._connect()
    }
    this._scopes.push(scope)
    return () => this.unregister(scope)
  }

  unregister(scope: KeyScope): void {
    const i = this._scopes.indexOf(scope)
    if (i != -1) {
      this._scopes.splice(i, 1)
      if (this._state.type != "none" && this._state.scopes.includes(scope)) {
        this.reset()
      }
      if (this._scopes.length == 0) {
        this._disconnect()
      }
    }
  }

  protected _connect(): void {
    this.target.addEventListener("keydown", this._on_keydown)
    this.target.addEventListener("keyup", this._on_keyup)
    this.target.addEventListener("blur", this._on_blur)
  }

  protected _disconnect(): void {
    this.target.removeEventListener("keydown", this._on_keydown)
    this.target.removeEventListener("keyup", this._on_keyup)
    this.target.removeEventListener("blur", this._on_blur)
    this._consumed.clear()
    this._state = {type: "none"}
  }

  /**
   * Whether a key sequence is in progress.
   */
  get is_pending(): boolean {
    return this._state.type != "none"
  }

  /**
   * Abandons a pending key sequence.
   */
  reset(): void {
    const {_state: state} = this
    this._state = {type: "none"}
    if (state.type != "none") {
      this._feedback(state.scopes, (feedback) => feedback.key_strokes(""))
    }
  }

  /**
   * Scopes active for the given event, in the order of precedence.
   */
  active_scopes(event: Event): KeyScope[] {
    const path = event.composedPath()
    const scopes: KeyScope[] = []

    for (const node of path) {
      for (const scope of this._scopes) {
        if (scope.el != null && scope.el == node) {
          scopes.push(scope)
        }
      }
    }

    const documents = new Set(scopes.map((scope) => scope.document))
    const doc_scopes = this._scopes.filter((scope) => scope.el == null)
    scopes.push(...doc_scopes.filter((scope) => documents.has(scope.document)))
    scopes.push(...doc_scopes.filter((scope) => !documents.has(scope.document)))

    return scopes
  }

  protected _feedback(scopes: KeyScope[], fn: (feedback: KeyFeedback) => void): boolean {
    for (const scope of scopes) {
      if (scope.feedback != null) {
        fn(scope.feedback)
        return true
      }
    }
    return false
  }

  protected _notify(scopes: KeyScope[], message: string): void {
    if (!this._feedback(scopes, (feedback) => feedback.notify(message))) {
      logger.warn(message)
    }
  }

  protected _key_strokes(scopes: KeyScope[], keys: string): void {
    this._feedback(scopes, (feedback) => feedback.key_strokes(keys))
  }

  protected _consume(event: KeyboardEvent): void {
    event.preventDefault()
    event.stopPropagation()
    this._consumed.add(event.code != "" ? event.code : event.key)
  }

  protected _on_keyup(event: KeyboardEvent): void {
    const code = event.code != "" ? event.code : event.key
    if (this._consumed.delete(code)) {
      event.preventDefault()
      event.stopPropagation()
    } else if (!event.defaultPrevented) {
      this._forward(event)
    }
  }

  /**
   * Passes a key stroke that wasn't consumed to the innermost scope that
   * handles key strokes.
   */
  protected _forward(event: KeyboardEvent): void {
    for (const scope of this.active_scopes(event)) {
      if (scope.on_key != null) {
        scope.on_key(event)
        break
      }
    }
  }

  protected _on_blur(): void {
    this._consumed.clear()
    this.reset()
  }

  protected _on_keydown(event: KeyboardEvent): void {
    if (event.defaultPrevented || event.isComposing) {
      return
    }
    if (!is_modifier(event.key) && this.dispatch(event)) {
      this._consume(event)
    } else {
      this._forward(event)
    }
  }

  /**
   * Dispatches a key stroke. Returns `true` if the key stroke was consumed.
   */
  dispatch(event: KeyboardEvent): boolean {
    const ev = key_state(event)
    const state = this._state

    switch (state.type) {
      case "seq":
        return this._dispatch_seq(ev, event, state)
      case "none":
        return this._dispatch_none(ev, event)
    }
  }

  protected _dispatch_none(ev: KeyState, event: KeyboardEvent): boolean {
    if (is_editable(event.composedPath()[0] ?? null) && !is_dispatched_in_editable(event)) {
      return false
    }

    const scopes = this.active_scopes(event)
    if (scopes.length == 0) {
      return false
    }

    const candidates: Candidate[] = []
    for (const scope of scopes) {
      for (const binding of scope.key_bindings()) {
        candidates.push({binding, scope})
      }
    }

    return this._match(ev, event, 0, candidates, scopes, "")
  }

  protected _dispatch_seq(ev: KeyState, event: KeyboardEvent, state: State & {type: "seq"}): boolean {
    const {scopes} = state
    if (event.repeat) {
      return true
    }
    if (this._match(ev, event, state.index, state.candidates, scopes, state.keys)) {
      return true
    }
    // abandon the sequence and dispatch the key stroke as if no sequence was pending
    const keys = `${state.keys} ${unparse(ev)}`
    this.reset()
    if (this._dispatch_none(ev, event)) {
      return true
    }
    this._notify(scopes, `unknown key sequence: ${keys}`)
    return false
  }

  /**
   * Matches the i-th key of candidate bindings. Executes a binding if one
   * fully matches or starts (or continues) a key sequence if longer bindings
   * match. Returns `true` if the key stroke was matched.
   */
  protected _match(ev: KeyState, event: KeyboardEvent, index: number, candidates: Candidate[], scopes: KeyScope[], keys: string): boolean {
    const matched = candidates.filter(({binding}) => {
      const {keys} = binding
      return index < keys.length && matches(event, keys[index])
    })

    if (matched.length == 0) {
      return false
    }

    const longer = matched.filter(({binding}) => binding.keys.length - 1 > index)
    if (longer.length != 0) {
      if (index == 0 && event.repeat) {
        return false
      }
      const new_keys = keys == "" ? unparse(ev) : `${keys} ${unparse(ev)}`
      this._state = {type: "seq", index: index + 1, candidates: longer, scopes, keys: new_keys}
      this._key_strokes(scopes, new_keys)
      return true
    }

    if (index != 0) {
      this.reset()
    }

    // higher priority wins; ties are resolved in the order of scopes and registration (sort_by() is stable)
    const prioritized = sort_by(matched, ({binding}) => -(binding.priority ?? 0))
    for (const candidate of prioritized) {
      if (this._is_enabled(candidate)) {
        this._execute(candidate, scopes)
        return true
      }
    }

    return index != 0
  }

  protected _is_enabled({binding, scope}: Candidate): boolean {
    const {when, action, command, origin} = binding
    if (when != null) {
      try {
        if (!execute_sync(when, origin)) {
          return false
        }
      } catch (error) {
        logger.error(`failed to evaluate key binding's 'when' condition: ${error}`)
        return false
      }
    }
    // bindings referencing commands are only enabled when the command is available
    return action != null || command == null || (scope.commands?.is_enabled(command) ?? false)
  }

  protected _execute({binding, scope}: Candidate, scopes: KeyScope[]): void {
    const {action, command, args, origin} = binding
    if (action != null) {
      void execute(action, origin)
    } else if (command != null && scope.commands != null) {
      this._execute_command(scope.commands, command, args ?? {}, scopes)
    }
  }

  protected _execute_command(commands: CommandRegistry, name: string, args: GivenArgs, scopes: KeyScope[]): void {
    commands.try_execute(name, args, (error) => this._notify(scopes, error.message))
  }
}

let _key_dispatcher: KeyDispatcher | null = null

/**
 * The key dispatcher of the current page.
 */
export function key_dispatcher(): KeyDispatcher {
  _key_dispatcher ??= new KeyDispatcher()
  return _key_dispatcher
}
