import {HasProps} from "./core/has_props"
import type {HasPropsClass} from "./core/has_props"
import type {Class} from "./core/class"
import type {Dict} from "./core/types"
import type {Serializer, ObjectRep, ObjectRefRep} from "./core/serialization"
import type {ModelEvent, ModelEventType, BokehEventMap} from "./core/bokeh_events"
import type * as p from "./core/properties"
import {isString, isPlainObject} from "./core/util/types"
import {dict, entries, is_empty} from "./core/util/object"
import type {Comparator} from "core/util/eq"
import {equals} from "core/util/eq"
import {logger} from "./core/logging"
import type {CallbackLike0} from "./core/util/callbacks"
import {execute} from "./core/util/callbacks"
import {SyncPolicyQueue} from "./core/util/sync_policy"
import type {SyncPolicy, SyncPolicyKind} from "./core/util/sync_policy"
import {KeyVal, Str, Float, List, Enum, Null, Or, Tuple} from "core/kinds"
import type {Infer} from "core/kinds"
import {Signal} from "./core/signaling"

export type ModelSelector<T extends HasProps> = HasPropsClass<T> | string | {type: string}

export type ChangeCallback = CallbackLike0<Model>

export type EventCallback<T extends ModelEvent = ModelEvent> = CallbackLike0<T>

export const CallbackPolicy = Or(
  Tuple(Enum("immediate"), Null),
  Tuple(Enum("committed"), Null),
  Tuple(Enum("throttle"), Float),
  Tuple(Enum("debounce"), Float),
)
export type CallbackPolicy = ["immediate", null] | SyncPolicy

type JSCallbackQueueKey = readonly [
  event: string,
  kind: SyncPolicyKind,
  wait: number | null,
  callback_id: string,
]

const SubscribedChanges = KeyVal(Str, List(CallbackPolicy))
type SubscribedChanges = Infer<typeof SubscribedChanges>

const JSCallbackPolicies = KeyVal(Str, KeyVal(Str, List(CallbackPolicy)))
type JSCallbackPolicies = Infer<typeof JSCallbackPolicies>

export namespace Model {
  export type Attrs = p.AttrsOf<Props>

  export type Props = HasProps.Props & {
    user_data: p.Property<DataModel | null>
    tags: p.Property<unknown[]>
    name: p.Property<string | null>
    theme_role: p.Property<string | null>
    syncable: p.Property<boolean>
  } & Internal

  export type Internal = {
    _js_property_callbacks: p.Property<Dict<ChangeCallback[]>>
    _js_property_callback_policies: p.Property<JSCallbackPolicies>
    _js_event_callbacks: p.Property<Dict<EventCallback[]>>
    _subscribed_changes: p.Property<SubscribedChanges>
    _subscribed_events: p.Property<Set<string>>
  }
}

export interface Model extends Model.Attrs {}

export abstract class Model extends HasProps {
  declare properties: Model.Props

  private readonly _js_callbacks: [Signal<unknown, object>, () => void][] = []

  protected readonly _js_callback_queue = new SyncPolicyQueue<ChangeCallback, JSCallbackQueueKey>((callback) => {
    void execute(callback, this)
  })

  protected readonly _sync_flush_listener = ({model, attr, policy}: {
    model: Model
    attr: string
    policy?: SyncPolicyKind
  }) => {
    if (model == this) {
      const event = `change:${attr}`
      this._js_callback_queue.flush(policy == null ? [event] : [event, policy])
    }
  }

  override get is_syncable(): boolean {
    return this.syncable
  }

  override [equals](that: this, cmp: Comparator): boolean {
    return (cmp.structural ? true : cmp.eq(this.id, that.id)) && super[equals](that, cmp)
  }

  protected override _to_serializable(serializer: Serializer, overrides: {[key: string]: unknown} = {}): ObjectRep | ObjectRefRep {
    if (serializer.snapshot) {
      // Views register local functions alongside callback models. Only the
      // models and their arguments are part of the application's graph.
      for (const attr of ["_js_event_callbacks", "_js_property_callbacks"] as const) {
        const callbacks = this[attr]
        if (!is_empty(callbacks)) {
          const models = new Map<string, Model[]>()
          for (const [key, items] of entries<unknown[]>(callbacks)) {
            const retained = items.filter((cb) => cb instanceof Model)
            if (retained.length != 0) {
              models.set(key, retained)
            }
          }
          overrides[attr] = models
        }
      }
    }
    return super._to_serializable(serializer, overrides)
  }

  static {
    this.define<Model.Props>(({Any, Bool, Dict, LazyRef, List, Nullable, Set, Str, Unknown}) => ({
      // DataModel is declared below, so resolve its constructor when needed.
      user_data:                      [ Nullable(LazyRef(() => DataModel)), null ],
      tags:                           [ List(Unknown), [] ],
      name:                           [ Nullable(Str), null ],
      theme_role:                     [ Nullable(Str), null ],
      _js_property_callbacks:         [ Dict(List(Any /*TODO*/)), {} ],
      _js_property_callback_policies: [ JSCallbackPolicies, {} ],
      _js_event_callbacks:            [ Dict(List(Any /*TODO*/)), {} ],
      _subscribed_changes:            [ SubscribedChanges, {} ],
      _subscribed_events:             [ Set(Str), new globalThis.Set() ],
      syncable:                       [ Bool, true ],
    }))
  }

  override connect_signals(): void {
    super.connect_signals()

    this._update_property_callbacks()
    this.connect(this.properties._js_property_callbacks.change, () => this._update_property_callbacks())
    this.connect(this.properties._js_property_callback_policies.change, () => {
      this._reconcile_js_callback_queue()
      this._update_sync_flush_connection()
    })
    this.connect(this.properties._js_event_callbacks.change, () => this._update_event_callbacks())
    this.connect(this.properties._subscribed_events.change, () => this._update_event_callbacks())
  }

  /*protected*/ _process_event(event: ModelEvent): void {
    for (const callback of dict(this._js_event_callbacks).get(event.event_name) ?? []) {
      void execute(callback, event)
    }

    if (this.document != null && this._subscribed_events.has(event.event_name)) {
      this.document.event_manager.send_event(event)
    }
  }

  trigger_event(event: ModelEvent): void {
    if (this.document != null) {
      event.origin = this
      this.document.event_manager.trigger(event)
    }
  }

  protected _update_event_callbacks(): void {
    if (this.document == null) {
      logger.warn("WARNING: Document not defined for updating event callbacks")
      return
    }
    this.document.event_manager.subscribed_models.add(this)
  }

  protected _update_property_callbacks(): void {
    this._reconcile_js_callback_queue()
    const signal_for = (event: string) => {
      const invalid = (reason: string) => {
        logger.warn(`cannot connect JS callbacks for '${event}' on ${this}: ${reason}`)
        return null
      }
      const match = /^([^:]+)(?::([^:]+))?$/.exec(event)
      if (match == null) {
        return invalid("invalid event name")
      }
      const [, signal_name, attr = null] = match
      if (attr != null && !Object.hasOwn(this.properties, attr)) {
        return invalid(`property '${attr}' does not exist`)
      }
      const obj = attr != null ? this.property(attr) : this
      const signal = (obj as any)[signal_name]
      if (!(signal instanceof Signal)) {
        return invalid(`signal '${signal_name}' does not exist`)
      }
      return signal
    }

    for (const [signal, callback] of this._js_callbacks) {
      this.disconnect(signal, callback)
    }
    this._js_callbacks.length = 0

    for (const [event, callbacks] of dict(this._js_property_callbacks)) {
      const signal = signal_for(event)
      if (signal == null || callbacks.length == 0) {
        continue
      }
      const callback = () => this._schedule_property_callbacks(event)
      this.connect(signal, callback)
      this._js_callbacks.push([signal, callback])
    }
  }

  protected _reconcile_js_callback_queue(): void {
    for (const key of this._js_callback_queue.keys()) {
      const [event, kind, wait, id] = key
      const callbacks = dict(this._js_property_callbacks).get(event) ?? []
      const registered = callbacks.some((callback) => callback instanceof HasProps && callback.id == id)
      if (!registered) {
        this._js_callback_queue.cancel(key)
      } else {
        const policies = dict(dict(this._js_property_callback_policies).get(event) ?? {}).get(id) ?? []
        if (!policies.some(([policy_kind, policy_wait]) => policy_kind == kind && policy_wait == wait)) {
          this._js_callback_queue.flush(key)
        }
      }
    }
  }

  protected _schedule_property_callbacks(event: string): void {
    const [evt, attr=null] = event.split(":")
    if (evt != "change" || attr == null) {
      for (const callback of dict(this._js_property_callbacks).get(event) ?? []) {
        void execute(callback, this)
      }
      return
    }

    const policies = dict(dict(this._js_property_callback_policies).get(event) ?? {})
    for (const callback of dict(this._js_property_callbacks).get(event) ?? []) {
      if (!(callback instanceof HasProps)) {
        void execute(callback, this)
        continue
      }
      const {id} = callback
      const callback_policies: CallbackPolicy[] = policies.get(id) ?? [["immediate", null]]
      for (const policy of callback_policies) {
        const [kind, wait] = policy
        if (kind == "immediate") {
          void execute(callback, this)
        } else {
          const key: JSCallbackQueueKey = [event, kind, wait, id]
          const deferred = this.document?.is_sync_deferred(this, attr) ?? false
          const delivered = this._js_callback_queue.submit(key, policy, callback, deferred)
          if (delivered != null) {
            void execute(delivered, this)
          }
        }
      }
    }
  }

  has_callback_policy(attr: string, mode?: SyncPolicyKind): boolean {
    const python = dict(this._subscribed_changes).get(attr) ?? []
    const js = [...dict(dict(this._js_property_callback_policies).get(`change:${attr}`) ?? {}).values()].flat()
    const policies = [...python, ...js]
    return mode == null ? policies.some(([kind]) => kind != "immediate") : policies.some(([kind]) => kind == mode)
  }

  protected _update_sync_flush_connection(): void {
    const {document} = this
    if (document == null) {
      return
    }

    const has_deferred = [...dict(this._js_property_callback_policies).values()].some((callbacks) => {
      return [...dict(callbacks).values()].some((policies) => policies.some(([kind]) => kind != "immediate"))
    })
    if (has_deferred) {
      document.sync_flush.connect(this._sync_flush_listener)
    } else {
      document.sync_flush.disconnect(this._sync_flush_listener)
    }
  }

  protected override _doc_attached(): void {
    super._doc_attached()

    this._update_sync_flush_connection()

    if (this._js_event_callbacks.size != 0 || this._subscribed_events.size != 0) {
      this._update_event_callbacks()
    }
  }

  protected override _doc_detached(): void {
    super._doc_detached()
    this._js_callback_queue.cancel()
    this.document?.sync_flush.disconnect(this._sync_flush_listener)
    this.document?.event_manager.subscribed_models.delete(this)
  }

  select<T extends HasProps>(selector: ModelSelector<T>): T[] {
    if (isString(selector)) {
      return [...this.references()].filter((ref): ref is T => ref instanceof Model && ref.name === selector)
    } else if (isPlainObject(selector) && "type" in selector) {
      return [...this.references()].filter((ref): ref is T => ref.type == selector.type)
    } else if (selector.prototype instanceof HasProps) {
      return [...this.references()].filter((ref): ref is T => ref instanceof selector)
    } else {
      throw new Error(`invalid selector ${selector}`)
    }
  }

  select_one<T extends HasProps>(selector: ModelSelector<T>): T | null {
    const result = this.select(selector)
    switch (result.length) {
      case 0:
        return null
      case 1:
        return result[0]
      default:
        throw new Error(`found multiple objects matching the given selector ${selector}`)
    }
  }

  get_one<T extends HasProps>(selector: ModelSelector<T>): T {
    const result = this.select_one(selector)
    if (result != null) {
      return result
    } else {
      throw new Error(`could not find any objects matching the given selector ${selector}`)
    }
  }

  on_event<T extends ModelEventType>(event: T, callback: EventCallback<BokehEventMap[T]>): void
  on_event<T extends ModelEvent>(event: Class<T>, callback: EventCallback<T>): void

  on_event(event: ModelEventType | Class<ModelEvent>, callback: EventCallback): void {
    const name = isString(event) ? event : event.prototype.event_name
    const js_event_callbacks = dict(this._js_event_callbacks)
    const callbacks = js_event_callbacks.get(name) ?? []
    js_event_callbacks.set(name, [...callbacks, callback])
  }

  remove_on_event<T extends ModelEventType>(event: T, callback: EventCallback<BokehEventMap[T]>): void
  remove_on_event<T extends ModelEvent>(event: Class<T>, callback: EventCallback<T>): void

  remove_on_event(event: ModelEventType | Class<ModelEvent>, callback: EventCallback): void {
    const name = isString(event) ? event : event.prototype.event_name
    const js_event_callbacks = dict(this._js_event_callbacks)
    const callbacks = js_event_callbacks.get(name) ?? []
    const index = callbacks.indexOf(callback)
    if (index == -1) {
      throw new Error(`callback is not registered for event '${name}'`)
    }
    const remaining = callbacks.filter((_, i) => i != index)
    if (remaining.length != 0) {
      js_event_callbacks.set(name, remaining)
    } else {
      js_event_callbacks.delete(name)
    }
  }
}

export namespace DataModel {
  export type Attrs = p.AttrsOf<Props>
  export type Props = Model.Props
}

export interface DataModel extends DataModel.Attrs {}

export abstract class DataModel extends Model {
  declare properties: DataModel.Props
}
