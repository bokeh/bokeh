import * as sinon from "sinon"
import {expect, expect_instanceof} from "#framework/assertions"

import {CustomJS} from "@bokehjs/models/callbacks/customjs"
import {Range1d} from "@bokehjs/models/ranges/range1d"
import {GeneratorFunction, AsyncGeneratorFunction} from "@bokehjs/core/types"
import {logger} from "@bokehjs/core/logging"
import {Document} from "@bokehjs/document"
import {version as js_version} from "@bokehjs/version"
import {delay} from "@bokehjs/core/util/defer"

describe("CustomJS", () => {

  describe("args property", () => {

    it("should round-trip through document serialization", () => {
      const rng = Range1d.create()
      const cb = CustomJS.create({code: "return 10", args: {rng}})

      const d = new Document()
      d.add_root(cb)

      const json = d.to_json_string()
      const parsed = JSON.parse(json)
      parsed.version = js_version

      const copy = Document.from_json_string(JSON.stringify(parsed))

      const cb_copy = copy.get_model_by_id(cb.id)
      expect_instanceof(cb_copy, CustomJS)

      const rng_copy = copy.get_model_by_id(rng.id)
      expect_instanceof(rng_copy, Range1d)

      expect(cb.args).to.be.equal({rng})
      expect(cb_copy.args).to.be.equal({rng: rng_copy})
    })
  })

  describe("state property", () => {

    it("should support JS code", async () => {
      const cb = CustomJS.create({code: "return 10"})
      const {func, module} = await cb.state()
      expect(func).to.be.instanceof(Function)
      const repr = func.toString().replaceAll(/\s*\n\s*/g, " ") // representation depends on bundling, etc.
      expect(repr).to.be.equal("function (...args) { return func.call(this, ...values, ...args); }")
      expect(module).to.be.equal(false)
    })

    it("should support ES module with a default function", async () => {
      const cb = CustomJS.create({code: "export default function(args, obj, data) { return 10 }"})
      const {func, module} = await cb.state()
      expect(func).to.be.instanceof(Function)
      expect(func.toString()).to.be.equal("function(args, obj, data) { return 10 }")
      expect(module).to.be.equal(true)
    })

    it("should support ES module with a default arrow function", async () => {
      const cb = CustomJS.create({code: "export default (args, obj, data) => 10"})
      const {func, module} = await cb.state()
      expect(func).to.be.instanceof(Function)
      expect(func.toString()).to.be.equal("(args, obj, data) => 10")
      expect(module).to.be.equal(true)
    })

    it("should support ES module with a default async function", async () => {
      const cb = CustomJS.create({code: "export default async function(args, obj, data) { return 10 }"})
      const {func, module} = await cb.state()
      expect(func).to.be.instanceof(Function)
      expect(func.toString()).to.be.equal("async function(args, obj, data) { return 10 }")
      expect(module).to.be.equal(true)
    })

    it("should support ES module with a default async arrow function", async () => {
      const cb = CustomJS.create({code: "export default async (args, obj, data) => 10"})
      const {func, module} = await cb.state()
      expect(func).to.be.instanceof(Function)
      expect(func.toString()).to.be.equal("async (args, obj, data) => 10")
      expect(module).to.be.equal(true)
    })

    it("should support ES module with a default generator function", async () => {
      const cb = CustomJS.create({code: "export default function*(args, obj, data) { yield 5; return 10 }"})
      const {func, module} = await cb.state()
      expect(func).to.be.instanceof(GeneratorFunction)
      expect(func.toString()).to.be.equal("function*(args, obj, data) { yield 5; return 10 }")
      expect(module).to.be.equal(true)
    })

    it("should support ES module with a default async generator function", async () => {
      const cb = CustomJS.create({code: "export default async function*(args, obj, data) { yield 5; return 10 }"})
      const {func, module} = await cb.state()
      expect(func).to.be.instanceof(AsyncGeneratorFunction)
      expect(func.toString()).to.be.equal("async function*(args, obj, data) { yield 5; return 10 }")
      expect(module).to.be.equal(true)
    })

    it("should support ES module bad default export", async () => {
      const cb = CustomJS.create({code: "const some = 10;\nexport default some"})
      const logger_spy = sinon.spy(logger, "warn")
      try {
        const {func, module} = await cb.state()
        expect(func).to.be.instanceof(Function)
        expect(func.toString()).to.be.equal("() => undefined")
        expect(module).to.be.equal(true)
        expect(logger_spy.calledOnceWith("custom ES module didn't export a default function"))
      } finally {
        logger_spy.restore()
      }
    })
  })

  describe("execute method", () => {

    async function rejection(promise: Promise<unknown>): Promise<unknown> {
      try {
        await promise
      } catch (error) {
        return error
      }
      throw new Error("expected the promise to reject")
    }

    it("should explain failures to add attributes to models", async () => {
      const rng = Range1d.create()
      const other = Range1d.create()
      const cb = CustomJS.create({code: "rng.strat = 10", args: {rng, other}})
      const error = await rejection(cb.execute(other))
      expect_instanceof(error, TypeError)
      expect(error.message).to.be.equal(
        `Cannot add property strat, object is not extensible in ${cb}. Note that models don't allow adding attributes ` +
        `that aren't their properties (e.g. 'strat' isn't a property of ${other}, ${rng}), use Model.user_data to store custom data.`,
      )
      expect_instanceof(error.cause, TypeError)
    })

    it("should explain failures to add attributes to models in execute_sync()", async () => {
      const rng = Range1d.create()
      const cb = CustomJS.create({code: "cb_obj.strat = 10"})
      await cb.compile()
      expect(() => cb.execute_sync(rng)).to.throw(TypeError, /'strat' isn't a property of Range1d\(/)
    })

    it("should explain failures to add attributes to models in promises returned from execute_sync()", async () => {
      const rng = Range1d.create()
      const cb = CustomJS.create({code: "return (async () => { cb_obj.strat = 10 })()"})
      await cb.compile()
      const result = cb.execute_sync(rng)
      expect_instanceof(result, Promise)
      const error = await rejection(result)
      expect_instanceof(error, TypeError)
      expect(error.message).to.be.equal(
        `Cannot add property strat, object is not extensible in ${cb}. Note that models don't allow adding attributes ` +
        `that aren't their properties (e.g. 'strat' isn't a property of ${rng}), use Model.user_data to store custom data.`,
      )
    })

    it("should not change other errors", async () => {
      // All models passed to the callback have the property, so it's not about them.
      const frozen = Object.freeze({})
      const cb0 = CustomJS.create({code: "frozen.start = 1", args: {frozen}})
      const error0 = await rejection(cb0.execute(Range1d.create()))
      expect_instanceof(error0, TypeError)
      expect(error0.message).to.be.equal("Cannot add property start, object is not extensible")

      const cb1 = CustomJS.create({code: "throw new TypeError('custom')"})
      const error1 = await rejection(cb1.execute(Range1d.create()))
      expect_instanceof(error1, TypeError)
      expect(error1.message).to.be.equal("custom")
    })

    it("should execute the code and return the result", async () => {
      const cb = CustomJS.create({code: "return 10"})
      const obj = Range1d.create({start: 1, end: 2})
      expect(await cb.execute(obj)).to.be.equal(10)
    })

    it("should execute the code with args parameters passed", async () => {
      const cb = CustomJS.create({args: {foo: 5}, code: "return 10 + foo"})
      const obj = Range1d.create({start: 1, end: 2})
      expect(await cb.execute(obj)).to.be.equal(15)
    })

    it("should return the cb_obj passed an args parameter to execute", async () => {
      const cb = CustomJS.create({code: "return cb_obj"})
      const obj = Range1d.create({start: 1, end: 2})
      expect(await cb.execute(obj)).to.be.equal(obj)
    })

    it("should return cb_data with default value if cb_data kwarg is unset", async () => {
      const cb = CustomJS.create({code: "return cb_data"})
      const obj = Range1d.create({start: 1, end: 2})
      expect(await cb.execute(obj)).to.be.equal({})
    })

    it("should return cb_data with value of kwarg parameter to execute", async () => {
      const cb = CustomJS.create({code: "return cb_data.foo"})
      const obj = Range1d.create({start: 1, end: 2})
      expect(await cb.execute(obj, {foo: "bar"})).to.be.equal("bar")
    })

    it("should execute the code with args parameters correctly mapped", async () => {
      // The point of this test is that we shouldn't be relying on the definition
      // order of keys in a JS object, though it is reliable in some JS runtimes.
      const cb = CustomJS.create({
        args: {
          foo4: "foo4",
          foo5: "foo5",
          foo6: "foo6",
          foo1: "foo1",
          foo2: "foo2",
          foo3: "foo3",
        },
        code: "return [foo1, foo2, foo3, foo4, foo5, foo6]",
      })
      const obj = Range1d.create({start: 1, end: 2})
      expect(await cb.execute(obj)).to.be.equal(["foo1", "foo2", "foo3", "foo4", "foo5", "foo6"])
    })

    it("should execute ES module code with args and data", async () => {
      const cb = CustomJS.create({
        args: {foo: 5},
        code: "export default (args, obj, data) => [args.foo, obj, data.bar]",
        module: true,
      })
      const obj = Range1d.create({start: 1, end: 2})
      expect(await cb.execute(obj, {bar: 10})).to.be.equal([5, obj, 10])
    })

    it("should provide utils.delay() in the context of JS code", async () => {
      const cb = CustomJS.create({code: "return cb_context.utils.delay"})
      const obj = Range1d.create({start: 1, end: 2})
      expect(await cb.execute(obj)).to.be.equal(delay)
    })

    it("should provide utils.delay() in the context of ES module code", async () => {
      const cb = CustomJS.create({
        code: "export default (args, obj, data, context) => context.utils.delay",
        module: true,
      })
      const obj = Range1d.create({start: 1, end: 2})
      expect(await cb.execute(obj)).to.be.equal(delay)
    })

    it("should allow cancelling utils.delay() in callbacks", async () => {
      const cb = CustomJS.create({
        code: `
        export default async (args, obj, {ms, signal}, {utils}) => {
          await utils.delay(ms, signal)
          return "done"
        }
        `,
      })
      const obj = Range1d.create({start: 1, end: 2})
      expect(await cb.execute(obj, {ms: 0, signal: new AbortController().signal})).to.be.equal("done")

      const controller = new AbortController()
      const promise = cb.execute(obj, {ms: 10000, signal: controller.signal})
      const reason = new Error("cancelled")
      controller.abort(reason)
      expect(await rejection(promise)).to.be.equal(reason)
    })
  })
})
