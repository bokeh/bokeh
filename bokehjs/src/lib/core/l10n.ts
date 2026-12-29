/**
 * Localization (l10n) of user-facing text.
 *
 * Design principles:
 *
 * - Strings stay strings. Properties don't change their types to support
 *   translations. Instead, the source string is used as a message ID (like
 *   in gettext, Qt or SwiftUI). A missing translation falls back to the
 *   source string itself.
 * - Translations are resolved at render time, at a small number of choke
 *   points (text views, widget labels, tooltips, etc.), using `tr()` for
 *   internal strings and user provided property values alike.
 * - Properties that hold display text are marked with `{localized: true}`
 *   in `define()`. This is invisible to users and only tells the document
 *   which properties need refreshing when the locale changes.
 * - Localization is per document (`document.config.localization`), so
 *   documents with different locales can coexist on the same page. Thus
 *   `tr()` resolves the localizer from a context, i.e. a model or a view.
 *   Models and views use it through the `this.tr()` shortcut.
 * - A locale change re-uses the existing property change machinery, i.e.
 *   localized properties emit `change` as if their values were changed, so
 *   views don't need any per-view wiring. Additionally, a document's
 *   localizer is a reactive signal, so views using `computed()` are
 *   updated automatically.
 */

import {Property} from "./properties"
import type {HasProps} from "./has_props"
import type {View} from "./view"
import {isString, isNumber, isFunction} from "./util/types"
import {logger} from "./logging"
import {builtin} from "./locales"

export type PluralForms = {[K in Intl.LDMLPluralRule]?: string}
export type Message = string | PluralForms
export type Catalog = {[msgid: string]: Message}
export type Catalogs = {[locale: string]: Catalog}

export type Args = {[name: string]: unknown}

/**
 * Models without localized properties, whose output depends on the
 * locale (e.g. the `Localize` transform), can implement this interface.
 */
export interface LocaleAware {
  on_locale_change(): void
}

export function is_locale_aware(obj: unknown): obj is LocaleAware {
  return isFunction((obj as Partial<LocaleAware>).on_locale_change)
}

/** A function translating messages, for code without access to a model or a view. */
export type Translator = (msgid: string, options?: TrOptions) => string

export type TrOptions = {
  /** Values for `{name}` placeholders. `count` selects plural forms. */
  args?: Args
  /** A scoped key looked up before the message ID, e.g. `"my_button.label"`. */
  key?: string
  /**
   * The property a message comes from, e.g. when a view translates an
   * already narrowed (or otherwise computed) value of a localized property.
   * This implies the scoped key `"<name>.<attr>"`, if the model has a name.
   */
  prop?: Property<unknown>
}

/** Catalogs of Bokeh's own (internal) messages. */
const builtin_catalogs: Map<string, Catalog> = new Map(Object.entries(builtin))

export function register_catalog(locale: string, catalog: Catalog): void {
  const existing = builtin_catalogs.get(locale) ?? {}
  builtin_catalogs.set(locale, {...existing, ...catalog})
}

export const source_locale = "en"

function default_locale(): string {
  return typeof navigator !== "undefined" ? navigator.language : source_locale
}

/**
 * Expands a list of locales into a lookup chain, e.g. `["pl-PL", "de"]`
 * results in `["pl-PL", "pl", "de"]`.
 */
export function locale_chain(locales: Iterable<string>): string[] {
  const chain: string[] = []
  const add = (locale: string) => {
    if (!chain.includes(locale)) {
      chain.push(locale)
    }
  }
  for (const locale of locales) {
    add(locale)
    const [language] = locale.split("-")
    if (language != locale) {
      add(language)
    }
  }
  return chain
}

const rtl_languages = new Set(["ar", "arc", "dv", "fa", "ha", "he", "khw", "ks", "ku", "ps", "sd", "ur", "yi"])

export function text_direction(locale: string): "ltr" | "rtl" {
  const [language] = locale.split("-")
  return rtl_languages.has(language) ? "rtl" : "ltr"
}

export class Localizer {
  readonly locale: string
  readonly chain: string[]
  protected readonly _missing: Set<string> = new Set()

  constructor(locale: string | null = null, fallback: string[] = [], readonly catalogs: Catalogs = {}) {
    this.locale = locale ?? default_locale()
    this.chain = locale_chain([this.locale, ...fallback])
  }

  get direction(): "ltr" | "rtl" {
    return text_direction(this.locale)
  }

  lookup(msgid: string, key?: string): [Message, string] | null {
    for (const locale of this.chain) {
      const user = this.catalogs[locale] as Catalog | undefined
      if (user != null) {
        if (key != null && key in user) {
          return [user[key], locale]
        }
        if (msgid in user) {
          return [user[msgid], locale]
        }
      }
      const builtin = builtin_catalogs.get(locale)
      if (builtin != null && msgid in builtin) {
        return [builtin[msgid], locale]
      }
    }
    return null
  }

  translate(msgid: string, options: TrOptions = {}): string {
    const {args, key} = options
    const result = this.lookup(msgid, key)

    let message: Message
    let locale: string
    if (result != null) {
      [message, locale] = result
    } else {
      message = msgid
      locale = source_locale
      this._report_missing(msgid)
    }

    const text = isString(message) ? message : select_plural(message, locale, args)
    return args != null ? interpolate(text, args, this.locale) : text
  }

  protected _report_missing(msgid: string): void {
    if (msgid == "" || this.chain[0].split("-")[0] == source_locale) {
      return
    }
    if (!this._missing.has(msgid)) {
      this._missing.add(msgid)
      logger.debug(`l10n: missing translation for '${msgid}' in ${this.chain.join(", ")}`)
    }
  }
}

function select_plural(forms: PluralForms, locale: string, args?: Args): string {
  const count = args?.count
  if (isNumber(count)) {
    const category = new Intl.PluralRules(locale).select(count)
    const form = forms[category] ?? forms.other
    if (form != null) {
      return form
    }
  }
  return forms.other ?? forms.one ?? ""
}

function interpolate(text: string, args: Args, locale: string): string {
  return text.replace(/\{(\w+)\}/g, (match, name: string) => {
    if (name in args) {
      const value = args[name]
      return isNumber(value) ? value.toLocaleString(locale) : `${value}`
    } else {
      return match
    }
  })
}

/**
 * The localizer used when no document is available or a document doesn't
 * configure localization. This displays text verbatim (modulo interpolation).
 */
export const default_localizer = new Localizer(source_locale)

/** A translator displaying messages verbatim (modulo interpolation). */
export const verbatim: Translator = (msgid, options) => default_localizer.translate(msgid, options)

/**
 * What a translation is performed for. Models resolve their document's
 * localizer. Views resolve the localizer of the closest view (starting from
 * itself) whose model belongs to a document, because some models are created
 * internally by their parent views (e.g. tool menus) and aren't part of any
 * document.
 */
export type L10nContext = HasProps | View

function is_view(context: L10nContext): context is View {
  return "model" in context && "root" in context
}

/**
 * Resolve the localizer for the given context. This reads the document's
 * localizer signal, so it is tracked in `computed()` and `effect()`.
 */
export function localizer_of(context: L10nContext | null): Localizer {
  if (context == null) {
    return default_localizer
  }
  if (is_view(context)) {
    for (let view: View | null = context; view != null; view = view.parent) {
      const {document} = view.model
      if (document != null) {
        return document.localizer
      }
    }
    return default_localizer
  } else {
    return context.document?.localizer ?? default_localizer
  }
}

/**
 * The result of translating a value, i.e. only strings are translated and
 * anything else (e.g. `null`, a model or a view) is passed through, so that
 * values of mixed types don't need special handling at call sites.
 */
export type Translated<T> = T extends string ? string : T

/**
 * Translate a message or the value of a localized property.
 *
 * Messages are Bokeh's internal strings. Always pass literal strings (not
 * concatenations), so that messages can be extracted from the source code
 * to create catalogs. Values that aren't strings are passed through.
 *
 * Property values that aren't strings (e.g. `BaseText` or `DOMNode` models,
 * or `null`) are passed through, which also serves as an opt-out (e.g.
 * `PlainText(text="...")` is verbatim). If the property's model has a `name`,
 * then `"<name>.<attr>"` is looked up first, allowing ID-based keys without
 * changing values. A property is read through its signal (like model attribute
 * getters), so that this is tracked in `computed()` and `effect()`. To translate
 * an already computed value of a property, pass the property in `options.prop`.
 *
 * Models and views should use `this.tr()` instead.
 */
export function tr<T>(context: L10nContext | null, prop: Property<T>, options?: TrOptions): T
export function tr<T>(context: L10nContext | null, value: T, options?: TrOptions): Translated<T>
export function tr(context: L10nContext | null, value: unknown, options?: TrOptions): unknown {
  if (value instanceof Property) {
    const prop = value
    return tr(context ?? prop.obj, prop.signal.value, {prop, ...options})
  } else if (isString(value)) {
    const prop = options?.prop
    const key = options?.key ?? (prop != null ? scoped_key(prop) : undefined)
    return localizer_of(context ?? prop?.obj ?? null).translate(value, {...options, key})
  } else {
    return value
  }
}

function scoped_key(prop: Property<unknown>): string | undefined {
  const {name} = prop.obj as {name?: unknown}
  return isString(name) ? `${name}.${prop.attr}` : undefined
}
