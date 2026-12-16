import type {ID} from "../core/types"
import {Buffer} from "../core/serialization/buffer"
import {unique_id} from "../core/util/string"
import {isPlainObject, isString, isArrayOf} from "../core/util/types"
import {sorted} from "../core/util/array"

export type Socket = {
  send(data: unknown): void
}

export type MessageType =
  | "ACK"
  | "ERROR"
  | "OK"
  | "PATCH-DOC"
  | "PULL-DOC-REPLY"
  | "PULL-DOC-REQ"
  | "PUSH-DOC"
  | "RECONSTRUCT-COMPLETE"
  | "RECONSTRUCT-DECLINE"
  | "RECONSTRUCT-DOC"
  | "SESSION-TOKEN"
  | "SYNC"

const message_types: ReadonlySet<string> = new Set<MessageType>([
  "ACK",
  "ERROR",
  "OK",
  "PATCH-DOC",
  "PULL-DOC-REPLY",
  "PULL-DOC-REQ",
  "PUSH-DOC",
  "RECONSTRUCT-COMPLETE",
  "RECONSTRUCT-DECLINE",
  "RECONSTRUCT-DOC",
  "SESSION-TOKEN",
  "SYNC",
])

function is_message_type(value: unknown): value is MessageType {
  return isString(value) && message_types.has(value)
}

export type Header = {
  msgid: string
  msgtype: MessageType
  reqid?: string
}

export type Envelope<T> = {
  header: Header
  content: T
  buffers: ID[]
}

const max_buffers_per_message = 10_000

export class Message<T> {
  protected _wire_data_cache: {envelope_json: string, buffers: ArrayBuffer[]} | null = null

  constructor(readonly header: Header, readonly content: T, readonly buffers: Map<ID, ArrayBuffer> = new Map()) {}

  static decode<T>(envelope_json: string): Envelope<T> {
    const envelope: unknown = JSON.parse(envelope_json)
    if (!isPlainObject(envelope) || sorted(Object.keys(envelope)).join() != "buffers,content,header") {
      throw new Error("Message envelope must contain header, content, and buffers")
    }

    const {header, content, buffers} = envelope
    if (!isPlainObject(header) || !isString(header.msgid) || header.msgid.length == 0 || !is_message_type(header.msgtype)) {
      throw new Error("Message envelope has an invalid header")
    }
    if (header.reqid != null && !isString(header.reqid)) {
      throw new Error("Message envelope has an invalid request id")
    }
    if (Object.keys(header).some((key) => !["msgid", "msgtype", "reqid"].includes(key))) {
      throw new Error("Message header contains unknown fields")
    }
    if (!isPlainObject(content)) {
      throw new Error("Message content must be an object")
    }
    if (!isArrayOf(buffers, isString) || buffers.some((id) => id.length == 0)) {
      throw new Error("Message buffers must be a list of non-empty strings")
    }
    if (buffers.length > max_buffers_per_message) {
      throw new Error(`Message cannot contain more than ${max_buffers_per_message} buffers`)
    }
    if (new Set(buffers).size != buffers.length) {
      throw new Error("Message buffer ids must be unique")
    }

    const decoded_header: Header = {msgid: header.msgid, msgtype: header.msgtype}
    if (header.reqid != null) {
      decoded_header.reqid = header.reqid
    }
    return {header: decoded_header, content: content as T, buffers}
  }

  static create<T>(msgtype: MessageType, content: T): Message<T> {
    const header = Message.create_header(msgtype)
    return new Message(header, content)
  }

  static create_header(msgtype: MessageType): Header {
    return {
      msgid: unique_id(),
      msgtype,
    }
  }

  send(socket: Socket): void {
    const {envelope_json, buffers} = this._wire_data_cache ?? this._wire_data()
    this._wire_data_cache = null
    socket.send(envelope_json)

    for (const buffer of buffers) {
      socket.send(buffer)
    }
  }

  wire_size(): number {
    this._wire_data_cache ??= this._wire_data()
    const {envelope_json, buffers} = this._wire_data_cache
    return new TextEncoder().encode(envelope_json).byteLength + buffers.reduce((size, buffer) => size + buffer.byteLength, 0)
  }

  protected _wire_data(): {envelope_json: string, buffers: ArrayBuffer[]} {
    const buffers: [ID, ArrayBuffer][] = [...this.buffers]
    const buffer_ids: ID[] = buffers.map(([id]) => id)
    const buffer_id_set = new Set(buffer_ids)
    let next_id = buffers.length
    const envelope_json = JSON.stringify({header: this.header, content: this.content, buffers: buffer_ids}, (_, val) => {
      if (val instanceof Buffer) {
        while (buffer_id_set.has(`${next_id}`)) {
          next_id++
        }
        const id = `${next_id++}`
        buffer_ids.push(id)
        buffers.push([id, val.buffer])
        return {id}
      } else {
        return val
      }
    })
    if (buffers.length > max_buffers_per_message) {
      throw new Error(`Message cannot contain more than ${max_buffers_per_message} buffers`)
    }
    return {envelope_json, buffers: buffers.map(([, buffer]) => buffer)}
  }

  msgid(): string {
    return this.header.msgid
  }

  msgtype(): MessageType {
    return this.header.msgtype
  }

  reqid(): string | undefined {
    return this.header.reqid
  }
}
