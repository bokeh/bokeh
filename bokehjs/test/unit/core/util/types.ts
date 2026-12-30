import {expect} from "#framework/assertions"

import {
  isBoolean,
  isDict,
  isNumber,
  isInteger,
  isString,
  isFunction,
  isArray,
  isArrayOf,
  isArrayableOf,
  isTypedArray,
  isObject,
  isPlainObject,
  isBasicObject,
} from "@bokehjs/core/util/types"

import {GeneratorFunction, AsyncGeneratorFunction} from "@bokehjs/core/types"

class X {}

describe("core/util/types module", () => {

  it("should support isBoolean() function", () => {
    expect(isBoolean(0)).to.be.false
    expect(isBoolean(1)).to.be.false
    expect(isBoolean(false)).to.be.true
    expect(isBoolean(true)).to.be.true
    /* eslint-disable no-new-wrappers */
    expect(isBoolean(new Boolean(false))).to.be.true
    expect(isBoolean(new Boolean(true))).to.be.true
    /* eslint-enable no-new-wrappers */
    expect(isBoolean(new X())).to.be.false
  })

  it("should support isNumber() function", () => {
    expect(isNumber(0)).to.be.true
    expect(isNumber(1)).to.be.true
    expect(isNumber(-1)).to.be.true
    expect(isNumber(1.9)).to.be.true
    expect(isNumber(-1.9)).to.be.true
    expect(isNumber(Infinity)).to.be.true
    expect(isNumber(-Infinity)).to.be.true
    expect(isNumber(NaN)).to.be.true
    expect(isNumber(false)).to.be.false
    expect(isNumber(true)).to.be.false
    expect(isNumber("0")).to.be.false
    expect(isNumber("Infinity")).to.be.false
    expect(isNumber(new X())).to.be.false
    /* eslint-disable no-new-wrappers */
    expect(isNumber(new Number(5))).to.be.true
  })

  it("should support isInteger() function", () => {
    expect(isInteger(0)).to.be.true
    expect(isInteger(1)).to.be.true
    expect(isInteger(-1)).to.be.true
    expect(isInteger(1.9)).to.be.false
    expect(isInteger(-1.9)).to.be.false
    expect(isInteger(Infinity)).to.be.false
    expect(isInteger(-Infinity)).to.be.false
    expect(isInteger(NaN)).to.be.false
    expect(isInteger(false)).to.be.false
    expect(isInteger(true)).to.be.false
    expect(isNumber("0")).to.be.false
    expect(isNumber("Infinity")).to.be.false
    expect(isInteger(new X())).to.be.false
    /* eslint-disable no-new-wrappers */
    expect(isNumber(new Number(5))).to.be.true
  })

  it("should support isString() function", () => {
    expect(isString(0)).to.be.false
    expect(isString("a")).to.be.true
    expect(isString(String("a"))).to.be.true
    /* eslint-disable no-new-wrappers */
    expect(isString(new String("a"))).to.be.true
    /* eslint-enable no-new-wrappers */
    expect(isString(new X())).to.be.false
  })

  it("should support isFunction() function", () => {
    expect(isFunction(new Function("return 1"))).to.be.true
    expect(isFunction(new X())).to.be.false

    expect(isFunction(() => 0)).to.be.true
    expect(isFunction(function() { return 0 })).to.be.true

    expect(isFunction(function() { return new Promise((resolve) => resolve(0)) })).to.be.true
    expect(isFunction(async function() { return 0 })).to.be.true

    expect(isFunction(() => new Promise((resolve) => resolve(0)))).to.be.true
    expect(isFunction(async () => 0)).to.be.true

    expect(isFunction(function* () { yield 0; return 10 })).to.be.true
    expect(isFunction(async function* () { yield 0; return 10 })).to.be.true

    expect(isFunction(new GeneratorFunction("a", "b", "yield a + b"))).to.be.true
    expect(isFunction(new AsyncGeneratorFunction("a", "b", "yield await a + b"))).to.be.true

    expect(isFunction(5)).to.be.false
    expect(isFunction("5")).to.be.false
    expect(isFunction("function")).to.be.false
  })

  it("should support isArray() function", () => {
    expect(isArray([])).to.be.true
    expect(isArray([1, 2, 3])).to.be.true
    expect(isArray(["a", "b", "c"])).to.be.true
    expect(isArray(new Uint8Array())).to.be.false
    expect(isArray(new Uint16Array())).to.be.false
    expect(isArray(new Uint32Array())).to.be.false
    expect(isArray(new Int8Array())).to.be.false
    expect(isArray(new Int16Array())).to.be.false
    expect(isArray(new Int32Array())).to.be.false
    expect(isArray(new Float32Array())).to.be.false
    expect(isArray(new Float64Array())).to.be.false
    expect(isArray(new Map())).to.be.false
    expect(isArray(new Set())).to.be.false
    expect(isArray(new X())).to.be.false
    expect(isArray({})).to.be.false
  })

  it("should support isArrayOf() function", () => {
    expect(isArrayOf(new Set([0, 1, 2]), isNumber)).to.be.false
    expect(isArrayOf([0, 1, 2], isNumber)).to.be.true
    expect(isArrayOf([0, 1, "2"], isNumber)).to.be.false
  })

  it("should support isArrayableOf() function", () => {
    expect(isArrayableOf(new Set([0, 1, 2]), isNumber)).to.be.false
    expect(isArrayableOf([0, 1, 2], isNumber)).to.be.true
    expect(isArrayableOf([0, 1, "2"], isNumber)).to.be.false
  })

  it("should support isTypedArray() function", () => {
    expect(isTypedArray([])).to.be.false
    expect(isTypedArray(new Uint8Array())).to.be.true
    expect(isTypedArray(new Uint16Array())).to.be.true
    expect(isTypedArray(new Uint32Array())).to.be.true
    expect(isTypedArray(new Int8Array())).to.be.true
    expect(isTypedArray(new Int16Array())).to.be.true
    expect(isTypedArray(new Int32Array())).to.be.true
    expect(isTypedArray(new Float32Array())).to.be.true
    expect(isTypedArray(new Float64Array())).to.be.true
    const buffer = new ArrayBuffer(10)
    expect(isTypedArray(new DataView(buffer))).to.be.false
    expect(isTypedArray(buffer)).to.be.false
    expect(isTypedArray(new Map())).to.be.false
    expect(isTypedArray(new Set())).to.be.false
    expect(isTypedArray(new X())).to.be.false
    expect(isTypedArray({})).to.be.false
  })

  it("should support isObject() function", () => {
    expect(isObject(0)).to.be.false
    expect(isObject("abc")).to.be.false
    expect(isObject(true)).to.be.false
    expect(isObject(Symbol("abc"))).to.be.false
    expect(isObject(null)).to.be.false
    expect(isObject(undefined)).to.be.false
    expect(isObject({})).to.be.true
    expect(isObject(Object.create(null))).to.be.true
    expect(isObject(new X())).to.be.true
    expect(isObject([])).to.be.true
    expect(isObject(new Map())).to.be.true
    expect(isObject(() => {})).to.be.true
    expect(isObject(X)).to.be.true
  })

  it("should support isPlainObject() function", () => {
    expect(isPlainObject(0)).to.be.false
    expect(isPlainObject("abc")).to.be.false
    expect(isPlainObject(null)).to.be.false
    expect(isPlainObject(undefined)).to.be.false
    expect(isPlainObject([])).to.be.false
    expect(isPlainObject(() => {})).to.be.false
    expect(isPlainObject({})).to.be.true
    expect(isPlainObject({constructor: undefined})).to.be.true
    expect(isPlainObject(Object.create(Object.create(null)))).to.be.false
    expect(isPlainObject({constructor: "attribute"})).to.be.true
    expect(isPlainObject(Object.create({}))).to.be.false
    expect(isPlainObject(Object.create(null))).to.be.true
    expect(isPlainObject(new X())).to.be.false
    expect(isPlainObject(new Map())).to.be.false
    expect(isPlainObject(new Map([[new X(), 1]]))).to.be.false
    expect(isPlainObject(new Set())).to.be.false
    expect(isPlainObject(new Set([new X()]))).to.be.false
  })

  it("should support isDict() function", () => {
    expect(isDict(0)).to.be.false
    expect(isDict({})).to.be.true
    expect(isDict(Object.create(null))).to.be.true
    expect(isDict(new Map())).to.be.true
    expect(isDict(new Map([[new X(), 1]]))).to.be.true
    expect(isDict(new Set())).to.be.false
    expect(isDict(new Set([new X()]))).to.be.false
  })

  it("should support isBasicObject() function", () => {
    expect(isBasicObject(0)).to.be.false
    expect(isBasicObject("abc")).to.be.false
    expect(isBasicObject(null)).to.be.false
    expect(isBasicObject(undefined)).to.be.false
    expect(isBasicObject([])).to.be.false
    expect(isBasicObject(() => {})).to.be.false
    expect(isBasicObject({})).to.be.false
    expect(isBasicObject(Object.create({}))).to.be.false
    expect(isBasicObject(Object.create(null))).to.be.true
    expect(isBasicObject(new X())).to.be.false
    expect(isBasicObject(new Map())).to.be.false

    // only objects without a prototype are basic, regardless of `constructor`
    expect(isBasicObject({constructor: undefined})).to.be.false
    expect(isBasicObject({constructor: null})).to.be.false
    expect(isBasicObject(Object.create(Object.create(null)))).to.be.false

    const with_constructor = Object.create(null)
    with_constructor.constructor = Object
    expect(isBasicObject(with_constructor)).to.be.true
  })
})
