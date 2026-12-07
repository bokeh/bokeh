import {Dropdown, DropdownView} from "@bokehjs/models/widgets/dropdown"
import {TablerIcon} from "@bokehjs/models/ui/icons/tabler_icon"
import {MenuItemClick} from "@bokehjs/core/bokeh_events"
import {isString} from "@bokehjs/core/util/types"
import {DividerItem, Menu, MenuItem} from "@bokehjs/models/ui/menus"
import type * as p from "@bokehjs/core/properties"

export class LanguageDropdownView extends DropdownView {
  declare model: LanguageDropdown

  override connect_signals(): void {
    super.connect_signals()

    this.model.on_event(MenuItemClick, async (event) => await this._set_language(event.item))
    const {i18n} = this.model
    this.connect(i18n.change_locale_config, async () => {
      this.render()
      await this._set_language(i18n.locale)
    })
  }

  override async lazy_initialize(): Promise<void> {
    const {i18n} = this.model
    await this._set_language(i18n.locale)
    await super.lazy_initialize()
  }

  override render(): void {
    const {i18n} = this.model
    this.model.menu = i18n.languages
    super.render()
  }

  protected async _set_language(lang: string): Promise<void> {
    this.model.label = lang.toUpperCase()
    const {i18n} = this.model
    if(i18n.locale != lang) {
      i18n.locale = lang
    }
  }

  override to_menu(): Menu {
    const items = this.model.menu.map((item, i) => {
      if (item == null) {
        return DividerItem.create()
      } else {
        const label = isString(item) ? item : item[0]
        const menu_item = MenuItem.create({
          label,
          action: () => { this._item_click(i) },
        })
        return menu_item
      }
    })
    return Menu.create({items})
  }
}

export namespace LanguageDropdown {
  export type Attrs = p.AttrsOf<Props>

  export type Props = Dropdown.Props & {
      i18n: p.Property<any>
    }
}

export interface LanguageDropdown extends LanguageDropdown.Attrs {}

export class LanguageDropdown extends Dropdown {
  declare properties: LanguageDropdown.Props
  declare __view_type__: LanguageDropdownView

  constructor(attrs?: Partial<LanguageDropdown.Attrs>) {
    super(attrs)
  }

  static {
    this.prototype.default_view = LanguageDropdownView

    this.define<LanguageDropdown.Props>(({ Any }) => ({
      i18n: [ Any ], // TODO: `Ref(I18n)` fails with Failed to mount Bokeh embed BokehMountError: failed to decode standalone Bokeh embed payload: Error: TranslatableText(B835469F88F74950A01CE44766887BB0).i18n given invalid value: I18n(p1006)
    }))

    this.override<LanguageDropdown.Props>({
      label: "",
      icon: () => TablerIcon.create({icon_name: "world", size: 18}),
      button_type: "default",
    })
  }
}
