import "./setup"

import {UIElementView} from "@bokehjs/models/ui/ui_element"
import type {View} from "@bokehjs/core/view"
import type {BokehMount} from "@bokehjs/api/io"
import {div, empty, offset_bbox} from "@bokehjs/core/dom"
import {isNumber, isString, isArray, isPlainObject} from "@bokehjs/core/util/types"
import {entries} from "@bokehjs/core/util/object"
import {unreachable} from "@bokehjs/core/util/assert"
import {defer} from "@bokehjs/core/util/defer"
import {BBox} from "@bokehjs/core/util/bbox"
import {select_tests} from "./filters"
import type {Filters, FilterResult} from "./filters"

export type {Filters, FilterResult} from "./filters"

let ready: () => Promise<void> = defer
export function set_ready(fn: () => Promise<void>): void {
  ready = fn
}

type TestRunContext = {
  chromium_version: number
}

export type Func = () => void
export type AsyncFunc = () => Promise<void>

export type ItFunc = (ctx: TestRunContext) => void
export type ItAsyncFunc = (ctx: TestRunContext) => Promise<void>

export type Decl = {
  fn: Func | AsyncFunc
  description?: string
}

export type Test = {
  fn: ItFunc | ItAsyncFunc
  description: string
  skip: boolean
  mounts: BokehMount[]
  views: View[]
  el?: HTMLElement
  viewport?: [number, number]
  threshold?: number
  retries?: number
  timeout?: number
  dpr?: number
  scale?: number
  no_image?: boolean
  module?: string
  /** source file of the module, e.g. `test/unit/core/util/array.ts` */
  file?: string
  omit?: boolean
}

export type Suite = {
  description: string
  suites: Suite[]
  tests: Test[]
  before_each: Decl[]
  after_each: Decl[]
}

export const top_level: Suite = {description: "top-level", suites: [], tests: [], before_each: [], after_each: []}
const stack: Suite[] = [top_level]

let current_module: {name: string, file: string} | undefined = undefined

/**
 * Loads a test module, attributing tests registered by it to `name` (defined in `file`).
 * This is used by the generated `auto_index` module.
 */
export function load_module(name: string, file: string, load: () => unknown): void {
  const previous = current_module
  current_module = {name, file}
  try {
    load()
  } finally {
    current_module = previous
  }
}

export function describe(description: string, fn: Func/* | AsyncFunc*/): void {
  const suite = {description, suites: [], tests: [], before_each: [], after_each: []}
  stack[0].suites.push(suite)
  stack.unshift(suite)
  try {
    fn()
  } finally {
    stack.shift()
  }
}

type ItFn = (description: string, fn: ItFunc | ItAsyncFunc) => Test
type _It = ItFn & {
  skip: ItFn
  allowing: (settings: number | TestSettings) => ItFn
  timeout: (timeout: number) => ItFn
  dpr: (dpr: number) => ItFn
  scale: (scale: number) => ItFn
  no_image: ItFn
}

function _it(description: string, fn: ItFunc | ItAsyncFunc, skip: boolean, no_image: boolean = false): Test {
  const test: Test = {description, fn, skip, mounts: [], views: [], no_image, module: current_module?.name, file: current_module?.file}
  stack[0].tests.push(test)
  return test
}

export type TestSettings = {
  threshold?: number
  retries?: number
}

export function allowing(settings: number | TestSettings): ItFn {
  return (description: string, fn: ItFunc | ItAsyncFunc): Test => {
    const test = it(description, fn)
    if (isNumber(settings)) {
      test.threshold = settings
    } else {
      test.threshold = settings.threshold
      test.retries = settings.retries
    }
    return test
  }
}

export function dpr(dpr: number): ItFn {
  return (description: string, fn: ItFunc | ItAsyncFunc): Test => {
    const test = it(description, fn)
    test.dpr = dpr
    return test
  }
}

export function timeout(timeout: number): ItFn {
  return (description: string, fn: ItFunc | ItAsyncFunc): Test => {
    const test = it(description, fn)
    test.timeout = timeout
    return test
  }
}

export function scale(scale: number): ItFn {
  return (description: string, fn: ItFunc | ItAsyncFunc): Test => {
    const test = it(description, fn)
    test.scale = scale
    return test
  }
}

export function skip(description: string, fn: ItFunc | ItAsyncFunc): Test {
  return _it(description, fn, true)
}

export function no_image(description: string, fn: ItFunc | ItAsyncFunc): Test {
  return _it(description, fn, false, true)
}

export const it: _It = ((description: string, fn: ItFunc | ItAsyncFunc): Test => {
  return _it(description, fn, false)
}) as _It
it.skip = skip
it.allowing = allowing
it.timeout = timeout
it.dpr = dpr
it.scale = scale
it.no_image = no_image

export function before_each(fn: Func | AsyncFunc): void {
  stack[0].before_each.push({fn})
}

export function after_each(fn: Func | AsyncFunc): void {
  stack[0].after_each.push({fn})
}

const _globalThis: any = globalThis

_globalThis.describe = describe
_globalThis.it = it
_globalThis.before_each = before_each
_globalThis.after_each = after_each

function* iter_from({suites, tests}: Suite, parents: Suite[] = []): Iterable<[Suite[], Test]> {
  for (const suite of suites) {
    yield* iter_from(suite, parents.concat(suite))
  }

  for (const test of tests) {
    yield [parents, test]
  }
}

function* iter_tests(): Iterable<[Suite[], Test]> {
  yield* iter_from(top_level)
}

function descriptions(suites: Suite[], test: Test): string[] {
  return [...suites, test].map((obj) => obj.description)
}

function description(suites: Suite[], test: Test, sep: string = " "): string {
  return descriptions(suites, test).join(sep)
}

/**
 * The name of the current test suite (e.g. `unit` for `/unit/run`), if known.
 */
function current_suite(): string | undefined {
  if (typeof location === "undefined") {
    return undefined
  }
  const [suite] = location.pathname.split("/").filter((segment) => segment.length != 0)
  return suite
}

/**
 * Marks tests not matching `filters` as omitted (`test.omit = true`).
 * This is used by devtools, which then runs only selected tests.
 */
export function apply_filters(filters: Filters, suite: string | undefined = current_suite()): FilterResult {
  const all_tests = [...iter_tests()]
  const infos = all_tests.map(([parents, test]) => ({description: description(parents, test), module: test.module}))
  const {selected, errors, warnings} = select_tests(infos, filters, suite)
  for (const [i, [, test]] of all_tests.entries()) {
    test.omit = !selected[i]
  }
  return {errors, warnings}
}

type Query = string | string[] | RegExp | Filters

function to_filters(query?: Query): Filters {
  if (query == null) {
    return {}
  } else if (isString(query)) {
    return {keyword: [query]}
  } else if (isArray(query)) {
    return {keyword: query}
  } else if (query instanceof RegExp) {
    return {grep: [query]}
  } else if (isPlainObject(query)) {
    return query
  } else {
    unreachable()
  }
}

export async function run_all(query?: Query): Promise<void> {
  const re = /^\s+at\s+/
  for await (const result of yield_all(query)) {
    const {error} = result
    if (error != null) {
      const {message, stack} = error
      console.error(
        message,
        "\n\n",
        (stack ?? "").split("\n").filter((line) => re.test(line)).map((line) => line.trim()).join("\n"),
      )
    }
  }
}

export async function* yield_all(query?: Query): AsyncGenerator<PartialResult> {
  const {errors, warnings} = apply_filters(to_filters(query))
  for (const warning of warnings) {
    console.warn(warning)
  }
  if (errors.length != 0) {
    for (const error of errors) {
      console.error(error)
    }
    return
  }

  for (const [parents, test] of iter_tests()) {
    if (test.skip || test.omit === true) {
      continue
    }

    yield await _run_test(parents, test, {chromium_version: 0}) // XXX chromium_version
  }
}

export async function clear_all(): Promise<void> {
  for (const [, test] of iter_tests()) {
    _clear_test(test)
  }
}

type Box = {x: number, y: number, width: number, height: number}
type State = {type: string, bbox?: Box, children?: State[]}

type PartialResult = {error: Error | null, time: number, state?: State, bbox?: Box}
type Result = {error: {str: string, stack?: string} | null, time: number, state?: State, bbox?: Box}
type TestSeq = [number[], number]

export let current_test: Test | null = null

function from_seq([si, ti]: TestSeq): [Suite[], Test] {
  let current = top_level
  const suites = [current]
  for (const i of si) {
    current = current.suites[i]
    suites.push(current)
  }
  const test = current.tests[ti]
  return [suites, test]
}

function _handle_error(err: Error | null): {str: string, stack?: string} | null {
  return err == null ? null : {str: err.toString(), stack: err.stack}
}

export async function run(seq: TestSeq, ctx: TestRunContext): Promise<Result> {
  const [suites, test] = from_seq(seq)
  const result = await _run_test(suites, test, ctx)
  return {...result, error: _handle_error(result.error)}
}

export async function get_state(seq: TestSeq): Promise<State | null> {
  const [, test] = from_seq(seq)
  return _get_state(test)
}

function _get_state(test: Test): State | null {
  for (const view of test.views) {
    if (!(view instanceof UIElementView)) {
      continue
    }
    const state = _resolve_bbox(view.serializable_state()) as State
    return state
  }
  return null
}

export async function clear(seq: TestSeq): Promise<void> {
  const [, test] = from_seq(seq)
  _clear_test(test)
}

export const container = document.querySelector(".container")!

function _clear_test(test: Test): void {
  for (const mounted of test.mounts) {
    void mounted.dispose()
  }
  test.mounts = []
  for (const view of test.views) {
    const {model} = view
    if (model.document != null) {
      model.document.remove_root(model)
    } else if (!view.is_destroyed) {
      view.remove()
    }
  }
  test.views = []
  if (test.el != null) {
    test.el.remove()
    test.el = undefined
  }
  empty(container)
}

function _resolve_bbox(val: unknown): unknown {
  if (isArray(val)) {
    return val.map((v) => _resolve_bbox(v))
  } else if (isPlainObject(val)) {
    const result: {[key: string]: unknown} = {}
    for (const [k, v] of entries(val)) {
      result[k] = _resolve_bbox(v)
    }
    return result
  } else if (val instanceof BBox) {
    return val.box
  } else {
    return val
  }
}

async function _run_test(suites: Suite[], test: Test, ctx: TestRunContext): Promise<PartialResult> {
  const {fn} = test
  const start = Date.now()
  let error: Error | null = null

  const desc = div({class: "description"}, description(suites, test, " ⇒ "))
  container.appendChild(desc)

  current_test = test

  try {
    for (const suite of suites) {
      for (const {fn} of suite.before_each) {
        await fn()
      }
    }

    try {
      await fn(ctx)
      await ready()
    } catch (err) {
      error = err instanceof Error ? err : new Error(`${err}`)
    } finally {
      for (const suite of suites) {
        for (const {fn} of suite.after_each) {
          await fn()
        }
      }
    }
  } finally {
    current_test = null
  }

  const end = Date.now()
  const time = end - start

  if (error == null) {
    for (const view of test.views) {
      if (!(view instanceof UIElementView)) {
        continue
      }
      try {
        const {width, height} = view.bbox
        if (test.viewport != null) {
          const [vw, vh] = test.viewport
          if (width > vw || height > vh) {
            error = new Error(`viewport size exceeded [${width}, ${height}] > [${vw}, ${vh}]`)
          }
        }
        const bbox = offset_bbox(test.el!).box
        const state = _resolve_bbox(view.serializable_state()) as State
        return {error, time, state, bbox}
      } catch (err) {
        error = err instanceof Error ? err : new Error(`${err}`)
      }
    }
  }
  return {error, time}
}

export async function compare_on_dom(fn: (ctx: CanvasRenderingContext2D) => void | Promise<void>, svg: SVGSVGElement, {width, height}: {width: number, height: number}): Promise<void> {
  const canvas = document.createElement("canvas")
  canvas.height = height
  canvas.width = width

  container.appendChild(canvas)

  const ctx = canvas.getContext("2d")!

  await fn(ctx)

  container.appendChild(svg)

  await defer()
}
