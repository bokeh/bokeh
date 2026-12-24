import {Model} from "../model"
import {Notifications} from "models/ui/notifications"
import {Localization} from "models/misc/localization"
import {ColorScheme} from "core/enums"
import type * as p from "core/properties"

export namespace DocumentConfig {
  export type Attrs = p.AttrsOf<Props>

  export type Props = Model.Props & {
    reconnect_session: p.Property<boolean>
    notify_connection_status: p.Property<boolean>
    notifications: p.Property<Notifications | null>
    color_scheme: p.Property<ColorScheme>
    localization: p.Property<Localization | null>
  }
}

export interface DocumentConfig extends DocumentConfig.Attrs {}

export class DocumentConfig extends Model {
  declare properties: DocumentConfig.Props

  static {
    this.define<DocumentConfig.Props>(({Bool, Nullable, Ref}) => ({
      reconnect_session: [ Bool, true ],
      notify_connection_status: [ Bool, true ],
      notifications: [ Nullable(Ref(Notifications)), () => Notifications.create() ],
      color_scheme: [ ColorScheme, "system" ],
      localization: [ Nullable(Ref(Localization)), null ],
    }))
  }
}
