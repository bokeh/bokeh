import {ClientReconnected, ConnectionLost} from "core/bokeh_events"
import {logger} from "core/logging"
import type {DocJson, DocumentEvent} from "document"
import {Document} from "document"
import {Message} from "protocol/message"
import {Receiver} from "protocol/receiver"
import type {ErrorMsg} from "./session"
import {ClientSession} from "./session"
import {assert} from "core/util/assert"
import type {ID} from "core/types"
import {isNumber, isPlainObject, isString} from "core/util/types"

export const DEFAULT_SERVER_WEBSOCKET_URL = "ws://localhost:5006/ws"
export const DEFAULT_TOKEN = "eyJzZXNzaW9uX2lkIjogImRlZmF1bHQifQ"

const MAX_RECONNECTION_ATTEMPTS = 5
const RECONNECT_BASE_DELAY = 1000

let _connection_count: number = 0

export type Rejecter = (error: Error | string) => void
export type SessionResolver = (s: ClientSession) => void
export type MessageResolver = (m: Message<unknown>) => void
export type PendingReply = {resolve: MessageResolver, reject: Rejecter}

type Ack = {
  session_token?: unknown
  session_reconstruction?: unknown
  reconstruction_enabled?: unknown
  reconstruction_code?: unknown
  reconstruction_max_bytes?: unknown
  reconstruction_max_models?: unknown
}

class ServerReplyError extends Error {
  constructor(readonly reply: ErrorMsg) {
    super(reply.content.text)
  }
}

export type Token = {
  session_expiry: number
  session_id: string
  [key: string]: unknown
}

export function parse_token(token: string): Token {
  let payload = token.split(".")[0]
  const mod = payload.length % 4
  if (mod != 0) {
    payload = payload + "=".repeat(4-mod)
  }
  return JSON.parse(atob(payload.replace(/_/g, "/").replace(/-/g, "+")))
}

// WebSocket close event is emitted before page is destroyed, resulting in an
// unnecessary reconnect attempt and a UI notification just before page reloads.
let _prevent_reconnect: boolean = false

if (typeof addEventListener !== "undefined") {
  addEventListener("beforeunload", () => {
    _prevent_reconnect = true
  })
}

export class ClientConnection {
  protected readonly _number = _connection_count++

  socket: WebSocket | null = null
  session: ClientSession | null = null

  closed_permanently: boolean = false
  readonly id: string

  protected _reconnection_attempts_left = MAX_RECONNECTION_ATTEMPTS
  protected _last_reconnect_reconstructed = false
  protected _last_reconnect_reconstruction_attempted = false
  protected _last_reconnect_reconstruction_reason: string | null = null
  protected _reconstruction_enabled = false
  protected _snapshot: {message: Message<{doc: DocJson}>, models: number, bytes: number} | null = null
  protected _decline_next_reconstruction: string | null = null
  protected _uploading = false
  protected _awaiting_completion = false
  protected _token: string
  protected _asgi_reconstruction = false
  protected _renewal_controller: AbortController | null = null
  protected _renewal_failed = false
  protected _force_renewal = false
  protected _opened_since_connect = false

  protected _capture_snapshot(): void {
    const session = this.session
    if (session == null || !this._reconstruction_enabled || session.suspended) {
      return
    }
    // Capture once per outage, before connection loss handlers can edit the document.
    const {document} = session
    try {
      // Document.all_models may still include models pending deferred removal.
      const models = new Set(document.all_roots.flatMap((root) => [...root.references()])).size
      const message = Message.create("RECONSTRUCT-DOC", {doc: document.to_json(true, true)})
      // Prepare the envelope now so a failed serialization falls back to a fresh document.
      this._snapshot = {message, models, bytes: message.wire_size()}
    } catch (error) {
      logger.warn(`Could not capture the disconnected document: ${error}`)
    }
    session.suspend()
  }

  get reconnection_attempts(): number {
    return MAX_RECONNECTION_ATTEMPTS - this._reconnection_attempts_left
  }

  protected _current_handler: ((message: Message<unknown>) => void) | null = null
  protected _pending_replies: Map<string, PendingReply> = new Map()
  protected _pending_messages: Message<unknown>[] = []
  protected _receiver: Receiver = new Receiver()

  constructor(readonly url: string = DEFAULT_SERVER_WEBSOCKET_URL,
              token: string = DEFAULT_TOKEN,
              readonly args_string: string | null = null) {
    this._token = token
    this.id = parse_token(token).session_id.split(".")[0]
    logger.debug(`Creating websocket ${this._number} to '${this.url}' session '${this.id}'`)
  }

  get token(): string {
    return this._token
  }

  protected _can_open_socket(): boolean {
    return !this.closed_permanently && this.socket == null
  }

  async reconnect(): Promise<void> {
    this._try_reconnect(true)
  }

  async connect(signal?: AbortSignal): Promise<ClientSession> {
    if (this.closed_permanently) {
      throw new Error("Cannot connect() a closed ClientConnection")
    }
    if (signal?.aborted == true) {
      throw signal.reason instanceof Error ? signal.reason : new Error("WebSocket connection was aborted")
    }
    if (this.socket != null || this._renewal_controller != null) {
      throw new Error("Already connected")
    }

    this._current_handler = null
    // A closed socket may have supplied only part of a binary message.
    this._receiver = new Receiver()
    this._pending_replies.clear()
    this._pending_messages = []

    try {
      const versioned_url = new URL(this.url, "location" in globalThis ? location.href : undefined)
      versioned_url.searchParams.delete("bokeh-reconnect")
      const query = new URLSearchParams(this.args_string ?? "")
      query.delete("bokeh-reconnect")
      for (const [key, value] of query) {
        versioned_url.searchParams.append(key, value)
      }
      if (this.session != null) {
        versioned_url.searchParams.set("bokeh-reconnect", "true")
      }

      const token_expired = parse_token(this._token).session_expiry <= Date.now()/1000
      if (this.session != null && this._asgi_reconstruction &&
          (this._force_renewal || token_expired)) {
        const endpoint = new URL(versioned_url)
        endpoint.protocol = endpoint.protocol == "wss:" ? "https:" : "http:"
        endpoint.pathname = endpoint.pathname.replace(/\/ws$/, "/renew.json")
        endpoint.search = ""
        const controller = new AbortController()
        this._renewal_controller = controller
        const timeout = setTimeout(() => controller.abort(), 10_000)
        const abort = () => controller.abort()
        signal?.addEventListener("abort", abort, {once: true})
        try {
          const response = await fetch(endpoint, {
            method: "POST", headers: {"Bokeh-Token": this._token}, credentials: "same-origin",
            signal: controller.signal,
          })
          if (response.ok) {
            const renewed: unknown = await response.json()
            if (!isPlainObject(renewed) || !isString(renewed.token)) {
              throw new Error("Session token renewal response was invalid")
            }
            this._token = renewed.token
            this._force_renewal = false
          }
        } catch (error) {
          if (token_expired || !this._can_open_socket()) {
            this._renewal_failed = true
            throw error
          }
        } finally {
          clearTimeout(timeout)
          signal?.removeEventListener("abort", abort)
          this._renewal_controller = null
        }
      }

      signal?.throwIfAborted()
      if (!this._can_open_socket()) {
        throw new Error("Connection closed during token renewal")
      }

      this._renewal_failed = false
      this._opened_since_connect = false
      this.socket = new WebSocket(versioned_url, ["bokeh", this._token])

      let reject_connection!: Rejecter
      const connected = new Promise<ClientSession>((resolve, reject) => {
        reject_connection = reject
        assert(this.socket != null)
        // "arraybuffer" gives us binary data we can look at.
        // If we just needed an opaque blob we could use "blob".
        this.socket.binaryType = "arraybuffer"
        this.socket.onopen = () => this._on_open(resolve, reject)
        this.socket.onmessage = (event) => this._on_message(event)
        this.socket.onclose = (event) => this._on_close(event, reject)
        this.socket.onerror = () => this._on_error(reject)
      })
      if (signal == null) {
        return connected
      }
      const on_abort = () => {
        this.closed_permanently = true
        const reason = signal.reason instanceof Error ? signal.reason : new Error("WebSocket connection was aborted")
        reject_connection(reason)
        try {
          this.socket?.close(1000, `aborted ClientConnection ${this._number}`)
        } catch {
          // Some WebSocket implementations reject close() while still connecting.
        }
      }
      signal.addEventListener("abort", on_abort, {once: true})
      return connected.finally(() => signal.removeEventListener("abort", on_abort))
    } catch (error) {
      logger.error(`websocket creation failed to url: ${this.url}`)
      logger.error(` - ${error}`)
      throw error
    }
  }

  close(): void {
    if (!this.closed_permanently) {
      logger.debug(`Permanently closing websocket connection ${this._number}`)
      this.closed_permanently = true
      this._renewal_controller?.abort()
      if (this.socket != null) {
        this.socket.close(1000, `close method called on ClientConnection ${this._number}`)
      }
      this._snapshot = null
      this.session?._connection_closed()
    }
  }

  protected _try_reconnect(force: boolean = false): void {
    if (this._renewal_controller != null) {
      return
    } else if (this.closed_permanently) {
      logger.info(`Websocket connection ${this._number} permanently disconnected, will not attempt to reconnect`)
    } else if (!force && this._reconnection_attempts_left <= 0) {
      logger.info(`Websocket connection ${this._number} disconnected, will not attempt to automatically reconnect`)
    } else {
      if (this.socket?.readyState !== WebSocket.OPEN && this.socket?.readyState !== WebSocket.CONNECTING) {
        this._reconnection_attempts_left -= 1
        this._last_reconnect_reconstructed = false
        this._last_reconnect_reconstruction_attempted = false
        this._last_reconnect_reconstruction_reason = null

        logger.debug(`Attempting to reconnect websocket ${this._number}, ${this._reconnection_attempts_left} attempts left`)

        this.connect().then(() => {
          logger.info(`Reconnected websocket ${this._number}`)
          this._reconnection_attempts_left = MAX_RECONNECTION_ATTEMPTS
          this.session?.document.event_manager.send_event(new ClientReconnected(
            this._last_reconnect_reconstructed,
            this._last_reconnect_reconstruction_attempted,
            this._last_reconnect_reconstruction_reason,
          ))
          this._last_reconnect_reconstructed = false
          this._last_reconnect_reconstruction_attempted = false
          this._last_reconnect_reconstruction_reason = null
        }).catch(err => {
          logger.debug(`Could not reconnect ${this._number}, ${err}`)
          if (this._asgi_reconstruction && this._renewal_failed && !this.closed_permanently) {
            this._renewal_failed = false
            this._schedule_reconnect(this._reconnect_delay())
          }
        })
      }
    }
  }

  protected _schedule_reconnect(milliseconds: number): void {
    if (this.session == null) {
      return
    }

    const {document} = this.session
    const should_reconnect = document.config.reconnect_session && this._reconnection_attempts_left > 0
    const timeout = should_reconnect ? milliseconds : null
    const event = new ConnectionLost(new WeakRef(this), this.reconnection_attempts, timeout)
    document.event_manager.send_event(event)

    if (should_reconnect) {
      setTimeout(() => this._try_reconnect(), milliseconds)
    } else {
      // Keep dropping offline edits, but leave the page usable for a manual retry.
      this.session.resume_interaction()
    }
  }

  send(message: Message<unknown>): boolean {
    const socket = this.socket
    if (socket == null || !this._is_open(socket)) {
      logger.warn("not connected so cannot send", message)
      return false
    }

    try {
      message.send(socket)
      return true
    } catch (error) {
      if (!this._is_open(socket)) {
        logger.warn("connection closed while sending", message)
        return false
      }
      throw error
    }
  }

  protected _is_open(socket: WebSocket): boolean {
    return socket.readyState === WebSocket.OPEN
  }

  async send_with_reply<T>(message: Message<unknown>): Promise<Message<T>> {
    const reply = await new Promise<Message<unknown>>((resolve, reject) => {
      const msgid = message.msgid()
      this._pending_replies.set(msgid, {resolve, reject})
      try {
        if (this.send(message)) {
          return
        }
        throw new Error("Cannot send message because the connection is not open")
      } catch (error) {
        this._pending_replies.delete(msgid)
        reject(error)
      }
    })

    if (reply.msgtype() == "ERROR") {
      throw new ServerReplyError(reply as ErrorMsg)
    } else {
      return reply as Message<T>
    }
  }

  protected async _pull_doc_json(): Promise<{doc_json: DocJson, buffers: Map<ID, ArrayBuffer>}> {
    const message = Message.create("PULL-DOC-REQ", {})
    const reply = await this.send_with_reply<{doc: DocJson}>(message)
    if (!("doc" in reply.content)) {
      throw new Error("No 'doc' field in PULL-DOC-REPLY")
    }
    return {doc_json: reply.content.doc, buffers: reply.buffers}
  }

  protected async _repull_session_doc(resolve: SessionResolver, reject: Rejecter, reconstructing: boolean = false): Promise<void> {
    logger.debug(this.session != null ? "Repulling session" : "Pulling session for first time")
    try {
      const {doc_json, buffers} = await this._pull_doc_json()
      if (reconstructing) {
        // Keep the old document isolated until the server has resumed normal patch handling.
        this._awaiting_completion = true
        try {
          await this.send_with_reply(Message.create("RECONSTRUCT-COMPLETE", {}))
        } finally {
          this._awaiting_completion = false
        }
      }
      if (this.session == null) {
        if (this.closed_permanently) {
          logger.debug("Got new document after connection was already closed")
          reject(new Error("The connection has been closed"))
          return
        } else {
          const events: DocumentEvent[] = []
          const document = Document.from_json(doc_json, {events, buffers})

          this.session = new ClientSession(this, document)

          // Send back change events that happened during model initialization.
          for (const event of events) {
            document._trigger_on_change(event)
          }

          logger.debug("Created a new session from new pulled doc")
        }
      } else {
        this.session.document.replace_with_json(doc_json, buffers)
        logger.debug("Updated existing session with new pulled doc")
      }

      for (const msg of this._pending_messages) {
        this.session.handle(msg)
      }
      this._pending_messages = []
      this._snapshot = null
      this.session.resume()
      resolve(this.session)
    } catch (error) {
      console.trace(error)
      logger.error(`Failed to repull session ${error}`)
      if (reconstructing) {
        throw error
      }
      if (this.session?.suspended === true) {
        this.socket?.close(4000, "Session pull failed")
      }
      reject(error instanceof Error ? error : `${error}`)
    }
  }

  protected async _reconstruct_session_doc(metadata: Ack, resolve: SessionResolver, reject: Rejecter): Promise<void> {
    const snapshot = this._snapshot
    try {
      const decline = async (reason: string) => {
        await this.send_with_reply(Message.create("RECONSTRUCT-DECLINE", {}))
        this._last_reconnect_reconstructed = false
        this._last_reconnect_reconstruction_reason = reason
        await this._repull_session_doc(resolve, reject, true)
      }
      if (this._decline_next_reconstruction != null) {
        await decline(this._decline_next_reconstruction)
        this._decline_next_reconstruction = null
        return
      }
      if (snapshot == null) {
        await decline("client_state_unavailable")
        return
      }
      if ((isNumber(metadata.reconstruction_max_models) && snapshot.models > metadata.reconstruction_max_models) ||
          (isNumber(metadata.reconstruction_max_bytes) && snapshot.bytes > metadata.reconstruction_max_bytes)) {
        await decline("resource_limit")
        return
      }
      try {
        this._uploading = true
        this._last_reconnect_reconstruction_attempted = true
        await this.send_with_reply(snapshot.message)
        this._last_reconnect_reconstructed = true
      } catch (error) {
        if (!(error instanceof ServerReplyError) || error.reply.content.reconstruction_fallback !== true) {
          throw error
        }
        this._last_reconnect_reconstructed = false
        this._last_reconnect_reconstruction_reason = error.reply.content.reconstruction_code ?? "server_rejected"
      } finally {
        this._uploading = false
      }
      await this._repull_session_doc(resolve, reject, true)
    } catch (error) {
      if (error instanceof ServerReplyError && error.reply.content.reconstruction_code == "application_error") {
        this._decline_next_reconstruction = "application_error"
      }
      if (this.socket?.readyState == WebSocket.OPEN) {
        this.socket.close(4000, "Session reconstruction failed")
      }
      reject(error instanceof Error ? error : `${error}`)
    }
  }

  protected _on_open(resolve: SessionResolver, reject: Rejecter): void {
    this._opened_since_connect = true
    logger.info(`Websocket connection ${this._number} is now open`)
    this._current_handler = (message: Message<unknown>) => {
      this._awaiting_ack_handler(message, resolve, reject)
    }
  }

  protected _on_message(event: MessageEvent): void {
    if (this._current_handler == null) {
      logger.error("Got a message with no current handler set")
    }

    try {
      this._receiver.consume(event.data)
    } catch (e) {
      this._close_bad_protocol(`${e}`)
      return
    }

    const msg = this._receiver.message
    if (msg != null) {
      this._current_handler!(msg)
    }
  }

  /**
   * The reconnect delay exponentially increases after each attempt. The
   * first attempt is done immediately.
   */
  private _reconnect_delay(): number {
    const retries = MAX_RECONNECTION_ATTEMPTS - this._reconnection_attempts_left
    return retries == 0 ? 0 : RECONNECT_BASE_DELAY * 2**retries
  }

  protected _on_close(event: CloseEvent, reject: Rejecter): void {
    logger.info(`Lost websocket ${this._number} connection, ${event.code} (${event.reason})`)
    this.socket = null
    if (this._asgi_reconstruction && this.session != null &&
        (event.code == 1008 && event.reason == "Invalid or expired token" ||
         event.code == 1006 && !this._opened_since_connect)) {
      this._force_renewal = true
    }

    // Retry an interrupted connection with the original snapshot, but avoid
    // repeating an upload explicitly rejected by the server or its transport.
    if (this._uploading) {
      if (event.code == 1009) {
        this._decline_next_reconstruction = "resource_limit"
      } else if (event.code == 4000 && event.reason == "Session reconstruction timed out") {
        this._decline_next_reconstruction = "timeout"
      }
    }

    this._pending_replies.forEach((pr) => pr.reject("Disconnected"))
    this._pending_replies.clear()

    if (!this.closed_permanently && !_prevent_reconnect) {
      logger.debug(`Pending schedule_reconnect for ${this._number}`)
      this._capture_snapshot()
      this._schedule_reconnect(this._reconnect_delay())
    }

    reject(new Error(`Lost websocket connection, ${event.code} (${event.reason})`))
  }

  protected _on_error(reject: Rejecter): void {
    logger.debug(`Websocket error on socket ${this._number}`)
    const msg = "Could not open websocket"
    logger.error(`Failed to connect to Bokeh server: ${msg}`)
    reject(new Error(msg))
  }

  protected _close_bad_protocol(detail: string): void {
    logger.error(`Closing connection: ${detail}`)
    if (this.socket != null) {
      this.socket.close(1002, detail)
    } // 1002 = protocol error
  }

  protected _awaiting_ack_handler(message: Message<unknown>, resolve: SessionResolver, reject: Rejecter): void {
    if (message.msgtype() === "ACK") {
      this._current_handler = (message) => this._steady_state_handler(message)

      const content = message.content as Ack
      this._reconstruction_enabled = content.reconstruction_enabled === true
      if (isString(content.session_token)) {
        this._token = content.session_token
        this._asgi_reconstruction = true
      }
      if (content.session_reconstruction === true) {
        void this._reconstruct_session_doc(content, resolve, reject)
      } else {
        this._decline_next_reconstruction = null
        if (isString(content.reconstruction_code)) {
          this._last_reconnect_reconstruction_reason = content.reconstruction_code
        }
        void this._repull_session_doc(resolve, reject)
      }
    } else {
      this._close_bad_protocol("First message was not an ACK")
    }
  }

  protected _steady_state_handler(message: Message<unknown>): void {
    if (message.msgtype() == "SESSION-TOKEN") {
      const content = message.content as {token?: unknown}
      if (isString(content.token)) {
        this._token = content.token
      } else {
        this._close_bad_protocol("SESSION-TOKEN did not contain a token")
      }
      return
    }
    const reqid = message.reqid()
    if (reqid != null) {
      const pr = this._pending_replies.get(reqid)
      if (pr != null) {
        this._pending_replies.delete(reqid)
        pr.resolve(message)
        return
      }
    }

    if (this._awaiting_completion) {
      this._pending_messages.push(message)
    } else if (this.session != null) {
      this.session.handle(message)
    } else if (message.msgtype() != "PATCH-DOC") {
      // This branch can be executed only before we get the document.
      // When we get the document, all of the patches will already be incorporated.
      // In general, it's not possible to apply patches received before the document,
      // since they may change some models that were removed before serving the document.
      this._pending_messages.push(message)
    }
  }
}

export async function pull_session(url?: string, token?: string, args_string?: string,
    signal?: AbortSignal): Promise<ClientSession> {
  const connection = new ClientConnection(url, token, args_string)
  try {
    return await connection.connect(signal)
  } catch (error) {
    // No caller owns a connection or document whose acquisition failed.
    connection.close()
    connection.session?.document.destroy()
    throw error
  }
}
