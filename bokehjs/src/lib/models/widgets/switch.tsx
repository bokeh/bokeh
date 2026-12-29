import {ToggleInput, ToggleInputView} from "./toggle_input"
import {IconLike} from "../common/kinds"
import {UIComponent} from "core/vdom"
import type {VNode} from "core/vdom"
import {SwitchControl} from "ui/switch"
import type {StyleSheetLike} from "core/stylesheets"
import type * as p from "core/properties"
import * as icons_css from "styles/icons.css"
import * as switch_css from "styles/widgets/switch.css"
import * as toggle_css from "styles/widgets/toggle_input.css"

export class SwitchView extends ToggleInputView {
  declare readonly model: Switch
  declare readonly signals: p.SignalsOf<Switch.Props>
  declare readonly values: Switch.Attrs

  override stylesheets(): StyleSheetLike[] {
    return [...super.stylesheets(), icons_css.default, switch_css.default]
  }

  override component(): VNode {
    const {active, on_icon, off_icon, indeterminate_icon} = this.values
    const disabled = this.is_disabled.value
    const label = this.tr(this.model.properties.label)

    const icon = active == null ? indeterminate_icon : active ? on_icon : off_icon

    return (
      <UIComponent parent={this.resolved_props} {...SwitchControl.host_attrs(active, disabled)}>
        <div class={toggle_css.label}>{label}</div>
        <SwitchControl icon={icon} on_toggle={() => this._toggle_active()}></SwitchControl>
      </UIComponent>
    )
  }
}

export namespace Switch {
  export type Attrs = p.AttrsOf<Props>
  export type Props = ToggleInput.Props & {
    on_icon: p.Property<IconLike | null>
    off_icon: p.Property<IconLike | null>
    indeterminate_icon: p.Property<IconLike | null>
  }
}

export interface Switch extends Switch.Attrs {}

export class Switch extends ToggleInput {
  declare properties: Switch.Props
  declare __view_type__: SwitchView

  static {
    this.prototype.default_view = SwitchView

    this.define<Switch.Props>(({Nullable}) => ({
      on_icon: [ Nullable(IconLike), null ],
      off_icon: [ Nullable(IconLike), null ],
      indeterminate_icon: [ Nullable(IconLike), null ],
    }))
  }
}
