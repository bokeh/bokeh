import {expect} from "#framework/assertions"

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
