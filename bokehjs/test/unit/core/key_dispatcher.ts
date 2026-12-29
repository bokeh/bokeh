import {expect} from "#framework/assertions"

import {KeyDispatcher, is_editable} from "@bokehjs/core/key_dispatcher"
import type {KeyScope, KeyFeedback} from "@bokehjs/core/key_dispatcher"
import type {InternalKeyBinding} from "@bokehjs/core/keyboard"
import {platform} from "@bokehjs/core/keyboard"
import {CommandRegistry} from "@bokehjs/core/commands"
import {Int} from "@bokehjs/core/kinds"
import {Document} from "@bokehjs/document"
import {div, input} from "@bokehjs/core/dom"
import {display} from "#framework/layouts"
import {XYPlot} from "@bokehjs/models/plots/xy_plot"
import {Range1d} from "@bokehjs/models/ranges/range1d"
import {Row} from "@bokehjs/models/layouts/row"
import {Div} from "@bokehjs/models/widgets/div"
import {KeyBinding} from "@bokehjs/models/ui/key_binding"
import {CustomJS} from "@bokehjs/models/callbacks/customjs"
import {mount} from "@bokehjs/embed/mount"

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

    it("should consume matched key strokes and pass others to the innermost scope", () => {
      const {calls, action} = recorder()
      const outer = element()
      const inner = div()
      outer.append(inner)

      const seen: string[] = []
      const outer_scope = scope({el: outer, bindings: []})
      outer_scope.on_key = (event) => seen.push(`outer ${event.type} ${event.key}`)
      const inner_scope = scope({el: inner, bindings: [{keys: ["x"], action: action("x")}]})
      inner_scope.on_key = (event) => seen.push(`${event.type} ${event.key}`)

      const x = press(inner, "x")
      const y = press(inner, "y")
      const shift = press(inner, "Shift", {shiftKey: true})
      expect(calls).to.be.equal(["x"])
      expect(x.keydown.defaultPrevented).to.be.true
      expect(x.keyup.defaultPrevented).to.be.true
      expect(y.keydown.defaultPrevented).to.be.false
      expect(shift.keydown.defaultPrevented).to.be.false
      expect(seen).to.be.equal(["keydown y", "keyup y", "keydown Shift", "keyup Shift"])
    })

    it("should ignore key strokes handled by components", () => {
      const {calls, action} = recorder()
      const el = element()
      const component = div()
      el.append(component)
      component.addEventListener("keydown", (event) => event.preventDefault())

      const seen: string[] = []
      const el_scope = scope({el, bindings: [{keys: ["x"], action: action("x")}]})
      el_scope.on_key = (event) => seen.push(`${event.type} ${event.key}`)

      press(component, "x")
      expect(calls).to.be.equal([])
      expect(seen).to.be.equal(["keyup x"])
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

    it("should support key sequences starting with a modifier", () => {
      const {calls, action} = recorder()
      const el = element()
      const feedback = new Feedback()
      scope({
        el,
        feedback,
        bindings: [
          {keys: ["Ctrl+g", "g"], action: action("Ctrl+g g")},
          {keys: ["Ctrl+g", "h"], action: action("Ctrl+g h")},
        ],
      })

      press(el, "g", {ctrlKey: true})
      expect(dispatcher.is_pending).to.be.true
      press(el, "g")
      press(el, "g", {ctrlKey: true})
      press(el, "h")
      expect(calls).to.be.equal(["Ctrl+g g", "Ctrl+g h"])
      expect(dispatcher.is_pending).to.be.false
      expect(feedback.strokes).to.be.equal(["Ctrl+g ", "", "Ctrl+g ", ""])
    })

    it("should abandon key sequences on other keys and dispatch them as usual", () => {
      const {calls, action} = recorder()
      const el = element()
      const feedback = new Feedback()
      scope({
        el,
        feedback,
        bindings: [
          {keys: ["Ctrl+g", "g"], action: action("Ctrl+g g")},
          {keys: ["x"], action: action("x")},
        ],
      })

      press(el, "g", {ctrlKey: true})
      const x = press(el, "x")
      expect(x.keydown.defaultPrevented).to.be.true
      expect(dispatcher.is_pending).to.be.false

      press(el, "g", {ctrlKey: true})
      const escape = press(el, "Escape")
      expect(escape.keydown.defaultPrevented).to.be.false
      expect(dispatcher.is_pending).to.be.false

      expect(calls).to.be.equal(["x"])
      expect(feedback.messages).to.be.equal(["unknown key sequence: Ctrl+g Escape"])
    })

    it("should not dispatch key strokes used for editing text in editable elements", () => {
      const {calls, action} = recorder()
      const el = element()
      const text = input({type: "text"})
      el.append(text)
      scope({
        el,
        bindings: [
          {keys: ["k"], action: action("k")},
          {keys: ["K"], action: action("K")},
          {keys: ["Ctrl+k"], action: action("Ctrl+k")},
          {keys: ["Alt+k"], action: action("Alt+k")},
          {keys: ["Ctrl+x"], action: action("Ctrl+x")},
          {keys: ["Ctrl+Shift+z"], action: action("Ctrl+Shift+z")},
        ],
      })

      const mac = platform.mac
      platform.mac = false
      try {
        press(text, "k", {code: "KeyK"})
        press(text, "K", {code: "KeyK", shiftKey: true})
        press(text, "k", {code: "KeyK", ctrlKey: true})
        press(text, "k", {code: "KeyK", altKey: true})
        press(text, "x", {code: "KeyX", ctrlKey: true})
        press(text, "Z", {code: "KeyZ", ctrlKey: true, shiftKey: true})
        press(el, "x", {code: "KeyX", ctrlKey: true})
      } finally {
        platform.mac = mac
      }
      expect(calls).to.be.equal(["Ctrl+k", "Alt+k", "Ctrl+x"])
    })

    it("should not dispatch Option or Control without Command in editable elements on macOS", () => {
      const {calls, action} = recorder()
      const el = element()
      const text = input({type: "text"})
      el.append(text)
      scope({
        el,
        bindings: [
          {keys: ["Ctrl+k"], action: action("Ctrl+k")},
          {keys: ["Alt+k"], action: action("Alt+k")},
          {keys: ["Mod+k"], action: action("Mod+k")},
          {keys: ["Mod+c"], action: action("Mod+c")},
        ],
      })

      const mac = platform.mac
      platform.mac = true
      try {
        press(text, "k", {code: "KeyK", ctrlKey: true})
        press(text, "˚", {code: "KeyK", altKey: true})
        press(text, "k", {code: "KeyK", metaKey: true})
        press(text, "c", {code: "KeyC", metaKey: true})
        press(el, "k", {code: "KeyK", ctrlKey: true})
        press(el, "˚", {code: "KeyK", altKey: true})
      } finally {
        platform.mac = mac
      }
      expect(calls).to.be.equal(["Mod+k", "Ctrl+k", "Alt+k"])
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

  describe("with mounted documents", () => {
    function press(target: EventTarget, key: string, init: KeyboardEventInit = {}): KeyboardEvent {
      const keydown = new KeyboardEvent("keydown", {key, bubbles: true, composed: true, cancelable: true, ...init})
      target.dispatchEvent(keydown)
      target.dispatchEvent(new KeyboardEvent("keyup", {key, bubbles: true, composed: true, cancelable: true, ...init}))
      return keydown
    }

    function plot(attrs: Partial<XYPlot.Attrs> = {}): XYPlot {
      return XYPlot.create({
        x_range: Range1d.create({start: 0, end: 10}),
        y_range: Range1d.create({start: 0, end: 10}),
        width: 200,
        height: 200,
        ...attrs,
      })
    }

    it("should execute document's key bindings anywhere on the page with the document as the object", async () => {
      const objects: unknown[] = []
      const p = plot()
      const text = Div.create({text: "text"})
      const doc = new Document({roots: [Row.create({children: [p, text]})]})
      doc.config.key_bindings = [KeyBinding.create({keys: "Ctrl+x", action: (obj) => { objects.push(obj) }})]
      const {views: [view]} = await display(doc)

      const plot_view = view.owner.get_one(p)
      const text_view = view.owner.get_one(text)

      press(plot_view.canvas_view.events_el, "x", {ctrlKey: true})
      press(text_view.shadow_el, "x", {ctrlKey: true})
      press(document.body, "x", {ctrlKey: true})

      expect(objects).to.be.equal([doc, doc, doc])
    })

    it("should prefer plot's key bindings over document's key bindings", async () => {
      const calls: string[] = []
      const p = plot({key_bindings: [KeyBinding.create({keys: "Ctrl+x", action: () => { calls.push("plot") }})]})
      const doc = new Document({roots: [p]})
      doc.config.key_bindings = [KeyBinding.create({keys: "Ctrl+x", action: () => { calls.push("document") }})]
      const {views: [view]} = await display(doc)

      const plot_view = view.owner.get_one(p)
      press(plot_view.canvas_view.events_el, "x", {ctrlKey: true})
      press(document.body, "x", {ctrlKey: true})

      expect(calls).to.be.equal(["plot", "document"])
    })

    it("should support key bindings added after the document was mounted", async () => {
      const calls: string[] = []
      const doc = new Document({roots: [plot()]})
      await display(doc)

      const when = CustomJS.create({code: "export default () => true"})
      const binding = KeyBinding.create({keys: "Ctrl+x", when, action: () => { calls.push("added") }})
      doc.config.key_bindings = [binding]
      await binding.compile()

      press(document.body, "x", {ctrlKey: true})
      expect(calls).to.be.equal(["added"])
    })

    it("should stop executing document's key bindings after the document was unmounted", async () => {
      const calls: string[] = []
      const doc = new Document({roots: [plot()]})
      doc.config.key_bindings = [KeyBinding.create({keys: "Ctrl+x", action: () => { calls.push("document") }})]
      const el = div()
      document.body.append(el)
      try {
        const mounted = mount(doc, el)
        await mounted.ready
        press(document.body, "x", {ctrlKey: true})
        await mounted.dispose()
        const keydown = press(document.body, "x", {ctrlKey: true})
        expect(calls).to.be.equal(["document"])
        expect(keydown.defaultPrevented).to.be.false
      } finally {
        el.remove()
      }
    })
  })
})
