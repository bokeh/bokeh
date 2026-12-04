import type {DOMComponentView} from "../dom_view"
import type {CanvasLayer} from "../util/canvas"
import type * as p from "../properties"

const global_css_prefix = "--bk-"
type HostThemeValue = {value: string, allow_dirty: boolean}
const host_theme_values = new WeakMap<DOMComponentView, Map<string, HostThemeValue>>()
const host_theme_sources = new WeakMap<DOMComponentView, {view: DOMComponentView, attrs: ReadonlyMap<string, string>}>()

export function set_host_theme_value(view: DOMComponentView, attr: string, value: string, allow_dirty: boolean = false): void {
  let values = host_theme_values.get(view)
  if (values == null) {
    values = new Map()
    host_theme_values.set(view, values)
  }
  values.set(attr, {value, allow_dirty})
}

export function clear_host_theme_values(view: DOMComponentView): void {
  host_theme_values.delete(view)
}

export function clear_host_theme_value(view: DOMComponentView, attr: string): void {
  host_theme_values.get(view)?.delete(attr)
}

/** Link internal views that copy their visual properties from another model. */
export function inherit_host_theme_values(
    view: DOMComponentView, source: DOMComponentView, attrs: Record<string, string>): void {
  host_theme_sources.set(view, {view: source, attrs: new Map(Object.entries(attrs))})
}

function host_theme_value(view: DOMComponentView, attr: string): string {
  const themed = host_theme_values.get(view)?.get(attr)
  return view.model.properties[attr]?.dirty && !(themed?.allow_dirty ?? false) ? "" : themed?.value ?? ""
}

export type VisualType = "fill" | "hatch" | "image" | "line" | "text"

export type NameOf<Key extends string> = Key extends `${VisualType}_${infer Name}` ? Name : Key
export type ValuesOf<T> = {[Key in keyof T & string as NameOf<Key>]: T[Key] extends p.Property<infer V> ? V : never}

export interface Paintable {
  request_paint(): void
  readonly canvas: {
    create_layer(): CanvasLayer
    create_layer_svg(): CanvasLayer
  }
}

export abstract class VisualProperties {
  /** @prototype */
  declare type: VisualType
  declare attrs: string[]

  private readonly _props: p.Property<unknown>[]

  *[Symbol.iterator](): Generator<p.Property<unknown>, void, undefined> {
    yield* this._props
  }

  readonly css_prefix: string

  constructor(readonly obj: DOMComponentView & Paintable, readonly prefix: string = "") {
    this.css_prefix = `${global_css_prefix}${prefix.replaceAll("_", "-")}`
    const self = this as any
    this._props = []
    for (const attr of this.attrs) {
      const prop = obj.model.properties[prefix + attr]
      prop.change.connect(() => this.update(), obj)
      self[attr] = prop
      this._props.push(prop)
    }
  }

  abstract get doit(): boolean

  update(): void {
    this._css_cache = null
  }

  private _css_cache: Map<string, string> | null = null

  protected _get_css_value(name: string): string {
    const css_name = `${this.css_prefix}${name}`
    const cached = this._css_cache?.get(css_name)
    const value = cached ?? getComputedStyle(this.obj.el).getPropertyValue(css_name)
    if (cached == null) {
      if (this._css_cache == null) {
        this._css_cache = new Map()
        // CSS can change independently of visual properties through stylesheets,
        // classes, or inheritance. Cache only within a synchronous render pass.
        queueMicrotask(() => this._css_cache = null)
      }
      this._css_cache.set(css_name, value)
    }
    if (value != "") {
      return value
    }
    const attr = `${this.prefix}${name.replaceAll("-", "_")}`
    const source = host_theme_sources.get(this.obj)
    const inherited_attr = source?.attrs.get(attr)
    return source != null && inherited_attr != null ? host_theme_value(source.view, inherited_attr) : host_theme_value(this.obj, attr)
  }
}

export abstract class VisualUniforms {
  /** @prototype */
  declare type: VisualType
  declare attrs: string[]

  *[Symbol.iterator](): Generator<p.Property<unknown>, void, undefined> {
    for (const attr of this.attrs) {
      yield this.obj.model.properties[this.prefix + attr]
    }
  }

  constructor(readonly obj: DOMComponentView & Paintable, readonly prefix: string = "") {
    for (const attr of this.attrs) {
      Object.defineProperty(this, attr, {
        get() {
          return (obj as any)[prefix + attr]
        },
      })
    }
  }

  abstract get doit(): boolean

  update(): void {}
}
