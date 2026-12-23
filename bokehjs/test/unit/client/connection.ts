import {expect} from "#framework/assertions"

import {pull_session, ClientConnection} from "@bokehjs/client/connection"
import {ClientSession} from "@bokehjs/client/session"
import {ClientReconnected} from "@bokehjs/core/bokeh_events"
import {Document} from "@bokehjs/document"
import type {Patch} from "@bokehjs/document"
import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import {Range1d} from "@bokehjs/models/ranges/range1d"
import {Message} from "@bokehjs/protocol/message"
import {unique_id} from "@bokehjs/core/util/string"
import {assert} from "@bokehjs/core/util/assert"
import {poll} from "@bokehjs/core/util/defer"

const port = 5877
const url = `ws://127.0.0.1:${port}/ws`

function seconds(n: number): number {
  return n*1000
}

function token(session_id: string = unique_id(), session_expiry: number = Date.now() + seconds(300)) {
  return btoa(JSON.stringify({session_id, session_expiry})).replace(/=+$/, "")
}

describe("ClientSession", () => {

  it("should renew after a pre-accept reconnect close hides the server reason", () => {
    class InspectingConnection extends ClientConnection {
      pre_accept_close(): void {
        this._asgi_reconstruction = true
        this._opened_since_connect = false
        this._on_close({code: 1006, reason: ""} as CloseEvent, () => {})
      }

      get needs_renewal(): boolean {
        return this._force_renewal
      }
    }

    const connection = new InspectingConnection(url, token())
    const doc = new Document()
    doc.config.reconnect_session = false
    connection.session = new ClientSession(connection, doc)
    connection.pre_accept_close()

    expect(connection.needs_renewal).to.be.true
    connection.session.close()
  })

  it("should try a valid WebSocket token when HTTP renewal is unavailable", async () => {
    class InspectingConnection extends ClientConnection {
      enable_forced_renewal(): void {
        this._asgi_reconstruction = true
        this._force_renewal = true
      }
    }

    class FakeWebSocket {
      static readonly OPEN = WebSocket.OPEN
      static readonly CONNECTING = WebSocket.CONNECTING
      static readonly CLOSED = WebSocket.CLOSED
      binaryType: BinaryType = "blob"
      onopen: ((event: Event) => void) | null = null
      onmessage: ((event: MessageEvent) => void) | null = null
      onclose: ((event: CloseEvent) => void) | null = null
      onerror: ((event: Event) => void) | null = null
      readyState: number = FakeWebSocket.CONNECTING
      constructor(readonly address: string, readonly protocols: string[]) {}
      close(): void {
        this.readyState = WebSocket.CLOSED
        this.onclose?.(new CloseEvent("close", {code: 1000}))
      }
    }

    const original_fetch = globalThis.fetch
    const original_websocket = globalThis.WebSocket
    globalThis.fetch = async () => { throw new Error("CORS preflight denied") }
    globalThis.WebSocket = FakeWebSocket as unknown as typeof WebSocket
    try {
      const connection = new InspectingConnection(url, token())
      const doc = new Document()
      doc.config.reconnect_session = false
      connection.session = new ClientSession(connection, doc)
      connection.enable_forced_renewal()
      const pending = connection.connect()
      await poll(() => connection.socket != null, 10, 1000)
      expect(connection.socket).to.be.instanceof(FakeWebSocket)
      connection.close()
      await pending.catch(() => {})
    } finally {
      globalThis.fetch = original_fetch
      globalThis.WebSocket = original_websocket
    }
  })

  for (const [reason, reconnect_session, attempts] of [
    ["automatic reconnection disabled", false, 5],
    ["automatic attempts exhausted", true, 0],
  ] as const) {
    it(`should restore interaction after ${reason} while retaining the snapshot`, () => {
      class InspectingConnection extends ClientConnection {
        enable_reconstruction(): void {
          this._reconstruction_enabled = true
        }

        set_attempts(attempts: number): void {
          this._reconnection_attempts_left = attempts
        }

        disconnect(): void {
          this._on_close(new CloseEvent("close"), () => {})
        }

        get has_snapshot(): boolean {
          return this._snapshot != null
        }
      }

      class InspectingSession extends ClientSession {
        override suspend(): void {
          super.suspend()
          root_el.inert = true
          const inert_roots = (this as any)._inert_roots as HTMLElement[]
          inert_roots.push(root_el)
        }
      }

      const root_el = window.document.createElement("div")
      const connection = new InspectingConnection(url, token())
      const range = Range1d.create({start: 1})
      const doc = new Document({roots: [range]})
      doc.config.reconnect_session = reconnect_session
      doc.config.notify_connection_status = false
      connection.session = new InspectingSession(connection, doc)
      connection.enable_reconstruction()
      connection.set_attempts(attempts)

      connection.disconnect()

      expect(root_el.inert).to.be.false
      expect(connection.session.suspended).to.be.true
      expect(connection.has_snapshot).to.be.true
      let delivered = false
      connection.socket = {readyState: WebSocket.OPEN, send() { delivered = true }, close() {}} as unknown as WebSocket
      range.start = 2
      expect(delivered).to.be.false
      connection.session.close()
    })
  }

  it("should keep edits suspended across retries after a late reconstruction pull failure", async () => {
    for (const decline of [false, true]) {
      class FailingConnection extends ClientConnection {
        readonly requests: string[] = []

        override async send_with_reply<T>(message: Message<unknown>): Promise<Message<T>> {
          this.requests.push(message.msgtype())
          return Message.create("OK", {}) as unknown as Message<T>
        }

        protected override async _pull_doc_json(): Promise<never> {
          throw new Error("injected pull failure")
        }

        reconstruct(reject: (error: Error | string) => void): Promise<void> {
          this._reconstruction_enabled = true
          this._capture_snapshot()
          return this._reconstruct_session_doc(
            decline ? {reconstruction_max_models: 0} : {},
            () => {}, reject,
          )
        }
      }

      const connection = new FailingConnection(url, token())
      const range = Range1d.create({start: 1})
      const document = new Document({roots: [range]})
      connection.session = new ClientSession(connection, document)
      const socket = {
        readyState: WebSocket.OPEN as number,
        close_code: 0,
        close(code: number) { this.close_code = code; this.readyState = WebSocket.CLOSED },
        send() {},
      }
      connection.socket = socket as unknown as WebSocket
      let failure: Error | string | null = null

      await connection.reconstruct((error) => failure = error)

      expect(failure).to.be.instanceof(Error)
      expect(socket.close_code).to.be.equal(4000)
      expect(connection.requests[0]).to.be.equal(decline ? "RECONSTRUCT-DECLINE" : "RECONSTRUCT-DOC")
      let delivered = false
      connection.socket = {
        readyState: WebSocket.OPEN, send() { delivered = true }, close() {},
      } as unknown as WebSocket
      range.start = 2
      expect(delivered).to.be.false
      expect(connection.session.suspended).to.be.true
      connection.session.close()
      expect(connection.session.suspended).to.be.false
    }
  })

  it("should send through an open socket", () => {
    const connection = new ClientConnection(url, token())
    let sent = false
    connection.socket = {
      readyState: WebSocket.OPEN,
      send() { sent = true },
    } as unknown as WebSocket

    const result = connection.send(Message.create("PATCH-DOC", {}))

    expect(result).to.be.true
    expect(sent).to.be.true
  })

  it("should report failure instead of sending through a non-open socket", () => {
    const connection = new ClientConnection(url, token())
    let sent = false
    connection.socket = {
      readyState: WebSocket.CONNECTING,
      send() { sent = true },
    } as unknown as WebSocket

    const result = connection.send(Message.create("PATCH-DOC", {}))

    expect(result).to.be.false
    expect(sent).to.be.false
  })

  it("should report failure when a socket closes during a send", () => {
    const connection = new ClientConnection(url, token())
    const socket = {
      readyState: WebSocket.OPEN as number,
      send() {
        socket.readyState = WebSocket.CLOSED
        throw new Error("socket closed")
      },
    }
    connection.socket = socket as unknown as WebSocket

    const result = connection.send(Message.create("PATCH-DOC", {}))

    expect(result).to.be.false
  })

  it("should reject request messages immediately when disconnected", async () => {
    const connection = new ClientConnection(url, token())
    let error: unknown = null

    try {
      await connection.send_with_reply(Message.create("SYNC", {}))
    } catch (caught) {
      error = caught
    }

    expect(error).to.be.instanceof(Error)
    expect((error as Error).message).to.be.equal("Cannot send message because the connection is not open")
    expect((connection as any)._pending_replies.size).to.be.equal(0)
  })

  it("should reject request messages and clear pending replies when an open socket send fails", async () => {
    const connection = new ClientConnection(url, token())
    const failure = new Error("send failed")
    connection.socket = {
      readyState: WebSocket.OPEN,
      send() { throw failure },
    } as unknown as WebSocket
    let error: unknown = null

    try {
      await connection.send_with_reply(Message.create("SYNC", {}))
    } catch (caught) {
      error = caught
    }

    expect(error).to.be.equal(failure)
    expect((connection as any)._pending_replies.size).to.be.equal(0)
  })

  it("should reject a pre-aborted connection without opening a WebSocket", async () => {
    const controller = new AbortController()
    const reason = new Error("cancelled before connecting")
    controller.abort(reason)

    const error = await pull_session(url, token(), undefined, controller.signal).then(
      () => null, (error: unknown) => error,
    )

    expect(error).to.be.equal(reason)
  })

  it("should close safely before a session is established", () => {
    const connection = new ClientConnection(url, token())
    connection.close()
    expect(connection.closed_permanently).to.be.true
  })

  it("should not redispatch a completed message after malformed framing", () => {
    const connection = new ClientConnection(url, token())
    const received: Message<unknown>[] = []
    const closed = {code: null as number | null}
    connection.socket = {
      close(code: number) { closed.code = code },
    } as unknown as WebSocket
    const raw_connection = connection as any
    raw_connection._current_handler = (message: Message<unknown>) => received.push(message)

    raw_connection._on_message({
      data: '{"header":{"msgid":"10","msgtype":"PATCH-DOC"},"content":{},"buffers":[]}',
    })
    raw_connection._on_message({data: new ArrayBuffer(8)})

    expect(received.length).to.be.equal(1)
    expect(closed.code).to.be.equal(1002)
  })

  it("should be able to connect", async () => {
    const session = await pull_session(url, token())
    session.close()
  })

  it("should complete a SYNC round trip", async () => {
    const session = await pull_session(url, token())
    try {
      await session.force_roundtrip()
    } finally {
      session.close()
    }
  })

  it("should pass request string to connection", async () => {
    const session = await pull_session(url, token(), "foo=10&bar=20")
    try {
      expect((session as any)._connection.args_string).to.be.equal("foo=10&bar=20") // XXX
    } finally {
      session.close()
    }
  })

  it("should ignore a user-supplied reconnect marker on the initial connection", async () => {
    const session = await pull_session(`${url}?bokeh-reconnect=true`, token(), "bokeh-reconnect=true")
    try {
      expect(session.document.title()).to.be.equal("NodeJS application")
    } finally {
      session.close()
    }
  })

  it("should be able to connect again", async () => {
    const session = await pull_session(url, token())
    session.close()
  })

  it.skip("should sync a document between two connections", async () => {
    const session1 = await pull_session(url, token())
    try {
      const root = Range1d.create({start: 123, end: 456})
      session1.document.add_root(root)
      session1.document.set_title("Hello Title")
      await session1.force_roundtrip()

      const session2 = await pull_session(url, token(session1.id))
      try {
        expect(session2.document.roots().length).to.be.equal(1)
        const root = session2.document.roots()[0]
        expect(root).to.be.instanceof(Range1d)
        const obj = root as Range1d
        expect(obj.start).to.be.equal(123)
        expect(obj.end).to.be.equal(456)
        expect(session2.document.title()).to.be.equal("Hello Title")
      } finally {
        session2.close()
      }
    } finally {
      session1.close()
    }
  })

  it("should be able to reconnect when websocket is lost", async () => {
    const connection = new ClientConnection(url, token())
    const session = await connection.connect()

    try {
      let client_reconnected = false
      session.document.on_event(ClientReconnected, () => client_reconnected = true)

      assert(connection.socket != null)
      connection.socket.close()

      await poll(() => client_reconnected, 100, 2000)
      expect(client_reconnected).to.be.true
    } finally {
      session.close()
    }
  })

  it("should reconstruct client state when reconnecting to a fresh server", async () => {
    const connection = new ClientConnection(url, token(), "bokeh-test-session-reconstruction=enabled")
    const session = await connection.connect()

    try {
      const range = Range1d.create({start: 123, end: 456})
      const source = ColumnDataSource.create({data: {x: new Float64Array([1.25, 2.5, 3.75])}})
      session.document.add_root(range)
      session.document.add_root(source)
      session.document.set_title("Reconstructed document")

      let reconnected: ClientReconnected | null = null
      session.document.on_event(ClientReconnected, (_, event) => reconnected = event)

      assert(connection.socket != null)
      connection.socket.close()

      await poll(() => reconnected != null, 100, 2000)
      const event = reconnected as ClientReconnected | null
      expect(event?.reconstructed).to.be.true
      expect(event?.reconstruction_attempted).to.be.true
      expect(event?.reconstruction_reason).to.be.null
      expect(session.document.title()).to.be.equal("Reconstructed document")
      expect(session.document.roots().length).to.be.equal(2)
      expect((session.document.roots()[0] as Range1d).start).to.be.equal(123)
      const data = (session.document.roots()[1] as ColumnDataSource).data
      const x = data instanceof Map ? data.get("x") : data.x
      expect(x).to.be.equal(new Float64Array([1.25, 2.5, 3.75]))
    } finally {
      session.close()
    }
  })

  for (const [mode, reason] of [
    ["application-error", "application_error"],
    ["upload-timeout", "timeout"],
    ["upload-limit", "resource_limit"],
  ]) {
    it(`should decline once after a failed upload (${mode})`, async () => {
      class InspectingConnection extends ClientConnection {
        readonly requests: string[] = []

        override async send_with_reply<T>(message: Message<unknown>): Promise<Message<T>> {
          if (message.msgtype() == "RECONSTRUCT-DOC" || message.msgtype() == "RECONSTRUCT-DECLINE") {
            this.requests.push(message.msgtype())
          }
          return await super.send_with_reply<T>(message)
        }
      }

      const connection = new InspectingConnection(url, token(), `bokeh-test-session-reconstruction=${mode}`)
      const session = await connection.connect()
      try {
        session.document.add_root(Range1d.create({start: 123}))
        let reconnected: ClientReconnected | null = null
        session.document.on_event(ClientReconnected, (_, event) => reconnected = event)
        assert(connection.socket != null)
        connection.socket.close()

        await poll(() => reconnected != null, 100, 6000)
        expect(connection.requests).to.be.equal(["RECONSTRUCT-DOC", "RECONSTRUCT-DECLINE"])
        const event = reconnected as ClientReconnected | null
        expect(event?.reconstructed).to.be.false
        expect(event?.reconstruction_reason).to.be.equal(reason)
        expect(session.document.roots().length).to.be.equal(0)
      } finally {
        session.close()
      }
    })
  }

  it("should distinguish capacity fallback from reconnecting to a live session", async () => {
    const connection = new ClientConnection(url, token(), "bokeh-test-session-reconstruction=capacity")
    const session = await connection.connect()
    try {
      let reconnected: ClientReconnected | null = null
      session.document.on_event(ClientReconnected, (_, event) => reconnected = event)
      assert(connection.socket != null)
      connection.socket.close()
      await poll(() => reconnected != null, 100, 2000)
      const event = reconnected as ClientReconnected | null
      expect(event?.reconstruction_attempted).to.be.false
      expect(event?.reconstruction_reason).to.be.equal("resource_limit")
    } finally {
      session.close()
    }
  })

  it("should include default-valued properties in a reconstruction snapshot", async () => {
    let snapshot: any = null
    class InspectingConnection extends ClientConnection {
      override async send_with_reply<T>(message: Message<unknown>): Promise<Message<T>> {
        if (message.msgtype() == "RECONSTRUCT-DOC") {
          snapshot = message.content
        }
        return await super.send_with_reply<T>(message)
      }
    }

    const connection = new InspectingConnection(url, token(), "bokeh-test-session-reconstruction=enabled")
    const session = await connection.connect()
    try {
      session.document.add_root(Range1d.create({start: 0, end: 1}))
      assert(connection.socket != null)
      connection.socket.close()

      await poll(() => snapshot != null, 100, 2000)
      const attributes = snapshot.doc.roots[0]
      expect(Object.hasOwn(attributes, "start")).to.be.true
      expect(Object.hasOwn(attributes, "end")).to.be.true
    } finally {
      session.close()
    }
  })

  it("should discard edits from disconnect until reconstruction is confirmed", async () => {
    class EditingConnection extends ClientConnection {
      edited = false
      complete_edited = false
      readonly sent_types: string[] = []

      override send(message: Message<unknown>): boolean {
        const type = message.msgtype()
        this.sent_types.push(type == "PATCH-DOC" ? (message.content as Patch).events[0].kind : type)
        return super.send(message)
      }

      override async send_with_reply<T>(message: Message<unknown>): Promise<Message<T>> {
        const pending = super.send_with_reply<T>(message)
        if (!this.complete_edited && message.msgtype() == "RECONSTRUCT-COMPLETE") {
          this.complete_edited = true
          const range = this.session!.document.roots()[0] as Range1d
          range.start = 321
        }
        const reply = await pending
        if (!this.edited && message.msgtype() == "RECONSTRUCT-DOC") {
          this.edited = true
          const [range, source] = this.session!.document.roots() as [Range1d, ColumnDataSource]
          range.end = 789
          source.data = {x: new Float64Array([8, 9])}
        }
        return reply
      }
    }

    const connection = new EditingConnection(url, token(), "bokeh-test-session-reconstruction=enabled")
    const session = await connection.connect()
    try {
      session.document.add_root(Range1d.create({start: 123, end: 456}))
      const values = new Float64Array([1, 2])
      session.document.add_root(ColumnDataSource.create({data: {x: values}}))
      session.document.on_event("connection_lost", () => {
        values[0] = 42
        session.document.set_title("offline")
      })
      connection.sent_types.length = 0
      let reconnected = false
      session.document.on_event(ClientReconnected, () => reconnected = true)
      assert(connection.socket != null)
      connection.socket.close()

      await poll(() => reconnected, 100, 2000)
      const [range, source] = session.document.roots() as [Range1d, ColumnDataSource]
      expect(session.document.title()).to.be.equal("NodeJS application")
      expect(range.end).to.be.equal(456)
      expect(range.start).to.be.equal(123)
      const data = source.data instanceof Map ? source.data.get("x") : source.data.x
      expect(data).to.be.equal(new Float64Array([1, 2]))
      expect(connection.sent_types).to.be.equal(["RECONSTRUCT-DOC", "PULL-DOC-REQ", "RECONSTRUCT-COMPLETE", "MessageSent"])
      range.start = 88
      expect(connection.sent_types.at(-1)).to.be.equal("ModelChanged")
    } finally {
      session.close()
    }
  })

  it("should fall back to a fresh session when the server rejects the graph", async () => {
    const connection = new ClientConnection(url, token(), "bokeh-test-session-reconstruction=incompatible")
    const session = await connection.connect()

    try {
      session.document.add_root(Range1d.create({start: 123, end: 456}))
      session.document.set_title("Incompatible client document")
      let reconnected: ClientReconnected | null = null
      session.document.on_event(ClientReconnected, (_, event) => reconnected = event)

      assert(connection.socket != null)
      connection.socket.close()

      await poll(() => reconnected != null, 100, 2000)
      const event = reconnected as ClientReconnected | null
      expect(event?.reconstructed).to.be.false
      expect(event?.reconstruction_attempted).to.be.true
      expect(event?.reconstruction_reason).to.be.equal("incompatible_graph")
      expect(session.document.title()).to.be.equal("NodeJS application")
      expect(session.document.roots()).to.be.empty
    } finally {
      session.close()
    }
  })

  it("should decline an oversized snapshot without reconnecting again", async () => {
    class InspectingConnection extends ClientConnection {
      reconstruct_docs = 0
      reconstruct_declines = 0

      override send(message: Message<unknown>): boolean {
        if (message.msgtype() == "RECONSTRUCT-DOC") {
          this.reconstruct_docs++
        } else if (message.msgtype() == "RECONSTRUCT-DECLINE") {
          this.reconstruct_declines++
        }
        return super.send(message)
      }
    }

    const connection = new InspectingConnection(url, token(), "bokeh-test-session-reconstruction=limit")
    const session = await connection.connect()
    try {
      session.document.add_root(Range1d.create({start: 123, end: 456}))
      let reconnected: ClientReconnected | null = null
      session.document.on_event(ClientReconnected, (_, event) => reconnected = event)
      assert(connection.socket != null)
      connection.socket.close()

      await poll(() => reconnected != null, 100, 2000)
      const event = reconnected as ClientReconnected | null
      expect(event?.reconstructed).to.be.false
      expect(event?.reconstruction_attempted).to.be.false
      expect(event?.reconstruction_reason).to.be.equal("resource_limit")
      expect(connection.reconstruct_docs).to.be.equal(0)
      expect(connection.reconstruct_declines).to.be.equal(1)
      expect(connection.reconnection_attempts).to.be.equal(0)
      expect(session.document.roots()).to.be.empty
    } finally {
      session.close()
    }
  })
})
