import {Widget, WidgetView} from "./widget"
import {IconLike} from "../common/kinds"
import {LightDarkControl} from "core/enums"
import type {ColorScheme} from "core/enums"
import {UIComponent} from "core/vdom"
import type {VNode} from "core/vdom"
import {SwitchControl} from "ui/switch"
import type {SwitchState} from "ui/switch"
import {ToggleControl} from "ui/toggle"
import {ButtonGroupControl} from "ui/button_group"
import {SelectControl} from "ui/select"
import {color_schemes, next_scheme} from "core/util/color_scheme"
import type {StyleSheetLike} from "core/stylesheets"
import type * as p from "core/properties"
import * as icons_css from "styles/icons.css"
import * as switch_css from "styles/widgets/switch.css"
import * as buttons_css from "styles/buttons.css"
import * as toggle_css from "styles/ui/toggle.css"
import * as button_group_css from "styles/ui/button_group.css"
import * as panes_css from "styles/panes.css"
import * as select_css from "styles/ui/select.css"
import * as light_dark_css from "styles/light_dark.css"

import {signal} from "@preact/signals"

export type SchemeOption = {
  scheme: ColorScheme
  icon: IconLike | null
  label: string
}

export class LightDarkView extends WidgetView {
  declare readonly model: LightDark
  declare readonly signals: p.SignalsOf<LightDark.Props>
  declare readonly values: LightDark.Attrs

  /**
   * The color scheme of the document, or `null` if this widget isn't
   * attached to a document.
   */
  protected readonly _scheme = signal<ColorScheme | null>(null)

  override stylesheets(): StyleSheetLike[] {
    return [...super.stylesheets(), icons_css.default, light_dark_css.default]
  }

  /**
   * Includes stylesheets of the current control only, to avoid conflicts
   * between controls' styles. These are updated when the control changes,
   * because the component re-renders (and re-applies its stylesheets) then.
   */
  override static_stylesheets(): StyleSheetLike[] {
    return [...super.static_stylesheets(), ...this._control_stylesheets()]
  }

  protected _control_stylesheets(): StyleSheetLike[] {
    switch (this.values.control) {
      case "switch":       return [switch_css.default]
      case "toggle":       return [buttons_css.default, toggle_css.default]
      case "button_group": return [buttons_css.default, button_group_css.default]
      case "dropdown":     return [buttons_css.default, panes_css.default, select_css.default]
    }
  }

  override connect_signals(): void {
    super.connect_signals()

    const {document} = this.model
    if (document != null) {
      const {config} = document
      this._scheme.value = config.color_scheme
      this.on_change(config.properties.color_scheme, () => {
        this._scheme.value = config.color_scheme
      })
    }
  }

  /**
   * Current color scheme of the document, i.e. the source of truth.
   */
  get scheme(): ColorScheme | null {
    return this._scheme.value
  }

  /**
   * Sets the color scheme of the document, unless this widget is disabled.
   */
  change_scheme(scheme: ColorScheme): void {
    const {document} = this.model
    if (document != null && !this.is_disabled.peek()) {
      document.config.color_scheme = scheme
    }
  }

  get options(): SchemeOption[] {
    const {values} = this
    return color_schemes.map((scheme) => ({
      scheme,
      icon: values[`${scheme}_icon`],
      label: this.tr(this.model.properties[`${scheme}_label`]),
    }))
  }

  get show_icons(): boolean {
    const {show_icons} = this.values
    return show_icons == "auto" ? true : show_icons
  }

  get show_labels(): boolean {
    const {control, show_labels} = this.values
    if (show_labels == "auto") {
      switch (control) {
        case "switch":
        case "toggle":
        case "button_group": return false
        case "dropdown": return true
      }
    } else {
      return show_labels
    }
  }

  override component(): VNode {
    switch (this.values.control) {
      case "switch": return this._switch_component()
      case "toggle": return this._toggle_component()
      case "button_group": return this._button_group_component()
      case "dropdown": return this._dropdown_component()
    }
  }

  /**
   * The option of the current color scheme and whether the control is disabled.
   */
  protected _current(): {scheme: ColorScheme, option: SchemeOption, disabled: boolean} {
    const scheme = this.scheme ?? "system"
    const disabled = this.is_disabled.value || this.scheme == null
    const option = this.options.find((option) => option.scheme == scheme)!
    return {scheme, option, disabled}
  }

  protected _switch_component(): VNode {
    const {scheme, option, disabled} = this._current()

    const state: SwitchState = (() => {
      switch (scheme) {
        case "light":  return true
        case "dark":   return false
        case "system": return null
      }
    })()

    const icon = this.show_icons ? option.icon : null
    const label = this.show_labels ? <span class={light_dark_css.label}>{option.label}</span> : null
    return (
      <UIComponent
        parent={this.resolved_props}
        {...SwitchControl.host_attrs(state, disabled)}
        aria-label={option.label}
        title={option.label}>
        <SwitchControl icon={icon} on_toggle={() => this.change_scheme(next_scheme(scheme))}></SwitchControl>
        {label}
      </UIComponent>
    )
  }

  protected _toggle_component(): VNode {
    const {scheme, option, disabled} = this._current()
    return (
      <UIComponent parent={this.resolved_props}>
        <ToggleControl
          icon={this.show_icons ? option.icon : null}
          label={this.show_labels ? option.label : null}
          title={option.label}
          disabled={disabled}
          on_toggle={() => this.change_scheme(next_scheme(scheme))}>
        </ToggleControl>
      </UIComponent>
    )
  }

  protected _button_group_component(): VNode {
    const {scheme, disabled} = this._current()
    const {options} = this
    const {show_icons, show_labels} = this
    return (
      <UIComponent parent={this.resolved_props}>
        <ButtonGroupControl
          options={options.map(({icon, label}) => ({
            icon: show_icons ? icon : null,
            label: show_labels ? label : null,
            title: label,
          }))}
          active={options.findIndex((option) => option.scheme == scheme)}
          title={this.tr("Color scheme")}
          disabled={disabled}
          on_change={(i) => this.change_scheme(options[i].scheme)}>
        </ButtonGroupControl>
      </UIComponent>
    )
  }

  protected _dropdown_component(): VNode {
    const {scheme, disabled} = this._current()
    const {options} = this
    const {show_icons, show_labels} = this
    return (
      <UIComponent parent={this.resolved_props}>
        <SelectControl
          options={options.map(({icon, label}) => ({
            icon: show_icons ? icon : null,
            label: show_labels ? label : null,
            title: label,
          }))}
          active={options.findIndex((option) => option.scheme == scheme)}
          title={this.tr("Color scheme")}
          disabled={disabled}
          on_change={(i) => this.change_scheme(options[i].scheme)}>
        </SelectControl>
      </UIComponent>
    )
  }
}

export namespace LightDark {
  export type Attrs = p.AttrsOf<Props>

  export type Props = Widget.Props & {
    control: p.Property<LightDarkControl>
    show_icons: p.Property<boolean | "auto">
    show_labels: p.Property<boolean | "auto">
    light_icon: p.Property<IconLike | null>
    dark_icon: p.Property<IconLike | null>
    system_icon: p.Property<IconLike | null>
    light_label: p.Property<string>
    dark_label: p.Property<string>
    system_label: p.Property<string>
  }
}

export interface LightDark extends LightDark.Attrs {}

export class LightDark extends Widget {
  declare properties: LightDark.Props
  declare __view_type__: LightDarkView

  static {
    this.prototype.default_view = LightDarkView

    this.define<LightDark.Props>(({Auto, Bool, Nullable, Or, Str}) => ({
      control:      [ LightDarkControl, "button_group" ],
      show_icons:   [ Or(Bool, Auto), "auto" ],
      show_labels:  [ Or(Bool, Auto), "auto" ],
      light_icon:   [ Nullable(IconLike), "light_theme" ],
      dark_icon:    [ Nullable(IconLike), "dark_theme" ],
      system_icon:  [ Nullable(IconLike), "system_theme" ],
      light_label:  [ Str, "Light", {localized: true} ],
      dark_label:   [ Str, "Dark", {localized: true} ],
      system_label: [ Str, "System", {localized: true} ],
    }))
  }
}
