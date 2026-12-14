import {Signal0} from "./signaling"
import {logger} from "./logging"
import type {HasProps} from "./has_props"
import type {Constructor} from "./class"
import * as enums from "./enums"
import type {Arrayable, IntArray, FloatArray, TypedArray, uint32, Dict, Indices} from "./types"
import {RGBAArray, ColorArray} from "./types"
import type * as types from "./types"
import {includes, repeat} from "./util/array"
import {mul} from "./util/arrayable"
import {to_radians_coeff} from "./util/math"
import {color2rgba, encode_rgba} from "./util/color"
import {to_big_endian} from "./util/platform"
import {isArrayable, isNumber, isString, isTypedArray, isPlainObject} from "./util/types"
import type {Factor/*, OffsetFactor*/} from "../models/ranges/factor_range"
import type {IndexedDataSource} from "../models/sources/indexed_data_source"
import type {/*Value,*/ Scalar, Vector, Dimensional, ScalarExpression, VectorExpression} from "./vectorization"
import {isValue, isField, isExpr} from "./vectorization"
import {settings} from "./settings"
import type {Kind, Infer} from "./kinds"
import {PrefixedStr} from "./kinds"
import type {NDArray, NDArrayType} from "./util/ndarray"
import {is_NDArray, get_row} from "./util/ndarray"
import {diagnostics} from "./diagnostics"
import {unreachable} from "./util/assert"
import {serialize} from "./serialization"
import type {RaggedArray} from "./util/ragged_array"

import {Uniform, UniformScalar, UniformVector, ColorUniformVector} from "./uniforms"
export {Uniform, UniformScalar, UniformVector}

import type {Signal as VSignal} from "@preact/signals"
import {signal as vsignal} from "@preact/signals"

export class ValidationError extends Error {}

function valueToString(value: any): string {
  try {
    return JSON.stringify(value)
  } catch {
    return value.toString()
  }
}

export function isSpec(obj: unknown): boolean {
  if (!isPlainObject(obj)) {
    return false
  }
  // exactly one of `value`, `field` and `expr` must be defined
  const {value, field, expr} = obj
  return [value, field, expr].filter((item) => item !== undefined).length == 1
}

export interface Theme {
  get(obj: HasProps | typeof HasProps, attr: string): unknown
}

let global_theme: Theme | null = null

export function use_theme(theme: Theme | null = null): void {
  global_theme = theme
}

//
// Property base class
//

/* eslint-disable @stylistic/indent */
export type UniformsOf<Props> = {
  [Key in keyof Props as
    Props[Key] extends BaseCoordinateSpec<unknown> ? never :
    Props[Key] extends VectorSpec<unknown>         ? Key   :
    Props[Key] extends ScalarSpec<unknown>         ? Key   : never]:
      Props[Key] extends VectorSpec<infer T> ? Uniform<T>       :
      Props[Key] extends ScalarSpec<infer T> ? UniformScalar<T> : never
}

type CoordinateProperty = BaseCoordinateSpec<number | Factor | null>
type DistanceProperty = UnitsSpec<number | null, enums.SpatialUnits>

export type MaxAttrsOf<Props> = {
  [Key in keyof Props & string as Props[Key] extends DistanceProperty ? `max_${Key}` : never]: number
}

export type CoordsAttrsOf<Props> = {
  [Key in keyof Props & string as Props[Key] extends BaseCoordinateSpec<unknown> ? Key : never]:
    Props[Key] extends CoordinateSpec          ? Arrayable<number> :
    Props[Key] extends CoordinateProperty      ? Arrayable<number | null> :
    Props[Key] extends CoordinateSeqSpec       ? RaggedArray<FloatArray> :
    Props[Key] extends CoordinateSeqSeqSeqSpec ? Arrayable<Arrayable<Arrayable<Arrayable<number>>>> : never
}

export type ScreenAttrsOf<Props> = {
  [Key in keyof Props & string as Props[Key] extends BaseCoordinateSpec<unknown> | DistanceProperty ? `s${Key}` : never]:
    Props[Key] extends CoordinateProperty | DistanceProperty ? Arrayable<number> :
    Props[Key] extends CoordinateSeqSpec                     ? RaggedArray<FloatArray> :
    Props[Key] extends CoordinateSeqSeqSeqSpec               ? Arrayable<Arrayable<Arrayable<Arrayable<number>>>> : never
}
export type InheritedAttrsOf<Props> = {
  [Key in keyof Props & string as
    Props[Key] extends VectorSpec<unknown> ? `inherited_${Key}` :
    Props[Key] extends ScalarSpec<unknown> ? `inherited_${Key}` : never]: boolean
}
/* eslint-enable @stylistic/indent */

export type InheritedScreenOf<Props> = {
  [Key in keyof Props & string as Props[Key] extends BaseCoordinateSpec<unknown> | DistanceProperty ? `inherited_s${Key}` : never]: boolean
}

export type InheritedOf<Props> = InheritedAttrsOf<Props> & InheritedScreenOf<Props>

export type Expanded<T> = T extends infer Obj ? {[K in keyof Obj]: Obj[K]} : never

export type GlyphDataOf<Props> = Expanded<Readonly<CoordsAttrsOf<Props> & ScreenAttrsOf<Props> & MaxAttrsOf<Props> & UniformsOf<Props> & InheritedOf<Props>>>

export type AttrsOf<P> = {
  [K in keyof P]: P[K] extends Property<infer T> ? T : never
}

export type SignalsOf<Props> = {
  readonly [Key in keyof Props]: Props[Key] extends Property<infer T> ? VSignal<T> : never
}

export type DefineOf<P, HP extends HasProps = HasProps> = {
  [K in keyof P]: P[K] extends Property<infer T> ? [PropertyConstructor<T, HP> | PropertyAlias | Kind<T>, (Unset | T | ((obj: HP) => T))?, PropertyOptions<T, HP>?] : never
}

export type DefaultsOf<P, HP extends HasProps = HasProps> = {
  [K in keyof P]: P[K] extends Property<infer T> ? T | ((obj: HP) => T) : never
}

export type OptionsOf<P, HP extends HasProps = HasProps> = {
  [K in keyof P]: P[K] extends Property<infer T> ? PropertyOptions<T, HP> : never
}

type DefaultFn<T> = (obj: HasProps) => T

export type PropertyOptions<T, HP extends HasProps> = {
  internal?: boolean
  readonly?: boolean
  /** Fixed after property initialization and included in serialization. */
  once?: boolean
  convert?(value: T, obj: HP): T | undefined
  on_update?(value: T, obj: HP): void
}

export interface PropertyConstructor<T, HP extends HasProps> {
  new (obj: HP, attr: string, kind: Kind<T>, default_value: DefaultFn<T>, options?: PropertyOptions<T, HP>): Property<T>
  readonly prototype: Property<T>
}

export const unset = Symbol("unset")
export type Unset = typeof unset

export class UnsetValueError extends Error {}

export abstract class Property<T = unknown> {
  /** Preserve the null representation of specs that already support it. */
  static readonly inherently_nullable: boolean = false

  __value__: T

  /** Whether the spec class explicitly supports null values. */
  get is_nullable(): boolean {
    return (this.constructor as typeof Property).inherently_nullable
  }

  get syncable(): boolean {
    return !this.internal
  }

  protected _value: T | Unset = unset

  get is_unset(): boolean {
    return this._value === unset
  }

  protected _initialized: boolean = false
  get initialized(): boolean {
    return this._initialized
  }

  initialize(initial_value: T | Unset = unset): void {
    if (this._initialized) {
      throw new Error(`${this} is already initialized`)
    }

    let attr_value: T | Unset = unset

    if (initial_value !== unset) {
      attr_value = initial_value
      this._dirty = true
    } else {
      const value = this._default_override()
      if (value !== unset) {
        attr_value = value
      } else {
        let themed = false
        if (global_theme != null) {
          const value = global_theme.get(this.obj, this.attr) as T | undefined
          if (value !== undefined) {
            attr_value = value
            themed = true
          }
        }

        if (!themed) {
          attr_value = this.default_value(this.obj)
        }
      }
    }

    if (attr_value !== unset) {
      if (this.kind.coerce != null) {
        attr_value = this.kind.coerce(attr_value) as T
      }
      this._update(attr_value)
    } else {
      this._value = unset
    }

    this._initialized = true
  }

  get_value(): T {
    if (this._value !== unset) {
      return this._value
    } else {
      throw new UnsetValueError(`${this} is unset`)
    }
  }

  assert_writable(value: T): void {
    if (this.once && this.initialized && !Object.is(value, this._value)) {
      throw new Error(`${this} can only be set during initialization`)
    }
  }

  set_value(val: T): void {
    this.assert_writable(val)
    if (this.once && this.initialized) {
      return
    }
    if (!this._initialized) {
      this.initialize(val)
    } else {
      this._update(val)
      this._dirty = true
    }
    diagnostics.report(this)
  }

  // abstract _intrinsic_default(): T

  _default_override(): T | Unset {
    return unset
  }

  private _dirty: boolean = false
  get dirty(): boolean {
    return this._dirty
  }

  readonly may_have_refs: boolean

  readonly change: Signal0<HasProps>

  private _signal: VSignal<T> | null = null
  get signal(): VSignal<T> {
    if (this._value !== unset) {
      this._signal ??= vsignal(this._value, {name: this.attr})
      return this._signal
    } else {
      throw new UnsetValueError(`${this} is unset`)
    }
  }

  /*readonly*/ internal: boolean
  readonly: boolean
  readonly once: boolean

  convert?(value: T, obj: HasProps): T | undefined
  on_update?(value: T, obj: HasProps): void

  constructor(readonly obj: HasProps,
              readonly attr: string,
              readonly kind: Kind<T>,
              readonly default_value: DefaultFn<T>,
              options: PropertyOptions<T, HasProps> = {}) {
    this.change = new Signal0(this.obj, "change")
    this.internal = options.internal ?? false
    this.readonly = options.readonly ?? false
    this.once = options.once ?? false
    this.convert = options.convert
    this.on_update = options.on_update
    this.may_have_refs = kind.may_have_refs()
  }

  //protected abstract _update(attr_value: T): void

  protected _update(attr_value: T): void {
    this.validate(attr_value)
    if (this.convert != null) {
      const converted = this.convert(attr_value, this.obj)
      if (converted !== undefined) {
        attr_value = converted
      }
    }
    this._value = attr_value
    this._sync_signal()
    this.on_update?.(this._value, this.obj)
  }

  /**
   * Propagates the current value to the preact signal, if it was created.
   * Must be called by every implementation of `_update()`.
   */
  protected _sync_signal(): void {
    if (this._signal != null && this._value !== unset) {
      this._signal.value = this._value
    }
  }

  to_full_string(): string {
    return `Prop(${this}, value: ${valueToString(this._value)})`
  }

  toString(): string {
    return `${this.obj}.${this.attr}`
  }

  // ----- customizable policies

  normalize(values: any): any {
    return values
  }

  validate(value: unknown): void {
    if (!this.valid(value)) {
      throw new ValidationError(`${this} given invalid value: ${valueToString(value)}`)
    }
  }

  valid(value: unknown): boolean {
    return this.kind.valid(value)
  }
}

export class PropertyAlias {
  constructor(readonly attr: string) {}
}
export function Alias(attr: string) {
  return new PropertyAlias(attr)
}

//
// Primitive Properties
//

export class PrimitiveProperty<T> extends Property<T> {}

export class Font extends PrimitiveProperty<string> {
  override _default_override(): string | Unset {
    return settings.dev ? "Bokeh" : unset
  }
}

//
// DataSpec properties
//

export abstract class ScalarSpec<T, S extends Scalar<T> = Scalar<T>> extends Property<T | S> {
  declare __value__: T
  __scalar__: S

  protected override _value: this["__scalar__"] | Unset = unset

  override get_value(): S {
    if (this._value !== unset) {
      return this._value
    } else {
      throw new UnsetValueError(`${this} is unset`)
    }
  }

  protected override _update(attr_value: S | T): void {
    if (isSpec(attr_value)) {
      this._value = attr_value as S
    } else {
      this._value = {value: attr_value} as any // Value<T>
    }
    this._sync_signal()

    if (isPlainObject(this._value)) {
      const {_value} = this
      this._value[serialize] = (serializer) => {
        const {value, field, expr, transform, units} = _value as any
        // plain values are serialized bare in both compact and non-compact modes
        if (value !== undefined && transform == null && units == null) {
          return serializer.encode(value)
        }
        if (serializer.compact && field !== undefined && transform == null && units == null) {
          return {$field: field}
        }
        if (serializer.compact) {
          if (value !== undefined) {
            return serializer.encode_struct({$value: value, transform, units})
          } else if (field !== undefined) {
            return serializer.encode_struct({$field: field, transform, units})
          } else {
            return serializer.encode_struct({$expr: expr, transform, units})
          }
        }
        return serializer.encode_struct((() => {
          if (value !== undefined) {
            return {type: "value", value, transform, units}
          } else if (field !== undefined) {
            return {type: "field", field, transform, units}
          } else {
            return {type: "expr", expr, transform, units}
          }
        })())
      }
    }

    if (isValue(this._value)) {
      this.validate(this._value.value)
    }
  }

  materialize(value: T): T {
    return value
  }

  scalar(value: T, n: number): UniformScalar<T> {
    return new UniformScalar(value, n)
  }

  uniform(source: IndexedDataSource, _indices?: Indices): UniformScalar<T/*T_out!!!*/> {
    const obj = this.get_value()
    const n = source.get_length() ?? 1
    if (isExpr(obj)) {
      const {expr, transform} = obj
      let result = (expr as ScalarExpression<T>).compute(source)
      if (transform != null) {
        result = transform.compute(result)
      }
      result = this.materialize(result)
      return this.scalar(result, n)
    } else {
      const {value, transform} = obj
      let result = value
      if (transform != null) {
        result = transform.compute(result)
      }
      result = this.materialize(result)
      return this.scalar(result, n)
    }
  }
}

export class DictScalar<T> extends ScalarSpec<Dict<T>> {}
export class ColorScalar extends ScalarSpec<types.Color | null> {
  static override readonly inherently_nullable = true
}
export class NumberScalar extends ScalarSpec<number> {}
export class StringScalar extends ScalarSpec<string> {}
export class ArrayScalar extends ScalarSpec<any[]> {}
export class LineJoinScalar extends ScalarSpec<enums.LineJoin> {}
export class LineCapScalar extends ScalarSpec<enums.LineCap> {}
export class LineDashScalar extends ScalarSpec<enums.LineDash | number[]> {}
export class FontScalar extends ScalarSpec<string> {
  override _default_override(): string | Unset {
    return settings.dev ? "Bokeh" : unset
  }
}
export class FontSizeScalar extends ScalarSpec<string> {}
export class FontStyleScalar extends ScalarSpec<enums.FontStyle> {}
export class TextAlignScalar extends ScalarSpec<enums.TextAlign> {}
export class TextBaselineScalar extends ScalarSpec<enums.TextBaseline> {}

type ConvertedArray<T, A extends TypedArray> = A | (null extends T ? (number | null)[] : never)

export abstract class VectorSpec<T, V extends Vector<T> = Vector<T>> extends Property<T | V> {
  /** Whether vector materialization accepts and preserves null entries.
   *
   * Override this to return false if a subclass's materializer cannot preserve nulls.
   */
  protected get materializes_nulls(): boolean {
    return false
  }

  declare __value__: T
  __vector__: V

  protected override _value: this["__vector__"] | Unset = unset

  override get_value(): V {
    if (this._value !== unset) {
      return this._value
    } else {
      throw new UnsetValueError(`${this} is unset`)
    }
  }

  protected override _update(attr_value: V | T): void {
    if (isSpec(attr_value)) {
      this._value = attr_value as V
    } else {
      this._value = {value: attr_value} as any
    } // Value<T>
    this._sync_signal()

    if (isPlainObject(this._value)) {
      const {_value} = this
      this._value[serialize] = (serializer) => {
        const {value, field, expr, transform, units} = _value as any
        if (serializer.compact && value !== undefined && transform == null && units == null) {
          if (isString(value)) {
            return {$value: serializer.encode(value)}
          }
          return serializer.encode(value)
        }
        if (serializer.compact && field !== undefined && transform == null && units == null) {
          return {$field: field}
        }
        if (serializer.compact) {
          if (value !== undefined) {
            return serializer.encode_struct({$value: value, transform, units})
          } else if (field !== undefined) {
            return serializer.encode_struct({$field: field, transform, units})
          } else {
            return serializer.encode_struct({$expr: expr, transform, units})
          }
        }
        return serializer.encode_struct((() => {
          if (value !== undefined) {
            return {type: "value", value, transform, units}
          } else if (field !== undefined) {
            return {type: "field", field, transform, units}
          } else {
            return {type: "expr", expr, transform, units}
          }
        })())
      }
    }

    if (isValue(this._value)) {
      this.validate(this._value.value)
    }
  }

  materialize(value: T): T {
    return value
  }

  v_materialize(values: Arrayable<T>): Arrayable<T> {
    return values
  }

  scalar(value: T, n: number): UniformScalar<T> {
    return new UniformScalar(value, n)
  }

  vector(values: Arrayable<T>): UniformVector<T> {
    return new UniformVector(values)
  }

  protected _uniform_vector(values: Arrayable<T>): UniformVector<T> {
    return this.vector(this.v_materialize(values))
  }

  uniform(source: IndexedDataSource, indices?: Indices): Uniform<T/*T_out!!!*/> {
    const obj = this.get_value()
    const n = source.get_length() ?? 1
    if (isField(obj)) {
      const {field, transform} = obj
      let array = source.get_field(field)
      if (array != null) {
        if (transform != null) {
          array = transform.v_compute(array)
        }
        return this._uniform_vector(array)
      } else {
        const message = `attempted to retrieve property array for nonexistent field '${field}'`
        if (settings.force_fields) {
          throw new Error(message)
        } else {
          logger.warn(message)
        }
        return this.scalar(null as any, n)
      }
    } else if (isExpr(obj)) {
      const {expr, transform} = obj
      let array = (expr as VectorExpression<T>).v_compute(source, indices)
      if (transform != null) {
        array = transform.v_compute(array)
      }
      return this._uniform_vector(array)
    } else if (isValue(obj)) {
      const {value, transform} = obj
      let result = value
      if (transform != null) {
        result = transform.compute(result)
      }
      result = this.materialize(result)
      return this.scalar(result, n)
    } else {
      unreachable()
    }
  }

  protected _array(source: IndexedDataSource, indices?: Indices): Arrayable<unknown> {
    let array: Arrayable

    const length = source.get_length() ?? 1

    const obj = this.get_value()
    if (isField(obj)) {
      const {field} = obj
      const column = source.get_field(field)
      if (column != null) {
        array = this.normalize(column)
      } else {
        const message = `attempted to retrieve property array for nonexistent field '${field}'`
        if (settings.force_fields) {
          throw new Error(message)
        } else {
          logger.warn(message)
        }
        const missing = new Float64Array(length)
        missing.fill(NaN)
        array = missing
      }
    } else if (isExpr(obj)) {
      const {expr} = obj
      array = this.normalize((expr as VectorExpression<T>).v_compute(source, indices))
    } else {
      const value = this.normalize([obj.value])[0]
      if (isNumber(value)) {
        const values = new Float64Array(length)
        values.fill(value)
        array = values
      } else {
        array = repeat(value, length)
      }
    }

    return array
  }

  array(source: IndexedDataSource): Arrayable<unknown> {
    let array = this._array(source)
    const {transform} = this.get_value()
    if (transform != null) {
      array = transform.v_compute(array)
    }
    return array
  }

  protected _convert_array<A extends TypedArray>(values: Arrayable<number>, type: new (values: Arrayable<number>) => A): ConvertedArray<T, A> {
    return new type(values)
  }
}

export abstract class DataSpec<T> extends VectorSpec<T> {}

/** Preserve null values while delegating conversion to the wrapped spec. */
export function Nullable<P extends ScalarSpec<unknown> | VectorSpec<unknown>>(
  base: Constructor<P> & {readonly inherently_nullable: true},
): Constructor<P>
export function Nullable<T, Units>(base: Constructor<UnitsSpec<T, Units>>): Constructor<UnitsSpec<T | null, Units>>
export function Nullable<T, Dim extends "x" | "y">(
  base: Constructor<BaseCoordinateSpec<T> & {readonly dimension: Dim}>,
): Constructor<BaseCoordinateSpec<T | null> & {readonly dimension: Dim}>
export function Nullable<T>(base: Constructor<VectorSpec<T>>): Constructor<VectorSpec<T | null>>
export function Nullable<T>(base: Constructor<ScalarSpec<T>>): Constructor<ScalarSpec<T | null>>
export function Nullable(
  base: (Constructor<ScalarSpec<unknown>> | Constructor<VectorSpec<unknown>>) & {
    readonly inherently_nullable?: boolean
  },
): Constructor {
  if (base.inherently_nullable === true) {
    return base
  }
  return is_vector_spec(base) ? nullable_vector(base) : nullable_scalar(base)
}

function is_vector_spec(base: Constructor): base is Constructor<VectorSpec<unknown>> {
  return base.prototype instanceof VectorSpec
}

function nullable_scalar(Base: Constructor<ScalarSpec<unknown>>) {
  return class extends Base {
    static readonly inherently_nullable = true

    override valid(value: unknown): boolean {
      return value === null || super.valid(value)
    }

    override materialize(value: unknown): unknown {
      return value === null ? null : super.materialize(value)
    }
  }
}

function nullable_vector(Base: Constructor<VectorSpec<unknown>>) {
  function all_present<T>(values: Arrayable<T | null>): values is Arrayable<T> {
    return isTypedArray(values) || !includes(values, null)
  }

  // Typed conversions can coerce null to zero. Convert just the present values
  // and read them back through the spec's uniform to preserve custom encodings.
  function convert_present<T, U>(values: Arrayable<T | null>, convert: (present: T[]) => UniformVector<U>): (U | null)[] {
    const n = values.length
    const present: T[] = []
    for (let i = 0; i < n; i++) {
      const value = values[i]
      if (value !== null) {
        present.push(value)
      }
    }

    const converted = convert(present)
    const result = new Array<U | null>(n)
    for (let i = 0, j = 0; i < n; i++) {
      result[i] = values[i] === null ? null : converted.get(j++)
    }
    return result
  }

  return class extends Base {
    static readonly inherently_nullable = true

    override valid(value: unknown): boolean {
      return value === null || super.valid(value)
    }

    override materialize(value: unknown): unknown {
      return value === null ? null : super.materialize(value)
    }

    protected override _uniform_vector(values: Arrayable<unknown>): UniformVector<unknown> {
      if (this.materializes_nulls || all_present(values)) {
        return super.vector(super.v_materialize(values))
      }

      const converted = convert_present(values, (present) => super.vector(super.v_materialize(present)))
      return new UniformVector(converted)
    }

    override v_materialize(values: Arrayable<unknown>): Arrayable<unknown> {
      return this._uniform_vector(values).array
    }

    protected override _convert_array<A extends TypedArray>(
      values: Arrayable<number | null>, type: new (values: Arrayable<number>) => A,
    ): A | (number | null)[] {
      if (all_present(values)) {
        return super._convert_array(values, type)
      }

      return convert_present(values, (present) => new UniformVector(super._convert_array(present, type)))
    }
  }
}

export abstract class UnitsSpec<T, Units> extends VectorSpec<T, Dimensional<Vector<T>, Units>> {
  abstract get default_units(): Units
  abstract get valid_units(): Units[]

  protected override _value: this["__vector__"] | Unset = unset

  override _update(attr_value: T | Dimensional<Vector<T>, Units>): void {
    super._update(attr_value)

    if (this._value !== unset) {
      const {units} = this._value
      if (units != null && !includes(this.valid_units, units)) {
        throw new Error(`units must be one of ${this.valid_units.join(", ")}; got: ${units}`)
      }
    }
  }

  get units(): Units {
    return this._value !== unset ? this._value.units ?? this.default_units : this.default_units
  }

  set units(units: Units) {
    if (this._value !== unset) {
      if (units != this.default_units) {
        this._value.units = units
      } else {
        delete this._value.units
      }
    } else {
      throw new UnsetValueError(`${this} is unset`)
    }
  }
}

export abstract class NumberUnitsSpec<Units> extends UnitsSpec<number, Units> {
  override array(source: IndexedDataSource): FloatArray {
    return this._convert_array(super.array(source) as Arrayable<number>, Float64Array)
  }
}

const date_pattern = /^(\d{4})-(\d{2})-(\d{2})$/

function parse_date_string(value: string): number | null {
  const match = date_pattern.exec(value)
  if (match == null) {
    return null
  }

  const [, year, month, day] = match.map(Number)
  const date = new Date(0)
  date.setUTCFullYear(year, month - 1, day)
  if (date.getUTCFullYear() != year || date.getUTCMonth() != month - 1 || date.getUTCDate() != day) {
    return null
  }
  return date.valueOf()
}

export function convert_date_strings(array: Arrayable<unknown>, depth: number): Arrayable<unknown> {
  if (depth == 0 && isTypedArray(array)) {
    return array
  }

  let result: Arrayable<unknown> | null = null
  for (let i = 0, n = array.length; i < n; i++) {
    const value = array[i]
    const converted = depth > 0
      ? isArrayable(value) ? convert_date_strings(value, depth - 1) : value
      : isString(value) ? parse_date_string(value) ?? value : value
    if (!Object.is(converted, value)) {
      result ??= array.slice()
      result[i] = converted
    }
  }
  return result ?? array
}

export abstract class BaseCoordinateSpec<T> extends DataSpec<T> {
  abstract get dimension(): "x" | "y"

  override array(source: IndexedDataSource, materialize_dates = false, indices?: Indices): Arrayable<unknown> {
    let array = this._array(source, indices)
    const {transform} = this.get_value()
    const materialize_dates_before = (transform as {materialize_dates_before?: boolean} | undefined)?.materialize_dates_before ?? false
    if (materialize_dates && materialize_dates_before) {
      const depth = this instanceof CoordinateSpec ? 0 : this instanceof CoordinateSeqSpec ? 1 : 3
      array = convert_date_strings(array, depth)
    }
    if (transform != null) {
      array = transform.v_compute(array)
    }
    if (materialize_dates && !materialize_dates_before) {
      const depth = this instanceof CoordinateSpec ? 0 : this instanceof CoordinateSeqSpec ? 1 : 3
      array = convert_date_strings(array, depth)
    }
    return array
  }
}

export abstract class CoordinateSpec extends BaseCoordinateSpec<number | Factor> {}
export abstract class CoordinateSeqSpec extends BaseCoordinateSpec<Arrayable<number> | Arrayable<Factor>> {
  override normalize(values: Arrayable): Arrayable {
    if (is_NDArray(values) && values.dimension == 2) {
      return Array.from({length: values.shape[0]}, (_, i) => get_row(values, i))
    }
    return values
  }
}
export abstract class CoordinateSeqSeqSeqSpec extends BaseCoordinateSpec<number[][][] | Factor[][][]> {}

export class XCoordinateSpec extends CoordinateSpec {
  readonly dimension = "x"
}
export class YCoordinateSpec extends CoordinateSpec {
  readonly dimension = "y"
}

export class XCoordinateSeqSpec extends CoordinateSeqSpec {
  readonly dimension = "x"
}
export class YCoordinateSeqSpec extends CoordinateSeqSpec {
  readonly dimension = "y"
}

export class XCoordinateSeqSeqSeqSpec extends CoordinateSeqSeqSeqSpec {
  readonly dimension = "x"
}
export class YCoordinateSeqSeqSeqSpec extends CoordinateSeqSeqSeqSpec {
  readonly dimension = "y"
}

export class AngleSpec extends NumberUnitsSpec<enums.AngleUnits> {
  get default_units(): enums.AngleUnits {
    return "rad"
  }
  get valid_units(): enums.AngleUnits[] {
    return [...enums.AngleUnits]
  }

  override materialize(value: number): number {
    const coeff = -to_radians_coeff(this.units)
    return value*coeff
  }

  override v_materialize(values: Arrayable<number>): Float32Array {
    const coeff = -to_radians_coeff(this.units)
    const result = new Float32Array(values.length)
    mul(values, coeff, result) // TODO: in-place?
    return result
  }

  override array(_source: IndexedDataSource): Float32Array {
    throw new Error("not supported")
  }
}

export class DistanceSpec extends NumberUnitsSpec<enums.SpatialUnits> {
  protected override get materializes_nulls(): boolean {
    return true
  }

  get default_units(): enums.SpatialUnits {
    return "data"
  }
  get valid_units(): enums.SpatialUnits[] {
    return [...enums.SpatialUnits]
  }
}

export class BooleanSpec extends DataSpec<boolean> {
  override v_materialize(values: Arrayable<boolean>): Arrayable<boolean> /* Uint8Array */ {
    return new Uint8Array(values as any) as any
  }

  override array(source: IndexedDataSource): Uint8Array {
    return this._convert_array(super.array(source) as Arrayable<number>, Uint8Array)
  }
}

export class IntSpec extends DataSpec<number> {
  override v_materialize(values: Arrayable<number>): TypedArray {
    return isTypedArray(values) ? values : new Int32Array(values)
  }

  override array(source: IndexedDataSource): IntArray {
    return this._convert_array(super.array(source) as Arrayable<number>, Int32Array)
  }
}

export class NumberSpec extends DataSpec<number> {
  override v_materialize(values: Arrayable<number>): TypedArray {
    return isTypedArray(values) ? values : new Float64Array(values)
  }

  override array(source: IndexedDataSource): FloatArray {
    return this._convert_array(super.array(source) as Arrayable<number>, Float64Array)
  }
}

export class ScreenSizeSpec extends NumberSpec {
  override valid(value: unknown): boolean {
    return isNumber(value) && value >= 0
  }
}

export class ColorSpec extends DataSpec<types.Color | null> {
  static override readonly inherently_nullable = true

  override materialize(color: types.Color | null): uint32 {
    return encode_rgba(color2rgba(color))
  }

  override v_materialize(colors: Arrayable<types.Color | null> | NDArray): ColorArray {
    if (is_NDArray(colors)) {
      if (colors.dtype == "uint32" && colors.dimension == 1) {
        const colors_copy = colors.slice()
        to_big_endian(colors_copy)
        return colors_copy
      } else if (colors.dtype == "uint8" && colors.dimension == 1) {
        const [n] = colors.shape
        const array = new RGBAArray(4*n)
        let j = 0
        for (const gray of colors) {
          array[j++] = gray
          array[j++] = gray
          array[j++] = gray
          array[j++] = 255
        }
        return new ColorArray(array.buffer)
      } else if (colors.dtype == "uint8" && colors.dimension == 2) {
        const [n, d] = colors.shape
        if (d == 4) {
          return new ColorArray(colors.buffer)
        } else if (d == 3) {
          const array = new RGBAArray(4*n)
          for (let i = 0, j = 0; i < d*n;) {
            array[j++] = colors[i++]
            array[j++] = colors[i++]
            array[j++] = colors[i++]
            array[j++] = 255
          }
          return new ColorArray(array.buffer)
        }
      } else if ((colors.dtype == "float32" || colors.dtype == "float64") && colors.dimension == 2) {
        const [n, d] = colors.shape
        if (d == 3 || d == 4) {
          const array = new RGBAArray(4*n)
          for (let i = 0, j = 0; i < d*n;) {
            array[j++] = colors[i++]*255
            array[j++] = colors[i++]*255
            array[j++] = colors[i++]*255
            array[j++] = (d == 3 ? 1 : colors[i++])*255
          }
          return new ColorArray(array.buffer)
        }
      } else if (colors.dtype == "object" && colors.dimension == 1) {
        return this._from_css_array(colors as NDArrayType<types.Color | null>)
      }
    } else {
      return this._from_css_array(colors)
    }

    throw new Error("invalid color array")
  }

  protected _from_css_array(colors: Arrayable<types.Color | null>): ColorArray {
    const n = colors.length
    const array = new RGBAArray(4*n)

    const cache = new Map<string | number, [number, number, number, number]>()

    let j = 0
    for (let i = 0; i < n; i++) {
      const color = colors[i]

      const rgba = (isString(color) || isNumber(color))
        ? this._get_cached_color(color, cache) : color2rgba(color)

      array[j++] = rgba[0]
      array[j++] = rgba[1]
      array[j++] = rgba[2]
      array[j++] = rgba[3]
    }

    return new ColorArray(array.buffer)
  }

  override vector(values: ColorArray): ColorUniformVector {
    return new ColorUniformVector(values)
  }

  private _get_cached_color(
    color: string | number,
    cache: Map<string | number, [number, number, number, number]>,
  ): [number, number, number, number] {
    const MAX_CACHE_SIZE = 4096
    const cached = cache.get(color)
    if (cached !== undefined) {
      return cached
    }

    const rgba = color2rgba(color)
    if (cache.size < MAX_CACHE_SIZE) {
      cache.set(color, rgba)
    }
    return rgba
  }
}

export class NDArraySpec extends DataSpec<NDArrayType<number>> {}

export class StringSpec extends DataSpec<string> {
  protected override get materializes_nulls(): boolean {
    return true
  }
}
export class ArraySpec extends DataSpec<any[]> {}

export const ExtMarkerType = PrefixedStr("@")
export type ExtMarkerType = Infer<typeof ExtMarkerType>

export class MarkerSpec extends DataSpec<enums.MarkerType | ExtMarkerType | null> {}
export class LineJoinSpec extends DataSpec<enums.LineJoin> {}
export class LineCapSpec extends DataSpec<enums.LineCap> {}
export class LineDashSpec extends DataSpec<enums.LineDash | number[]> {}
export class FontSpec extends DataSpec<string> {
  override _default_override(): string | Unset {
    return settings.dev ? "Bokeh" : unset
  }
}
export class FontSizeSpec extends DataSpec<string> {}
export class FontStyleSpec extends DataSpec<enums.FontStyle> {}
export class TextAlignSpec extends DataSpec<enums.TextAlign> {}
export class TextBaselineSpec extends DataSpec<enums.TextBaseline> {}
