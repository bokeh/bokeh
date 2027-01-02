import {expect, expect_instanceof, expect_not_null} from "#framework/assertions"

import {HasProps} from "@bokehjs/core/has_props"
import {Kind} from "@bokehjs/core/kinds"
import type {HasPropsFactory} from "@bokehjs/core/has_props"
import * as mixins from "@bokehjs/core/property_mixins"
import {Serializer} from "@bokehjs/core/serialization/serializer"
import {Deserializer} from "@bokehjs/core/serialization/deserializer"
import {ModelResolver} from "@bokehjs/core/resolvers"
import {default_resolver} from "@bokehjs/base"
import * as p from "@bokehjs/core/properties"
import {keys} from "@bokehjs/core/util/object"
import {has_refs} from "@bokehjs/core/util/refs"
import {LegendItem} from "@bokehjs/models"
import {isNumber} from "@bokehjs/core/util/types"

const {round} = Math

class EmptyModel extends HasProps {}

namespace TestModel {
  export type Attrs = p.AttrsOf<Props>
  export type Props = HasProps.Props & {
    p0: p.Property<number>
    p1: p.Property<string>
    p2: p.Property<TestModel | null>
    p3: p.Property<TestModel[]>
    p4: p.Property<Set<TestModel>>
    p5: p.Property<Map<TestModel, TestModel>>
    p6: p.Property<{foo: TestModel | null}>
  }
}
interface TestModel extends TestModel.Attrs {}
class TestModel extends HasProps {
  declare properties: TestModel.Props
  constructor(attrs?: Partial<TestModel.Attrs>) {
    super(attrs)
  }
  static {
    this.define<TestModel.Props>(({Float, Str, Nullable, Ref, List, Set, Mapping, Struct}) => ({
      p0: [ Float, 0 ],
      p1: [ Str, "abc" ],
      p2: [ Nullable(Ref(TestModel)), null ],
      p3: [ List(Ref(TestModel)), [] ],
      p4: [ Set(Ref(TestModel)), new globalThis.Set() ],
      p5: [ Mapping(Ref(TestModel), Ref(TestModel)), new Map() ],
      p6: [ Struct({foo: Nullable(Ref(TestModel))}), {foo: null} ],
    }))
  }
}

namespace SubclassWithProps {
  export type Attrs = p.AttrsOf<Props>
  export type Props = HasProps.Props & {
    foo: p.Property<number>
    bar: p.Property<boolean>
  }
}
interface SubclassWithProps extends SubclassWithProps.Attrs {}
class SubclassWithProps extends HasProps {
  declare properties: SubclassWithProps.Props
  constructor(attrs?: Partial<SubclassWithProps.Attrs>) {
    super(attrs)
  }
  static {
    this.define<SubclassWithProps.Props>(({Bool, Float}) => ({
      foo: [ Float, 0 ],
      bar: [ Bool, true ],
    }))
  }
}

namespace SubSubclassWithProps {
  export type Attrs = p.AttrsOf<Props>
  export type Props = SubclassWithProps.Props & {
    baz: p.Property<string>
  }
}
interface SubSubclassWithProps extends SubSubclassWithProps.Attrs {}
class SubSubclassWithProps extends SubclassWithProps {
  declare properties: SubSubclassWithProps.Props
  constructor(attrs?: Partial<SubSubclassWithProps.Attrs>) {
    super(attrs)
  }
  static {
    this.define<SubSubclassWithProps.Props>(({Str}) => ({
      baz: [ Str, "" ],
    }))
  }
}

// TODO {{{
class SubclassWithMixins extends HasProps {}
SubclassWithMixins.mixins([mixins.Line])

class SubSubclassWithMixins extends SubclassWithMixins {}
SubSubclassWithMixins.mixins([["foo_", mixins.Fill]])

class SubclassWithMultipleMixins extends HasProps {}
SubclassWithMultipleMixins.mixins([mixins.Line, ["bar_", mixins.Text]])
// }}}

let counter = 0
function next(): number {
  return counter++
}

namespace Some0 {
  export type Attrs = p.AttrsOf<Props>
  export type Props = HasProps.Props & {
    prop0: p.Property<number>
    prop1: p.Property<number>
    prop2: p.Property<number>
  }
}
interface Some0 extends Some0.Attrs {}
class Some0 extends HasProps {
  declare properties: Some0.Props
  constructor(attrs?: Partial<Some0.Attrs>) {
    super(attrs)
  }
  static {
    this.define<Some0.Props>(({Float}) => ({
      prop0: [ Float, () => next() ],
      prop1: [ Float, () => next() ],
      prop2: [ Float, () => next() ],
    }))
  }
}

namespace LifecycleModel {
  export type Attrs = p.AttrsOf<Props>
  export type Props = HasProps.Props & {
    value: p.Property<number>
  }
}
interface LifecycleModel extends LifecycleModel.Attrs {}
class LifecycleModel extends HasProps {
  declare properties: LifecycleModel.Props

  readonly calls: string[] = []
  readonly seed = 42

  constructor(attrs?: Partial<LifecycleModel.Attrs>) {
    super(attrs)
    this.calls.push("constructor")
  }

  static {
    this.define<LifecycleModel.Props, LifecycleModel>(({Float}) => ({
      value: [Float, (self) => {
        self.calls.push("properties")
        return self.seed
      }],
    }))
  }

  override initialize(): void {
    super.initialize()
    this.calls.push("initialize")
  }

  override connect_signals(): void {
    super.connect_signals()
    this.calls.push("connect_signals")
  }
}

class ExtensionModel extends LifecycleModel {}

let failed_model: HasProps | null = null
const get_failed_model = (): HasProps | null => failed_model

namespace PropertyFailureModel {
  export type Attrs = p.AttrsOf<Props>
  export type Props = HasProps.Props & {
    value: p.Property<number>
  }
}
interface PropertyFailureModel extends PropertyFailureModel.Attrs {}
class PropertyFailureModel extends HasProps {
  declare properties: PropertyFailureModel.Props

  static {
    this.define<PropertyFailureModel.Props, PropertyFailureModel>(({Float}) => ({
      value: [Float, (self) => {
        failed_model = self
        throw new Error("property initialization failed")
      }],
    }))
  }
}

class InitializeFailureModel extends HasProps {
  override initialize(): void {
    super.initialize()
    failed_model = this
    throw new Error("model initialization failed")
  }
}

class SignalFailureModel extends HasProps {
  override connect_signals(): void {
    super.connect_signals()
    failed_model = this
    throw new Error("signal initialization failed")
  }
}

class CleanupFailureModel extends InitializeFailureModel {
  override destroy(): void {
    super.destroy()
    throw new Error("cleanup failed")
  }
}

describe("core/has_props module", () => {
  it("should coerce once before comparison, including silent and forced updates", () => {
    let coercions = 0
    class Rounded extends Kind<number> {
      override coerce(value: number): number {
        coercions++
        return round(value)
      }
      valid(value: unknown): value is number {
        return isNumber(value) && Number.isInteger(value)
      }
      may_have_refs(): boolean {
        return false
      }
    }
    class RoundedModel extends HasProps {
      declare properties: HasProps.Props & {rounded: p.Property<number>}
      static {
        this.define<{rounded: p.Property<number>}>({rounded: [new Rounded(), 0]})
      }
    }
    const model = RoundedModel.create()
    let changes = 0
    model.properties.rounded.change.connect(() => changes++)
    for (const [value, options, expected_changes] of [
      [0.1, {}, 0],
      [1.1, {}, 1],
      [1.2, {}, 1],
      [2.1, {silent: true}, 1],
      [2.2, {check_eq: false}, 2],
    ] as const) {
      const previous = coercions
      model.setv({rounded: value}, options)
      expect(coercions).to.be.equal(previous + 1)
      expect(model.properties.rounded.get_value()).to.be.equal(round(value))
      expect(changes).to.be.equal(expected_changes)
    }
  })

  describe("creation", () => {

    it("empty model should have no properties", () => {
      const obj = EmptyModel.create()
      expect(keys(obj.properties)).to.be.equal([])
      expect(keys(obj.attributes)).to.be.equal([])
    })

    it("should combine props from subclasses", () => {
      const obj = SubclassWithProps.create()
      expect(keys(obj.properties)).to.be.equal(["foo", "bar"])
    })

    it("should combine props from sub-subclasses", () => {
      const obj = SubSubclassWithProps.create()
      expect(keys(obj.properties)).to.be.equal(["foo", "bar", "baz"])
    })

    it("should combine mixins from subclasses", () => {
      const obj = SubclassWithMixins.create()
      const props = keys(mixins.Line)
      expect(keys(obj.properties)).to.be.equal(props)
    })

    it("should combine mixins from sub-subclasses", () => {
      const obj = SubSubclassWithMixins.create()
      const props = [...keys(mixins.Line), ...keys(mixins.Fill).map((key) => `foo_${key}`)]
      expect(keys(obj.properties)).to.be.equal(props)
    })

    it("should combine multiple mixins from subclasses", () => {
      const obj = SubclassWithMultipleMixins.create()
      const props = [...keys(mixins.Line), ...keys(mixins.Text).map((key) => `bar_${key}`)]
      expect(keys(obj.properties)).to.be.equal(props)
    })

    it("should fail when unknown properties are used", () => {
      expect(() => SubclassWithProps.create({whatever: true} as any)).to.throw(Error, "unknown property SubclassWithProps.whatever")
    })

    it("should not allow adding attributes", () => {
      const obj = SubclassWithProps.create()
      expect(Object.isExtensible(obj)).to.be.false
      expect(() => (obj as any).fooo = 1).to.throw(TypeError, /not extensible/)
      expect("fooo" in obj).to.be.false
      obj.foo = 10
      expect(obj.foo).to.be.equal(10)
    })

    it("should not allow adding attributes to deserialized models", () => {
      const resolver = new ModelResolver(default_resolver, [LifecycleModel])
      const deserializer = new Deserializer(resolver)
      const decoded = deserializer.decode(new Serializer().encode(LifecycleModel.create()))
      expect_instanceof(decoded, LifecycleModel)
      expect(Object.isExtensible(decoded)).to.be.false
      expect(() => (decoded as any).fooo = 1).to.throw(TypeError, /not extensible/)
    })

    it("should require the factory entry point", () => {
      expect(() => new (EmptyModel as any)()).to.throw(Error, "use EmptyModel.create({...}) instead of new EmptyModel(...)")
    })

    it("should finish construction before initializing properties and signals", () => {
      const obj = LifecycleModel.create()

      expect(obj.value).to.be.equal(42)
      expect(obj.calls).to.be.equal(["constructor", "properties", "initialize", "connect_signals"])
      expect(obj.is_ready).to.be.true
    })

    it("should inherit create() without subclass boilerplate", () => {
      const obj = ExtensionModel.create({value: 10})

      expect(obj).to.be.instanceof(ExtensionModel)
      expect(obj.value).to.be.equal(10)
      expect(obj.calls).to.be.equal(["constructor", "initialize", "connect_signals"])
      expect(obj.is_ready).to.be.true
    })

    const failure_cases: [HasPropsFactory, string][] = [
      [PropertyFailureModel, "property initialization failed"],
      [InitializeFailureModel, "model initialization failed"],
      [SignalFailureModel, "signal initialization failed"],
    ]
    for (const [cls, message] of failure_cases) {
      it(`should destroy a model when ${message}`, () => {
        failed_model = null
        expect(() => cls.create()).to.throw(Error, message)
        const model = get_failed_model()
        expect_not_null(model)
        expect(model.is_destroyed).to.be.true
      })
    }

    it("should preserve a construction error when cleanup also fails", () => {
      failed_model = null
      expect(() => CleanupFailureModel.create()).to.throw(Error, "model initialization failed")
      const model = get_failed_model()
      expect_not_null(model)
      expect(model.is_destroyed).to.be.true
    })

    it("should allow destroy() to be called more than once", () => {
      const obj = EmptyModel.create()
      let destroyed = 0
      obj.destroyed.connect(() => destroyed += 1)

      obj.destroy()
      obj.destroy()

      expect(obj.is_destroyed).to.be.true
      expect(destroyed).to.be.equal(1)
    })

    it("should use the same lifecycle during deserialization", () => {
      const resolver = new ModelResolver(default_resolver, [LifecycleModel])
      const serializer = new Serializer()
      const deserializer = new Deserializer(resolver)
      const decoded = deserializer.decode(serializer.encode(LifecycleModel.create()))

      expect_instanceof(decoded, LifecycleModel)
      expect(decoded.value).to.be.equal(42)
      expect(decoded.calls).to.be.equal(["constructor", "properties", "initialize", "connect_signals"])
      expect(decoded.is_ready).to.be.true
    })

    it("should initialize properties in definition order", () => {
      counter = 0
      const obj0 = Some0.create()
      expect(obj0.prop0).to.be.equal(0)
      expect(obj0.prop1).to.be.equal(1)
      expect(obj0.prop2).to.be.equal(2)

      counter = 0
      const obj1 = Some0.create({prop0: 10})
      expect(obj1.prop0).to.be.equal(10)
      expect(obj1.prop1).to.be.equal(0)
      expect(obj1.prop2).to.be.equal(1)

      counter = 0
      const obj2 = Some0.create({prop1: 20})
      expect(obj2.prop0).to.be.equal(0)
      expect(obj2.prop1).to.be.equal(20)
      expect(obj2.prop2).to.be.equal(1)

      const resolver0 = new ModelResolver(default_resolver, [Some0])
      const serializer0 = new Serializer()
      const deserializer0 = new Deserializer(resolver0)

      counter = 0
      const obj0_ = deserializer0.decode(serializer0.encode(obj0))
      expect_instanceof(obj0_, Some0)
      expect(obj0_.prop0).to.be.equal(0)
      expect(obj0_.prop1).to.be.equal(1)
      expect(obj0_.prop2).to.be.equal(2)

      const resolver1 = new ModelResolver(default_resolver, [Some0])
      const serializer1 = new Serializer()
      const deserializer1 = new Deserializer(resolver1)

      counter = 0
      const obj1_ = deserializer1.decode(serializer1.encode(obj1))
      expect_instanceof(obj1_, Some0)
      expect(obj1_.prop0).to.be.equal(10)
      expect(obj1_.prop1).to.be.equal(0)
      expect(obj1_.prop2).to.be.equal(1)

      const resolver2 = new ModelResolver(default_resolver, [Some0])
      const serializer2 = new Serializer()
      const deserializer2 = new Deserializer(resolver2)

      counter = 0
      const obj2_ = deserializer2.decode(serializer2.encode(obj2))
      expect_instanceof(obj2_, Some0)
      expect(obj2_.prop0).to.be.equal(0)
      expect(obj2_.prop1).to.be.equal(20)
      expect(obj2_.prop2).to.be.equal(1)
    })
  })

  it("implements HasProps[toStringTag] method", () => {
    const obj0 = SubclassWithProps.create()
    const obj1 = SubSubclassWithProps.create()

    expect(Object.prototype.toString.call(obj0)).to.be.equal("[object SubclassWithProps]")
    expect(Object.prototype.toString.call(obj1)).to.be.equal("[object SubSubclassWithProps]")
  })

  it("support HasProps.references() method (issue #12783)", () => {
    const obj0 = TestModel.create()
    const obj1 = TestModel.create()
    const obj2 = TestModel.create()
    const obj3 = TestModel.create()
    const obj4 = TestModel.create()
    const obj5 = TestModel.create()
    const obj6 = TestModel.create()
    const obj7 = TestModel.create()
    const obj8 = TestModel.create()
    const obj9 = TestModel.create()

    obj3.p2 = obj8
    obj5.p5 = new Map([[obj9, obj9]])

    const obj = TestModel.create({
      p2: obj0,
      p3: [obj1, obj2],
      p4: new Set([obj3, obj4]),
      p5: new Map([[obj5, obj6]]),
      p6: {foo: obj7},
    })

    const refs = new Set([obj, obj0, obj1, obj2, obj3, obj4, obj5, obj6, obj7, obj8, obj9])
    expect(obj.references()).to.be.equal(refs)
  })

  it("finds references in the current contents of mutable nested arrays", () => {
    const data: unknown[][] = [[0, 1], [2, 3]]
    expect(HasProps.references(data, {recursive: false})).to.be.empty

    const child = TestModel.create()
    const model = TestModel.create({p2: child})
    data[1][1] = {model}
    expect(HasProps.references(data, {recursive: false})).to.be.equal(new Set([model]))
    expect(HasProps.references(data, {recursive: true})).to.be.equal(new Set([model, child]))

    data[1][1] = 3
    expect(HasProps.references(data, {recursive: true})).to.be.empty
  })

  it("reads each element once and visits models appended during traversal", () => {
    const model = TestModel.create()
    const items: unknown[] = [0]
    let reads = 0
    Object.defineProperty(items, "0", {
      get() {
        reads++
        items.push(model)
        return 0
      },
    })

    expect(HasProps.references(items, {recursive: false})).to.be.equal(new Set([model]))
    expect(reads).to.be.equal(1)
  })

  it("respects reference flags and custom iterators on arrays", () => {
    const hidden = TestModel.create()
    const visible = TestModel.create()
    const ignored = Object.assign([hidden], {[has_refs]: false})
    const custom = [hidden]
    custom[Symbol.iterator] = () => [visible].values()

    expect(HasProps.references([ignored, custom], {recursive: false})).to.be.equal(new Set([visible]))
  })

  describe("on_transitive_change()", () => {
    it("subscribes immediately and detaches replaced references", () => {
      const first = TestModel.create()
      const second = TestModel.create({p0: 2})
      const owner = TestModel.create({p2: first})
      let calls = 0
      owner.on_transitive_change(owner.properties.p2, () => calls++)
      expect(calls).to.be.equal(0)
      first.p0 = 1
      expect(calls).to.be.equal(1)
      owner.p2 = second
      expect(calls).to.be.equal(2)
      first.p0 = 2
      expect(calls).to.be.equal(2)
      second.p0 = 1
      expect(calls).to.be.equal(3)
    })

    it("handles null transitions and rebinding to an earlier reference", () => {
      const owner = TestModel.create()
      const source = TestModel.create()
      let calls = 0
      owner.on_transitive_change(owner.properties.p2, () => calls++)
      source.change.emit()
      expect(calls).to.be.equal(0)
      owner.p2 = source
      source.change.emit()
      expect(calls).to.be.equal(2)
      owner.p2 = null
      source.change.emit()
      expect(calls).to.be.equal(3)
      owner.p2 = source
      source.change.emit()
      expect(calls).to.be.equal(5)
    })

    it("separates replacement from selected signals and binds before notifying", () => {
      const owner = TestModel.create()
      const source = TestModel.create()
      const calls: string[] = []
      owner.on_transitive_change(owner.properties.p2, () => calls.push("signal"), {
        signals: (model) => {
          expect_instanceof(model, TestModel)
          return [model.streaming, model.patching]
        },
        on_replace: () => {
          calls.push("replacement")
          owner.p2?.streaming.emit()
        },
      })
      owner.p2 = source
      expect(calls).to.be.equal(["replacement", "signal"])
      source.change.emit()
      source.patching.emit([0])
      expect(calls).to.be.equal(["replacement", "signal", "signal"])
    })

    it("keeps bindings independent when they share a callback", () => {
      const first = TestModel.create()
      const second = TestModel.create({p0: 2})
      const owner = TestModel.create({p2: first})
      let calls = 0
      const callback = () => calls++
      owner.on_transitive_change(owner.properties.p2, callback, {on_replace: () => {}})
      owner.on_transitive_change(owner.properties.p2, callback, {
        signals: (model) => {
          expect_instanceof(model, TestModel)
          return [model.change, model.streaming]
        },
        on_replace: () => {},
      })
      first.change.emit()
      expect(calls).to.be.equal(2)
      owner.p2 = second
      first.change.emit()
      first.streaming.emit()
      expect(calls).to.be.equal(2)
      second.change.emit()
      second.streaming.emit()
      expect(calls).to.be.equal(5)
    })

    it("follows only selected references if recursive is a function", () => {
      const nested0 = TestModel.create({p0: 10})
      const nested1 = TestModel.create({p0: 20})
      const followed = TestModel.create({p0: 1, p2: nested0})
      const skipped = TestModel.create({p0: 2, p2: nested1})
      const owner = TestModel.create({p2: TestModel.create({p0: 3, p2: followed})})
      const other = TestModel.create({p2: skipped})
      let calls = 0
      for (const model of [owner, other]) {
        model.on_transitive_change(model.properties.p2, () => calls++, {recursive: (obj) => obj != skipped})
      }
      followed.p0 = 4
      nested0.p0 = 11
      expect(calls).to.be.equal(2)
      skipped.p0 = 5
      expect(calls).to.be.equal(3)
      nested1.p0 = 21
      expect(calls).to.be.equal(3)
    })

    it("handles another replacement from the replacement callback", () => {
      const first = TestModel.create()
      const second = TestModel.create({p0: 2})
      const owner = TestModel.create()
      let calls = 0
      owner.on_transitive_change(owner.properties.p2, () => calls++, {
        on_replace: () => {
          if (owner.p2 == first) {
            owner.p2 = second
          }
        },
      })
      owner.p2 = first
      first.change.emit()
      expect(calls).to.be.equal(0)
      second.change.emit()
      expect(calls).to.be.equal(1)
    })

    for (const [name, cleanup] of Object.entries({
      disconnect_signals: (owner: TestModel) => owner.disconnect_signals(),
      destroy: (owner: TestModel) => owner.destroy(),
    })) {
      it(`cleans up bindings and replacement callbacks on ${name}`, () => {
        const first = TestModel.create()
        const second = TestModel.create({p0: 2})
        const owner = TestModel.create({p2: first})
        let calls = 0
        owner.on_transitive_change(owner.properties.p2, () => calls++)
        cleanup(owner)
        owner.p2 = second
        first.change.emit()
        second.change.emit()
        expect(calls).to.be.equal(0)
      })
    }
  })

  describe("on_change() and remove_on_change() property-name overloads", () => {
    it("should support a single property name", () => {
      const obj = SubclassWithProps.create()
      let changes = 0
      let value = obj.foo

      obj.on_change("foo", () => {
        changes += 1
        value = obj.foo
      })

      obj.bar = false
      expect(changes).to.be.equal(0)

      obj.foo = 1
      expect(changes).to.be.equal(1)
      expect(value).to.be.equal(1)

      obj.foo = 1
      expect(changes).to.be.equal(1)
    })

    it("should support multiple property names", () => {
      const obj = SubclassWithProps.create()
      let changes = 0

      obj.on_change(["foo", "bar"] as const, () => changes += 1)
      obj.setv({foo: 1, bar: false})

      expect(changes).to.be.equal(2)
    })

    it("should preserve Property object forms", () => {
      const obj = SubclassWithProps.create()
      let foo_changes = 0
      let any_changes = 0

      obj.on_change(obj.properties.foo, () => foo_changes += 1)
      obj.on_change([obj.properties.foo, obj.properties.bar] as const, () => any_changes += 1)
      obj.setv({foo: 1, bar: false})

      expect(foo_changes).to.be.equal(1)
      expect(any_changes).to.be.equal(2)
    })

    it("should preserve duplicate connection semantics", () => {
      const obj = SubclassWithProps.create()
      let changes = 0
      const callback = () => changes += 1

      obj.on_change("foo", callback)
      obj.on_change(["foo", "foo"], callback)
      obj.foo = 1

      expect(changes).to.be.equal(1)
    })

    it("should remove callbacks by property name or Property object", () => {
      const obj = SubclassWithProps.create()
      let changes = 0
      const callback = () => changes += 1

      obj.on_change(["foo", "bar"], callback)
      obj.remove_on_change("foo", callback)
      obj.setv({foo: 1, bar: false})
      expect(changes).to.be.equal(1)

      obj.remove_on_change(obj.properties.bar, callback)
      obj.setv({foo: 2, bar: true})
      expect(changes).to.be.equal(1)

      expect(() => obj.remove_on_change(["foo", "bar"], callback)).to.not.throw()
    })

    it("should reject an unknown property name", () => {
      const obj = SubclassWithProps.create()
      const callback = () => {}

      expect(() => {
        // @ts-expect-error "whatever" is not a property of SubclassWithProps
        obj.on_change("whatever", callback)
      }).to.throw(Error, "unknown property SubclassWithProps.whatever")

      expect(() => {
        // @ts-expect-error inherited Object names are not properties of SubclassWithProps
        obj.on_change("toString", callback)
      }).to.throw(Error, "unknown property SubclassWithProps.toString")

      expect(() => {
        // @ts-expect-error "whatever" is not a property of SubclassWithProps
        obj.remove_on_change("whatever", callback)
      }).to.throw(Error, "unknown property SubclassWithProps.whatever")
    })

    it("should validate all property names before connecting", () => {
      const obj = SubclassWithProps.create()
      let changes = 0
      const callback = () => changes += 1

      expect(() => {
        // @ts-expect-error "whatever" is not a property of SubclassWithProps
        obj.on_change(["foo", "whatever"], callback)
      }).to.throw(Error, "unknown property SubclassWithProps.whatever")

      obj.foo = 1
      expect(changes).to.be.equal(0)
    })
  })

  for (const kind of ["property", "model"] as const) {
    it(`should recover change notifications after a ${kind} listener throws`, () => {
      const obj = SubclassWithProps.create()
      const signal = kind == "property" ? obj.properties.foo.change : obj.change
      const fail = () => { throw new Error("listener failed") }
      signal.connect(fail)
      expect(() => { obj.foo = 1 }).to.throw(Error, "listener failed")
      signal.disconnect(fail)
      expect(obj.foo).to.be.equal(1)

      let changes = 0
      obj.change.connect(() => changes++)
      obj.foo = 2
      obj.foo = 3
      expect(changes).to.be.equal(2)
    })
  }

  it("restores the property change origin after a nested explicit listener throws", () => {
    class Source extends SubclassWithProps {
      get explicit(): boolean {
        return this._explicit_change
      }
    }
    const source = Source.create()
    const origins: boolean[] = []
    source.change.connect(() => {
      origins.push(source.explicit)
      if (source.explicit) {
        throw new Error("nested change")
      }
      expect(() => source.change.emit()).to.throw(Error, "nested change")
      origins.push(source.explicit)
    })
    source.foo = 1
    expect(origins).to.be.equal([false, true, false])
  })

  it("should preserve nested change bookkeeping when a caught listener throws", () => {
    const obj = SubclassWithProps.create()
    const events: string[] = []
    const fail = () => { throw new Error("listener failed") }
    obj.properties.bar.change.connect(fail)
    obj.change.connect(() => {
      events.push(`change:${obj.foo}`)
      if (obj.foo == 1) {
        expect(() => { obj.bar = false }).to.throw(Error, "listener failed")
        expect(obj.bar).to.be.false
        obj.properties.bar.change.disconnect(fail)
        events.push("after nested exception")
        obj.foo = 2
      }
    })

    obj.foo = 1
    expect(events).to.be.equal(["change:1", "after nested exception", "change:2"])
    obj.foo = 3
    expect(events).to.be.equal(["change:1", "after nested exception", "change:2", "change:3"])
  })

  describe("property signals", () => {
    it("should follow updates of plain properties", () => {
      const obj = SubclassWithProps.create({foo: 1})
      const {signal} = obj.properties.foo
      expect(signal.value).to.be.equal(1)
      obj.foo = 2
      expect(signal.value).to.be.equal(2)
    })

    it("should follow updates of scalar and vector specs", () => {
      const item = LegendItem.create({label: "foo"})
      const {signal} = item.properties.label
      expect(signal.value).to.be.equal({value: "foo"})
      item.label = "bar"
      expect(signal.value).to.be.equal({value: "bar"})
      expect(item.properties.label.get_value()).to.be.equal({value: "bar"})
    })
  })
})

namespace InitOnlyModel {
  export type Props = HasProps.Props & {
    fixed: p.InitOnly<number>
    mutable: p.Property<number | null>
    readonly_value: p.Property<number>
  }
}
interface InitOnlyModel extends p.AttrsOf<InitOnlyModel.Props> {}
class InitOnlyModel extends HasProps {
  declare properties: InitOnlyModel.Props
  static {
    this.define<InitOnlyModel.Props>(({Float, InitOnly, Nullable}) => ({
      fixed: [InitOnly(Float), 1],
      mutable: [Nullable(Float), 0],
      readonly_value: [Float, 2, {readonly: true}],
    }))
  }
}

describe("construction-only properties", () => {
  it("accepts defaults, explicit initialization and deserialization", () => {
    const defaults = InitOnlyModel.create()
    const explicit = InitOnlyModel.create({fixed: 3})
    expect(defaults.fixed).to.be.equal(1)
    expect(explicit.fixed).to.be.equal(3)
    const cloned = explicit.clone()
    expect(cloned.fixed).to.be.equal(3)
    expect(() => cloned.fixed = 4).to.throw(Error, /initialization/)
    const encoded = new Serializer().encode(defaults)
    expect(encoded).to.be.equal({$type: defaults.type, $id: defaults.id, fixed: 1})
    const resolver = new ModelResolver(default_resolver)
    resolver.register(InitOnlyModel)
    const decoded = new Deserializer(resolver).decode(encoded) as InitOnlyModel
    expect(decoded.fixed).to.be.equal(1)
    expect(() => decoded.fixed = 4).to.throw(Error, /initialization/)
    // Existing readonly behavior is independent of construction-only assignment.
    defaults.readonly_value = 5
    expect(defaults.readonly_value).to.be.equal(5)
  })

  it("rejects themes that supply a construction-only property", () => {
    try {
      p.use_theme({get: (_obj, attr) => attr == "fixed" ? 4 : undefined})
      expect(() => InitOnlyModel.create()).to.throw(Error, /Cannot theme .*\.fixed/)
      expect(() => InitOnlyModel.create({fixed: 3})).to.throw(Error, /Cannot theme .*\.fixed/)

      p.use_theme({get: (_obj, attr) => attr == "mutable" ? 4 : undefined})
      const model = InitOnlyModel.create()
      expect(model.fixed).to.be.equal(1)
      expect(model.mutable).to.be.equal(4)

      p.use_theme({get: (_obj, attr) => attr == "mutable" ? null : undefined})
      expect(InitOnlyModel.create().mutable).to.be.equal(null)
    } finally {
      p.use_theme()
    }
  })

  for (const silent of [false, true]) {
    for (const map of [false, true]) {
      it(`rejects ${map ? "Map" : "object"} updates atomically with silent=${silent}`, () => {
        const model = InitOnlyModel.create()
        const updates = {mutable: 9, fixed: 2}
        expect(() => model.setv(map ? new Map(Object.entries(updates)) : updates, {silent})).to.throw(Error, /initialization/)
        expect(model.mutable).to.be.equal(0)
        expect(model.fixed).to.be.equal(1)
        model.mutable = 3
        expect(model.mutable).to.be.equal(3)
      })
    }
  }

  it("rejects direct or forced replacement but accepts the current value", () => {
    const model = InitOnlyModel.create()
    expect(() => model.properties.fixed.set_value(2)).to.throw(Error, /initialization/)
    expect(() => model.setv({fixed: 2}, {check_eq: false})).to.throw(Error, /initialization/)
    model.fixed = 1
    expect(model.fixed).to.be.equal(1)
  })

  it("supports internal properties and preserves their validation", () => {
    class InternalModel extends HasProps {
      static {
        this.internal<{fixed: p.InitOnly<string>}>(({InitOnly, Str}) => ({
          fixed: [InitOnly(Str), "initial"],
        }))
      }
    }

    const {fixed} = InternalModel.create().properties
    expect_instanceof(fixed, p.InitOnly)
    expect(fixed.syncable).to.be.false
    expect(fixed.valid(1)).to.be.false
    expect(fixed.get_value()).to.be.equal("initial")
    expect(() => fixed.set_value("replacement")).to.throw(Error, /initialization/)
  })
})

describe("construction-only conversion", () => {
  it("does not rerun conversion when the initialized value is reapplied", () => {
    let conversions = 0
    class ConvertedInitOnly extends HasProps {
      declare fixed: number[]
      static {
        this.define<{fixed: p.InitOnly<number[]>}>(({Float, InitOnly, List}) => ({
          fixed: [InitOnly(List(Float)), [1], {
            convert: (value) => {
              conversions++
              return [...value]
            },
          }],
        }))
      }
    }
    const model = ConvertedInitOnly.create()
    const value = model.fixed
    model.setv({fixed: value}, {silent: true})
    expect(model.fixed).to.be.identical(value)
    expect(conversions).to.be.equal(1)
  })
})

describe("construction-only property deserialization", () => {
  for (const value of [{x: 1}, new Map([[1, 2]]), new Set([1]), new Uint8Array([1]), new ArrayBuffer(8)]) {
    it(`retains an InitOnly ${value.constructor.name} when a known model is defined again`, () => {
      class Fixed extends HasProps {
        declare items: unknown
        static {
          this.define<{items: p.InitOnly<unknown>}>(({InitOnly, Unknown}) => ({
            items: [InitOnly(Unknown), () => value],
          }))
        }
      }
      const model = Fixed.create()
      const resolver = new ModelResolver(null, [Fixed])
      const decoder = new Deserializer(resolver, new Map([[model.id, model]]))
      const encoded = new Serializer().encode(model)
      expect(decoder.decode(JSON.parse(JSON.stringify(encoded)))).to.be.identical(model)
      expect(model.items).to.be.identical(value)
    })
  }

  it("decodes nested models without reading the contents of the original InitOnly list", () => {
    class Parent extends HasProps {
      declare children: TestModel[]
      static {
        this.define<{children: p.InitOnly<TestModel[]>}>(({InitOnly, List, Ref}) => ({
          children: [InitOnly(List(Ref(TestModel))), []],
        }))
      }
    }

    const child = TestModel.create()
    const parent = Parent.create({children: [child]})
    const {children} = parent
    Object.defineProperty(children, 0, {get() { throw new Error("read original list") }})
    const resolver = new ModelResolver(null, [Parent, TestModel])
    const refs = new Map<string, HasProps>([[parent.id, parent], [child.id, child]])
    const decoder = new Deserializer(resolver, refs)
    decoder.decode({$type: parent.type, $id: parent.id, children: [{$type: child.type, $id: child.id, p0: 12}]})
    expect(parent.children).to.be.identical(children)
    expect(child.p0).to.be.equal(12)
  })

  it("still rejects a different InitOnly scalar or model reference in a redefinition", () => {
    class FixedRef extends InitOnlyModel {
      static {
        this.define<{child: p.InitOnly<TestModel>}>(({InitOnly, Ref}) => ({
          child: [InitOnly(Ref(TestModel)), () => TestModel.create()],
        }))
      }
    }
    const model = FixedRef.create()
    const resolver = new ModelResolver(null, [FixedRef, TestModel])
    const decoder = new Deserializer(resolver, new Map([[model.id, model]]))
    const definition = {$type: model.type, $id: model.id, mutable: 9}
    expect(() => decoder.decode({...definition, fixed: 4})).to.throw(Error, /initialization/)
    expect(() => decoder.decode({...definition, child: new Serializer().encode(TestModel.create())})).to.throw(Error, /initialization/)
    expect(model.mutable).to.be.equal(0)
  })

  it("allows redefinition with the same value and restores other attributes after failure", () => {
    const model = InitOnlyModel.create()
    const resolver = new ModelResolver(default_resolver)
    resolver.register(InitOnlyModel)
    const decoder = new Deserializer(resolver, new Map([[model.id, model]]))
    const definition = {$type: model.type, $id: model.id, fixed: 1, mutable: 5}
    expect(decoder.decode(definition)).to.be.identical(model)
    expect(model.mutable).to.be.equal(5)
    const update = {...definition, mutable: 9}
    expect(() => decoder.decode([update, {type: "symbol", name: "invalid"}])).to.throw(Error)
    expect(model.fixed).to.be.equal(1)
    expect(model.mutable).to.be.equal(5)
  })
})
