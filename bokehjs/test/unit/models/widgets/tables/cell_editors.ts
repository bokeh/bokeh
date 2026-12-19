import {expect, expect_not_null} from "#framework/assertions"

import {
  CheckboxEditor,
  CheckboxEditorView,
  IntEditor,
  IntEditorView,
  SelectEditor,
  SelectEditorView,
  StringEditor,
  StringEditorView,
} from "@bokehjs/models/widgets/tables/cell_editors"
import {CustomJS} from "@bokehjs/models/callbacks"

// Preact re-renders components asynchronously after their signals change.
async function rendered(): Promise<void> {
  await new Promise((resolve) => setTimeout(resolve))
}

describe("StringEditor", () => {
  function create_editor(completions: string[] | CustomJS, attrs: Partial<StringEditor.Attrs> = {}) {
    const model = StringEditor.create({completions, ...attrs})
    const container = document.createElement("div")
    document.body.append(container)
    const editor = new StringEditorView({column: {model, parent: null}, container})
    const input_el = editor.inputEl
    const keydown = (key: string) => {
      const event = new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true})
      input_el.dispatchEvent(event)
      return event
    }
    const type = (value: string) => {
      input_el.value = value
      input_el.dispatchEvent(new Event("input"))
    }
    const options = () => [...editor.shadow_el.querySelectorAll("[role=option]")].map((el) => el.textContent)
    const cleanup = () => {
      editor.remove()
      container.remove()
    }
    return {model, editor, input_el, keydown, type, options, cleanup}
  }

  it("should not offer completions without any", () => {
    const {input_el, editor, cleanup} = create_editor([])
    try {
      expect(input_el.getAttribute("role")).to.be.null
      expect(editor.shadow_el.querySelector("[role=listbox]")).to.be.null
    } finally {
      cleanup()
    }
  })

  it("should keep an edit in progress when completions are added or removed", async () => {
    const {model, editor, input_el, type, options, cleanup} = create_editor([])
    try {
      type("typed")
      input_el.setSelectionRange(1, 3)
      for (const completions of [["abc"], []]) {
        model.completions = completions
        await rendered()
        expect(input_el.getAttribute("role")).to.be.equal(completions.length != 0 ? "combobox" : null)
        expect(editor.shadow_el.querySelector("[role=listbox]") != null).to.be.equal(completions.length != 0)
        expect(editor.inputEl).to.be.equal(input_el)
        expect(editor.shadow_el.activeElement).to.be.equal(input_el)
        expect(editor.getValue()).to.be.equal("typed")
        expect([input_el.selectionStart, input_el.selectionEnd]).to.be.equal([1, 3])
      }
      model.completions = ["abc"]
      await rendered()
      type("a")
      await rendered()
      expect(options()).to.be.equal(["abc"])
    } finally {
      cleanup()
    }
  })

  it("should offer filtered completions in a top layer listbox", async () => {
    const {editor, input_el, type, options, cleanup} = create_editor(["San Diego", "San Jose", "Boston"])
    try {
      expect(input_el.getAttribute("role")).to.be.equal("combobox")
      type("san")
      await rendered()
      expect(options()).to.be.equal(["San Diego", "San Jose"])
      const menu_el = editor.shadow_el.querySelector<HTMLElement>("[role=listbox]")
      expect_not_null(menu_el)
      expect(menu_el.matches(":popover-open")).to.be.true
      expect(input_el.getAttribute("aria-expanded")).to.be.equal("true")
    } finally {
      cleanup()
    }
  })

  it("should support completions provided by CustomJS", async () => {
    const completions = CustomJS.create({code: "return Promise.resolve(['San Diego', 'San Jose', 'Boston'])"})
    const {model, type, options, cleanup} = create_editor(completions)
    try {
      type("san")
      await rendered()
      await rendered()
      expect(options()).to.be.equal(["San Diego", "San Jose"])
      expect(model.completions).to.be.equal(completions)
    } finally {
      cleanup()
    }
  })

  it("should support search_buttons", async () => {
    const {model, editor, type, options, cleanup} = create_editor(["San Diego", "San Jose", "Boston"])
    try {
      const buttons = () => editor.shadow_el.querySelectorAll<HTMLButtonElement>("button[aria-label='Match case'], button[data-strategy]")
      expect(buttons().length).to.be.equal(0)
      model.search_buttons = ["case_sensitive", "search_strategy"]
      await rendered()
      const [case_el, strategy_el] = buttons()
      expect(case_el.getAttribute("aria-pressed")).to.be.equal("false")

      type("jose")
      await rendered()
      expect(options()).to.be.equal(["San Jose"])

      strategy_el.click()
      await rendered()
      expect(model.search_strategy).to.be.equal("starts_with")
      expect(options()).to.be.equal([])

      type("san")
      await rendered()
      expect(options()).to.be.equal(["San Diego", "San Jose"])

      case_el.click()
      await rendered()
      expect(model.case_sensitive).to.be.true
      expect(options()).to.be.equal([])
    } finally {
      cleanup()
    }
  })

  it("should mark the typed text in completions, regardless of its case", async () => {
    const {editor, type, cleanup} = create_editor(["San Diego", "Pisa", "Boston"])
    try {
      type("sa")
      await rendered()
      const marks = [...editor.shadow_el.querySelectorAll("[role=option] mark")].map((el) => el.textContent)
      expect(marks).to.be.equal(["Sa", "sa"])
    } finally {
      cleanup()
    }
  })

  it("should open all completions with ArrowDown and select with Enter, without leaking keys", async () => {
    const {input_el, keydown, options, cleanup} = create_editor(["a", "b", "c"])
    try {
      input_el.value = ""
      expect(keydown("ArrowDown").defaultPrevented).to.be.true
      await rendered()
      expect(options()).to.be.equal(["a", "b", "c"])
      keydown("ArrowDown")
      expect(keydown("Enter").defaultPrevented).to.be.true
      expect(input_el.value).to.be.equal("b")
      await rendered()
      expect(input_el.getAttribute("aria-expanded")).to.be.equal("false")
      // With the list hidden, Enter is left to SlickGrid (commits the edit).
      expect(keydown("Enter").defaultPrevented).to.be.false
    } finally {
      cleanup()
    }
  })

  it("should hide completions with Escape before cancelling the edit", async () => {
    const {input_el, keydown, type, cleanup} = create_editor(["a", "b"])
    try {
      type("a")
      await rendered()
      expect(input_el.getAttribute("aria-expanded")).to.be.equal("true")
      expect(keydown("Escape").defaultPrevented).to.be.true
      await rendered()
      expect(input_el.getAttribute("aria-expanded")).to.be.equal("false")
      expect(keydown("Escape").defaultPrevented).to.be.false
    } finally {
      cleanup()
    }
  })

  it("should keep the highlighted completion visible when navigating with the keyboard", async () => {
    const completions = Array.from({length: 30}, (_, i) => `city ${i}`)
    const {editor, keydown, cleanup} = create_editor(completions)
    try {
      for (let i = 0; i < 20; i++) {
        keydown("ArrowDown")
      }
      await rendered()
      const menu_el = editor.shadow_el.querySelector<HTMLElement>("[role=listbox]")
      const active_el = editor.shadow_el.querySelector<HTMLElement>("[aria-selected=true]")
      expect_not_null(menu_el)
      expect_not_null(active_el)
      expect(active_el.textContent).to.be.equal("city 19")
      expect(menu_el.scrollTop).to.be.above(0)
      const menu_box = menu_el.getBoundingClientRect()
      const active_box = active_el.getBoundingClientRect()
      expect(active_box.top >= menu_box.top && active_box.bottom <= menu_box.bottom).to.be.true
    } finally {
      cleanup()
    }
  })

  it("should not let wheel events over completions reach the table", async () => {
    const {editor, keydown, cleanup} = create_editor(["a", "b"])
    try {
      keydown("ArrowDown")
      await rendered()
      const menu_el = editor.shadow_el.querySelector<HTMLElement>("[role=listbox]")
      expect_not_null(menu_el)
      let leaked = false
      editor.el.addEventListener("wheel", () => leaked = true)
      menu_el.dispatchEvent(new WheelEvent("wheel", {deltaY: 100, bubbles: true, composed: true}))
      expect(leaked).to.be.false
    } finally {
      cleanup()
    }
  })
})

describe("CellEditor", () => {
  type EditorView = SelectEditorView | CheckboxEditorView | IntEditorView | StringEditorView

  function with_editor<T extends EditorView>(create: (options: unknown) => T, fn: (editor: T) => void) {
    const container = document.createElement("div")
    document.body.append(container)
    const editor = create(container)
    try {
      fn(editor)
    } finally {
      editor.destroy()
      container.remove()
    }
  }

  it("should render synchronously into SlickGrid's container and focus the input", () => {
    const model = StringEditor.create()
    with_editor((container) => new StringEditorView({column: {model, parent: null}, container}), (editor) => {
      expect(editor.el.parentElement).to.not.be.null
      expect(editor.shadow_el.activeElement).to.be.equal(editor.inputEl)
    })
  })

  it("should keep cursor's navigation keys in the input", () => {
    const model = StringEditor.create()
    with_editor((container) => new StringEditorView({column: {model, parent: null}, container}), (editor) => {
      let leaked = false
      editor.el.addEventListener("keydown", () => leaked = true)
      editor.inputEl.dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowLeft", bubbles: true, composed: true}))
      expect(leaked).to.be.false
      editor.inputEl.dispatchEvent(new KeyboardEvent("keydown", {key: "Enter", bubbles: true, composed: true}))
      expect(leaked).to.be.true
    })
  })

  it("should keep keys of buttons in the editor, but let Tab move to another cell", () => {
    const model = StringEditor.create({completions: ["a", "b"], search_buttons: ["search_strategy"]})
    with_editor((container) => new StringEditorView({column: {model, parent: null}, container}), (editor) => {
      const leaked: string[] = []
      editor.el.addEventListener("keydown", (event) => leaked.push(event.key))
      const press = (key: string) => {
        const el = editor.shadow_el.activeElement
        el?.dispatchEvent(new KeyboardEvent("keydown", {key, bubbles: true, composed: true}))
      }
      const button_el = editor.shadow_el.querySelector("button[data-strategy]")
      expect_not_null(button_el)

      press("ArrowRight")
      expect(editor.shadow_el.activeElement).to.be.equal(button_el)
      press("Enter")
      press("End")
      press("Home")
      press("ArrowLeft")
      expect(editor.shadow_el.activeElement).to.be.equal(editor.inputEl)
      expect(leaked).to.be.equal([])

      press("Tab")
      press("ArrowRight")
      expect(editor.shadow_el.activeElement).to.be.equal(button_el)
      press("Tab")
      expect(editor.shadow_el.activeElement).to.be.equal(editor.inputEl) // the browser or the grid moves on from here
      expect(leaked).to.be.equal(["Tab", "Tab"])
    })
  })

  it("should keep paging keys of buttons in the editor", () => {
    const model = StringEditor.create({completions: ["a", "b"], search_buttons: ["search_strategy"]})
    with_editor((container) => new StringEditorView({column: {model, parent: null}, container}), (editor) => {
      const leaked: string[] = []
      editor.el.addEventListener("keydown", (event) => leaked.push(event.key))
      for (const el of [editor.inputEl, ...editor.shadow_el.querySelectorAll("button")]) {
        for (const key of ["PageUp", "PageDown"]) {
          el.dispatchEvent(new KeyboardEvent("keydown", {key, bubbles: true, composed: true}))
        }
      }
      expect(leaked).to.be.equal([])
    })
  })

  it("should keep the chosen option of SelectEditor when its options change", async () => {
    const model = SelectEditor.create({options: ["c0", "c1", "c2"]})
    const container = document.createElement("div")
    document.body.append(container)
    const editor = new SelectEditorView({column: {model, parent: null, field: "name"}, container})
    try {
      editor.loadValue({name: "c0"})
      editor.setValue("c2")
      model.options = ["c2", "c0", "c1"]
      await rendered()
      expect([...editor.inputEl.options].map((opt) => opt.value)).to.be.equal(["c2", "c0", "c1"])
      expect(editor.getValue()).to.be.equal("c2")

      // If it's gone, then the value being edited is chosen.
      model.options = ["c1", "c0"]
      await rendered()
      expect(editor.getValue()).to.be.equal("c0")
      expect(editor.isValueChanged()).to.be.false

      // No other option is chosen, if there's neither.
      model.options = ["c1", "c3"]
      await rendered()
      expect(editor.inputEl.selectedIndex).to.be.equal(-1)
    } finally {
      editor.remove()
      container.remove()
    }
  })

  it("should render options of SelectEditor", () => {
    const model = SelectEditor.create({options: ["a", "b", "c"]})
    with_editor((container) => new SelectEditorView({column: {model, parent: null}, container}), (editor) => {
      expect(editor.inputEl.tagName).to.be.equal("SELECT")
      expect([...editor.inputEl.options].map((opt) => opt.value)).to.be.equal(["a", "b", "c"])
    })
  })

  it("should load and serialize values of CheckboxEditor", () => {
    const model = CheckboxEditor.create()
    const column = {model, parent: null, field: "flag"}
    with_editor((container) => new CheckboxEditorView({column, container}), (editor) => {
      editor.loadValue({flag: true})
      expect(editor.inputEl.checked).to.be.true
      editor.inputEl.checked = false
      expect(editor.serializeValue()).to.be.false
    })
  })

  it("should serialize and validate values of IntEditor", () => {
    const model = IntEditor.create()
    with_editor((container) => new IntEditorView({column: {model, parent: null}, container}), (editor) => {
      editor.setValue("12")
      expect(editor.serializeValue()).to.be.equal(12)
      expect(editor.validate().valid).to.be.true
      editor.setValue("1.5")
      expect(editor.validate().valid).to.be.false
    })
  })
})
