import {UIElement, UIElementView} from "./ui_element"
import type * as p from "core/properties"
import {dom_ready, span, div, InlineStyleSheet} from "core/dom"
import {Signal} from "core/signaling"

import * as vars_css from "styles/vars.css"
import * as core_css from "styles/core.css"
import * as icons_css from "styles/icons.css"
import * as buttons_css from "styles/buttons.css"
import * as notifications_css from "styles/notifications.css"

const {max, round} = Math

// Defer DOM setup so importing this module doesn't require a browser environment.
let _notifications_el: HTMLElement | null = null

export function notifications_el(): HTMLElement {
  if (_notifications_el != null) {
    return _notifications_el
  }

  const el = div()
  const shadow_el = el.attachShadow({mode: "open"})
  const stylesheets = [
    new InlineStyleSheet(vars_css.default),
    new InlineStyleSheet(core_css.default),
    new InlineStyleSheet(icons_css.default),
    new InlineStyleSheet(buttons_css.default),
    new InlineStyleSheet(notifications_css.default),
  ]
  shadow_el.adoptedStyleSheets = stylesheets.map((s) => s.to_native())
  const entries_el = div({class: "entries"})
  shadow_el.append(entries_el)
  void dom_ready().then(() => document.body.append(el))
  return _notifications_el = entries_el
}

export class NotificationsView extends UIElementView {
  declare model: Notifications

  protected _connection_el: HTMLElement | null = null
  protected _connection_timer: number | null = null

  override initialize(): void {
    super.initialize()

    this.model.push.connect((message) => {
      const dismiss_el = div({class: "close", title: this.tr("Close")})
      const message_el = div({class: message.type}, message.text, dismiss_el)
      notifications_el().append(message_el)
      const clear = () => message_el.remove()
      dismiss_el.addEventListener("click", clear)
      const timeout = message.timeout ?? 5000
      if (isFinite(timeout)) {
        setTimeout(clear, timeout)
      }
    })

    const {document} = this.model
    if (document == null) {
      return // this shouldn't happen
    }

    document.on_event("connection_lost", (_, event) => {
      if (!document.config.notify_connection_status) {
        return
      }
      this._connection_el?.remove()
      if (this._connection_timer != null) {
        clearTimeout(this._connection_timer)
        this._connection_timer = null
      }
      const {timeout} = event
      if (timeout == null) {
        const try_el = span({class: "try"}, this.tr("Try"))
        try_el.addEventListener("click", () => {
          this._connection_el?.remove()
          event.reconnect()
        })
        const dismiss_el = div({class: "close", title: this.tr("Close")})
        dismiss_el.addEventListener("click", () => this._connection_el?.remove())
        // `{try}` stands for the "Try" link, so translators can place it anywhere
        const [before, after = ""] = this.tr("Client connection was lost permanently. {try} to reconnect manually.").split("{try}")
        this._connection_el = div({class: "error"}, before, try_el, after, " ", dismiss_el)
        notifications_el().append(this._connection_el)
      } else {
        let current_timeout = timeout
        const timeout_el = span()
        const set_timeout = () => {
          const timeout = max(0, round(current_timeout / 1000))
          if (timeout == 0) {
            timeout_el.textContent = this.tr("Reconnecting now.")
          } else {
            timeout_el.textContent = this.tr("Reconnection will be attempted in {timeout} s.", {args: {timeout}})
          }
        }
        set_timeout()
        this._connection_el = div({class: "error"}, this.tr("Client connection was lost."), " ", timeout_el)
        notifications_el().append(this._connection_el)
        this._connection_timer = setInterval(() => { current_timeout -= 1000; set_timeout() }, 1000)
      }
    })

    document.on_event("client_reconnected", (_, _event) => {
      if (!document.config.notify_connection_status) {
        return
      }
      this._connection_el?.remove()
      if (this._connection_timer != null) {
        clearTimeout(this._connection_timer)
        this._connection_timer = null
      }
      this._connection_el = div({class: "success"}, "Client connect was reestablished.")
      notifications_el().append(this._connection_el)
      this._connection_timer = setTimeout(() => this._connection_el?.remove(), 5000)
    })
  }
}

export namespace Notifications {
  export type Attrs = p.AttrsOf<Props>

  export type Props = UIElement.Props & {}
}

export interface Notifications extends Notifications.Attrs {}

export class Notifications extends UIElement {
  declare properties: Notifications.Props
  declare __view_type__: NotificationsView

  readonly push = new Signal<Message, this>(this, "push")

  static {
    this.prototype.default_view = NotificationsView
  }
}

type Message = {
  type: "error" | "success"
  text: string
  timeout?: number
}
