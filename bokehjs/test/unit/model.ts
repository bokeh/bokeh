import {expect, expect_instanceof} from "#framework/assertions"
import * as sinon from "sinon"
import {restorable} from "#framework/util"

import {Callback} from "@bokehjs/models/callbacks/callback"
import {CustomJS} from "@bokehjs/models/callbacks/customjs"
import {DataModel, Model} from "@bokehjs/model"
import type {CallbackPolicy} from "@bokehjs/model"
import type * as p from "@bokehjs/core/properties"
import {delay} from "@bokehjs/core/util/defer"
import {logger} from "@bokehjs/core/logging"
import {Signal0} from "@bokehjs/core/signaling"
import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import {Select} from "@bokehjs/models/widgets/select"
import {Document} from "@bokehjs/document"

namespace Some0Model {
  export type Attrs = p.AttrsOf<Props>
  export type Props = Model.Props & {
    foo: p.Property<boolean>
    bar: p.Property<string>
    baz: p.Property<number>
  }
}
interface Some0Model extends Some0Model.Attrs {}
class Some0Model extends Model {
  declare properties: Some0Model.Props

  custom_signal = new Signal0<this>(this, "custom_signal")
  constructor(attrs?: Partial<Some0Model.Attrs>) {
    super(attrs)
  }
  is_sync_flush_connected(): boolean {
    const {document} = this
    if (document == null) {
      return false
    }
    if (!document.sync_flush.connect(this._sync_flush_listener)) {
      return true
    }
    document.sync_flush.disconnect(this._sync_flush_listener)
    return false
  }
  static {
    this.define<Some0Model.Props>(({Bool, Float, Str}) => ({
      foo: [ Bool, false ],
      bar: [ Str ],
      baz: [ Float, 1 ],
    }))
  }
}

namespace Some1Model {
  export type Attrs = p.AttrsOf<Props>
  export type Props = Model.Props & {
    p0: p.Property<boolean>
    p1: p.Property<string>
    p2: p.Property<number>
    p3: p.Property<Model[] | null>
  }
}
interface Some1Model extends Some1Model.Attrs {}
class Some1Model extends Model {
  declare properties: Some1Model.Props
  constructor(attrs?: Partial<Some1Model.Attrs>) {
    super(attrs)
  }
  static {
    this.define<Some1Model.Props>(({Bool, Float, Str, List, Ref, Nullable}) => ({
      p0: [ Bool, false ],
      p1: [ Str, "foo" ],
      p2: [ Float, 1 ],
      p3: [ Nullable(List(Ref(Model))), null ],
    }))
  }
}

/**
 * Records executions, because models don't allow stubbing methods of instances.
 */
class RecordingCallback extends Callback {
  calls: number = 0
  on_execute: (model: Some0Model) => void = () => {}

  override async execute(cb_obj: unknown): Promise<void> {
    this.calls += 1
    this.on_execute(cb_obj as Some0Model)
  }
}

describe("Model objects", () => {

  describe("default creation", () => {
    const m = Some0Model.create()

    it("should have null name", () => {
      expect(m.name).to.be.null
    })

    it("should have empty tags", () => {
      expect(m.tags).to.be.equal([])
    })

    it("includes user_data in its references", () => {
      class Params extends DataModel {}

      const m = Some0Model.create()
      expect(m.user_data).to.be.null
      expect(() => m.setv({user_data: Some0Model.create() as any})).to.throw()

      const params = Params.create()
      m.user_data = params
      expect(m.references().has(params)).to.be.true

      m.user_data = null
      expect(m.references().has(params)).to.be.false
    })

    it("should have empty _js_property_callbacks", () => {
      expect(m._js_property_callbacks).to.be.equal({})
    })
  })

  describe("js callbacks", () => {

    for (const [event, reason] of [
      ["missing", "signal 'missing' does not exist"],
      ["select", "signal 'select' does not exist"],
      ["name", "signal 'name' does not exist"],
      ["change:missing", "property 'missing' does not exist"],
      ["change:select", "property 'select' does not exist"],
      ["change:__proto__", "property '__proto__' does not exist"],
      ["missing:foo", "signal 'missing' does not exist"],
      ["toString:foo", "signal 'toString' does not exist"],
      ["", "invalid event name"],
      ["change:", "invalid event name"],
      ["change:foo:extra", "invalid event name"],
    ]) {
      it(`should warn and skip invalid signal '${event}' during creation`, () => {
        using warn = restorable(sinon.stub(logger, "warn"))
        const invalid = sinon.spy()
        const valid = sinon.spy()
        const changed = sinon.spy()
        const m = Some0Model.create({
          _js_property_callbacks: {
            [event]: [invalid],
            "change:foo": [valid],
            change: [changed],
          },
        })

        expect(warn.calledOnce).to.be.true
        expect(warn.firstCall.args[0]).to.be.equal(`cannot connect JS callbacks for '${event}' on ${m}: ${reason}`)
        m.foo = true
        expect(invalid.called).to.be.false
        expect(valid.calledOnce).to.be.true
        expect(changed.calledOnce).to.be.true
      })
    }

    it("should recover when invalid callbacks are replaced", () => {
      using warn = restorable(sinon.stub(logger, "warn"))
      const old = sinon.spy()
      const current = sinon.spy()
      const m = Some0Model.create({_js_property_callbacks: {"change:foo": [old]}})

      m._js_property_callbacks = {"change:missing": [old], "change:foo": [current]}
      m.foo = true
      expect(warn.calledOnce).to.be.true
      expect(old.called).to.be.false
      expect(current.calledOnce).to.be.true

      m._js_property_callbacks = {"change:foo": [old]}
      m.foo = false
      expect(warn.calledOnce).to.be.true
      expect(old.calledOnce).to.be.true
      expect(current.calledOnce).to.be.true
    })

    it("should disconnect callbacks from a replaced signal", () => {
      const m = Some0Model.create()
      const old_signal = m.custom_signal
      const old_callback = sinon.spy()
      const current_callback = sinon.spy()

      m._js_property_callbacks = {custom_signal: [old_callback]}
      old_signal.emit()
      expect(old_callback.calledOnce).to.be.true

      m.custom_signal = new Signal0(m, "custom_signal")
      m._js_property_callbacks = {custom_signal: [() => current_callback()]}
      old_signal.emit()
      expect(current_callback.called).to.be.false
      m.custom_signal.emit()
      expect(current_callback.calledOnce).to.be.true

      m._js_property_callbacks = {}
      m.custom_signal.emit()
      expect(current_callback.calledOnce).to.be.true
    })

    it("should preserve streaming and patching signals", () => {
      const streaming = sinon.spy()
      const patching = sinon.spy()
      const source = ColumnDataSource.create({
        data: {x: [1]},
        _js_property_callbacks: {streaming: [streaming], patching: [patching]},
      })
      source.stream({x: [2]})
      source.patch({x: [[0, 3]]})
      expect(streaming.calledOnce).to.be.true
      expect(patching.calledOnce).to.be.true
    })

    it("should deserialize a document with invalid callbacks and keep valid callbacks working", async () => {
      using warn = restorable(sinon.stub(logger, "warn"))
      const callback = CustomJS.create({code: 'cb_obj.title += "!"'})
      const select = Select.create({
        options: ["a", "b"], value: "a", title: "choose",
        _js_property_callbacks: {active: [callback], "change:value": [callback]},
      })
      const doc = new Document()
      doc.add_root(select)
      const copy = Document.from_json(doc._to_json(false, "minimal"))
      const recovered = copy.roots()[0] as Select
      expect(warn.callCount).to.be.equal(2)
      expect(recovered.title).to.be.equal("choose")
      recovered.value = "b"
      await delay(0)
      expect(recovered.title).to.be.equal("choose!")
    })

    it("should add and remove event callbacks", () => {
      const m = Some0Model.create()
      const callback = () => {}

      m.on_event("value_submit", callback)
      expect(m._js_event_callbacks).to.be.equal({value_submit: [callback]})

      m.remove_on_event("value_submit", callback)
      expect(m._js_event_callbacks).to.be.equal({})
    })

    it("should reject removing an unregistered event callback", () => {
      const m = Some0Model.create()
      expect(() => m.remove_on_event("value_submit", () => {})).to.throw(Error)
    })

    it("keeps callback models but excludes local functions from snapshots", () => {
      const doc = new Document()
      const callback = CustomJS.create({code: ""})
      const listener = () => {}
      const select = Select.create({_js_property_callbacks: {"change:value": [listener, callback]}})
      select.on_event("value_submit", listener)
      doc.add_root(select)

      const copy = Document.from_json(doc.to_json(true, true))
      const restored = copy.roots()[0] as Select
      const saved = copy.get_model_by_id(callback.id)
      expect_instanceof(saved, CustomJS)
      expect(restored._js_event_callbacks).to.be.equal({})
      expect(restored._js_property_callbacks).to.be.equal({"change:value": [saved]})
      expect(select._js_event_callbacks).to.be.equal({value_submit: [listener]})
      expect(select._js_property_callbacks).to.be.equal({"change:value": [listener, callback]})
    })

    it("should execute on property changes", () => {
      const cb1 = CustomJS.create({code: ""})
      const cb2 = CustomJS.create({code: ""})
      const cb3 = RecordingCallback.create()

      const m = Some0Model.create({
        _js_property_callbacks: {
          "change:foo": [cb1, cb2],
          "change:bar": [cb3],
        },
      })

      // check the correct number of calls for m.foo change
      expect(cb3.calls).to.be.equal(0)
      m.foo = true
      expect(cb3.calls).to.be.equal(0)

      // check the correct number of calls for m.bar change
      m.bar = "test"
      expect(cb3.calls).to.be.equal(1)

      // check the correct number of calls for m.baz change
      m.baz = 10
      expect(cb3.calls).to.be.equal(1)
    })

    it("should retain serialized callbacks in the document model graph", () => {
      const callback = CustomJS.create({code: ""})
      const model = Some0Model.create({
        _js_property_callbacks: {"change:foo": [callback]},
      })
      const document = new Document({roots: [model]})

      expect(document.get_model_by_id(callback.id)).to.be.equal(callback)
    })

    it("should throttle with leading and trailing callbacks", async () => {
      const callback = RecordingCallback.create()
      const values: number[] = []
      callback.on_execute = (model) => {
        values.push(model.baz)
      }
      const _js_property_callback_policies = new Map([
        ["change:baz", new Map([[callback.id, [["throttle", 40] as CallbackPolicy]]])],
      ])
      const m = Some0Model.create({
        _js_property_callback_policies,
        _js_property_callbacks: {"change:baz": [callback]},
      })

      m.baz = 2
      m.baz = 3
      m.baz = 4

      expect(values).to.be.equal([2])
      await delay(70)
      expect(values).to.be.equal([2, 4])
    })

    it("should debounce callbacks until changes settle", async () => {
      const callback = RecordingCallback.create()
      const values: number[] = []
      callback.on_execute = (model) => {
        values.push(model.baz)
      }
      const _js_property_callback_policies = new Map([
        ["change:baz", new Map([[callback.id, [["debounce", 40] as CallbackPolicy]]])],
      ])
      const m = Some0Model.create({
        _js_property_callback_policies,
        _js_property_callbacks: {"change:baz": [callback]},
      })

      m.baz = 2
      await delay(15)
      m.baz = 3

      expect(values).to.be.equal([])
      await delay(70)
      expect(values).to.be.equal([3])
    })

    it("should defer committed callbacks during an interaction", () => {
      const callback = RecordingCallback.create()
      const values: number[] = []
      callback.on_execute = (model) => {
        values.push(model.baz)
      }
      const _js_property_callback_policies = new Map([
        ["change:baz", new Map([[callback.id, [["committed", null] as CallbackPolicy]]])],
      ])
      const m = Some0Model.create({
        _js_property_callback_policies,
        _js_property_callbacks: {"change:baz": [callback]},
      })
      const document = new Document({roots: [m]})

      m.baz = 2
      document.begin_sync_deferral(m, "baz")
      m.baz = 3
      m.baz = 4

      expect(values).to.be.equal([2])
      document.request_sync_flush(m, "baz")
      expect(values).to.be.equal([2, 4])
    })

    it("should preserve pending callbacks when an unrelated registration is removed", async () => {
      const committed = RecordingCallback.create()
      const unrelated = RecordingCallback.create()
      const values: number[] = []
      const unrelated_values: boolean[] = []
      committed.on_execute = (model) => {
        values.push(model.baz)
      }
      unrelated.on_execute = (model) => {
        unrelated_values.push(model.foo)
      }
      const m = Some0Model.create({
        _js_property_callback_policies: new Map([
          ["change:baz", new Map([[committed.id, [["committed", null] as CallbackPolicy]]])],
          ["change:foo", new Map([[unrelated.id, [["debounce", 40] as CallbackPolicy]]])],
        ]),
        _js_property_callbacks: {
          "change:baz": [committed],
          "change:foo": [unrelated],
        },
      })
      const document = new Document({roots: [m]})

      document.begin_sync_deferral(m, "baz")
      m.baz = 2
      m.foo = true
      expect(values).to.be.equal([])
      expect(unrelated_values).to.be.equal([])

      m._js_property_callbacks = {"change:baz": [committed]}
      m._js_property_callback_policies = new Map([
        ["change:baz", new Map([[committed.id, [["committed", null] as CallbackPolicy]]])],
      ])
      document.request_sync_flush(m, "baz")

      expect(values).to.be.equal([2])
      await delay(70)
      expect(unrelated_values).to.be.equal([])
    })

    it("should flush only the removed interval of the same policy kind", () => {
      const callback = RecordingCallback.create()
      const values: number[] = []
      callback.on_execute = (model) => {
        values.push(model.baz)
      }
      const m = Some0Model.create({
        _js_property_callback_policies: new Map([[
          "change:baz",
          new Map([[callback.id, [
            ["debounce", 1000] as CallbackPolicy,
            ["debounce", 10000] as CallbackPolicy,
          ]]]),
        ]]),
        _js_property_callbacks: {"change:baz": [callback]},
      })

      m.baz = 2
      m._js_property_callback_policies = new Map([[
        "change:baz",
        new Map([[callback.id, [["debounce", 10000] as CallbackPolicy]]]),
      ]])
      expect(values).to.be.equal([2])

      m._js_property_callback_policies = new Map()
      expect(values).to.be.equal([2, 2])
    })

    it("should flush only committed callbacks when an interaction finishes", async () => {
      const debounced = RecordingCallback.create()
      const committed = RecordingCallback.create()
      const values: string[] = []
      debounced.on_execute = (model) => {
        values.push(`debounced:${model.baz}`)
      }
      committed.on_execute = (model) => {
        values.push(`committed:${model.baz}`)
      }
      const _js_property_callback_policies = new Map([
        ["change:baz", new Map([
          [debounced.id, [["debounce", 40] as CallbackPolicy]],
          [committed.id, [["committed", null] as CallbackPolicy]],
        ])],
      ])
      const m = Some0Model.create({
        _js_property_callback_policies,
        _js_property_callbacks: {"change:baz": [debounced, committed]},
      })
      const document = new Document({roots: [m]})

      document.begin_sync_deferral(m, "baz")
      m.baz = 2
      document.request_sync_flush(m, "baz", "committed")

      expect(values).to.be.equal(["committed:2"])
      await delay(70)
      expect(values).to.be.equal(["committed:2", "debounced:2"])
    })

    it("should subscribe to sync flush only for deferred JavaScript callbacks", () => {
      const immediate = Some0Model.create()
      const callback = CustomJS.create({code: ""})
      const deferred = Some0Model.create({
        _js_property_callback_policies: new Map([
          ["change:baz", new Map([[callback.id, [["debounce", 40] as CallbackPolicy]]])],
        ]),
        _js_property_callbacks: {"change:baz": [callback]},
      })
      const document = new Document({roots: [immediate, deferred]})

      expect(immediate.document).to.be.equal(document)
      expect(immediate.is_sync_flush_connected()).to.be.false
      expect(deferred.is_sync_flush_connected()).to.be.true
      deferred._js_property_callback_policies = new Map()
      expect(deferred.is_sync_flush_connected()).to.be.false
    })

    it("should apply different policies to callbacks on the same property", () => {
      const immediate = RecordingCallback.create()
      const committed = RecordingCallback.create()
      const values: string[] = []
      immediate.on_execute = (model) => {
        values.push(`immediate:${model.baz}`)
      }
      committed.on_execute = (model) => {
        values.push(`committed:${model.baz}`)
      }
      const _js_property_callback_policies = new Map([
        ["change:baz", new Map([[committed.id, [["committed", null] as CallbackPolicy]]])],
      ])
      const m = Some0Model.create({
        _js_property_callback_policies,
        _js_property_callbacks: {"change:baz": [immediate, committed]},
      })
      const document = new Document({roots: [m]})

      document.begin_sync_deferral(m, "baz")
      m.baz = 2
      m.baz = 3

      expect(values).to.be.equal(["immediate:2", "immediate:3"])
      document.request_sync_flush(m, "baz")
      expect(values).to.be.equal(["immediate:2", "immediate:3", "committed:3"])
    })

    it("should apply different policies to the same callback", () => {
      const callback = RecordingCallback.create()
      const values: number[] = []
      callback.on_execute = (model) => {
        values.push(model.baz)
      }
      const _js_property_callback_policies = new Map([
        ["change:baz", new Map([[callback.id, [
          ["immediate", null] as CallbackPolicy,
          ["committed", null] as CallbackPolicy,
        ]]])],
      ])
      const m = Some0Model.create({
        _js_property_callback_policies,
        _js_property_callbacks: {"change:baz": [callback]},
      })
      const document = new Document({roots: [m]})

      document.begin_sync_deferral(m, "baz")
      m.baz = 2
      m.baz = 3

      expect(values).to.be.equal([2, 3])
      document.request_sync_flush(m, "baz")
      expect(values).to.be.equal([2, 3, 3])
    })

    it("should flush a pending callback when its policy is removed", () => {
      const callback = RecordingCallback.create()
      const values: number[] = []
      callback.on_execute = (model) => {
        values.push(model.baz)
      }
      const _js_property_callback_policies = new Map([
        ["change:baz", new Map([[callback.id, [["debounce", 1000] as CallbackPolicy]]])],
      ])
      const m = Some0Model.create({
        _js_property_callback_policies,
        _js_property_callbacks: {"change:baz": [callback]},
      })

      m.baz = 2
      expect(values).to.be.equal([])
      m._js_property_callback_policies = new Map()
      expect(values).to.be.equal([2])
    })

    it("should debounce server-originated changes as well", async () => {
      const callback = RecordingCallback.create()
      const values: number[] = []
      callback.on_execute = (model) => {
        values.push(model.baz)
      }
      const _js_property_callback_policies = new Map([
        ["change:baz", new Map([[callback.id, [["debounce", 40] as CallbackPolicy]]])],
      ])
      const m = Some0Model.create({
        _js_property_callback_policies,
        _js_property_callbacks: {"change:baz": [callback]},
      })

      m.baz = 2
      m.setv({baz: 8}, {sync: false})

      expect(values).to.be.equal([])
      await delay(70)
      expect(values).to.be.equal([8])
    })
  })

  it("should support select() and select_one() methods", () => {
    const some0_0 = Some0Model.create({name: "some0"})
    const some0_1 = Some0Model.create({name: "some1"})
    const some1_0 = Some1Model.create({p3: [some0_0]})
    const some1_1 = Some1Model.create({p3: [some1_0, some0_1]})

    expect(some1_1.select({type: "Some0Model"})).to.be.equal([some0_0, some0_1])
    expect(() => some1_1.select_one({type: "Some0Model"})).to.throw(Error, "found multiple objects matching the given selector")
  })
})
