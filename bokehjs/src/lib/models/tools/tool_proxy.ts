import type * as p from "core/properties"
import type {EventType} from "core/ui_events"
import {Signal0} from "core/signaling"
import type {IconLike} from "../common/kinds"
import {Model} from "../../model"
import {Menu, MenuItem} from "../ui/menus"
import type {MenuItemLike} from "../ui/menus"
import type {ToolView, EventRole} from "./tool"
import {Tool} from "./tool"
import type {ToolButton} from "./tool_button"
import {enumerate, some} from "core/util/iterator"
import {execute} from "core/util/callbacks"
import {isFunction} from "core/util/types"

export type ToolLike<T extends Tool> = T | ToolProxy<T>

export namespace ToolProxy {
  export type Attrs<T extends Tool> = p.AttrsOf<Props<T>>

  export type Props<T extends Tool> = Model.Props & {
    tools: p.Property<ToolLike<T>[]>
    visible: p.Property<boolean>
    active: p.Property<boolean>
    disabled: p.Property<boolean>
  }
}

export interface ToolProxy<T extends Tool> extends ToolProxy.Attrs<T> {}

export class ToolProxy<T extends Tool> extends Model {
  declare properties: ToolProxy.Props<T>
  declare __view_type__: ToolView

  static {
    this.define<ToolProxy.Props<Tool>, ToolProxy<Tool>>(({Bool, List, Or, Ref}) => ({
      tools:    [ List(Or(Ref(Tool), Ref(ToolProxy))), [] ],
      active:   [ Bool, (self) => some(self.tools, (tool) => tool.active) ],
      disabled: [ Bool, false ],
    }))

    this.internal<ToolProxy.Props<Tool>, ToolProxy<Tool>>(({Bool}) => ({
      visible: [ Bool, (self) => some(self.tools, (tool) => tool.visible) ],
    }))
  }

  readonly do: Signal0<this> = new Signal0(this, "do")

  // Operates all the tools given only one button

  /**
   * Returns the first real tool this proxy maintains.
   */
  get underlying(): T {
    const tool = this.tools[0]
    return tool instanceof ToolProxy ? tool.underlying : tool
  }

  tool_button(): ToolButton {
    const button = this.tools[0].tool_button()
    button.tool = this
    return button
  }

  menu_item(): MenuItem {
    const item = this.tools[0].menu_item()
    const menu = this.menu
    item.menu = menu == null ? null : Menu.create({items: menu})
    return item
  }

  get event_type(): EventType | EventType[] | undefined {
    return this.tools[0].event_type
  }

  get event_role(): EventRole {
    return this.tools[0].event_role
  }

  get event_types(): EventType[] {
    return this.tools[0].event_types
  }

  get default_order(): number {
    return (this.tools[0] as any).default_order // only gestures etc.
  }

  get tooltip(): string {
    return this.tools[0].tooltip
  }

  get tool_name(): string {
    return this.tools[0].tool_name
  }

  get computed_name(): string {
    return this.tools[0].computed_name
  }

  get computed_icon(): IconLike | undefined {
    return this.tools[0].computed_icon
  }

  get group(): string | boolean {
    const tool = this.tools[0] as Tool
    return tool.group
  }

  override connect_signals(): void {
    super.connect_signals()
    this.connect(this.do, () => this.doit())
    this.connect(this.properties.active.change, () => this.set_active())
    for (const tool of this.tools) {
      this.connect(tool.properties.active.change, () => {
        this.active = tool.active
      })
    }
  }

  doit(): void {
    for (const tool of this.tools) {
      (tool as any).do.emit()
    }
  }

  set_active(): void {
    for (const tool of this.tools) {
      tool.active = this.active
    }
  }

  get menu(): MenuItemLike[] | null {
    const menu = this.tools.map((tool) => tool.menu).find((menu) => menu != null)
    if (menu == null) {
      return null
    }

    const items: MenuItemLike[] = []
    for (const [item, i] of enumerate(menu)) {
      if (item == null) {
        items.push(null)
      } else {
        const action = () => {
          for (const tool of this.tools) {
            const {menu} = tool
            if (menu == null) {
              continue
            }
            const item = menu[i]
            if (item instanceof MenuItem && item.action != null) {
              void execute(item.action, Menu.create(), {item})
            }
          }
        }
        const disabled = () => this.tools.some((tool) => {
          const item = tool.menu?.[i]
          if (!(item instanceof MenuItem)) {
            return false
          }
          return isFunction(item.disabled) ? item.disabled() : item.disabled
        })
        items.push(item.clone({action, disabled}))
      }
    }
    return items
  }

  supports_auto(): boolean {
    return this.tools[0].supports_auto()
  }

  /* XXX: this.model?
  protected _clicked(): void {
    const {active} = this.model
    this.model.active = !active
  }
  */
}
