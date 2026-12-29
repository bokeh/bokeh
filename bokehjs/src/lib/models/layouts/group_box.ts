import {LayoutDOM, LayoutDOMView} from "./layout_dom"
import {UIElement} from "../ui/ui_element"
import type {StyleSheetLike} from "core/dom"
import {fieldset, legend, input, display, text, toggle_attribute} from "core/dom"
import type * as p from "core/properties"
import group_box_css from "styles/group_box.css"

export class GroupBoxView extends LayoutDOMView {
  declare model: GroupBox

  checkbox_el: HTMLInputElement
  fieldset_el: HTMLFieldSetElement
  title_el: Text

  protected _update_title(): void {
    this.title_el.textContent = this.tr(this.model.properties.title) ?? ""
  }

  override stylesheets(): StyleSheetLike[] {
    return [...super.stylesheets(), group_box_css]
  }

  override connect_signals(): void {
    super.connect_signals()
    const {child} = this.model.properties
    this.on_change(child, () => this.update_children())

    const {checkable, disabled, title} = this.model.properties
    this.on_change(title, () => this._update_title())
    this.on_change(checkable, () => {
      display(this.checkbox_el, this.model.checkable)
    })
    this.on_change(disabled, () => {
      this.checkbox_el.checked = !this.model.disabled
    })
    // When an ancestor disables this group box, checking the checkbox wouldn't
    // enable group box's contents, so the checkbox is disabled as well.
    this.effect(() => {
      const parent_disabled = this.is_parent_disabled
      if (this._was_built) {
        toggle_attribute(this.checkbox_el, "disabled", parent_disabled)
      }
    })
  }

  get child_models(): UIElement[] {
    return [this.model.child]
  }

  override render(): void {
    super.render()

    const {checkable, disabled} = this.model

    this.checkbox_el = input({type: "checkbox", checked: !disabled, disabled: this.is_parent_disabled})
    this.checkbox_el.addEventListener("change", () => {
      this.model.disabled = !this.checkbox_el.checked
    })
    display(this.checkbox_el, checkable)

    this.title_el = text("")
    this._update_title()
    const title_el = legend({}, this.checkbox_el, this.title_el)

    const child_els = this.child_views.map((child) => child.el)
    this.fieldset_el = fieldset({}, title_el, ...child_els)
    this.shadow_el.appendChild(this.fieldset_el)
  }

  protected override _update_children(): void {
    const child_els = this.child_views.map((child) => child.el)
    this.fieldset_el.append(...child_els)
  }
}

export namespace GroupBox {
  export type Attrs = p.AttrsOf<Props>

  export type Props = LayoutDOM.Props & {
    title: p.Property<string | null>
    child: p.Property<UIElement>
    checkable: p.Property<boolean>
  }
}

export interface GroupBox extends GroupBox.Attrs {}

export class GroupBox extends LayoutDOM {
  declare properties: GroupBox.Props
  declare __view_type__: GroupBoxView

  static {
    this.prototype.default_view = GroupBoxView

    this.define<GroupBox.Props>(({Bool, Nullable, Ref, Str}) => ({
      title: [ Nullable(Str), null, {localized: true} ],
      child: [ Ref(UIElement) ],
      checkable: [ Bool, false ],
    }))
  }
}
