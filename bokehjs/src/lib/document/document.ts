import {default_resolver} from "../base"
import {version as js_version} from "../version"
import {logger} from "../core/logging"
import type {Class} from "core/class"
import type {ColorScheme, ContrastMode} from "core/enums"
import {HasProps} from "core/has_props"
import {with_theme} from "core/properties"
import {ModelResolver} from "core/resolvers"
import type {ModelRep} from "core/serialization"
import {Serializer} from "core/serialization"
import {Deserializer} from "core/serialization/deserializer"
import {Version} from "core/util/version"
import type {Ref} from "core/util/refs"
import type {ID} from "core/types"
import {Signal, Signal0} from "core/signaling"
import {isString} from "core/util/types"
import type {Equatable, Comparator} from "core/util/eq"
import {equals, is_equal} from "core/util/eq"
import {copy} from "core/util/array"
import {entries} from "core/util/object"
import * as sets from "core/util/set"
import type {CallbackLike} from "core/util/callbacks"
import {execute} from "core/util/callbacks"
import type {SyncPolicyKind} from "core/util/sync_policy"
import {assert} from "core/util/assert"
import {Model} from "model"
import {DocumentConfig} from "./config"
import {DocumentTheme, appearance_tokens} from "./theme"
import type {Appearance, BuiltinTheme, ThemeJson} from "./theme"
import type {ModelDef} from "./defs"
import {decode_def, decode_defs} from "./defs"
import type {BokehEvent, BokehEventType, BokehEventMap} from "core/bokeh_events"
import {ModelEvent} from "core/bokeh_events"
import {DocumentReady, LODStart, LODEnd} from "core/bokeh_events"
import type {DocumentEvent, DocumentChangedEvent, Decoded, DocumentChanged} from "./events"
import {DocumentEventBatch, ModelChangedEvent, RootRemovedEvent, TitleChangedEvent, ThemeChangedEvent, MessageSentEvent, RootAddedEvent} from "./events"
import type {ViewManager} from "core/view_manager"
import {DOMComponentView} from "core/dom_view"

Deserializer.register("model", decode_def)

export type Out<T> = T

export type DocumentEventCallback<T extends BokehEvent = BokehEvent> = CallbackLike<Document, [T]>

export type SyncFlush = {
  model: Model
  attr: string
  policy?: SyncPolicyKind
}

// Dispatches events to the subscribed models
export class EventManager {
  readonly subscribed_models: Set<Model> = new Set()

  constructor(readonly document: Document) {}

  send_event(bokeh_event: BokehEvent): void {
    if (bokeh_event.publish) {
      const event = new MessageSentEvent(this.document, "bokeh_event", bokeh_event)
      this.document._trigger_on_change(event)
    }

    this.document._trigger_on_event(bokeh_event)
  }

  trigger(event: ModelEvent): void {
    for (const model of this.subscribed_models) {
      if (event.origin != null && event.origin != model) {
        continue
      }
      model._process_event(event)
    }
  }
}

export type DocJson = {
  version?: string
  title?: string
  defs?: ModelDef[]
  config?: ModelRep
  theme?: ThemeJson
  roots: ModelRep[]
  callbacks?: {[key: string]: ModelRep[]}
}

export type Patch = {
  events: DocumentChanged[]
}

export const documents: Document[] = []

export const DEFAULT_TITLE = "Bokeh Application"

function immediate_refs(value: unknown): HasProps[] {
  const refs: HasProps[] = []
  const collector = {
    add(ref: HasProps): void {
      refs.push(ref)
    },

    has(_ref: HasProps): boolean {
      return false
    },
  }
  HasProps._value_record_references(value, collector, {recursive: false})
  return refs
}

function immediate_model_refs(model: HasProps): HasProps[] {
  const refs: HasProps[] = []
  for (const prop of model.syncable_properties()) {
    if (!prop.is_unset && prop.may_have_refs) {
      refs.push(...immediate_refs(prop.get_value()))
    }
  }
  return refs
}

/**
 * Find exactly the reached models whose identity cannot be reconstructed from
 * tree position: objects referenced more than once and members of cycles.
 * Traversal covers model properties and nested containers but never expands
 * beyond the values supplied by the document serializer.
 */
function models_with_ids(values: unknown[]): Set<HasProps> {
  const counts: Map<HasProps, number> = new Map()
  const children: Map<HasProps, HasProps[]> = new Map()

  function count(model: HasProps): void {
    counts.set(model, (counts.get(model) ?? 0) + 1)
  }

  for (const value of values) {
    for (const ref of immediate_refs(value)) {
      count(ref)
    }
  }

  const queue = [...counts.keys()]
  const seen: Set<HasProps> = new Set()
  for (let i = 0; i < queue.length; i++) {
    const model = queue[i]
    if (seen.has(model)) {
      continue
    }

    seen.add(model)
    const refs = immediate_model_refs(model)
    children.set(model, refs)
    for (const ref of refs) {
      count(ref)
      queue.push(ref)
    }
  }

  const cyclic: Set<HasProps> = new Set()
  const stack: HasProps[] = []
  const visiting: Set<HasProps> = new Set()
  const visited: Set<HasProps> = new Set()

  function visit(model: HasProps): void {
    if (visiting.has(model)) {
      const index = stack.indexOf(model)
      for (const ref of stack.slice(index)) {
        cyclic.add(ref)
      }
      return
    }
    if (visited.has(model)) {
      return
    }

    visiting.add(model)
    stack.push(model)
    for (const ref of children.get(model) ?? []) {
      visit(ref)
    }
    stack.pop()
    visiting.delete(model)
    visited.add(model)
  }

  for (const model of counts.keys()) {
    visit(model)
  }

  const result: Set<HasProps> = new Set(cyclic)
  for (const [model, count] of counts) {
    if (count > 1) {
      result.add(model)
    }
  }

  return result
}

export type DocumentOptions = {
  theme?: BuiltinTheme | DocumentTheme
  roots?: Iterable<HasProps>
  resolver?: ModelResolver
  recompute_timeout?: number
}

export type DocumentFromJsonOptions = {
  events?: Out<DocumentEvent[]>
  buffers?: Map<ID, ArrayBuffer>
  resolver?: ModelResolver
}

// This class should match the API of the Python Document class
// as much as possible.
export class Document implements Equatable {
  /** @experimental */
  views_manager?: ViewManager

  readonly event_manager: EventManager
  readonly idle: Signal0<this>
  readonly sync_flush: Signal<SyncFlush, this>
  readonly resolver: ModelResolver

  protected readonly _init_timestamp: number
  protected _title: string
  protected _roots: HasProps[]
  protected _all_models: Map<ID, HasProps>
  protected _new_models: Set<HasProps>
  protected _all_models_freeze_count: number
  protected readonly _sync_deferred = new WeakMap<Model, Set<string>>()
  protected _callbacks: Map<((event: DocumentEvent) => void) | ((event: DocumentChangedEvent) => void), boolean>
  protected _document_callbacks: Map<string, DocumentEventCallback[]>
  protected _message_callbacks: Map<string, Set<(data: unknown) => void>>
  private _idle_roots: WeakSet<HasProps>
  protected _interactive_timestamp: number | null
  protected _interactive_plot: Model | null
  protected _interactive_finalize: (() => void) | null
  protected _recompute_timeout: number
  protected _system_scheme: MediaQueryList
  private readonly _system_contrast: MediaQueryList
  private readonly _forced_colors: MediaQueryList
  private _frontend_appearance: Partial<Appearance> = {}
  private _host_appearance: Partial<Appearance> = {}
  private _viewer_appearance: Partial<Appearance> = {}
  private _appearance: Appearance = {color_scheme: "light", contrast: "normal"}
  readonly appearance_changed = new Signal<Appearance, this>(this, "appearance_changed")
  protected readonly _on_system_scheme_change: () => void
  protected _destroyed: boolean = false

  private _config?: DocumentConfig
  private _theme: DocumentTheme = new DocumentTheme()
  get theme(): DocumentTheme {
    return this._theme
  }
  set theme(theme: DocumentTheme) {
    this.set_theme(theme)
  }
  set_theme(theme: DocumentTheme, {sync = true}: {sync?: boolean} = {}): void {
    if (this._theme == theme) {
      return
    }
    this._theme = theme
    this._apply_theme()
    this._on_system_scheme_change()
    if (sync) {
      this._trigger_on_change(new ThemeChangedEvent(this, theme.json))
    }
  }
  get config(): DocumentConfig {
    assert(this._config != null, "configuration is missing")
    return this._config
  }
  set config(config: DocumentConfig) {
    this.freeze_all_models(() => this._config = config)
  }

  constructor(options: DocumentOptions = {}) {
    documents.push(this)
    this._init_timestamp = Date.now()
    this.resolver = options.resolver ?? new ModelResolver(default_resolver)
    this._title = DEFAULT_TITLE
    this._roots = []
    this._all_models = new Map()
    this._new_models = new Set()
    this._all_models_freeze_count = 0
    this._callbacks = new Map()
    this._document_callbacks = new Map()
    this._message_callbacks = new Map()
    this.event_manager = new EventManager(this)
    this.idle = new Signal0(this, "idle")
    this.sync_flush = new Signal(this, "sync_flush")
    this._idle_roots = new WeakSet()
    this._interactive_timestamp = null
    this._interactive_plot = null
    this._recompute_timeout = options.recompute_timeout ?? 30_000 /* 30s */
    if (options.roots != null) {
      this._add_roots(...options.roots)
    }
    this.on_message("bokeh_event", (event) => {
      assert(event instanceof ModelEvent)
      this.event_manager.trigger(event)
    })
    this._system_scheme = matchMedia("(prefers-color-scheme: dark)")
    this._system_contrast = matchMedia("(prefers-contrast: more)")
    this._forced_colors = matchMedia("(forced-colors: active)")
    this._on_system_scheme_change = () => this.set_color_scheme(this.config.color_scheme)
    this.config = DocumentConfig.create()
    if (options.theme != null) {
      this.set_theme(isString(options.theme) ? new DocumentTheme(options.theme) : options.theme, {sync: false})
    }
    this.set_color_scheme(this.config.color_scheme)
    this._system_scheme.addEventListener("change", this._on_system_scheme_change)
    this._system_contrast.addEventListener("change", this._on_system_scheme_change)
    this._forced_colors.addEventListener("change", this._on_system_scheme_change)
    this.config.on_change(this.config.properties.color_scheme, this._on_system_scheme_change)
    this.config.on_change(this.config.properties.contrast, this._on_system_scheme_change)
    this.on_event("document_ready", this._on_system_scheme_change)
    this.on_change((event: DocumentChangedEvent) => {
      if (event instanceof RootAddedEvent) {
        this._on_system_scheme_change()
      } else if (event instanceof ModelChangedEvent && event.attr == "theme_role") {
        this._apply_theme_to(event.model)
      }
    })
  }

  [equals](that: this, _cmp: Comparator): boolean {
    return this == that
  }

  get all_models(): Set<HasProps> {
    return new Set(this._all_models.values())
  }

  begin_sync_deferral(model: Model, attr: string): void {
    const attrs = this._sync_deferred.get(model) ?? (() => {
      const attrs = new Set<string>()
      this._sync_deferred.set(model, attrs)
      return attrs
    })()
    attrs.add(attr)
  }

  request_sync_flush(model: Model, attr: string, policy?: SyncPolicyKind): void {
    const attrs = this._sync_deferred.get(model)
    const deferred = attrs?.delete(attr) ?? false
    if (policy != "committed" || deferred) {
      this.sync_flush.emit({model, attr, policy})
    }
  }

  is_sync_deferred(model: Model, attr: string): boolean {
    return this._sync_deferred.get(model)?.has(attr) ?? false
  }

  get is_idle(): boolean {
    // TODO: models without views, e.g. data models
    for (const root of this.roots()) {
      if (!this._idle_roots.has(root)) {
        return false
      }
    }
    return true
  }

  get is_destroyed(): boolean {
    return this._destroyed
  }

  destroy(): void {
    if (this._destroyed) {
      return
    }
    this._destroyed = true

    this.views_manager?.clear()
    this.views_manager = undefined
    this._system_scheme.removeEventListener("change", this._on_system_scheme_change)
    this._system_contrast.removeEventListener("change", this._on_system_scheme_change)
    this._forced_colors.removeEventListener("change", this._on_system_scheme_change)
    this._cancel_recompute_all_models()

    const config = this._config
    this.clear({sync: false})
    this._recompute_all_models()
    config?.destroy()

    this._callbacks.clear()
    this._document_callbacks.clear()
    this._message_callbacks.clear()
    this.event_manager.subscribed_models.clear()

    const i = documents.indexOf(this)
    if (i >= 0) {
      documents.splice(i, 1)
    }
  }

  private _notified_idle: boolean = false
  notify_idle(model: HasProps): void {
    if (this._notified_idle || !this.roots().includes(model)) {
      return
    }
    this._idle_roots.add(model)
    if (this.is_idle) {
      logger.info(`document idle at ${Date.now() - this._init_timestamp} ms`)
      this.event_manager.send_event(new DocumentReady())
      this.idle.emit()
      this._notified_idle = true
    }
  }

  clear({sync}: {sync?: boolean} = {}): void {
    this._push_all_models_freeze()
    try {
      while (this._roots.length > 0) {
        this.remove_root(this._roots[0], {sync})
      }
      this._config = undefined
    } finally {
      this._pop_all_models_freeze()
    }
  }

  interactive_start(plot: Model, finalize: (() => void) | null = null): void {
    if (this._interactive_plot == null) {
      this._interactive_plot = plot
      this._interactive_plot.trigger_event(new LODStart())
    }
    this._interactive_finalize = finalize
    this._interactive_timestamp = Date.now()
  }

  interactive_stop(): void {
    if (this._interactive_plot != null) {
      this._interactive_plot.trigger_event(new LODEnd())
      if (this._interactive_finalize != null) {
        this._interactive_finalize()
      }
    }
    this._interactive_plot = null
    this._interactive_timestamp = null
    this._interactive_finalize = null
  }

  interactive_duration(): number {
    if (this._interactive_timestamp == null) {
      return -1
    } else {
      return Date.now() - this._interactive_timestamp
    }
  }

  destructively_move(dest_doc: Document): void {
    if (dest_doc === this) {
      throw new Error("Attempted to overwrite a document with itself")
    }

    // Don't synchronize root removal with the server, because we are rebuilding from
    // scratch and server has the complete state. However, events will be distributed
    // internally within bokehjs, because UI refresh depends on this (in standalone
    // embedding and its derivatives).
    dest_doc.clear({sync: false})

    // we have to remove ALL roots before adding any
    // to the new doc or else models referenced from multiple
    // roots could be in both docs at once, which isn't allowed.
    const {config} = this
    const roots = copy(this._roots)
    this.clear({sync: false})

    for (const root of [...roots, config]) {
      if (root.document != null) {
        throw new Error(`Somehow we didn't detach ${root}`)
      }
    }

    if (this._all_models.size != 0) {
      throw new Error(`this._all_models still had stuff in it: ${this._all_models}`)
    }

    dest_doc.config = config
    dest_doc.set_theme(this.theme, {sync: false})
    config.disconnect(config.properties.color_scheme.change, this._on_system_scheme_change)
    config.on_change(config.properties.color_scheme, dest_doc._on_system_scheme_change)
    config.disconnect(config.properties.contrast.change, this._on_system_scheme_change)
    config.on_change(config.properties.contrast, dest_doc._on_system_scheme_change)

    for (const root of roots) {
      dest_doc.add_root(root)
    }

    dest_doc.set_title(this._title)
    dest_doc.set_color_scheme(dest_doc.config.color_scheme)
  }

  private _hold_models_freeze: boolean = false

  freeze_all_models(fn: () => void): void {
    this._push_all_models_freeze()
    try {
      fn()
    } finally {
      this._pop_all_models_freeze()
    }
  }

  protected _push_all_models_freeze(): void {
    if (this._hold_models_freeze) {
      return
    }
    this._all_models_freeze_count += 1
  }

  protected _pop_all_models_freeze(): void {
    if (this._hold_models_freeze) {
      return
    }
    this._all_models_freeze_count -= 1
    if (this._all_models_freeze_count === 0) {
      this._recompute_all_models()
    }
  }

  protected _recompute_timer: number | null = null

  protected _cancel_recompute_all_models(): void {
    if (this._recompute_timer != null) {
      clearTimeout(this._recompute_timer)
      this._recompute_timer = null
    }
  }

  protected _schedule_recompute_all_models(): void {
    const timeout = this._recompute_timeout
    if (isNaN(timeout) || timeout <= 0) {
      this._recompute_all_models()
    } else if (isFinite(timeout) && this._recompute_timer == null) {
      // Throttle, don't debounce: an already pending recomputation is left
      // alone, so that `timeout` bounds how long unreachable models can linger
      // in `_all_models`. Restarting the timer on every update would defer the
      // recomputation indefinitely in a document that is updated more often
      // than `timeout`, e.g. any server application with a periodic callback.
      this._recompute_timer = setTimeout(() => {
        this._recompute_all_models()
      }, timeout)
    }
  }

  protected _recompute_all_models(): void {
    this._cancel_recompute_all_models()

    let new_all_models_set = new Set<HasProps>()
    for (const r of this.all_roots) {
      new_all_models_set = sets.union(new_all_models_set, r.references())
    }
    const old_all_models_set = new Set(this._all_models.values())
    const to_detach = sets.difference(old_all_models_set, new_all_models_set)
    const to_attach = sets.difference(new_all_models_set, old_all_models_set)
    const recomputed: Map<ID, HasProps> = new Map()
    for (const model of new_all_models_set) {
      recomputed.set(model.id, model)
    }
    for (const d of to_detach) {
      d.detach_document()
    }
    for (const model of to_attach) {
      model.attach_document(this)
      this._new_models.add(model)
      if (this._config != null) {
        this._apply_theme_to(model)
      }
    }
    this._all_models = recomputed
  }

  partially_update_all_models(value: unknown): void {
    const refs = new Set<HasProps>()
    HasProps._value_record_references(value, refs, {recursive: false})
    for (const ref of refs) {
      if (!this._all_models.has(ref.id)) {
        ref.attach_document(this)
        this._new_models.add(ref)
        this._all_models.set(ref.id, ref)
        this._apply_theme_to(ref)
      }
    }
    this._schedule_recompute_all_models()
  }

  get all_roots(): HasProps[] {
    const all_roots = [...this._roots]
    if (this._config != null) {
      all_roots.push(this._config)
    }
    return all_roots
  }

  roots(): HasProps[] {
    return this._roots
  }

  protected _add_roots(...models: HasProps[]): boolean {
    models = models.filter((model) => !this._roots.includes(model))
    if (models.length == 0) {
      return false
    }

    this._push_all_models_freeze()
    try {
      this._roots.push(...models)
    } finally {
      this._pop_all_models_freeze()
    }

    return true
  }

  protected _remove_root(model: HasProps): boolean {
    const i = this._roots.indexOf(model)
    if (i < 0) {
      return false
    }

    this._push_all_models_freeze()
    try {
      this._roots.splice(i, 1)
    } finally {
      this._pop_all_models_freeze()
    }

    return true
  }

  protected _set_title(title: string): boolean {
    const new_title = title != this._title
    if (new_title) {
      this._title = title
    }
    return new_title
  }

  add_root(model: HasProps, {sync}: {sync?: boolean} = {}): void {
    if (this._add_roots(model)) {
      const event = new RootAddedEvent(this, model)
      event.sync = sync ?? true
      this._trigger_on_change(event)
    }
  }

  remove_root(model: HasProps, {sync}: {sync?: boolean} = {}): void {
    if (this._remove_root(model)) {
      const event = new RootRemovedEvent(this, model)
      event.sync = sync ?? true
      this._trigger_on_change(event)
    }
  }

  set_title(title: string, {sync}: {sync?: boolean} = {}): void {
    if (this._set_title(title)) {
      const event = new TitleChangedEvent(this, title)
      event.sync = sync ?? true
      this._trigger_on_change(event)
    }
  }

  title(): string {
    return this._title
  }

  get_model_by_id(model_id: string): HasProps | null {
    return this._all_models.get(model_id) ?? null
  }

  get_model_by_name(name: string): HasProps | null {
    const found = []
    for (const model of this._all_models.values()) {
      if (model instanceof Model && model.name == name) {
        found.push(model)
      }
    }

    switch (found.length) {
      case 0:
        return null
      case 1:
        return found[0]
      default:
        throw new Error(`Multiple models are named '${name}'`)
    }
  }

  on_message(msg_type: string, callback: (msg_data: unknown) => void): void {
    const message_callbacks = this._message_callbacks.get(msg_type)
    if (message_callbacks == null) {
      this._message_callbacks.set(msg_type, new Set([callback]))
    } else {
      message_callbacks.add(callback)
    }
  }

  remove_on_message(msg_type: string, callback: (msg_data: unknown) => void): void {
    this._message_callbacks.get(msg_type)?.delete(callback)
  }

  protected _trigger_on_message(msg_type: string, msg_data: unknown): void {
    const message_callbacks = this._message_callbacks.get(msg_type)
    if (message_callbacks != null) {
      for (const cb of message_callbacks) {
        cb(msg_data)
      }
    }
  }

  on_change(callback: (event: DocumentEvent) => void, allow_batches: true): void
  on_change(callback: (event: DocumentChangedEvent) => void, allow_batches?: false): void

  on_change(callback: ((event: DocumentEvent) => void) | ((event: DocumentChangedEvent) => void), allow_batches: boolean = false): void {
    if (!this._callbacks.has(callback)) {
      this._callbacks.set(callback, allow_batches)
    }
  }

  remove_on_change(callback: ((event: DocumentEvent) => void) | ((event: DocumentChangedEvent) => void)): void {
    this._callbacks.delete(callback)
  }

  _trigger_on_change(event: DocumentEvent): void {
    for (const [callback, allow_batches] of this._callbacks) {
      if (!allow_batches && event instanceof DocumentEventBatch) {
        for (const ev of event.events) {
          callback(ev)
        }
      } else {
        callback(event as any) // TODO
      }
    }
  }

  _trigger_on_event(event: BokehEvent): void {
    const callbacks = this._document_callbacks.get(event.event_name)
    if (callbacks != null) {
      for (const callback of callbacks) {
        void execute(callback, this, event)
      }
    }
  }

  on_event<T extends BokehEventType>(event: T, ...callback: DocumentEventCallback<BokehEventMap[T]>[]): void
  on_event<T extends BokehEvent>(event: Class<T>, ...callback: DocumentEventCallback<T>[]): void

  on_event(event: string | Class<BokehEvent>, ...callbacks: DocumentEventCallback[]): void {
    const name = isString(event) ? event : event.prototype.event_name

    const existing = this._document_callbacks.get(name) ?? []
    const added = callbacks

    this._document_callbacks.set(name, [...existing, ...added])
  }

  /** Omit defaults by default so theme variants stay live after a round trip. */
  to_json_string(include_defaults: boolean = false): string {
    return JSON.stringify(this.to_json(include_defaults))
  }

  /** Pass `true` only for a snapshot with model defaults materialized. */
  to_json(include_defaults: boolean = false, binary: boolean = false): DocJson {
    return this._to_json(include_defaults, "always", [], binary)
  }

  /**
   * Serialize this document for a static embed payload.
   *
   * Anonymous models omit IDs, while shared and cyclic models retain the IDs
   * required to reconstruct identity. Any included ID is a graph or runtime
   * reconstruction detail, not a durable browser address. `models_with_ids`
   * is only for model identities referenced outside the serialized graph.
   * Embed roots should be addressed by logical key and document-root
   * ordinal, not by forcing a model ID solely for DOM mounting.
   *
   * Canonical documents and live protocol messages must use [[to_json]].
   */
  to_static_json(include_defaults: boolean = false, models_with_ids: Iterable<HasProps> = []): DocJson {
    return this._to_json(include_defaults, "minimal", models_with_ids)
  }

  _to_json(include_defaults: boolean = false, model_ids: "always" | "minimal" = "always",
      extra_models_with_ids: Iterable<HasProps> = [], binary: boolean = false): DocJson {
    const ids = model_ids == "minimal" ? new Set([...models_with_ids([this.config, this._roots]), ...extra_models_with_ids]) : null
    const serializer = new Serializer({include_defaults, binary, snapshot: binary, models_with_ids: ids, compact: model_ids == "minimal"})
    const config = serializer.encode(this.config)
    const roots = serializer.encode(this._roots)
    const result: DocJson = {
      version: js_version,
      title: this._title,
      config,
      roots,
    }
    if (!this.theme.is_default) {
      result.theme = this.theme.json
    }
    return result
  }

  static from_json_string(s: string, options?: DocumentFromJsonOptions): Document {
    return Document.from_json(JSON.parse(s), options)
  }

  private static _handle_version(json: DocJson): void {
    if (json.version == null) {
      logger.warn("'version' field is missing")
    }

    const py_version = json.version ?? "0.0.0"

    const py_ver = Version.from(py_version)
    const js_ver = Version.from(js_version)

    const message = `new document using Bokeh ${py_version} and BokehJS ${js_version}`

    if (is_equal(py_ver, js_ver)) {
      logger.debug(message)
    } else {
      logger.warn(`Bokeh/BokehJS version mismatch: ${message}`)
    }
  }

  static from_json(doc_json: DocJson, options: DocumentFromJsonOptions = {}): Document {
    logger.debug("Creating Document from JSON")
    Document._handle_version(doc_json)

    const {events, buffers = new Map(), resolver: parent_resolver = default_resolver} = options

    const resolver = new ModelResolver(parent_resolver)
    if (doc_json.defs != null) {
      const deserializer = new Deserializer(resolver)
      decode_defs(doc_json.defs, deserializer, buffers)
    }

    const doc = new Document({resolver})
    const theme = doc_json.theme == null ? undefined : new Deserializer(resolver).decode(doc_json.theme, buffers) as ThemeJson
    doc.set_theme(new DocumentTheme(theme), {sync: false})
    doc._push_all_models_freeze()

    const listener = (event: DocumentEvent) => events?.push(event)
    doc.on_change(listener, true)
    try {
      try {
        const deserializer = new Deserializer(resolver, doc._all_models, (obj) => obj.attach_document(doc))

        const config = with_theme(doc.theme, () => deserializer.decode(doc_json.config, buffers))
        assert(config instanceof DocumentConfig || config == null)
        if (config != null) {
          doc.config = config
          doc.set_color_scheme(config.color_scheme)
          config.on_change(config.properties.color_scheme, doc._on_system_scheme_change)
          config.on_change(config.properties.contrast, doc._on_system_scheme_change)
        }

        const appearance = doc.theme.at(doc.appearance.color_scheme, doc.appearance.contrast)
        const roots = with_theme(appearance, () => deserializer.decode(doc_json.roots, buffers)) as Model[]

        const callbacks = (() => {
          if (doc_json.callbacks != null) {
            return with_theme(doc.theme, () => deserializer.decode(doc_json.callbacks, buffers)) as {[key: string]: DocumentEventCallback[]}
          } else {
            return {}
          }
        })()

        doc.remove_on_change(listener)

        for (const [event, event_callbacks] of entries(callbacks)) {
          doc.on_event(event as BokehEventType, ...event_callbacks)
        }

        for (const root of roots) {
          doc.add_root(root)
        }

        if (doc_json.title != null) {
          doc.set_title(doc_json.title)
        }
      } finally {
        doc._pop_all_models_freeze()
      }
      doc._apply_theme()
    } catch (error) {
      doc.remove_on_change(listener)
      doc.destroy()
      throw error
    }
    return doc
  }

  replace_with_json(json: DocJson, buffers: Map<ID, ArrayBuffer> = new Map()): void {
    const replacement = Document.from_json(json, {buffers})
    replacement.destructively_move(this)
  }

  create_json_patch(events: DocumentChangedEvent[]): Patch {
    for (const event of events) {
      if (event.document != this) {
        throw new Error("Cannot create a patch using events from a different document")
      }
    }

    const references: Map<HasProps, Ref> = new Map()
    for (const model of this._all_models.values()) {
      if (!this._new_models.has(model)) {
        references.set(model, model.ref())
      }
    }

    const serializer = new Serializer({references, binary: true})
    const patch = {events: serializer.encode(events)}

    this._new_models.clear()
    return patch
  }

  apply_json_patch(patch: Patch, buffers: Map<ID, ArrayBuffer> = new Map()): void {
    const {_hold_models_freeze} = this
    this._hold_models_freeze = true
    try {
      this._apply_json_patch(patch, buffers)
    } finally {
      this._hold_models_freeze = _hold_models_freeze
    }
    this._schedule_recompute_all_models()
  }

  protected _apply_json_patch(patch: Patch, buffers: Map<ID, ArrayBuffer> = new Map()): void {
    const finalize = (obj: HasProps) => {
      obj.attach_document(this)
      this._new_models.add(obj)
      this._all_models.set(obj.id, obj)
      return () => {
        this._new_models.delete(obj)
        if (this._all_models.get(obj.id) == obj) {
          this._all_models.delete(obj.id)
        }
      }
    }
    const deserializer = new Deserializer(this.resolver, this._all_models, finalize)
    const incoming_theme = [...patch.events].reverse().find((event) => event.kind == "ThemeChanged")
    const decode_theme = incoming_theme?.kind == "ThemeChanged" ? new DocumentTheme(incoming_theme.theme) : this.theme
    const appearance = decode_theme.at(this.appearance.color_scheme, this.appearance.contrast)
    const events = with_theme(appearance, () => deserializer.decode(patch.events, buffers)) as Decoded.DocumentChanged[]

    for (const event of events) {
      switch (event.kind) {
        case "MessageSent": {
          const {msg_type, msg_data} = event
          this._trigger_on_message(msg_type, msg_data)
          break
        }
        case "ModelChanged": {
          const {model, attr, new: value, themed} = event
          if (themed != true) {
            model.setv({[attr]: value}, {sync: false})
            if (attr == "theme_role") {
              this._apply_theme_to(model)
            }
          }
          break
        }
        case "ThemeChanged": {
          this.set_theme(new DocumentTheme(event.theme), {sync: false})
          break
        }
        case "ColumnDataChanged": {
          event.model._apply_column_data_changed(event)
          break
        }
        case "ColumnsStreamed": {
          event.model._apply_columns_streamed(event)
          break
        }
        case "ColumnsPatched": {
          event.model._apply_columns_patched(event)
          break
        }
        case "RootAdded": {
          this.add_root(event.model, {sync: false})
          break
        }
        case "RootRemoved": {
          this.remove_root(event.model, {sync: false})
          break
        }
        case "TitleChanged": {
          this.set_title(event.title, {sync: false})
          break
        }
        default: {
          throw new Error(`unknown patch event type '${(event as any).kind}'`) // XXX
        }
      }
    }
  }

  get appearance(): Readonly<Appearance> {
    return this._appearance
  }

  /** Apply a viewer selection in this browser without modifying document configuration. */
  set_appearance(appearance: Partial<Appearance>): void {
    this._viewer_appearance = {...appearance}
    this._on_system_scheme_change()
  }

  /** Supply the ambient appearance of the mount or the notebook frontend. */
  set_host_appearance(appearance: Partial<Appearance>, source: "mount" | "frontend" = "mount"): void {
    const previous = source == "mount" ? this._host_appearance : this._frontend_appearance
    if (previous.color_scheme == appearance.color_scheme && previous.contrast == appearance.contrast) {
      return
    }
    if (source == "mount") {
      this._host_appearance = {...appearance}
    } else {
      this._frontend_appearance = {...appearance}
    }
    this._on_system_scheme_change()
  }

  private _resolve_color_scheme(scheme: ColorScheme): Appearance["color_scheme"] {
    if (this._viewer_appearance.color_scheme != null) {
      return this._viewer_appearance.color_scheme
    }
    if (scheme != "system" && this.config.properties.color_scheme.dirty) {
      return scheme
    }
    return this._host_appearance.color_scheme ?? this._frontend_appearance.color_scheme ??
      (scheme == "system" ? this._system_scheme.matches ? "dark" : "light" : scheme)
  }

  private _resolve_contrast(contrast: ContrastMode): Appearance["contrast"] {
    return this._viewer_appearance.contrast ?? (contrast != "auto" ? contrast :
      this._host_appearance.contrast ?? this._frontend_appearance.contrast ??
      (this._system_contrast.matches || this._forced_colors.matches ? "high" : "normal"))
  }

  set_color_scheme(color_scheme: ColorScheme): void {
    const scheme = this._resolve_color_scheme(color_scheme)
    const contrast = this._resolve_contrast(this.config.contrast)
    const changed = scheme != this._appearance.color_scheme || contrast != this._appearance.contrast
    if (changed) {
      this._appearance = {color_scheme: scheme, contrast}
      this._apply_theme()
    }
    const tokens = this.theme.tokens(this.appearance)
    const apply_appearance = (el: HTMLElement): void => {
      el.style.setProperty("--bokeh-color-scheme", scheme)
      for (const token of appearance_tokens) {
        const variable = `--bk-theme-${token}`
        if (Object.hasOwn(tokens, token)) {
          el.style.setProperty(variable, tokens[token])
        } else {
          el.style.removeProperty(variable)
        }
      }
    }
    if (changed) {
      this.appearance_changed.emit(this._appearance)
    }
    if (document.documentElement.hasAttribute("data-bokeh-standalone")) {
      apply_appearance(document.documentElement)
    }
    if (this.views_manager != null) {
      for (const view of this.views_manager) {
        if (view instanceof DOMComponentView && view.is_top_level) {
          apply_appearance(view.el)
        }
      }
    }
  }

  private _apply_theme(): void {
    if (this._config == null) {
      return
    }
    for (const model of this._all_models.values()) {
      this._apply_theme_to(model)
    }
  }

  private _apply_theme_to(model: HasProps): void {
    const scheme = this._resolve_color_scheme(this.config.color_scheme)
    const values = this.theme.values_for(model, scheme, this._resolve_contrast(this.config.contrast))
    let changed = false
    for (const [attr, prop] of Object.entries(model.properties)) {
      if (prop.set_theme_value(values.get(attr))) {
        prop.change.emit()
        changed = true
      }
    }
    if (changed) {
      model.change.emit()
    }
  }
}
