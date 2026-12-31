import {expect} from "#framework/assertions"

import type {AnyVal} from "@bokehjs/core/serialization"
import {Serializer, SerializationError, Base64Buffer} from "@bokehjs/core/serialization"
import {Deserializer, DeserializationError} from "@bokehjs/core/serialization/deserializer"
import type {MapRep, NDArrayRep} from "@bokehjs/core/serialization/reps"
import {default_resolver} from "@bokehjs/base"
import {ModelResolver} from "@bokehjs/core/resolvers"
import {HasProps} from "@bokehjs/core/has_props"
import type {Dict} from "@bokehjs/core/types"
import type * as p from "@bokehjs/core/properties"
import {Slice} from "@bokehjs/core/util/slice"
import {ndarray} from "@bokehjs/core/util/ndarray"
import {BYTE_ORDER} from "@bokehjs/core/util/platform"

function to_serializable(obj: unknown): {rep: AnyVal, json: string} {
  const serializer = new Serializer()
  const rep = serializer.encode(obj) as AnyVal
  const json = JSON.stringify(rep)
  return {rep, json}
}

namespace SomeModel {
  export type Attrs = p.AttrsOf<Props>
  export type Props = HasProps.Props & {
    value: p.Property<number>
    array: p.Property<number[]>
    dict: p.Property<Dict<number>>
    map: p.Property<Map<number[], number>>
    set: p.Property<Set<number[]>>
    obj: p.Property<SomeModel | null>
  }
}

interface SomeModel extends SomeModel.Attrs {}

class SomeModel extends HasProps {
  declare properties: SomeModel.Props

  constructor(attrs?: Partial<SomeModel.Attrs>) {
    super(attrs)
  }

  static {
    this.define<SomeModel.Props>(({Float, List, Dict, Ref, Nullable}) => ({
      value: [ Float, 1 ],
      array: [ List(Float), [] ],
      dict: [ Dict(Float), {} ],
      obj: [ Nullable(Ref(SomeModel)), null ],
    }))
  }
}

describe("core/serialization module", () => {
  describe("implements serialization protocol", () => {
    it("that supports null", () => {
      expect(to_serializable(null)).to.be.equal({rep: null, json: "null"})
    })

    it("that supports booleans", () => {
      expect(to_serializable(false)).to.be.equal({rep: false, json: "false"})
      expect(to_serializable(true)).to.be.equal({rep: true, json: "true"})
    })

    it("that supports numbers", () => {
      expect(to_serializable(0)).to.be.equal({rep: 0, json: "0"})
      expect(to_serializable(1)).to.be.equal({rep: 1, json: "1"})
      expect(to_serializable(-1)).to.be.equal({rep: -1, json: "-1"})
      expect(to_serializable(NaN)).to.be.equal({rep: {type: "number", value: "nan"}, json: '{"type":"number","value":"nan"}'})
      expect(to_serializable(Infinity)).to.be.equal({rep: {type: "number", value: "+inf"}, json: '{"type":"number","value":"+inf"}'})
      expect(to_serializable(-Infinity)).to.be.equal({rep: {type: "number", value: "-inf"}, json: '{"type":"number","value":"-inf"}'})
      expect(to_serializable(Number.MAX_SAFE_INTEGER)).to.be.equal({rep: Number.MAX_SAFE_INTEGER, json: `${Number.MAX_SAFE_INTEGER}`})
      expect(to_serializable(Number.MIN_SAFE_INTEGER)).to.be.equal({rep: Number.MIN_SAFE_INTEGER, json: `${Number.MIN_SAFE_INTEGER}`})
      expect(to_serializable(Number.MAX_VALUE)).to.be.equal({rep: Number.MAX_VALUE, json: `${Number.MAX_VALUE}`})
      expect(to_serializable(Number.MIN_VALUE)).to.be.equal({rep: Number.MIN_VALUE, json: `${Number.MIN_VALUE}`})
    })

    it("that supports strings", () => {
      expect(to_serializable("")).to.be.equal({rep: "", json: '""'})
      expect(to_serializable("a")).to.be.equal({rep: "a", json: '"a"'})
      expect(to_serializable("a'b'c")).to.be.equal({rep: "a'b'c", json: '"a\'b\'c"'})
    })

    it("that supports symbols", () => {
      expect(to_serializable(Symbol("foo"))).to.be.equal({rep: {type: "symbol", name: "foo"}, json: '{"type":"symbol","name":"foo"}'})
      expect(() => to_serializable(Symbol())).to.throw(SerializationError)
    })

    it("that supports arrays", () => {
      expect(to_serializable([])).to.be.equal({rep: [], json: "[]"})
      expect(to_serializable([1, 2, 3])).to.be.equal({rep: [1, 2, 3], json: "[1,2,3]"})
    })

    it("that supports plain objects", () => {
      const val0 = {}
      expect(to_serializable(val0)).to.be.equal({
        rep: {type: "map"},
        json: '{"type":"map"}',
      },
      )
      /*
      expect(to_serializable(val0)).to.be.equal({rep: {}, json: "{}"})
      */
      const val1 = {key0: 0, key1: NaN}
      expect(to_serializable(val1)).to.be.equal({
        rep: {type: "map", entries: [["key0", 0], ["key1", {type: "number", value: "nan"}]]},
        json: '{"type":"map","entries":[["key0",0],["key1",{"type":"number","value":"nan"}]]}',
      })
      /*
      expect(to_serializable(val1)).to.be.equal({
        rep: {key0: 0, key1: {type: "number", value: "nan"}},
        json: '{"key0":0,"key1":{"type":"number","value":"nan"}}',
      })
      */
    })

    it("that supports basic objects", () => {
      const val0 = Object.create(null)
      expect(to_serializable(val0)).to.be.equal({
        rep: {type: "map"},
        json: '{"type":"map"}',
      },
      )
      const val1 = Object.create(null)
      val1.key0 = 0
      val1.key1 = NaN
      expect(to_serializable(val1)).to.be.equal({
        rep: {type: "map", entries: [["key0", 0], ["key1", {type: "number", value: "nan"}]]},
        json: '{"type":"map","entries":[["key0",0],["key1",{"type":"number","value":"nan"}]]}',
      })
    })

    it("that supports Map<K, V> instances", () => {
      const val0 = new Map<number, string>()
      expect(to_serializable(val0)).to.be.equal({
        rep: {type: "map"},
        json: '{"type":"map"}',
      },
      )
      const val1 = new Map([[1.1, "a"], [2.2, "b"]])
      expect(to_serializable(val1)).to.be.equal({
        rep: {type: "map", entries: [[1.1, "a"], [2.2, "b"]]},
        json: '{"type":"map","entries":[[1.1,"a"],[2.2,"b"]]}',
      })
    })

    it("that supports Set<V> instances", () => {
      const val0 = new Set<number>()
      expect(to_serializable(val0)).to.be.equal({
        rep: {type: "set"},
        json: '{"type":"set"}',
      },
      )
      const val1 = new Set([1.1, 2.2, 3.3])
      expect(to_serializable(val1)).to.be.equal({
        rep: {type: "set", entries: [1.1, 2.2, 3.3]},
        json: '{"type":"set","entries":[1.1,2.2,3.3]}',
      })
    })

    it("should support HasProps instances", () => {
      const obj0 = SomeModel.create()
      expect(to_serializable(obj0)).to.be.equal({
        rep: {$type: "SomeModel", $id: obj0.id},
        json: `{"$type":"SomeModel","$id":"${obj0.id}"}`,
      })
    })

    it("should support Slice instances", () => {
      const slice0 = new Slice({start: 10, step: 2})
      expect(to_serializable(slice0)).to.be.equal({
        rep: {type: "slice", start: 10, stop: null, step: 2},
        json: '{"type":"slice","start":10,"stop":null,"step":2}',
      })
    })

    it("that supports Date instances", () => {
      const iso = "2023-02-13T13:48:29.712Z"
      expect(to_serializable(new Date(iso))).to.be.equal({rep: {type: "date", iso}, json: `{"type":"date","iso":"${iso}"}`})
    })

    it("should support ArrayBuffer instances", () => {
      const buf0 = new Uint8Array([0, 1, 2, 3, 4, 5, 6]).buffer
      expect(to_serializable(buf0)).to.be.equal({
        rep: {
          type: "bytes",
          data: new Base64Buffer(buf0),
        },
        json: '{"type":"bytes","data":"H4sIAAAAAAAAA2NgZGJmYWUDAPkJWK0HAAAA"}',
      })
    })

    it("should support typed arrays", () => {
      const arr0 = new Int32Array([1, 2, 3])

      expect(to_serializable(arr0)).to.be.equal({
        rep: {
          type: "typed_array",
          array: {
            type: "bytes",
            data: new Base64Buffer(arr0.buffer),
          },
          order: BYTE_ORDER,
          dtype: "int32",
        },
        json: `{"type":"typed_array","array":{"type":"bytes","data":"H4sIAAAAAAAAA2NkYGBgAmJmIAYAkyLgsAwAAAA="},"order":"${BYTE_ORDER}","dtype":"int32"}`,
      })

      const arr1 = new Float64Array([1.1, 2.1, 3.1, 4.1, 5.1, 6.1])

      expect(to_serializable(arr1)).to.be.equal({
        rep: {
          type: "typed_array",
          array: {
            type: "bytes",
            data: new Base64Buffer(arr1.buffer),
          },
          order: BYTE_ORDER,
          dtype: "float64",
        },
        json: `{"type":"typed_array","array":{"type":"bytes","data":"H4sIAAAAAAAAA5s1EwQ+2p89AwIMDhCawyENDASgtAiUlnAAALssYAAwAAAA"},"order":"${BYTE_ORDER}","dtype":"float64"}`,
      })
    })

    it("should support ndarrays", () => {
      const nd0 = ndarray([1, 2, 3], {dtype: "int32", shape: [1, 3]})

      expect(to_serializable(nd0)).to.be.equal({
        rep: {
          type: "ndarray",
          array: {
            type: "bytes",
            data: new Base64Buffer(nd0.buffer),
          },
          order: BYTE_ORDER,
          dtype: "int32",
          shape: [1, 3],
        },
        json: `{"type":"ndarray","array":{"type":"bytes","data":"H4sIAAAAAAAAA2NkYGBgAmJmIAYAkyLgsAwAAAA="},"order":"${BYTE_ORDER}","dtype":"int32","shape":[1,3]}`,
      })

      const nd1 = ndarray([1.1, 2.1, 3.1, 4.1, 5.1, 6.1], {dtype: "float64", shape: [2, 3]})

      expect(to_serializable(nd1)).to.be.equal({
        rep: {
          type: "ndarray",
          array: {
            type: "bytes",
            data: new Base64Buffer(nd1.buffer),
          },
          order: BYTE_ORDER,
          dtype: "float64",
          shape: [2, 3],
        },
        json: `{"type":"ndarray","array":{"type":"bytes","data":"H4sIAAAAAAAAA5s1EwQ+2p89AwIMDhCawyENDASgtAiUlnAAALssYAAwAAAA"},"order":"${BYTE_ORDER}","dtype":"float64","shape":[2,3]}`,
      })
    })

    it("should support circular model references", () => {
      const obj0 = SomeModel.create({value: 10})
      const obj1 = SomeModel.create({value: 20, obj: obj0})
      const obj2 = SomeModel.create({value: 30, obj: obj1})
      obj0.obj = obj2

      const serializer = new Serializer()
      const rep = serializer.encode(obj2)

      expect(rep).to.be.equal({
        $type: "SomeModel",
        $id: obj2.id,
        value: 30,
        obj: {
          $type: "SomeModel",
          $id: obj1.id,
          value: 20,
          obj: {
            $type: "SomeModel",
            $id: obj0.id,
            value: 10,
            obj: {$ref: obj2.id},
          },
        },
      })
    })

    it("should throw on circular object references", () => {
      const val: unknown[] = [1, 2, 3]
      val.push(val)

      const serializer = new Serializer()
      expect(() => serializer.encode(val)).to.throw(SerializationError, /circular reference/)
    })
  })

  describe("implements deserialization protocol", () => {
    it("that supports Date instances", () => {
      const iso = "2023-02-13T13:48:29.712Z"

      const resolver = new ModelResolver(default_resolver)
      const deserializer = new Deserializer(resolver)

      const val = deserializer.decode({type: "date", iso})
      expect(val).to.be.equal(new Date(iso))
    })

    it("that supports maps", () => {
      const rep: MapRep = {
        type: "map",
        entries: [
          ["a", {type: "map"}],
          ["b", {type: "map", entries: []}],
          ["c", {type: "map", entries: [["a", [1, 2, 3]]]}],
          ["d", {type: "map", entries: [[0, "a"], [1, "b"]]}],
          ["e", {type: "map", entries: [[0, "a"], ["x", "b"]]}],
          ["f", {type: "map", entries: [[[1], "a"], [[1, 2], "b"]]}],
        ],
      }

      const resolver = new ModelResolver(default_resolver)
      const deserializer = new Deserializer(resolver)

      const val = deserializer.decode(rep)
      expect(val).to.be.structurally.equal({
        a: {},
        b: {},
        c: {a: [1, 2, 3]},
        d: new Map([[0, "a"], [1, "b"]]),
        e: new Map<number | string, string>([[0, "a"], ["x", "b"]]),
        f: new Map([[[1], "a"], [[1, 2], "b"]]),
      })
    })

    it("decodes __proto__ as an own data property", () => {
      const resolver = new ModelResolver(default_resolver)
      const deserializer = new Deserializer(resolver)
      const rep = JSON.parse('{"__proto__":{"safe":true}}')

      const val = deserializer.decode(rep) as {[key: string]: unknown}

      expect(Object.getPrototypeOf(val)).to.be.equal(Object.prototype)
      expect(Object.hasOwn(val, "__proto__")).to.be.true
      expect(val.__proto__).to.be.equal({safe: true})
    })

    it("that supports ndarrays", () => {
      const nd0 = ndarray([1, 2, 3], {dtype: "int32", shape: [1, 3]})

      const rep: NDArrayRep = {
        type: "ndarray",
        array: {
          type: "bytes",
          data: new Base64Buffer(nd0.buffer),
        },
        order: BYTE_ORDER,
        dtype: "int32",
        shape: [1, 3],
      }

      const resolver = new ModelResolver(default_resolver)
      const deserializer = new Deserializer(resolver)

      const val = deserializer.decode(rep)
      expect(val).to.be.equal(nd0)
    })

    it("should not allow unknown types", () => {
      const resolver = new ModelResolver(default_resolver)
      const deserializer = new Deserializer(resolver)

      const rep = {type: "unknown", attributes: {foo: 1}}
      expect(() => deserializer.decode(rep)).to.throw(DeserializationError)
    })

    it("rejects duplicate model IDs", () => {
      const resolver = new ModelResolver(null, [SomeModel])
      const deserializer = new Deserializer(resolver)

      const rep = [
        {$type: "SomeModel", $id: "duplicate", value: 1},
        {$type: "SomeModel", $id: "duplicate", value: 2},
      ]
      expect(() => deserializer.decode(rep)).to.throw(DeserializationError, "duplicate model ID 'duplicate'")
    })

    it("resolves references declared later in the payload", () => {
      const resolver = new ModelResolver(null, [SomeModel])
      const rep = [
        {$type: "SomeModel", obj: {$ref: "later"}},
        {$type: "SomeModel", $id: "later", value: 2},
      ]
      const deserializer = new Deserializer(resolver)
      const [first, later] = deserializer.decode(rep) as SomeModel[]

      expect(first.obj).to.be.equal(later)
      expect(later.value).to.be.equal(2)
    })

    it("rejects definitions hidden in ignored representation fields", () => {
      const resolver = new ModelResolver(null, [SomeModel])
      const deserializer = new Deserializer(resolver)
      const rep = [
        {
          type: "number",
          value: "nan",
          extra: {$type: "SomeModel", $id: "hidden", value: 2},
        },
      ]

      expect(() => deserializer.decode(rep)).to.throw(DeserializationError, /model definitions were not decoded/)
      expect(deserializer.references.size).to.be.equal(0)
      expect((deserializer.decode({$type: "SomeModel", value: 3}) as SomeModel).value).to.be.equal(3)
    })

    it("restores existing references when a later value fails", () => {
      const resolver = new ModelResolver(null, [SomeModel])
      const model = SomeModel.create({value: 1})
      const references = new Map([[model.id, model]])
      const deserializer = new Deserializer(resolver, references)

      const rep = [
        {$type: "SomeModel", $id: model.id, value: 2},
        {$type: "MissingModel", $id: "missing"},
      ]
      expect(() => deserializer.decode(rep)).to.throw(DeserializationError)
      expect(model.value).to.be.equal(1)
      expect(references).to.be.equal(new Map([[model.id, model]]))
    })

    it("rolls back finalized references when initialization fails", () => {
      class FailingModel extends SomeModel {
        override initialize(): void {
          super.initialize()
          throw new Error("initialization failed")
        }
      }

      const resolver = new ModelResolver(null, [SomeModel, FailingModel])
      const references = new Map<string, HasProps>()
      const finalized = new Set<HasProps>()
      const order: string[] = []
      const deserializer = new Deserializer(resolver, references, (model) => {
        order.push(`finalize:${model.id}`)
        finalized.add(model)
        return () => {
          order.push(`rollback:${model.id}`)
          finalized.delete(model)
        }
      })

      const rep = [
        {$type: "SomeModel", $id: "first"},
        {$type: "SomeModel", $id: "second"},
        {$type: "FailingModel", $id: "third"},
      ]
      expect(() => deserializer.decode(rep)).to.throw(Error, "initialization failed")
      expect(references.size).to.be.equal(0)
      expect(finalized.size).to.be.equal(0)
      expect(order).to.be.equal([
        "finalize:first", "finalize:second", "finalize:third",
        "rollback:third", "rollback:second", "rollback:first",
      ])
    })

    it("decodes mixed primitive and object plain arrays with forward references", () => {
      const resolver = new ModelResolver(null, [SomeModel])
      const deserializer = new Deserializer(resolver)

      const rep = [
        null,
        true,
        42,
        "text",
        {type: "number", value: "nan"},
        {$ref: "later"},
        {$type: "SomeModel", $id: "later", value: 7},
      ]
      const decoded = deserializer.decode(rep) as unknown[]

      expect(decoded[0]).to.be.null
      expect(decoded[1]).to.be.true
      expect(decoded[2]).to.be.equal(42)
      expect(decoded[3]).to.be.equal("text")
      expect(Number.isNaN(decoded[4])).to.be.true
      expect(decoded[5]).to.be.identical(decoded[6])
      expect((decoded[6] as SomeModel).value).to.be.equal(7)
    })

    it("decodes ArrayRep with mixed primitives and objects", () => {
      const resolver = new ModelResolver(null, [SomeModel])
      const deserializer = new Deserializer(resolver)

      const rep = {
        type: "array",
        entries: [null, 1, "a", {type: "number", value: "+inf"}, {$type: "SomeModel", $id: "m1", value: 5}],
      }
      const decoded = deserializer.decode(rep) as unknown[]

      expect(decoded[0]).to.be.null
      expect(decoded[1]).to.be.equal(1)
      expect(decoded[2]).to.be.equal("a")
      expect(decoded[3]).to.be.equal(Infinity)
      expect((decoded[4] as SomeModel).value).to.be.equal(5)
    })
  })
})
