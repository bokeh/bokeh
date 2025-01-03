import {Callback} from "./callback"
import type * as p from "core/properties"
import {entries, to_object, values} from "core/util/object"
import {HasProps} from "core/has_props"
import {unzip} from "core/util/array"
import {use_strict} from "core/util/string"

import type {Model} from "../../model"
import {logger} from "core/logging"
import type {Dict} from "core/types"
import {isFunction} from "core/util/types"
import type {ViewManager} from "core/view_manager"
import {index} from "embed/views_index"
import {delay} from "core/util/defer"

type KV = {[key: string]: unknown}
/** Utilities for callbacks, i.e. a public API, so add to it with care. */
const utils = {delay}

type Context = {index: ViewManager, utils: typeof utils}

type ESFunc = (args: KV, obj: Model, data: KV, context: Context) => Promise<unknown> | unknown
type JSFunc = (this: Model, obj: Model, data: KV, context: Context) => Promise<unknown> | unknown

type ESState = {func: ESFunc, module: true}
type JSState = {func: JSFunc, module: false}

type State = ESState | JSState

export namespace CustomJS {
  export type Attrs = p.AttrsOf<Props>

  export type Props = Callback.Props & {
    args: p.Property<Dict<unknown>>
    code: p.Property<string>
    module: p.Property<"auto" | boolean>
  }
}

export interface CustomJS extends CustomJS.Attrs {}

export class CustomJS<_Args extends unknown[] = [], Ret = unknown> extends Callback {
  declare properties: CustomJS.Props

  static {
    this.define<CustomJS.Props>(({Auto, Bool, Dict, Or, Str, Unknown}) => ({
      args: [ Dict(Unknown), {} ],
      code: [ Str ],
      module: [ Or(Auto, Bool), "auto" ],
    }))
  }

  override connect_signals(): void {
    super.connect_signals()
    const {args, code, module} = this.properties
    this.on_change([args, code, module], () => this._state = null)
  }

  protected async _compile_module(): Promise<ESFunc> {
    const url = URL.createObjectURL(new Blob([this.code], {type: "text/javascript"}))
    try {
      // Indirect eval keeps import() native when the classic bundle is transpiled to CommonJS.
      // https://github.com/microsoft/TypeScript/issues/43329
      const module = await globalThis.eval(`import("${url}")`)
      if (isFunction(module.default)) {
        return module.default as ESFunc
      } else {
        logger.warn("custom ES module didn't export a default function")
        return () => undefined
      }
    } finally {
      URL.revokeObjectURL(url)
    }
  }

  protected async _compile_function(): Promise<JSFunc> {
    const [names=[], values=[]] = unzip(entries(this.args))
    const code = use_strict(this.code)
    const func = new Function(...names, "cb_obj", "cb_data", "cb_context", code)
    return function(...args: unknown[]) {
      return func.call(this, ...values, ...args)
    }
  }

  protected _is_es_module(code: string): boolean {
    return code.split("\n").some((line) => line.trimStart().startsWith("export default"))
  }

  protected async _compile(): Promise<State> {
    const module = (() => {
      if (this.module == "auto") {
        return this._is_es_module(this.code)
      } else {
        return this.module
      }
    })()

    if (module) {
      return {func: await this._compile_module(), module}
    } else {
      return {func: await this._compile_function(), module}
    }
  }

  async compile(): Promise<void> {
    this._state ??= await this._compile()
  }

  private _state: State | null = null
  async state(): Promise<State> {
    this._state ??= await this._compile()
    return this._state
  }

  async execute(obj: Model, data: KV = {}): Promise<Ret> {
    const {func, module} = await this.state()
    const context = {index, utils}
    try {
      if (module) {
        return await func(to_object(this.args), obj, data, context) as Ret
      } else {
        return await func.call(obj, obj, data, context) as Ret
      }
    } catch (error) {
      throw this._explain(error, obj)
    }
  }

  execute_sync(obj: Model, data: KV = {}): Ret {
    if (this._state == null) {
      throw new Error(`${this.type} needs to be compiled first`)
    }
    const {func, module} = this._state
    const context = {index, utils}
    const result = (() => {
      try {
        if (module) {
          return func(to_object(this.args), obj, data, context)
        } else {
          return func.call(obj, obj, data, context)
        }
      } catch (error) {
        throw this._explain(error, obj)
      }
    })()
    if (result instanceof Promise) {
      return result.catch((error: unknown) => {
        throw this._explain(error, obj)
      }) as Ret
    } else {
      return result as Ret
    }
  }

  /**
   * Explains failures to add attributes to models, which don't allow that, e.g.
   * when assigning `div.txt = "..."` instead of `div.text = "..."`. The error
   * doesn't tell which object refused the attribute, so this is only a hint.
   */
  protected _explain(error: unknown, obj: unknown): unknown {
    if (!(error instanceof TypeError) || !/not extensible/i.test(error.message)) {
      return error
    }
    // Only V8 and SpiderMonkey include the name of the attribute in the message.
    const match = /Cannot add property ([^,\s]+)|can't define property "([^"]+)"/.exec(error.message)
    const attr = match?.[1] ?? match?.[2]
    const models = new Set([obj, ...values(this.args)].filter((value) => value instanceof HasProps))
    const lacking = [...models].filter((model) => attr != null && !(attr in model))
    if (attr != null && lacking.length == 0) {
      return error // not about any of the models passed to the callback
    }
    const which = attr != null ? ` (e.g. '${attr}' isn't a property of ${lacking.join(", ")})` : ""
    const message = `${error.message} in ${this}. Note that models don't allow adding attributes that aren't their properties${which}, use Model.user_data to store custom data.`
    return new TypeError(message, {cause: error})
  }
}
