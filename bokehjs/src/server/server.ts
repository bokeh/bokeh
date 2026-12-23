import type {IncomingMessage} from "http"
import {WebSocketServer} from "ws"
import yargs from "yargs"

import pkg_json from "./package.json" with {type: "json"}
import {Receiver} from "../lib/protocol/receiver.js"
import {Message} from "../lib/protocol/message.js"
import {isString} from "../lib/core/util/types.js"
// import {Document} from "document/document"

class Document {}

type Token = {
  session_expiry: number
  session_id: string
  [key: string]: unknown
}

function parse_token(token: string): Token {
  let payload = token.split(".")[0]
  const mod = payload.length % 4
  if (mod != 0) {
    payload += "=".repeat(4-mod)
  }
  payload = payload.replace(/_/g, "/").replace(/-/g, "+")
  const json = Buffer.from(payload, "base64").toString()
  return JSON.parse(json)
}

type ID = string

type ModelRep = {
  id: string
  type: string
  attributes: {[key: string]: unknown}
}

type DocJson = {
  version?: string
  title?: string
  //defs?: ModelDef[]
  roots: ModelRep[]
}

type PullDoc = {
  doc: DocJson
}

const TOKEN = Symbol("TOKEN")
type Request = IncomingMessage & {[TOKEN]?: string}

const argv = yargs(process.argv.slice(2)).options({
  host: {type: "string", default: "127.0.0.1"},
  port: {type: "number", default: 5877},
}).parseSync()

const {host, port} = argv

function log(_message: string): void {
  //console.log(message)
}

const wss = new WebSocketServer({
  host,
  port,
  handleProtocols: (protocols, request: Request) => {
    if (protocols.size == 2) {
      const [bokeh, token] = protocols
      if (bokeh == "bokeh") {
        request[TOKEN] = token
        return "bokeh"
      }
    }

    return false
  },
})

class ServerSession {
  document_json: DocJson = {
    version: pkg_json.version,
    title: "NodeJS application",
    roots: [],
  }
  buffers: Map<ID, ArrayBuffer> = new Map()

  constructor(readonly id: ID, readonly document: Document = new Document()) {}
}

const sessions: Map<ID, ServerSession> = new Map()
const failed_reconstructions: Set<ID> = new Set()

wss.on("connection", (ws, req: Request) => {
  ws.binaryType = "arraybuffer"

  const token = req[TOKEN]
  if (ws.protocol != "bokeh" || token == null) {
    ws.close()
    return
  }

  const {session_id, session_expiry} = parse_token(token)
  const url = new URL(req.url ?? "/", `ws://${host}:${port}`)
  const reconstruction_mode = url.searchParams.get("bokeh-test-session-reconstruction")
  const reconstruct = url.searchParams.get("bokeh-reconnect") == "true" && reconstruction_mode != null

  if (Date.now() > session_expiry) {
    ws.close()
    return
  }

  const session = (() => {
    const session = sessions.get(session_id)
    if (session != null) {
      return session
    } else {
      const session = new ServerSession(session_id)
      sessions.set(session_id, session)
      return session
    }
  })()

  const receiver = new Receiver()
  log(`Connected to session ${session.id}`)

  const ack = Message.create("ACK", reconstruct && reconstruction_mode != "capacity" ? {
    session_reconstruction: true,
    reconstruction_enabled: true,
    reconstruction_max_bytes: reconstruction_mode == "limit" ? 1 : 100_000_000,
    reconstruction_max_models: 100_000,
  } : {
    reconstruction_enabled: reconstruction_mode != null,
    reconstruction_code: reconstruct ? "resource_limit" : undefined,
  })
  ack.send(ws)

  ws.addEventListener("message", (event) => {
    const {data, type} = event
    log(`received: ${data} ${type}`)
    if (isString(data) || data instanceof ArrayBuffer) {
      receiver.consume(data)
    } else {
      ws.close()
      return
    }

    const msg = receiver.message
    if (msg != null) {
      const reply = (() => {
        switch (msg.msgtype()) {
          case "PULL-DOC-REQ":
            return new Message<PullDoc>(
              Message.create_header("PULL-DOC-REPLY"),
              {doc: session.document_json},
              session.buffers,
            )
          case "RECONSTRUCT-DOC":
            if (reconstruction_mode == "upload-timeout" || reconstruction_mode == "upload-limit") {
              if (reconstruction_mode == "upload-timeout") {
                ws.close(4000, "Session reconstruction timed out")
              } else {
                ws.close(1009, "Message too large")
              }
              return null
            }
            if (reconstruction_mode == "incompatible") {
              return Message.create("ERROR", {
                text: "Incompatible graph",
                reconstruction_code: "incompatible_graph",
                reconstruction_fallback: true,
              })
            }
            if (reconstruction_mode == "application-error" && !failed_reconstructions.has(session.id)) {
              failed_reconstructions.add(session.id)
              return Message.create("ERROR", {
                text: "Application callback failed",
                reconstruction_code: "application_error",
                reconstruction_fallback: false,
              })
            }
            session.document_json = (msg.content as PullDoc).doc
            session.buffers = msg.buffers
            return Message.create("OK", {})
          case "RECONSTRUCT-DECLINE":
            session.document_json = {
              version: pkg_json.version,
              title: "NodeJS application",
              roots: [],
            }
            session.buffers = new Map()
            return Message.create("OK", {})
          case "RECONSTRUCT-COMPLETE":
          case "PUSH-DOC":
          case "PATCH-DOC":
          case "SYNC":
            return Message.create("OK", {})
          default:
            return null
        }
      })()

      if (reply != null) {
        reply.header.reqid = msg.msgid()
        reply.send(ws)
      }
    }
  })

  ws.addEventListener("error", (event) => {
    const {message} = event
    log(`Client errored: ${message}`)
  })

  ws.addEventListener("close", (event) => {
    const {code, reason} = event
    log(`Client disconnected (${code}): ${reason}`)
  })
})

const address = `ws://${host}:${port}`

console.log(`BokehJS server ${pkg_json.version} listening on ${address}`)
process.send?.("ready")
