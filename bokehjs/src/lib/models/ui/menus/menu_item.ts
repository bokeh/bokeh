import {Model} from "../../../model"
import type {Menu} from "./menu"
import {IconLike} from "../../common/kinds"
import {Callback} from "models/callbacks/callback"
import type {CallbackLike1} from "core/util/callbacks"
import type * as p from "core/properties"
import {unset} from "core/properties"

type ActionCallback = CallbackLike1<Menu, {item: MenuItem}>

export namespace MenuItem {
  export type Attrs = p.AttrsOf<Props>

  export type Props = Model.Props & {
    checked: p.Property<(() => boolean) | boolean | null>
    icon: p.Property<(() => IconLike | null) | IconLike | null>
    label: p.Property<(() => string) | string>
    tooltip: p.Property<(() => string | null) | string | null>
    shortcut: p.Property<string | null>
    menu: p.Property<Menu | null>
    disabled: p.Property<(() => boolean) | boolean>
    action: p.Property<ActionCallback | null>
  }
}

export interface MenuItem extends MenuItem.Attrs {}

export class MenuItem extends Model {
  declare properties: MenuItem.Props

  static {
    this.define<MenuItem.Props>(({AnyRef, Bool, Func, Func0, Nullable, Or, Ref, Str}) => ({
      checked: [ Nullable(Or(Bool, Func0(Bool))), null ],
      icon: [ Nullable(Or(IconLike, Func0(Nullable(IconLike)))), null ],
      label: [ Or(Str, Func0(Str)), unset, {localized: true} ],
      tooltip: [ Nullable(Or(Str, Func0(Nullable(Str)))), null, {localized: true} ],
      shortcut: [ Nullable(Str), null ],
      menu: [ Nullable(AnyRef<Menu>()), null ],
      disabled: [ Or(Bool, Func0(Bool)), false ],
      action: [ Nullable(Or(Ref(Callback), Func())), null ],
    }))
  }
}
