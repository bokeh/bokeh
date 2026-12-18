import {HasProps} from "core/has_props"
import {DOMComponentView} from "core/dom_view"
import {ViewQuery} from "core/view_manager"
import {is_Color} from "core/util/color"
import {clear_host_theme_values, set_host_theme_value} from "../core/visuals/visual"
import type {Appearance} from "../document/theme"
import {appearance_tokens} from "../document/theme"
import {visual_tokens_for} from "../document/default_theme"
import type {Document} from "../document"
import {LegendView} from "../models/annotations/legend"
import {PlotView} from "../models/plots/plot_canvas"
import {GlyphRendererView} from "../models/renderers/glyph_renderer"
import {RendererView} from "../models/renderers/renderer"

const ui_roles = [
  ...appearance_tokens, "font", "muted-text", "hover", "raised-surface", "muted-surface", "accent-hover",
  "focus-halo", "disabled-text", "disabled-surface",
] as const

export type HostThemeToken = typeof ui_roles[number] | `series-${string}`
export type HostThemeVariables = Readonly<Partial<Record<HostThemeToken, `--${string}`>>>

export type HostThemeOptions = {
  readonly variables?: HostThemeVariables
  readonly contrast_variables?: HostThemeVariables
  readonly follow_scheme?: boolean
}

export type HostThemeBindingOptions = HostThemeOptions & {readonly inherit_font?: boolean}

export function host_color_scheme(host: HTMLElement): Appearance["color_scheme"] | undefined {
  const {colorScheme} = getComputedStyle(host)
  return colorScheme == "light" || colorScheme == "dark" ? colorScheme : undefined
}

/** Paint host tokens within a mounted root. The document model remains portable. */
export class HostThemeBinding {
  private readonly _probe: HTMLElement
  private readonly _observer: MutationObserver
  private readonly _styles = new Set<string>()
  private readonly _styled = new Set<DOMComponentView>()
  private readonly _series = new Set<GlyphRendererView>()
  private _frame: number | null = null
  private _disposed = false
  private _signature = ""
  private _series_signature = ""

  constructor(
    readonly root: DOMComponentView,
    readonly host: HTMLElement,
    readonly document: Document,
    readonly options: HostThemeBindingOptions,
    private readonly _publish_appearance?: (scheme: Appearance["color_scheme"] | undefined) => void,
  ) {
    this._probe = host.ownerDocument.createElement("span")
    this._probe.style.cssText = "position:absolute;visibility:hidden;pointer-events:none;width:0;height:0"
    host.append(this._probe)
    this._observer = new MutationObserver(this._schedule)
    let element: HTMLElement | null = host
    while (element != null) {
      this._observer.observe(element, {attributes: true})
      const root = element.getRootNode()
      element = element.parentElement ?? (root instanceof ShadowRoot && root.host instanceof HTMLElement ? root.host : null)
    }
    document.appearance_changed.connect(this._schedule)
    this.refresh()
  }

  private readonly _schedule = (): void => {
    if (this._frame == null && !this._disposed) {
      this._frame = requestAnimationFrame(() => {
        this._frame = null
        this._refresh()
      })
    }
  }

  /** Re-evaluate cascade changes, including those made through a stylesheet API. */
  refresh(): void {
    this._refresh(true)
  }

  private _refresh(force: boolean = false): void {
    if (this._disposed || this.root.is_destroyed) {
      return
    }
    const ambient = host_color_scheme(this.host)
    this._publish_appearance?.(this.options.follow_scheme === false ? undefined : ambient)
    const {color_scheme, contrast} = this.document.appearance
    const variables = contrast == "high" ? this.options.contrast_variables : this.options.variables
    const use_defaults = contrast == "normal" && variables == null
    const can_inherit = ambient == null || ambient == color_scheme
    const styled = getComputedStyle(this.host)
    this._probe.style.colorScheme = color_scheme

    const resolve = (role: HostThemeToken): string => {
      if (!can_inherit) {
        return ""
      }
      const variable = variables?.[role] ?? (use_defaults ? `--bokeh-theme-${role}` : null)
      const raw = variable != null ? styled.getPropertyValue(variable).trim() : ""
      if (role == "font" && raw == "" && this.options.inherit_font === true) {
        return styled.fontFamily
      }
      if (raw == "" || role == "font") {
        return raw
      }
      if (!CSS.supports("color", raw)) {
        return ""
      }
      this._probe.style.color = `var(${variable})`
      const color = getComputedStyle(this._probe).color
      return is_Color(color) ? color : ""
    }
    const tokens = new Map(ui_roles.map((role) => [role, resolve(role)]))
    const signature = JSON.stringify([...tokens])
    const views = [...new ViewQuery(this.root).all_views()]
    const series = views.filter((view) => view instanceof GlyphRendererView).map((view) => {
      const {model} = view
      const role = model.theme_role ?? model.glyph.theme_role
      const index = model.glyph.series_index
      const color = role != null ? resolve(`series-${role}`) : index != null ? resolve(`series-${index}`) : ""
      return [view, color] as const
    })
    const series_signature = JSON.stringify(series.map(([view, color]) => [view.model.id, color]))
    if (force || signature != this._signature) {
      this._signature = signature
      this._clear_styles()
      for (const [role, token] of tokens) {
        if (token != "") {
          const name = `--bk-host-theme-${role}`
          this.root.el.style.setProperty(name, token)
          this._styles.add(name)
        }
      }
      this._apply_visuals(views, tokens)
      for (const view of views) {
        if (view instanceof PlotView) {
          view.request_layout(true)
        } else if (view instanceof RendererView) {
          view.request_paint()
        }
      }
    }
    if (force || series_signature != this._series_signature) {
      this._series_signature = series_signature
      this._clear_series()
      for (const [view, color] of series) {
        if (color != "") {
          view.glyph.host_theme_color = color
          view.update_visuals()
          this._series.add(view)
        }
      }
      for (const view of views) {
        if (view instanceof LegendView) {
          view.rerender()
        }
      }
    }
  }

  private _apply_visuals(views: Iterable<unknown>, tokens: ReadonlyMap<string, string>): void {
    for (const view of views) {
      if (!(view instanceof DOMComponentView)) {
        continue
      }
      for (let type = view.model.constructor; type.prototype instanceof HasProps; type = Object.getPrototypeOf(type)) {
        const name = type.__qualified__.split(".").at(-1)!
        for (const [attr, role] of Object.entries(visual_tokens_for.get(name) ?? {})) {
          const value = tokens.get(role)
          if (value != null && value != "" && Object.hasOwn(view.model.properties, attr)) {
            set_host_theme_value(view, attr, value)
            this._styled.add(view)
          }
        }
      }
    }
  }

  private _clear_styles(): void {
    for (const name of this._styles) {
      this.root.el.style.removeProperty(name)
    }
    this._styles.clear()
    for (const view of this._styled) {
      clear_host_theme_values(view)
    }
    this._styled.clear()
  }

  private _clear_series(): void {
    for (const view of this._series) {
      view.glyph.host_theme_color = null
      if (!view.is_destroyed) {
        view.update_visuals()
      }
    }
    this._series.clear()
  }

  dispose(): void {
    this._disposed = true
    this._observer.disconnect()
    this.document.appearance_changed.disconnect(this._schedule)
    if (this._frame != null) {
      cancelAnimationFrame(this._frame)
    }
    this._clear_styles()
    this._clear_series()
    this._probe.remove()
  }
}
