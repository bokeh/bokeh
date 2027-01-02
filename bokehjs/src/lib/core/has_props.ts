import {logger} from "./logging"
import type {View} from "./view"
import type {Class} from "./class"
import type {Attrs, Data, Dict} from "./types"
import type {ISignalable} from "./signaling"
import {Signal0, Signal, Signalable} from "./signaling"
import type {Ref} from "./util/refs"
import {may_have_refs} from "core/util/refs"
import * as p from "./properties"
import * as k from "./kinds"
import type {Property} from "./properties"
import {assert} from "./util/assert"
import {unique_id} from "./util/string"
import {keys, values, entries, extend, dict} from "./util/object"
import {isObject, isIterable, isPlainObject, isArray, isFunction, isPrimitive, isDict, isString} from "./util/types"
import type {Serializable, Serializer, ObjectRep, ObjectRefRep, AnyVal} from "./serialization"
import {serialize} from "./serialization"
import type {Document} from "../document/document"
import type {CallbackPolicy} from "../model"
import type {Decoded, DocumentEvent} from "../document/events"
import {DocumentEventBatch, ModelChangedEvent, ColumnsPatchedEvent, ColumnsStreamedEvent} from "../document/events"
import type {Equatable} from "./util/eq"
import {equals, Comparator} from "./util/eq"
import type {Printable, Printer} from "./util/pretty"
import {pretty} from "./util/pretty"
import type {Cloneable} from "./util/cloneable"
import {clone, Cloner} from "./util/cloneable"
import type {Scalar, Vector} from "./vectorization"
import {isExpr} from "./vectorization"
import type {PatchSet} from "./patching"
import {stream_to_columns, patch_to_columns} from "./patching"

type AttrsLike = Dict<unknown>

/** Use `[InitOnly(Ref(Model))]` to fix a reference at construction. */
const InitOnly = <T>(kind: k.Kind<T>) => ({type: p.InitOnly, kind})
const property_types: typeof k & {InitOnly: typeof InitOnly} = {...k, InitOnly}

type Definitions<T, HP extends HasProps> = Partial<p.DefineOf<T, HP>>
type DefineArgs<T, HP extends HasProps> = Definitions<T, HP> | ((types: typeof property_types) => Definitions<T, HP>)

export type HasPropsClass<T extends HasProps = HasProps> = Function & {prototype: T}

export type ModelAttrs<T extends HasProps> = Partial<p.AttrsOf<T["properties"]>>

export type HasPropsFactory<T extends HasProps = HasProps> = HasPropsClass<T> & {
  create: typeof HasProps.create
}

type LifecycleState =
  "constructing" |
  "constructed" |
  "initializing_properties" |
  "properties_initialized" |
  "initializing" |
  "initialized" |
  "connecting_signals" |
  "ready" |
  "failed" |
  "destroyed"

type ConstructionContext = {
  cls: HasPropsClass
  id?: string
}

const construction_stack: ConstructionContext[] = []

type Recursive = boolean | ((obj: HasProps) => boolean)

type ReferenceCollector = {
  add(ref: HasProps): void
  has(ref: HasProps): boolean
}

export namespace HasProps {
  // oxlint-disable-next-line typescript/no-generated-empty-object-type -- the base model has no properties
  export type Attrs = p.AttrsOf<Props>
  export type Props = {}

  export type SetOptions = {
    check_eq?: boolean
    silent?: boolean
    sync?: boolean
    no_change?: boolean
  }
}

export interface HasProps extends HasProps.Attrs, ISignalable {
  constructor: HasPropsFactory<this> & {
    __module__?: string
    __qualified__: string
  }
}

export type PropertyGenerator = Generator<Property, void, undefined>

export type TransitiveOpts = {
  /** Whether to follow references of referenced models, or of which ones. */
  recursive?: Recursive
  signals?: (obj: HasProps) => readonly Signal<unknown, HasProps>[]
  on_replace?: (() => unknown) | null
}

/** Bind signals from referenced models and rebind before notifying on replacement. */
export function on_transitive_change(
  receiver: ISignalable, property: Property, fn: () => unknown,
  {recursive = false, signals = (obj) => [obj.change], on_replace = fn}: TransitiveOpts = {},
): void {
  const slot = () => fn()
  const bind = () => {
    const value = property.is_unset ? null : property.get_value()
    const models = HasProps.references(value, {recursive})
    const connected = Array.from(models).flatMap(signals)
    for (const signal of connected) {
      receiver.connect(signal, slot)
    }
    return connected
  }

  let connected = bind()
  receiver.connect(property.change, () => {
    for (const signal of connected) {
      receiver.disconnect(signal, slot)
    }
    connected = bind()
    return on_replace?.()
  })
}

class ChangeSignal<Sender extends object> extends Signal0<Sender> {
  explicit = false

  override emit(): void {
    this.emit_from("explicit")
  }

  // A listener can emit another change before the outer dispatch finishes.
  emit_from(origin: "explicit" | "property"): void {
    const previous = this.explicit
    this.explicit = origin == "explicit"
    try {
      super.emit()
    } finally {
      this.explicit = previous
    }
  }
}

const _qualified_names = new WeakMap<typeof HasProps, string>()

export abstract class HasProps extends Signalable() implements Equatable, Printable, Serializable, Cloneable {
  declare __view_type__: View

  readonly id: string

  private _lifecycle_state: LifecycleState = "constructing"
  private _initial_attrs: AttrsLike = {}

  get is_ready(): boolean {
    return this._lifecycle_state == "ready"
  }

  get is_destroyed(): boolean {
    return this._lifecycle_state == "destroyed"
  }

  protected get is_deferred(): boolean {
    return construction_stack.at(-1)?.id != null
  }

  get is_syncable(): boolean {
    return true
  }

  get type(): string {
    return this.constructor.__qualified__
  }

  get is_root(): boolean {
    return this.document?.roots().includes(this) ?? false
  }

  static __module__?: string

  /** @internal */
  static __name__?: string

  static get __qualified__(): string {
    let qualified = _qualified_names.get(this)
    if (qualified == null) {
      const {__module__} = this
      const name = Object.hasOwn(this, "__name__") ? this.__name__! : this.name
      qualified = __module__ != null ? `${__module__}.${name}` : name
      _qualified_names.set(this, qualified)
    }
    return qualified
  }

  static set __qualified__(qualified: string) {
    _qualified_names.set(this, qualified)
  }

  /**
   * Construct an instance through the complete BokehJS object lifecycle.
   *
   * Subclass field initializers run before property defaults, `initialize()`,
   * and `connect_signals()`. If any phase fails, the partial instance is
   * destroyed before the original error is rethrown. Model and extension code
   * must use this factory instead of invoking a constructor directly.
   */
  static create<T extends HasProps>(
    this: HasPropsClass<T>,
    attrs: ModelAttrs<T> = {},
  ): T {
    return construct(this, attrs as AttrsLike)
  }

  get [Symbol.toStringTag](): string {
    return this.constructor.__qualified__
  }

  static {
    this.prototype._props = {}
    this.prototype._mixins = []
  }

  /** @prototype */
  declare default_view?: Class<View, [View.Options]>

  /** @prototype */
  declare _props: {[key: string]: {
    type: p.PropertyConstructor<unknown, HasProps> | p.PropertyAlias
    kind: k.Kind<unknown>
    default_value: (self: HasProps) => unknown | p.Unset
    options: p.PropertyOptions<unknown, HasProps>
  }}

  /** @prototype */
  declare _mixins: [string, object][]

  private static _fix_default(default_value: any, _attr: string): () => any {
    if (default_value === undefined || default_value === p.unset) {
      return () => p.unset
    } else if (isFunction(default_value)) {
      return default_value
    } else if (isPrimitive(default_value)) {
      return () => default_value
    } else {
      const cloner = new Cloner()
      return () => cloner.clone(default_value)
    }
  }

  // TODO: don't use Partial<>, but exclude inherited properties
  static define<T, HP extends HasProps = HasProps>(obj: DefineArgs<T, HP>): void {
    for (const [name, prop] of entries(isFunction(obj) ? obj(property_types) : obj)) {
      if (name in this.prototype._props) {
        throw new Error(`attempted to redefine property '${this.prototype.type}.${name}'`)
      }

      if (name in this.prototype) {
        throw new Error(`attempted to redefine attribute '${this.prototype.type}.${name}'`)
      }

      Object.defineProperty(this.prototype, name, {
        // Read through the property's preact signal, so that accessing attributes
        // inside computed signals, effects or vdom components is tracked.
        get(this: HasProps): any {
          return this.properties[name].signal.value
        },
        set(this: HasProps, value: any): HasProps {
          this.setv({[name]: value})
          return this
        },
        configurable: false,
        enumerable: true,
      })

      const [spec, default_value, options = {}] = prop as p.PropertyDefinition<unknown, HasProps>
      const {type, kind} = (() => {
        if (spec instanceof k.Kind) {
          return {type: p.PrimitiveProperty, kind: spec}
        } else if (isFunction(spec) || spec instanceof p.PropertyAlias) {
          return {type: spec, kind: k.Any}
        } else {
          return spec
        }
      })()

      const refined_prop = {
        type, kind,
        default_value: this._fix_default(default_value, name),
        options,
      }
      this.prototype._props = {
        ...this.prototype._props,
        [name]: refined_prop,
      }
    }
  }

  static internal<T, HP extends HasProps = HasProps>(obj: DefineArgs<T, HP>): void {
    const _object: any = {}
    for (const [name, prop] of entries(isFunction(obj) ? obj(property_types) : obj)) {
      const [type, default_value, options = {}] = prop as p.PropertyDefinition<unknown, HasProps>
      _object[name] = [type, default_value, {...options, internal: true}]
    }
    this.define(_object)
  }

  static mixins<_T>(defs: Attrs | (Attrs | [string, Attrs])[]): void {
    function rename(prefix: string, mixin: Attrs): Attrs {
      const result: Attrs = {}
      for (const [name, prop] of entries(mixin)) {
        result[prefix + name] = prop
      }
      return result
    }

    const mixin_defs: Attrs = {}
    const mixins: [string, Attrs][] = []

    for (const def of isArray(defs) ? defs : [defs]) {
      if (isArray(def)) {
        const [prefix, mixin] = def
        extend(mixin_defs, rename(prefix, mixin))
        mixins.push([prefix, mixin])
      } else {
        const mixin = def
        extend(mixin_defs, mixin)
        mixins.push(["", mixin])
      }
    }

    // oxlint-disable-next-line typescript/no-unnecessary-type-assertion -- tsgolint false positive, removing it fails type checking
    this.define(mixin_defs as any)
    this.prototype._mixins = [...this.prototype._mixins, ...mixins]
  }

  static override<T, HP extends HasProps = HasProps>(obj: Partial<p.DefaultsOf<T, HP>>): void {
    for (const [name, prop] of entries(obj)) {
      const default_value = this._fix_default(prop, name)
      if (!(name in this.prototype._props)) {
        throw new Error(`attempted to override nonexistent '${this.prototype.type}.${name}'`)
      }
      const value = this.prototype._props[name]
      const props = {...this.prototype._props}
      props[name] = {...value, default_value}
      this.prototype._props = props
    }
  }

  static override_options<T, HP extends HasProps = HasProps>(obj: Partial<p.OptionsOf<T, HP>>): void {
    for (const [name, options] of entries(obj)) {
      if (!(name in this.prototype._props)) {
        throw new Error(`attempted to override nonexistent '${this.prototype.type}.${name}'`)
      }
      const current = this.prototype._props[name]
      const props = {
        ...this.prototype._props,
        [name]: {...current, options: {...current.options, ...options as any}},
      }
      this.prototype._props = props
    }
  }

  static override toString(): string {
    return this.__qualified__
  }

  override toString(): string {
    return `${this.type}(${this.id})`
  }

  document: Document | null = null

  private readonly _change_signal = new ChangeSignal<this>(this, "change")

  readonly destroyed       = new Signal0<this>(this, "destroyed")
  readonly change: Signal0<this> = this._change_signal
  readonly transformchange = new Signal0<this>(this, "transformchange")
  readonly exprchange      = new Signal0<this>(this, "exprchange")
  readonly streaming       = new Signal0<this>(this, "streaming")
  readonly patching        = new Signal<number[], this>(this, "patching")

  readonly properties: {[key: string]: Property} = {}

  property(name: string): Property {
    if (Object.hasOwn(this.properties, name)) {
      return this.properties[name]
    } else {
      throw new Error(`unknown property ${this.type}.${name}`)
    }
  }

  /**
   * Gets values of all set properties.
   */
  get attributes(): Attrs {
    const attrs: Attrs = {}
    for (const prop of this) {
      if (!prop.is_unset) {
        attrs[prop.attr] = prop.get_value()
      }
    }
    return attrs
  }

  /**
   * Gets values of all set and dirty (modified) properties.
   */
  get dirty_attributes(): Attrs {
    const attrs: Attrs = {}
    for (const prop of this) {
      if (!prop.is_unset && prop.dirty) {
        attrs[prop.attr] = prop.get_value()
      }
    }
    return attrs
  }

  [clone](cloner: Cloner): this {
    const attrs = new Map<string, unknown>()
    for (const prop of this) {
      if (prop.dirty) {
        attrs.set(prop.attr, cloner.clone(prop.get_value()))
      }
    }
    return (this.constructor as any).create(attrs)
  }

  [equals](that: this, cmp: Comparator): boolean {
    for (const p0 of this) {
      const p1 = that.property(p0.attr)
      if (!cmp.eq(p0.get_value(), p1.get_value())) {
        return false
      }
    }
    return true
  }

  [pretty](printer: Printer): string {
    const T = printer.token

    const items = []
    for (const prop of this) {
      if (prop.dirty) {
        const value = prop.get_value()
        items.push(`${prop.attr}${T(":")} ${printer.to_string(value)}`)
      }
    }

    const cls = this.constructor.__qualified__
    return `${cls}${T("(")}${T("{")}${items.join(`${T(",")} `)}${T("}")}${T(")")}`
  }

  [serialize](serializer: Serializer): ObjectRep | ObjectRefRep {
    return this._to_serializable(serializer)
  }

  protected _to_serializable(serializer: Serializer, overrides: {[key: string]: unknown} = {}): ObjectRep | ObjectRefRep {
    const use_id = serializer.use_model_id(this)
    if (use_id) {
      serializer.add_ref(this, serializer.model_ref(this.ref()))
    }

    const attributes: {[key: string]: AnyVal} = {}
    for (const prop of this) {
      const include = prop.should_serialize(serializer.include_defaults)
      const has_retained_ref = (() => {
        if (include || !prop.syncable || !prop.may_have_refs || prop.is_unset) {
          return false
        }
        let retained = false
        const collector = {
          add(ref: HasProps): void {
            retained ||= serializer.use_model_id(ref)
          },

          has(_ref: HasProps): boolean {
            return false
          },
        }
        HasProps._value_record_references(prop.get_value(), collector, {recursive: false})
        return retained
      })()
      if (prop.syncable && (include || has_retained_ref)) {
        const value = prop.get_value()
        attributes[prop.attr] = serializer.encode(Object.hasOwn(overrides, prop.attr) ? overrides[prop.attr] : value) as AnyVal
      }
    }

    const {type: name, id} = this
    return use_id ? {$type: name, $id: id, ...attributes} : {$type: name, ...attributes}
  }

  protected constructor(attrs: {id: string} | AttrsLike = {}) {
    super()

    const context = construction_stack.at(-1)
    if (context == null || context.cls != new.target) {
      const cls = new.target
      throw new Error(`use ${cls.__qualified__}.create({...}) instead of new ${cls.__qualified__}(...)`)
    }

    this.id = context.id ?? unique_id()
    this._initial_attrs = attrs

    for (const [name, {type, kind, default_value, options}] of entries(this._props)) {
      if (type instanceof p.PropertyAlias) {
        const property = dict(this.properties).get(type.attr)
        if (property == null) {
          throw new Error(`can't resolve ${type.attr} before ${name} to create an alias`)
        }
        Object.defineProperty(this.properties, name, {
          get: () => property,
          configurable: false,
          enumerable: false,
        })
      } else {
        this.properties[name] = new type(this, name, kind, default_value, options)
      }
    }

    this._lifecycle_state = "constructed"
  }

  /**
   * Initialize declared properties after every subclass constructor and field
   * initializer has completed.
   * @internal
   */
  initialize_props(vals: Dict<unknown>): void {
    assert(this._lifecycle_state == "constructed")
    this._lifecycle_state = "initializing_properties"

    const vals_proxy = dict(vals)
    const visited = new Set<string>()
    try {
      for (const prop of this) {
        const val = vals_proxy.get(prop.attr)
        prop.initialize(val)
        visited.add(prop.attr)
      }

      for (const [attr, val] of vals_proxy) {
        if (!visited.has(attr)) {
          // either throws for unknown properties or updates aliased properties
          this.property(attr).set_value(val)
        }
      }
      this._lifecycle_state = "properties_initialized"
    } catch (error) {
      this._lifecycle_state = "failed"
      throw error
    }
  }

  /**
   * Run the object initialization hook after properties are readable.
   * Deserialization invokes this only after all referenced objects exist.
   * @internal
   */
  finalize(): void {
    assert(this._lifecycle_state == "properties_initialized")
    this._lifecycle_state = "initializing"
    try {
      this.initialize()
      this._lifecycle_state = "initialized"
    } catch (error) {
      this._lifecycle_state = "failed"
      throw error
    }
  }

  /** Initialize derived state that may read this object's properties. */
  initialize(): void {}

  assert_initialized(): void {
    for (const prop of this) {
      if (prop.syncable && !prop.readonly) {
        prop.get_value()
      }
    }
  }

  /**
   * Connect signals only after every object in the construction graph has
   * completed `initialize()`.
   * @internal
   */
  finalize_signals(): void {
    assert(this._lifecycle_state == "initialized")
    this._lifecycle_state = "connecting_signals"
    try {
      this.connect_signals()
      this._lifecycle_state = "ready"
    } catch (error) {
      this._lifecycle_state = "failed"
      throw error
    }
  }

  /** Complete property, initialization, and signal phases for a new object. @internal */
  finish(): void {
    const attrs = this._initial_attrs
    this._initial_attrs = {}
    this.initialize_props(attrs)
    this.finalize()
    this.finalize_signals()
  }

  /** Connect change listeners owned by this object. Overrides must call `super`. */
  connect_signals(): void {
    for (const prop of this) {
      if (!(prop instanceof p.VectorSpec || prop instanceof p.ScalarSpec)) {
        continue
      }

      // Callbacks are per spec: Signal.connect() deduplicates identical slots, so specs
      // sharing an expression or transform would otherwise share a single connection.
      const exprchange = () => this.exprchange.emit()
      const transformchange = () => this.transformchange.emit()

      // Follow the expression and transform of the current value of the spec,
      // and move the listeners over when the value is replaced.
      let connected: [Signal0<HasProps>, () => void][] = []
      const bind = () => {
        for (const [signal, slot] of connected) {
          this.disconnect(signal, slot)
        }
        connected = []
        if (prop.is_unset) {
          return
        }
        const value = prop.get_value() as Scalar<unknown> | Vector<unknown>
        if (value.transform != null) {
          connected.push([value.transform.change, transformchange])
        }
        if (isExpr(value)) {
          connected.push([value.expr.change, exprchange])
        }
        for (const [signal, slot] of connected) {
          this.connect(signal, slot)
        }
      }

      bind()
      this.connect(prop.change, bind)
    }
  }

  disconnect_signals(): void {
    Signal.disconnect_receiver(this)
  }

  destroy(): void {
    if (this._lifecycle_state == "destroyed") {
      return
    }
    this._lifecycle_state = "destroyed"
    this.disconnect_signals()
    this.destroyed.emit()
  }

  // Create a new model with exact attribute values to this one, but new identity.
  clone(attrs?: Partial<p.AttrsOf<this["properties"]>>): this {
    const cloner = new Cloner()
    const that = cloner.clone(this)
    if (attrs != null) {
      that.setv(attrs)
    }
    return that
  }

  private _watchers: WeakMap<object, boolean> = new WeakMap()

  protected _clear_watchers(): void {
    this._watchers = new WeakMap()
  }

  changed_for(obj: object): boolean {
    const changed = this._watchers.get(obj)
    this._watchers.set(obj, false)
    return changed ?? true
  }

  private _pending: boolean = false
  private _changing: boolean = false

  protected get _setting_properties(): boolean {
    return this._changing
  }

  protected get _explicit_change(): boolean {
    return this._change_signal.explicit
  }

  // Set a hash of model attributes on the object, firing `"change"`. This is
  // the core primitive operation of a model, updating the data and notifying
  // anyone who needs to know about the change in state. The heart of the beast.
  private _setv(changes: Map<Property, unknown>, options: HasProps.SetOptions): Set<Property> {
    // Extract attributes and options.
    const check_eq   = options.check_eq
    const changed    = new Set<Property>()
    const changing   = this._changing
    this._changing = true

    try {
      const cmp = new Comparator({no_fail: true})
      for (const [prop, value] of changes) {
        if (check_eq === false || prop.is_unset || !cmp.eq(prop.get_value(), value)) {
          prop.set_value(value)
          changed.add(prop)
        }
      }

      // Trigger all relevant attribute changes.
      if (changed.size > 0) {
        this._clear_watchers()
        this._pending = true
      }
      for (const prop of changed) {
        prop.change.emit()
      }

      // You might be wondering why there's a `while` loop here. Changes can
      // be recursively nested within `"change"` events.
      if (!changing) {
        if (!(options.no_change ?? false)) {
          while (this._pending) {
            this._pending = false
            this._change_signal.emit_from("property")
          }
        }
      }

      return changed
    } finally {
      if (!changing) {
        this._pending = false
        this._changing = false
      }
    }
  }

  setv<T extends Attrs>(changed_attrs: Partial<T> | Map<string, unknown>, options: HasProps.SetOptions = {}): void {
    // Normalize and validate the whole update before modifying any property.
    const changes = entries(changed_attrs).map(([attr, incoming]) => {
      const prop = this.property(attr)
      const value = prop.initialized && prop.kind.coerce != null ? prop.kind.coerce(incoming) : incoming
      prop.assert_writable(value)
      return [attr, value] as const
    })

    if (changes.length == 0) {
      return
    }

    if (options.silent ?? false) {
      this._clear_watchers()

      for (const [attr, value] of changes) {
        const prop = this.properties[attr]
        prop.set_value(value)
      }

      return
    }

    const changed = new Map<Property, unknown>()
    const previous = new Map<Property, unknown>()

    for (const [attr, value] of changes) {
      const prop = this.properties[attr]
      changed.set(prop, value)
      previous.set(prop, prop.is_unset ? undefined : prop.get_value())
    }

    const updated = this._setv(changed, options)

    const {document} = this
    if (document != null) {
      const changed: [Property, unknown, unknown][] = []
      let ref_values: unknown[] | undefined
      for (const [prop, value] of previous) {
        if (updated.has(prop)) {
          const new_value = prop.get_value()
          changed.push([prop, value, new_value])
          if (prop.may_have_refs) {
            ref_values ??= []
            ref_values.push(new_value)
          }
        }
      }

      if (ref_values != null) {
        document.partially_update_all_models(ref_values.length == 1 ? ref_values[0] : ref_values)
      }

      const sync = options.sync ?? true
      this._push_changes(changed, sync)
    }
  }

  ref(): Ref {
    return {id: this.id}
  }

  *[Symbol.iterator](): PropertyGenerator {
    yield* values(this.properties)
  }

  *syncable_properties(): PropertyGenerator {
    for (const prop of this) {
      if (prop.syncable) {
        yield prop
      }
    }
  }

  *own_properties(): PropertyGenerator {
    const self = Object.getPrototypeOf(this) as HasProps
    const base = Object.getPrototypeOf(self) as HasProps
    const exclude = new Set(keys(base._props))
    for (const prop of this) {
      if (!exclude.has(prop.attr)) {
        yield prop
      }
    }
  }

  // add all references from 'v' to 'result', if recurse
  // is true then descend into refs, if false only
  // descend into non-refs, if a function then descend
  // into refs for which it returns true
  static _value_record_references(value: unknown, refs: ReferenceCollector, options: {recursive: Recursive}): void {
    if (!isObject(value) || !may_have_refs(value)) {
      return
    }
    const {recursive} = options
    if (value instanceof HasProps) {
      if (!refs.has(value)) {
        refs.add(value)
        if (isFunction(recursive) ? recursive(value) : recursive) {
          for (const prop of value.syncable_properties()) {
            if (!prop.is_unset && prop.may_have_refs) {
              const value = prop.get_value()
              HasProps._value_record_references(value, refs, {recursive})
            }
          }
        }
      }
    } else if (isArray(value)) {
      // Sharing this loop with Map and Set slows down array traversal in V8.
      // Skip recursive calls for scalars, but check every element of mixed arrays.
      for (const elem of value) {
        if (isObject(elem)) {
          HasProps._value_record_references(elem, refs, {recursive})
        }
      }
    } else if (isIterable(value)) {
      for (const elem of value) {
        HasProps._value_record_references(elem, refs, {recursive})
      }
    } else if (isPlainObject(value)) {
      for (const elem of values(value)) {
        HasProps._value_record_references(elem, refs, {recursive})
      }
    }
  }

  static references(value: unknown, options: {recursive: Recursive}): Set<HasProps> {
    const refs = new Set<HasProps>()
    HasProps._value_record_references(value, refs, options)
    return refs
  }

  references(): Set<HasProps> {
    return HasProps.references(this, {recursive: true})
  }

  protected _doc_attached(): void {}
  protected _doc_detached(): void {}

  attach_document(doc: Document): void {
    // This should only be called by the Document implementation to set the document field
    if (this.document != null) {
      if (this.document == doc) {
        return
      } else {
        throw new Error("models must be owned by only a single document")
      }
    }

    this.document = doc
    this._doc_attached()
  }

  detach_document(): void {
    // This should only be called by the Document implementation to unset the document field
    if (this.document != null) {
      this._doc_detached()
      this.document = null
    }
  }

  _create_change_event(attr: string, value: unknown, callback_policy?: CallbackPolicy): ModelChangedEvent {
    return new ModelChangedEvent(this.document!, this, attr, value, callback_policy)
  }

  protected _push_changes(changes: [Property, unknown, unknown][], sync: boolean): void {
    if (!this.is_syncable) {
      return
    }

    const {document} = this
    if (document == null) {
      return
    }

    const events = []
    for (const [prop,, new_value] of changes) {
      if (prop.syncable) {
        const event = this._create_change_event(prop.attr, new_value)
        event.sync = sync
        events.push(event)
      }
    }

    if (events.length != 0) {
      let event: DocumentEvent
      if (events.length == 1) {
        [event] = events
      } else {
        event = new DocumentEventBatch(document, events)
      }
      document._trigger_on_change(event)
    }
  }

  on_transitive_change(property: Property, fn: () => unknown, options?: TransitiveOpts): void {
    on_transitive_change(this, property, fn, options)
  }

  on_change<Name extends Extract<keyof this["properties"], string>>(properties: Name | readonly Name[], fn: () => void): void
  on_change(properties: Property<unknown> | readonly Property<unknown>[], fn: () => void): void
  on_change(properties: string | Property<unknown> | readonly (string | Property<unknown>)[], fn: () => void): void {
    for (const property of this._resolve_properties(properties)) {
      this.connect(property.change, fn)
    }
  }

  remove_on_change<Name extends Extract<keyof this["properties"], string>>(properties: Name | readonly Name[], fn: () => void): void
  remove_on_change(properties: Property<unknown> | readonly Property<unknown>[], fn: () => void): void
  remove_on_change(properties: string | Property<unknown> | readonly (string | Property<unknown>)[], fn: () => void): void {
    for (const property of this._resolve_properties(properties)) {
      this.disconnect(property.change, fn)
    }
  }

  private _resolve_properties(properties: string | Property<unknown> | readonly (string | Property<unknown>)[]): Property<unknown>[] {
    const items = isArray(properties) ? properties as (string | Property<unknown>)[] : [properties as string | Property<unknown>]
    return items.map((property) => isString(property) ? this.property(property) : property)
  }

  // Map a data-event target to the properties whose queued assignments it affects.
  _data_event_attributes(attr: string): readonly string[] {
    return [attr]
  }

  // Subclasses can apply data events that target more than one property.
  _apply_column_data_changed({attr, data, cols}: Decoded.ColumnDataChanged): void {
    const prop = this.property(attr)
    if (cols != null) {
      const new_data = dict(data as Data)
      const current_data = dict(this._column_data_property(attr).get_value())
      for (const [name, column] of current_data) {
        if (!new_data.has(name)) {
          new_data.set(name, column)
        }
      }
    }
    this.setv({[prop.attr]: data}, {sync: false, check_eq: false})
  }

  _apply_columns_streamed({attr, data, rollover}: Decoded.ColumnsStreamed): void {
    const prop = this._column_data_property(attr)
    this.stream_to(prop, data as Data, rollover, {sync: false})
  }

  _apply_columns_patched({attr, patches}: Decoded.ColumnsPatched): void {
    const prop = this._column_data_property(attr)
    this.patch_to(prop, patches as PatchSet<unknown>, {sync: false})
  }

  protected _column_data_property(attr: string): Property<Data> {
    const prop = this.property(attr)
    if (!isDict(prop.get_value())) {
      throw new Error(`expected a column-data dictionary for ${this.type}.${attr}`)
    }
    return prop as Property<Data>
  }

  stream_to(prop: Property<Data>, new_data: Data, rollover?: number, {sync}: {sync?: boolean} = {}): void {
    const data = prop.get_value()
    stream_to_columns(data, new_data, rollover)
    this._clear_watchers()
    prop.set_value(data)
    this.streaming.emit()
    if (this.document != null) {
      const event = new ColumnsStreamedEvent(this.document, this, prop.attr, new_data, rollover)
      event.sync = sync ?? true
      this.document._trigger_on_change(event)
    }
  }

  patch_to(prop: Property<Data>, patches: PatchSet<unknown>, {sync}: {sync?: boolean} = {}): void {
    const data = prop.get_value()
    const patched = patch_to_columns(data, patches)
    this._clear_watchers()
    prop.set_value(data)
    this.patching.emit([...patched])
    if (this.document != null) {
      const event = new ColumnsPatchedEvent(this.document, this, prop.attr, patches)
      event.sync = sync ?? true
      this.document._trigger_on_change(event)
    }
  }
}

function instantiate<T extends HasProps>(cls: HasPropsClass<T>, attrs: AttrsLike, id?: string): T {
  const context: ConstructionContext = {cls, id}
  construction_stack.push(context)
  try {
    const instance = Reflect.construct(cls, [attrs]) as T
    assert(instance instanceof HasProps)
    // Don't allow adding attributes that aren't properties or fields of models, which
    // usually are mistakes, e.g. `div.txt = "..."` instead of `div.text = "..."`, that
    // would be silently ignored otherwise. Use `Model.user_data` to store custom data.
    Object.preventExtensions(instance)
    return instance
  } finally {
    const popped = construction_stack.pop()
    assert(popped == context)
  }
}

export function construct<T extends HasProps>(cls: HasPropsClass<T>, attrs: AttrsLike = {}): T {
  const instance = instantiate(cls, attrs)
  try {
    instance.finish()
    return instance
  } catch (error) {
    try {
      instance.destroy()
    } catch (cleanup_error) {
      logger.warn(`failed to destroy ${instance} after construction failed: ${cleanup_error}`)
    }
    throw error
  }
}

/**
 * Allocate an unfinished object for cyclic deserialization.
 *
 * Only `Deserializer` may use this entry point. It must later initialize
 * properties, finalize every object in the graph, and connect signals, or
 * destroy all newly allocated objects if any phase fails.
 * @internal
 */
export function construct_deferred<T extends HasProps>(cls: HasPropsClass<T>, id: string): T {
  return instantiate(cls, {}, id)
}
