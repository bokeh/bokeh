import {HasProps} from "core/has_props"
import {is_paint_property} from "core/appearance"
import type {Theme as PropertyTheme} from "core/properties"
import {Model} from "../model"
import {Glyph} from "../models/glyphs/glyph"
import {builtin_theme_definitions} from "./default_theme"
import type {ContrastMode} from "core/enums"
import {isPlainObject, isString} from "core/util/types"

export const appearance_tokens = [
  "text", "surface", "border", "grid", "accent", "accent-text", "focus", "active-surface", "active-text",
  "success", "success-text", "warning", "warning-text", "error", "error-text", "info", "info-text",
] as const

export type ThemeLayer = {
  attrs?: Record<string, Record<string, unknown>>
  roles?: Record<string, Record<string, unknown>>
  line_defaults?: Record<string, unknown>
  fill_defaults?: Record<string, unknown>
  text_defaults?: Record<string, unknown>
  tokens?: Record<string, string>
}

type ColorScheme = "light" | "dark"
const variant_names = ["light", "dark", "light-high", "dark-high"] as const
type ThemeVariantName = typeof variant_names[number]
type ThemeVariant = ThemeLayer & {extends?: ColorScheme}

export type ThemeJson = ThemeLayer & {variants?: Partial<Record<ThemeVariantName, ThemeVariant>>}

export type BuiltinTheme = keyof typeof builtin_theme_definitions
export type Appearance = {color_scheme: ColorScheme, contrast: Exclude<ContrastMode, "auto">}

export class DocumentTheme implements PropertyTheme {
  private readonly _cache = new Map<typeof HasProps, Map<string, Map<string, unknown>>>()
  readonly json: ThemeJson
  readonly is_default: boolean

  constructor(definition: ThemeJson | BuiltinTheme = "default") {
    const json: ThemeJson = isString(definition) ? builtin_theme_definitions[definition] : definition
    this.json = json
    this.is_default = definition == "default"
    if (Object.hasOwn(json, "contrast")) {
      throw new Error("use light-high and dark-high under variants for higher contrast")
    }
    const {variants = {}} = json
    if (!isPlainObject<ThemeVariant>(variants)) {
      throw new Error("variants should be a dictionary")
    }
    for (const [name, layer] of Object.entries(variants)) {
      if (!variant_names.some((variant) => variant == name) || !isPlainObject(layer)) {
        throw new Error("variants must contain light, dark, light-high or dark-high theme layers")
      }
      const parent = layer.extends
      if (Object.hasOwn(layer, "extends") &&
        (name == "light" || name == "dark" || (parent != "light" && parent != "dark") || !Object.hasOwn(variants, parent))) {
        throw new Error("only higher-contrast variants can extend an existing light or dark variant")
      }
      const config = layer.attrs?.DocumentConfig ?? {}
      if (Object.hasOwn(config, "color_scheme") || Object.hasOwn(config, "contrast")) {
        throw new Error("document appearance selection cannot vary by theme layer")
      }
      const sections = [
        ...Object.values(layer.attrs ?? {}), ...Object.values(layer.roles ?? {}),
        layer.line_defaults, layer.fill_defaults, layer.text_defaults,
      ]
      for (const section of sections) {
        const invalid = Object.keys(section ?? {}).find((attr) => !is_paint_property(attr))
        if (invalid != null) {
          throw new Error(`appearance layers can only change paint properties, got '${invalid}'`)
        }
      }
    }
  }

  get canonical_scheme(): ColorScheme {
    return (this.json.attrs?.DocumentConfig ?? {}).color_scheme == "dark" ? "dark" : "light"
  }

  get(obj: HasProps | typeof HasProps, attr: string): unknown {
    return this.values_for(obj, this.canonical_scheme).get(attr)
  }

  at(scheme: ColorScheme, contrast: ContrastMode): PropertyTheme {
    return {get: (obj, attr) => this.values_for(obj, scheme, contrast).get(attr)}
  }

  private _appearance_layers(scheme: ColorScheme, contrast: ContrastMode): [ThemeLayer | undefined, ThemeLayer | undefined] {
    const {variants} = this.json
    const high = contrast == "high" ? variants?.[`${scheme}-high`] : undefined
    const base = high == null ? scheme : high.extends
    return [base != null ? variants?.[base] : undefined, high]
  }

  tokens({color_scheme, contrast}: Appearance): Record<string, string> {
    const [base, high] = this._appearance_layers(color_scheme, contrast)
    return {
      ...this.json.tokens, ...base?.tokens,
      ...(contrast == "high" ? builtin_theme_definitions.default.variants[`${color_scheme}-high`].tokens : {}),
      ...high?.tokens,
    }
  }

  values_for(model: HasProps | typeof HasProps, scheme: ColorScheme, contrast: ContrastMode = "normal"): Map<string, unknown> {
    const type = model instanceof HasProps ? model.constructor as typeof HasProps : model
    const role = model instanceof Model && model.properties.theme_role.initialized ? model.theme_role : null
    const cache_key = `${scheme}:${contrast}`
    const cached = this._cache.get(type)?.get(cache_key)
    if (cached != null && role == null) {
      return cached
    }
    const values = cached ?? new Map<string, unknown>()
    const layers = [this.json, ...this._appearance_layers(scheme, contrast)]
    const classes: (typeof HasProps)[] = []
    for (let cls = type;
      cls == HasProps || cls.prototype instanceof HasProps;
      cls = Object.getPrototypeOf(cls)) {
      classes.unshift(cls)
    }

    const apply = (layer: ThemeLayer | undefined): void => {
      if (layer == null) {
        return
      }
      for (const cls of classes) {
        const qualified = (cls as {__qualified__?: string}).__qualified__ ?? cls.name
        const name = qualified.split(".").at(-1)!
        if (cls == Glyph || cls.prototype instanceof Glyph) {
          for (const prefix of ["line", "fill", "text"] as const) {
            if (`${prefix}_alpha` in type.prototype._props) {
              for (const [attr, value] of Object.entries(layer[`${prefix}_defaults`] ?? {})) {
                values.set(attr, value)
              }
            }
          }
        }
        for (const key of name == "Figure" ? ["figure", name] : [name]) {
          for (const [attr, value] of Object.entries(layer.attrs?.[key] ?? {})) {
            values.set(attr, value)
          }
        }
      }
    }

    if (cached == null) {
      for (const layer of layers) {
        apply(layer)
      }
      const by_appearance = this._cache.get(type) ?? new Map<string, Map<string, unknown>>()
      by_appearance.set(cache_key, values)
      this._cache.set(type, by_appearance)
    }
    const role_values = role != null ? new Map(values) : values
    if (role != null) {
      for (const layer of layers) {
        for (const [attr, value] of Object.entries(layer?.roles?.[role] ?? {})) {
          role_values.set(attr, value)
        }
      }
    }
    return role_values
  }
}
