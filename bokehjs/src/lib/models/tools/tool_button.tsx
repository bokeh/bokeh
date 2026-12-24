import {UIElement, UIElementView} from "../ui/ui_element"
import {IconLike} from "../common/kinds"
import {resolve_icon} from "../common/resolve"
import {Tool} from "./tool"
import {ToolProxy} from "./tool_proxy"
import {ToolGroup} from "./tool_group"
import type {TapEvent} from "core/ui_gestures"
import {UIGestures} from "core/ui_gestures"
import type {Keys} from "core/dom"
import type {StyleSheetLike} from "core/stylesheets"
import type {VNode, TargetedEvent} from "core/vdom"
import {UIComponent, cls} from "core/vdom"
import type {At} from "core/util/menus"
import {ContextMenu} from "core/util/menus"
import {reversed} from "core/util/array"
import type * as p from "core/properties"

import tool_button_css, * as tool_button from "styles/tool_button.css"
import icons_css from "styles/icons.css"

import {computed} from "@preact/signals"
import {useLayoutEffect} from "preact/hooks"

import type {ToolbarView} from "./toolbar"

export abstract class ToolButtonView extends UIElementView {
  declare model: ToolButton
  declare readonly signals: p.SignalsOf<ToolButton.Props>
  declare readonly values: ToolButton.Attrs
  declare readonly parent: ToolbarView

  protected _menu: ContextMenu
  protected _ui_gestures: UIGestures

  get menu(): ContextMenu {
    return this._menu
  }

  readonly location = computed(() => this.parent.model.location)
  readonly icon = computed(() => this.values.icon ?? this.values.tool.computed_icon ?? null)
  readonly tooltip = computed(() => this.tr(this.model.properties.tooltip) ?? this.values.tool.tooltip)
  readonly visible = computed(() => this.values.tool.visible)
  readonly disabled = computed(() => this.values.tool.disabled)
  readonly active = computed(() => this._is_active())
  readonly has_menu = computed(() => this.values.tool.menu != null)

  readonly count = computed(() => {
    const {tool} = this.values
    if (tool instanceof ToolGroup && tool.show_count) {
      return tool.tools.length
    } else {
      return null
    }
  })

  protected _is_active(): boolean {
    return false
  }

  /**
   * Whether tapping the button toggles its state (reflected by `active`), which
   * determines the button's ARIA role.
   */
  protected get _is_toggle(): boolean {
    return false
  }

  override initialize(): void {
    super.initialize()

    this._menu = this._build_menu()

    this._ui_gestures = new UIGestures(this.el, {
      on_tap: (event: TapEvent) => {
        if (this._menu.is_open) {
          this._menu.hide()
          return
        }
        if (event.native.composedPath().includes(this.el)) {
          this._tap()
        }
      },
      on_press: () => {
        this.press()
      },
    })
  }

  override connect_signals(): void {
    super.connect_signals()
    this._ui_gestures.connect_signals()
  }

  override remove(): void {
    this._ui_gestures.remove()
    this._menu.remove()
    super.remove()
  }

  override stylesheets(): StyleSheetLike[] {
    return [...super.stylesheets(), tool_button_css, icons_css]
  }

  protected readonly _on_keydown = (event: TargetedEvent<HTMLElement, KeyboardEvent>): void => {
    switch (event.key as Keys) {
      case "Enter": {
        this._tap()
        break
      }
      case " ": {
        this.press()
        break
      }
      default:
    }
  }

  override component(): VNode {
    const location = this.location.value
    const icon = resolve_icon(this.icon.value)
    const count = this.count.value

    // Updates of the button may affect the layout of the toolbar (e.g. when it becomes
    // visible), which the toolbar has to know about after the DOM was updated.
    useLayoutEffect(() => {
      this.parent.button_updated(this)
    })

    const classes = cls(
      tool_button[location],
      this.active.value ? tool_button.active : null,
      this.disabled.value ? tool_button.disabled : null,
      !this.visible.value ? tool_button.hidden : null,
    )

    // In the overflow menu, buttons behave like menu items.
    const in_menu = this.parent.is_menu_view(this)
    const is_toggle = this._is_toggle
    const role = in_menu ? (is_toggle ? "menuitemcheckbox" : "menuitem") : undefined
    const aria_checked = in_menu && is_toggle ? (this.active.value ? "true" : "false") : undefined
    const aria_disabled = in_menu && this.disabled.value ? "true" : undefined
    const aria_haspopup = in_menu && this.has_menu.value ? "menu" : undefined

    return (
      <UIComponent
        parent={this.resolved_props}
        class={classes}
        title={this.tooltip.value}
        tabIndex={0}
        role={role}
        aria-label={in_menu ? this.tooltip.value : undefined}
        aria-checked={aria_checked}
        aria-disabled={aria_disabled}
        aria-haspopup={aria_haspopup}
        onKeyDown={this._on_keydown}
      >
        <div class={cls(tool_button.tool_icon, icon.class)} style={icon.style}></div>
        {this.has_menu.value ? <div class={tool_button.tool_chevron}></div> : null}
        {count != null ? <div class={tool_button.count}>{count}</div> : null}
      </UIComponent>
    )
  }

  abstract tap(): void

  protected _tap(): void {
    this.tap()
    this.parent.button_tapped(this)
  }

  protected _menu_at(): At {
    switch (this.parent.model.location) {
      case "right": return {left_of:  this.el}
      case "left":  return {right_of: this.el}
      case "above": return {below: this.el}
      case "below": return {above: this.el}
    }
  }

  /**
   * Builds the tool's menu, so that it reflects the current state of the tool
   * and the current location of the toolbar.
   */
  protected _build_menu(): ContextMenu {
    const items = this.model.tool.menu ?? []
    const {location, horizontal} = this.parent.model
    const reverse = location == "left" || location == "above"
    return new ContextMenu(!reverse ? items : reversed(items), {
      target: this.parent.el,
      orientation: horizontal ? "vertical" : "horizontal",
      prevent_hide: (event) => {
        return event.composedPath().includes(this.el)
      },
      labels: false,
    })
  }

  press(): void {
    if (this._menu.is_open) {
      this._menu.hide()
    } else {
      this._menu.remove()
      this._menu = this._build_menu()
      this._menu.show(this._menu_at())
    }
  }
}

export namespace ToolButton {
  export type Attrs = p.AttrsOf<Props>

  export type Props = UIElement.Props & {
    tool: p.Property<Tool | ToolProxy<Tool>>
    icon: p.Property<IconLike | null>
    tooltip: p.Property<string | null>
  }
}

export interface ToolButton extends ToolButton.Attrs {}

export abstract class ToolButton extends UIElement {
  declare properties: ToolButton.Props
  declare __view_type__: ToolButtonView

  static {
    this.define<ToolButton.Props>(({Nullable, Or, Ref, Str}) => ({
      tool: [ Or(Ref(Tool), Ref(ToolProxy)) ],
      icon: [ Nullable(IconLike), null ],
      tooltip: [ Nullable(Str), null, {localized: true} ],
    }))
  }
}
