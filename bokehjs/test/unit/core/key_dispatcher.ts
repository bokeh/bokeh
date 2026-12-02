import {expect} from "#framework/assertions"

import {KeyDispatcher, is_editable} from "@bokehjs/core/key_dispatcher"
import type {KeyScope, KeyFeedback} from "@bokehjs/core/key_dispatcher"
import type {InternalKeyBinding} from "@bokehjs/core/keyboard"
import {CommandRegistry} from "@bokehjs/core/commands"
import {Int} from "@bokehjs/core/kinds"
import {Document} from "@bokehjs/document"
import {div, input} from "@bokehjs/core/dom"

describe("core/key_dispatcher module", () => {
  describe("is_editable() function", () => {
    it("should support text inputs, text areas, selects and contenteditable elements", () => {
      expect(is_editable(input({type: "text"}))).to.be.true
      expect(is_editable(input({type: "checkbox"}))).to.be.false
      expect(is_editable(document.createElement("textarea"))).to.be.true
      expect(is_editable(document.createElement("select"))).to.be.true
      const editable = div()
      editable.contentEditable = "true"
      expect(is_editable(editable)).to.be.true
      expect(is_editable(div())).to.be.false
      expect(is_editable(null)).to.be.false
    })
  })

  describe("KeyDispatcher", () => {
    let dispatcher: KeyDispatcher
    let host: HTMLElement
    let unregisters: (() => void)[]

    before_each(() => {
      dispatcher = new KeyDispatcher()
      host = div()
      document.body.append(host)
      unregisters = []
    })

    after_each(() => {
      for (const unregister of unregisters) {
        unregister()
      }
      host.remove()
    })

    class Feedback implements KeyFeedback {
      readonly strokes: string[] = []
      readonly messages: string[] = []
      key_strokes(keys: string): void {
        this.strokes.push(keys)
      }
      notify(message: string): void {
        this.messages.push(message)
      }
    }

    type ScopeInit = {
      el?: Element | null
      document?: Document | null
      bindings?: Omit<InternalKeyBinding, "origin">[]
      commands?: CommandRegistry | null
      feedback?: KeyFeedback | null
    }

    function scope(init: ScopeInit): KeyScope {
      const {el = null, document = null, bindings = [], commands = null, feedback = null} = init
      const origin = document ?? new Document()
      const scope: KeyScope = {
        el,
        document,
        commands,
        feedback,
        key_bindings: () => bindings.map((binding) => ({...binding, origin})),
      }
      unregisters.push(dispatcher.register(scope))
      return scope
    }

    function element(parent: HTMLElement = host): HTMLElement {
      const el = div({tabIndex: 0})
      parent.append(el)
      return el
    }

    function press(target: EventTarget, key: string, init: KeyboardEventInit = {}): {keydown: KeyboardEvent, keyup: KeyboardEvent} {
      const options = {key, bubbles: true, composed: true, cancelable: true, ...init}
      const keydown = new KeyboardEvent("keydown", options)
      target.dispatchEvent(keydown)
      const keyup = new KeyboardEvent("keyup", options)
      target.dispatchEvent(keyup)
      return {keydown, keyup}
    }

    function type(target: EventTarget, keys: string): void {
      for (const key of keys) {
        const shiftKey = key == ":" || key == "_" || ("A" <= key && key <= "Z")
        press(target, key, {shiftKey})
      }
    }

    async function wait_for_commands(): Promise<void> {
      await new Promise((resolve) => setTimeout(resolve, 0))
    }

    function recorder() {
      const calls: string[] = []
      const action = (name: string) => () => { calls.push(name) }
      return {calls, action}
    }

    it("should execute bindings of scopes containing the event's target", () => {
      const {calls, action} = recorder()
      const el0 = element()
      const el1 = element()
      scope({el: el0, bindings: [{keys: ["x"], action: action("el0")}]})
      scope({el: el1, bindings: [{keys: ["x"], action: action("el1")}]})

      press(el0, "x")
      press(el1, "x")
      press(host, "x")
      expect(calls).to.be.equal(["el0", "el1"])
    })

    it("should support targets in shadow DOM", () => {
      const {calls, action} = recorder()
      const el = element()
      const shadow = el.attachShadow({mode: "open"})
      const inner = div()
      shadow.append(inner)
      scope({el, bindings: [{keys: ["x"], action: action("el")}]})

      press(inner, "x")
      expect(calls).to.be.equal(["el"])
    })

    it("should prefer inner scopes unless outer bindings have higher priority", () => {
      const {calls, action} = recorder()
      const outer = element()
      const inner = element(outer)
      scope({
        el: outer,
        bindings: [
          {keys: ["x"], action: action("outer x")},
          {keys: ["y"], priority: 1, action: action("outer y")},
        ],
      })
      scope({
        el: inner,
        bindings: [
          {keys: ["x"], action: action("inner x")},
          {keys: ["y"], action: action("inner y")},
        ],
      })

      press(inner, "x")
      press(inner, "y")
      press(outer, "x")
      expect(calls).to.be.equal(["inner x", "outer y", "outer x"])
    })

    it("should always execute document bindings, preferring the target's document", () => {
      const {calls, action} = recorder()
      const doc0 = new Document()
      const doc1 = new Document()
      const el1 = element()
      scope({document: doc0, bindings: [{keys: ["Ctrl+x"], action: action("doc0")}]})
      scope({document: doc1, bindings: [{keys: ["Ctrl+x"], action: action("doc1")}]})
      scope({el: el1, document: doc1})

      press(host, "x", {ctrlKey: true})
      press(document.body, "x", {ctrlKey: true})
      press(el1, "x", {ctrlKey: true})
      expect(calls).to.be.equal(["doc0", "doc0", "doc1"])
    })

    it("should consume matched key strokes and leave others untouched", () => {
      const {calls, action} = recorder()
      const el = element()
      scope({el, bindings: [{keys: ["x"], action: action("x")}]})

      const seen: string[] = []
      el.addEventListener("keydown", (event) => seen.push(`down ${event.key}`))
      el.addEventListener("keyup", (event) => seen.push(`up ${event.key}`))

      const x = press(el, "x")
      const y = press(el, "y")
      expect(calls).to.be.equal(["x"])
      expect(x.keydown.defaultPrevented).to.be.true
      expect(y.keydown.defaultPrevented).to.be.false
      expect(seen).to.be.equal(["down y", "up y"])
    })

    it("should skip disabled bindings and bindings of unavailable commands", () => {
      const {calls, action} = recorder()
      const el = element()
      const commands = new CommandRegistry()
      commands.register({name: "unavailable", description: "", when: () => false, execute: () => { calls.push("unavailable") }, origin: new Document()})
      scope({
        el,
        commands,
        bindings: [
          {keys: ["x"], priority: 2, when: () => false, action: action("disabled")},
          {keys: ["x"], priority: 1, command: "unavailable"},
          {keys: ["x"], priority: 0, action: action("enabled")},
          {keys: ["y"], when: () => false, action: action("y")},
        ],
      })

      press(el, "x")
      const y = press(el, "y")
      expect(calls).to.be.equal(["enabled"])
      expect(y.keydown.defaultPrevented).to.be.false
    })

    it("should execute commands with arguments", async () => {
      const calls: unknown[] = []
      const el = element()
      const commands = new CommandRegistry()
      commands.register({name: "cmd", description: "", args: [{name: "a", type: Int}], execute: (args) => { calls.push(args) }, origin: new Document()})
      scope({el, commands, bindings: [{keys: ["x"], command: "cmd", args: {a: 1}}]})

      press(el, "x")
      await wait_for_commands()
      expect(calls).to.be.equal([{a: 1}])
    })

    it("should support key sequences", () => {
      const {calls, action} = recorder()
      const el = element()
      const feedback = new Feedback()
      scope({
        el,
        feedback,
        bindings: [
          {keys: ["g", "g"], action: action("g g")},
          {keys: ["g", "h"], action: action("g h")},
        ],
      })

      type(el, "gg")
      type(el, "gh")
      expect(calls).to.be.equal(["g g", "g h"])
      expect(dispatcher.is_pending).to.be.false
      expect(feedback.strokes).to.be.equal(["g ", "", "g ", ""])
    })

    it("should cancel key sequences with Escape and notify about unknown ones", () => {
      const {calls, action} = recorder()
      const el = element()
      const feedback = new Feedback()
      scope({el, feedback, bindings: [{keys: ["g", "g"], action: action("g g")}]})

      type(el, "g")
      expect(dispatcher.is_pending).to.be.true
      const escape = press(el, "Escape")
      expect(escape.keydown.defaultPrevented).to.be.true
      expect(dispatcher.is_pending).to.be.false

      const g = press(el, "g")
      const x = press(el, "x")
      expect(g.keydown.defaultPrevented).to.be.true
      expect(x.keydown.defaultPrevented).to.be.true
      expect(dispatcher.is_pending).to.be.false

      expect(calls).to.be.equal([])
      expect(feedback.messages).to.be.equal(["unknown key sequence: g x"])
    })

    it("should not dispatch key strokes without modifiers in editable elements", () => {
      const {calls, action} = recorder()
      const el = element()
      const text = input({type: "text"})
      el.append(text)
      scope({
        el,
        bindings: [
          {keys: ["x"], action: action("x")},
          {keys: ["X"], action: action("X")},
          {keys: ["Ctrl+x"], action: action("Ctrl+x")},
          {keys: ["Alt+x"], action: action("Alt+x")},
        ],
      })

      press(text, "x")
      press(text, "X", {shiftKey: true})
      press(text, "x", {ctrlKey: true})
      press(text, "x", {altKey: true})
      expect(calls).to.be.equal(["Ctrl+x", "Alt+x"])
    })

    it("should support the command line", async () => {
      const calls: string[] = []
      const el = element()
      const feedback = new Feedback()
      const commands = new CommandRegistry()
      commands.register({name: "do_it", description: "", execute: () => { calls.push("do_it") }, origin: new Document()})
      scope({el, commands, feedback})

      type(el, ":do_it")
      expect(feedback.strokes.at(-1)).to.be.equal(":do_it")
      press(el, "Enter")
      type(el, ":unknown")
      press(el, "Enter")
      type(el, ":xy")
      press(el, "Backspace")
      press(el, "Escape")
      await wait_for_commands()

      expect(calls).to.be.equal(["do_it"])
      expect(feedback.messages).to.be.equal(["unknown command 'unknown'"])
      expect(feedback.strokes.slice(-3)).to.be.equal([":xy", ":x", ""])
      expect(dispatcher.is_pending).to.be.false
    })

    it("should stop listening when all scopes are unregistered", () => {
      const {calls, action} = recorder()
      const el = element()
      scope({el, bindings: [{keys: ["x"], action: action("x")}]})
      for (const unregister of unregisters) {
        unregister()
      }

      const x = press(el, "x")
      expect(calls).to.be.equal([])
      expect(x.keydown.defaultPrevented).to.be.false
    })
  })
})
