import {expect, expect_instanceof, expect_not_null} from "#framework/assertions"

import {Deserializer} from "@bokehjs/core/serialization/deserializer"
import {Document} from "@bokehjs/document/document"
import {decode_defs} from "@bokehjs/document/defs"
import type {ModelDef} from "@bokehjs/document/defs"
import {Model} from "@bokehjs/model"
import {default_resolver} from "@bokehjs/base"
import {ModelResolver} from "@bokehjs/core/resolvers"
import type * as p from "@bokehjs/core/properties"
import {Float64NDArray} from "@bokehjs/core/util/ndarray"
import {BYTE_ORDER} from "@bokehjs/core/util/platform"
import {unique_id} from "@bokehjs/core/util/string"
import {ColumnDataSource} from "@bokehjs/models"

type int = number

declare namespace _Some0 {
  export type Attrs = p.AttrsOf<Props>

  export type Props = Model.Props & {
    prop0: p.Property<any>
    prop1: p.Property<unknown>
    prop2: p.Property<boolean>
    prop3: p.Property<number>
    prop4: p.Property<int>
    prop5: p.Property<string>
    prop6: p.Property<null>
  }
}

declare interface _Some0 extends _Some0.Attrs {}

declare class _Some0 extends Model {
  declare properties: _Some0.Props
}

declare namespace _Some1 {
  export type Attrs = p.AttrsOf<Props>

  export type Props = Model.Props & {
    prop0: p.Property<string>
    prop1: p.Property<int | null>
    prop2: p.Property<int | string>
    prop3: p.Property<[int, string]>
    prop4: p.Property<int[]>
    prop5: p.Property<[int, string][]>
    prop6: p.Property<{name0: int, name1: string}>
    prop7: p.Property<{[key: string]: int}>
    prop8: p.Property<Map<string[], int>>
    prop9: p.Property<"enum0" | "enum1" | "enum2">
  }
}

declare interface _Some1 extends _Some1.Attrs {}

declare class _Some1 extends Model {
  declare properties: _Some1.Props
}

declare namespace _Some2 {
  export type Attrs = p.AttrsOf<Props>

  export type Props = _Some1.Props & {
    prop10: p.Property<_Some0>
    prop11: p.Property<_Some0[]>
  }
}

declare interface _Some2 extends _Some2.Attrs {}

declare class _Some2 extends _Some1 {
  declare properties: _Some2.Props
}

declare namespace _Some3 {
  export type Attrs = p.AttrsOf<Props>

  export type Props = ColumnDataSource.Props & {
    prop0: p.Property<int>
  }
}

declare interface _Some3 extends _Some3.Attrs {}

declare class _Some3 extends ColumnDataSource {
  declare properties: _Some3.Props
}

declare namespace _Some4 {
  export type Attrs = p.AttrsOf<Props>

  export type Props = _Some3.Props & {
    prop1: p.Property<int[]>
  }
}

declare interface _Some4 extends _Some4.Attrs {}

declare class _Some4 extends _Some3 {
  declare properties: _Some4.Props
}

describe("document/defs module", () => {
  it("resolves definitions before patch events and reuses previously defined classes (#16128)", () => {
    const doc = Document.from_json({roots: []})
    const defs: ModelDef[] = [{
      type: "model", name: "Late", extends: {id: "DataModel"},
      overrides: [{name: "name", default: "from patch"}],
    }]
    const patch = (id: string) => ({defs, events: [{kind: "RootAdded" as const, model: {$type: "Late", $id: id}}]})
    doc.apply_json_patch(patch("first"))
    const cls = doc.resolver.get("Late")
    expect_not_null(cls)
    doc.apply_json_patch(patch("second"))
    const [first, second] = doc.roots()
    expect_instanceof(first, Model)
    expect(first.name).to.be.equal("from patch")
    expect(second).to.be.instanceof(cls)
    expect(doc.resolver.get("Late")).to.be.equal(cls)
  })

  it("decodes buffered defaults before applying patch events (#16128)", () => {
    const doc = Document.from_json({roots: []})
    const values = new Float64Array([1.25, -2.5])
    const defs: ModelDef[] = [{
      type: "model", name: "Buffered", extends: {id: "DataModel"},
      properties: [{
        name: "payload", kind: "Any",
        default: {
          type: "ndarray", array: {type: "bytes", data: {id: "buffer"}},
          dtype: "float64", order: BYTE_ORDER, shape: [values.length],
        },
      }],
    }]
    const buffers = new Map([["buffer", values.buffer]])
    doc.apply_json_patch({defs, events: [{kind: "RootAdded", model: {$type: "Buffered", $id: "root"}}]}, buffers)
    const payload = doc.roots()[0].property("payload").get_value()
    expect(payload).to.be.instanceof(Float64NDArray)
    expect(payload).to.be.equal(values)
  })

  it("extends the existing base when only the subclass is new in a patch (#16128)", () => {
    const base: ModelDef = {type: "model", name: "Base", extends: {id: "DataModel"}}
    const doc = Document.from_json({defs: [base], roots: [{$type: "Base", $id: "base"}]})
    const Base = doc.resolver.get("Base")
    expect_not_null(Base)
    doc.apply_json_patch({
      defs: [base, {type: "model", name: "Child", extends: {id: "Base"}}],
      events: [{kind: "RootAdded", model: {$type: "Child", $id: "child"}}],
    })
    expect(doc.roots()[1]).to.be.instanceof(Base)
  })

  it("uses the replacement document's base class for later patches (#16128)", () => {
    const base: ModelDef = {type: "model", name: "Base", extends: {id: "DataModel"}}
    const doc = Document.from_json({defs: [base], roots: []})
    doc.replace_with_json({defs: [base], roots: [{$type: "Base", $id: "base"}]})
    const [root] = doc.roots()
    doc.apply_json_patch({
      defs: [base, {type: "model", name: "Child", extends: {id: "Base"}}],
      events: [{kind: "RootAdded", model: {$type: "Child", $id: "child"}}],
    })
    expect(doc.roots()[1]).to.be.instanceof(root.constructor)
  })

  it("resolves a subclass in a base class default from a patch (#16128)", () => {
    const doc = Document.from_json({roots: []})
    const defs: ModelDef[] = [{
      type: "model", name: "Base", extends: {id: "DataModel"},
      properties: [{name: "child", kind: "Any", default: {$type: "Child", $id: "child"}}],
    }, {
      type: "model", name: "Child", extends: {id: "Base"},
      overrides: [{name: "child", default: null}],
    }]
    doc.apply_json_patch({defs, events: [{kind: "RootAdded", model: {$type: "Base", $id: "base"}}]})
    const Child = doc.resolver.get("Child")
    expect_not_null(Child)
    expect(doc.roots()[0].property("child").get_value()).to.be.instanceof(Child)
  })

  it("resolves a subclass referenced by a default's property kind (#16128)", () => {
    const doc = Document.from_json({roots: []})
    const defs: ModelDef[] = [{
      type: "model", name: "Base", extends: {id: "DataModel"},
      properties: [{name: "holder", kind: "Any", default: {$type: "Holder", $id: "holder"}}],
    }, {
      type: "model", name: "Child", extends: {id: "Base"},
    }, {
      type: "model", name: "Holder", extends: {id: "DataModel"},
      properties: [{name: "child", kind: ["Nullable", ["Ref", {id: "Child"}]], default: null}],
    }]
    doc.apply_json_patch({defs, events: [{kind: "RootAdded", model: {$type: "Base", $id: "base"}}]})
    const Holder = doc.resolver.get("Holder")
    expect_not_null(Holder)
    expect(doc.roots()[0].property("holder").get_value()).to.be.instanceof(Holder)
  })

  describe("implements a deserializer", () => {
    it("that supports basic definitions", () => {
      const defs: ModelDef[] = [{
        type: "model",
        name: "some.Some0",
        extends: {id: "Model"},
        properties: [
          {name: "prop0", kind: "Any", default: 0},
          {name: "prop1", kind: "Unknown", default: 1},
          {name: "prop2", kind: "Bool", default: true},
          {name: "prop3", kind: "Float", default: 1.23},
          {name: "prop4", kind: "Int", default: 123},
          {name: "prop5", kind: "Str", default: "abc"},
          {name: "prop6", kind: "Null", default: null},
        ],
        overrides: [
          {name: "tags", default: ["some", "default", "tags"]},
        ],
      }, {
        type: "model",
        name: "some.Some1",
        extends: {id: "DataModel"},
        properties: [
          {name: "prop0", kind: ["Regex", "(?P<word>foo)"], default: "foo"},
          {name: "prop1", kind: ["Nullable", "Int"], default: null},
          {name: "prop2", kind: ["Or", "Int", "Str"], default: 1},
          {name: "prop3", kind: ["Tuple", "Int", "Str"], default: [1, "a"]},
          {name: "prop4", kind: ["List", "Int"], default: [0, 1, 2]},
          {name: "prop5", kind: ["List", ["Tuple", "Int", "Str"]], default: [[0, "a"], [1, "b"], [2, "c"]]},
          {name: "prop6", kind: ["Struct", ["name0", "Int"], ["name1", "Str"]], default: {name0: 0, name1: "a"}},
          {name: "prop7", kind: ["Dict", "Int"], default: {a: 0, b: 1, c: 2}},
          {name: "prop8", kind: ["Mapping", ["List", "Str"], "Int"], default: new Map([[["a", "a"], 0], [["b"], 1]])},
          {name: "prop9", kind: ["Enum", "enum0", "enum1", "enum2"], default: "enum2"},
        ],
      }, {
        type: "model",
        name: "some.Some2",
        extends: {id: "some.Some1"},
        properties: [{
          name: "prop10",
          kind: ["Ref", {id: "some.Some0"}],
          default: {$type: "some.Some0", $id: "some001", prop2: false, prop4: 128},
        }, {
          name: "prop11",
          kind: ["List", ["Ref", {id: "some.Some0"}]],
          default: [{id: "some001"}, {$type: "some.Some0", $id: "some002", prop2: false, prop4: 129}],
        }],
        overrides: [
          {name: "prop2", default: "a"},
        ],
      }, {
        type: "model",
        name: "some.Some3",
        extends: {id: "ColumnDataSource"},
        properties: [
          {name: "prop0", kind: "Float", default: 1},
        ],
        overrides: [
          {name: "data", default: {default_column: [0, 1, 2]}},
        ],
      }, {
        type: "model",
        name: "some.Some4",
        extends: {id: "some.Some3"},
        properties: [
          {name: "prop1", kind: ["List", "Float"], default: [0, 1, 2]},
        ],
        overrides: [
          {name: "data", default: {default_column: [3, 4, 5]}},
          {name: "prop0", default: 2},
        ],
      }]

      const resolver = new ModelResolver(default_resolver)
      const deserializer = new Deserializer(resolver)

      const models = decode_defs(defs, deserializer)

      expect(models).to.be.instanceof(Array)
      expect(models.length).to.be.equal(5)

      const Some0 = resolver.get<typeof _Some0>("some.Some0")
      const Some1 = resolver.get<typeof _Some1>("some.Some1")
      const Some2 = resolver.get<typeof _Some2>("some.Some2")
      const Some3 = resolver.get<typeof _Some3>("some.Some3")
      const Some4 = resolver.get<typeof _Some4>("some.Some4")

      expect_not_null(Some0)
      expect_not_null(Some1)
      expect_not_null(Some2)
      expect_not_null(Some3)
      expect_not_null(Some4)

      expect(Some0.prototype).to.be.instanceof(Model)
      expect(Some1.prototype).to.be.instanceof(Model)
      expect(Some2.prototype).to.be.instanceof(Model)
      expect(Some2.prototype).to.be.instanceof(Some1)
      expect(Some3.prototype).to.be.instanceof(ColumnDataSource)
      expect(Some4.prototype).to.be.instanceof(ColumnDataSource)
      expect(Some4.prototype).to.be.instanceof(Some3)

      expect(Some0.__qualified__).to.be.equal("some.Some0")
      expect(Some1.__qualified__).to.be.equal("some.Some1")
      expect(Some2.__qualified__).to.be.equal("some.Some2")
      expect(Some3.__qualified__).to.be.equal("some.Some3")
      expect(Some4.__qualified__).to.be.equal("some.Some4")

      const some0 = Some0.create()
      const some1 = Some1.create()
      const some2 = Some2.create()
      const some3 = Some3.create()
      const some4 = Some4.create()

      expect(some0).to.be.instanceof(Model)
      expect(some1).to.be.instanceof(Model)
      expect(some2).to.be.instanceof(Model)
      expect(some2).to.be.instanceof(Some1)
      expect(some3).to.be.instanceof(ColumnDataSource)
      expect(some4).to.be.instanceof(ColumnDataSource)
      expect(some4).to.be.instanceof(Some3)

      const model_props = [
        "user_data",
        "tags",
        "name",
        "_js_property_callbacks",
        "_js_property_callback_policies",
        "_js_event_callbacks",
        "_subscribed_changes",
        "_subscribed_events",
        "syncable",
      ]

      const cds_props = [
        "selected",
        "selection_policy",
        "default_values",
        "data",
      ]

      expect([...some0].filter((prop) => !prop.internal).map((prop) => prop.attr)).to.be.equal([
        ...model_props,
        "prop0", "prop1", "prop2", "prop3", "prop4", "prop5", "prop6",
      ])
      expect([...some1].filter((prop) => !prop.internal).map((prop) => prop.attr)).to.be.equal([
        ...model_props,
        "prop0", "prop1", "prop2", "prop3", "prop4", "prop5", "prop6", "prop7", "prop8", "prop9",
      ])
      expect([...some2].filter((prop) => !prop.internal).map((prop) => prop.attr)).to.be.equal([
        ...model_props,
        "prop0", "prop1", "prop2", "prop3", "prop4", "prop5", "prop6", "prop7", "prop8", "prop9", "prop10", "prop11"])
      expect([...some3].filter((prop) => !prop.internal).map((prop) => prop.attr)).to.be.equal([
        ...model_props,
        ...cds_props,
        "prop0",
      ])
      expect([...some4].filter((prop) => !prop.internal).map((prop) => prop.attr)).to.be.equal([
        ...model_props,
        ...cds_props,
        "prop0", "prop1",
      ])

      expect(some0.prop0).to.be.equal(0)
      expect(some0.prop1).to.be.equal(1)
      expect(some0.prop2).to.be.equal(true)
      expect(some0.prop3).to.be.equal(1.23)
      expect(some0.prop4).to.be.equal(123)
      expect(some0.prop5).to.be.equal("abc")
      expect(some0.prop6).to.be.equal(null)
      expect(some0.tags).to.be.equal(["some", "default", "tags"])

      expect(some1.prop0).to.be.equal("foo")
      expect(`${some1.properties.prop0.kind}`).to.be.equal("Regex((?P<word>foo))")
      expect(Some1.create({prop0: "doesn't match"}).prop0).to.be.equal("doesn't match")
      expect(() => Some1.create({prop0: 10 as any})).to.throw()
      expect(some1.prop1).to.be.equal(null)
      expect(some1.prop2).to.be.equal(1)
      expect(some1.prop3).to.be.equal([1, "a"])
      expect(some1.prop4).to.be.equal([0, 1, 2])
      expect(some1.prop5).to.be.equal([[0, "a"], [1, "b"], [2, "c"]])
      expect(some1.prop6).to.be.equal({name0: 0, name1: "a"})
      expect(some1.prop7).to.be.equal({a: 0, b: 1, c: 2})
      expect(some1.prop8).to.be.structurally.equal(new Map([[["a", "a"], 0], [["b"], 1]]))
      expect(some1.prop9).to.be.equal("enum2")
      expect(some1.tags).to.be.equal([])

      expect(some2.prop0).to.be.equal("foo")
      expect(some2.prop1).to.be.equal(null)
      expect(some2.prop2).to.be.equal("a")
      expect(some2.prop3).to.be.equal([1, "a"])
      expect(some2.prop4).to.be.equal([0, 1, 2])
      expect(some2.prop5).to.be.equal([[0, "a"], [1, "b"], [2, "c"]])
      expect(some2.prop6).to.be.equal({name0: 0, name1: "a"})
      expect(some2.prop7).to.be.equal({a: 0, b: 1, c: 2})
      expect(some2.prop8).to.be.structurally.equal(new Map([[["a", "a"], 0], [["b"], 1]]))
      expect(some2.prop9).to.be.equal("enum2")

      const some001 = Some0.create({prop2: false, prop4: 128})
      const some002 = Some0.create({prop2: false, prop4: 129})
      expect(some2.prop10).to.be.structurally.equal(some001)
      expect(some2.prop11).to.be.structurally.equal([some001, some002])

      expect(some3.data).to.be.equal({default_column: [0, 1, 2]})
      expect(some3.prop0).to.be.equal(1)

      expect(some4.data).to.be.equal({default_column: [3, 4, 5]})
      expect(some4.prop0).to.be.equal(2)
      expect(some4.prop1).to.be.equal([0, 1, 2])
    })

    it("that resolves forward defaults and self-referential kinds", () => {
      const defs: ModelDef[] = [{
        type: "model",
        name: "some.First",
        extends: {id: "DataModel"},
        properties: [{
          name: "payload",
          kind: "Any",
          default: {$type: "some.Later", $id: "later001"},
        }],
      }, {
        type: "model",
        name: "some.Later",
        extends: {id: "DataModel"},
        properties: [{
          name: "child",
          kind: ["Nullable", ["Ref", {id: "some.Later"}]],
          default: null,
        }],
      }]

      const resolver = new ModelResolver(default_resolver)
      const deserializer = new Deserializer(resolver)
      decode_defs(defs, deserializer)

      const First = resolver.get("some.First")! as any
      const Later = resolver.get("some.Later")! as any
      const first = First.create()
      const later = Later.create()

      expect(first.payload).to.be.instanceof(Later)
      expect(later.child).to.be.equal(null)
      expect(Later.create({child: later} as any)).to.be.instanceof(Later)
    })

    it("that resolves a property kind referencing the base Model", () => {
      const defs: ModelDef[] = [{
        type: "model",
        name: "some.Holder",
        extends: {id: "DataModel"},
        properties: [{
          name: "child",
          kind: ["Nullable", ["Ref", {id: "Model"}]],
          default: null,
        }],
      }]

      const deserializer = new Deserializer(new ModelResolver(default_resolver))
      const [Holder] = decode_defs(defs, deserializer)
      const child = ColumnDataSource.create()

      expect(Holder.create().property("child").get_value()).to.be.equal(null)
      expect(Holder.create({child}).property("child").get_value()).to.be.equal(child)
      expect(() => Holder.create({child: {}})).to.throw()
    })

    it("that resolves buffered defaults", () => {
      const buffer_id = unique_id()
      const values = new Float64Array([1.25, -2.5, 3.75])
      const defs: ModelDef[] = [{
        type: "model",
        name: "some.Buffered",
        extends: {id: "DataModel"},
        properties: [{
          name: "payload",
          kind: "Any",
          default: {
            type: "ndarray",
            array: {type: "bytes", data: {id: buffer_id}},
            order: BYTE_ORDER,
            dtype: "float64",
            shape: [values.length],
          },
        }],
      }]

      const resolver = new ModelResolver(default_resolver)
      const deserializer = new Deserializer(resolver)
      decode_defs(defs, deserializer, new Map([[buffer_id, values.buffer]]))

      const Buffered = resolver.get("some.Buffered")! as any
      const buffered = Buffered.create()
      expect(buffered.payload).to.be.instanceof(Float64NDArray)
      expect(buffered.payload).to.be.equal(values)
    })
  })
})
