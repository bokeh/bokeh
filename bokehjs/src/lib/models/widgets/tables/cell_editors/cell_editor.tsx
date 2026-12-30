import type * as p from "core/properties"
import type {StyleSheetLike} from "core/dom"
import type {VNode} from "core/vdom"
import {UIComponent} from "core/vdom"
import {DOMComponentView} from "core/dom_view"
import {Model} from "../../../../model"
import type {Item} from "../definitions"
import {DTINDEX_NAME} from "../definitions"

import tables_css, * as tables from "styles/widgets/tables.css"

import type {TargetedKeyboardEvent} from "preact"

/**
 * Props of an editor's input element, which connect it to the editor.
 */
export type EditorInputProps = {
  ref: (el: EditorInput | null) => void
}

type EditorInput = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement

export abstract class CellEditorView extends DOMComponentView {
  declare model: CellEditor

  defaultValue: any

  get emptyValue(): any {
    return null
  }

  /** The input element, rendered by `input()`. */
  declare inputEl: EditorInput

  protected args: any

  /**
   * Renders the input element, which has to be given `props`.
   */
  protected abstract input(props: EditorInputProps): VNode

  constructor(options: any) {
    const {model, parent} = options.column
    super({model, parent, ...options})
    this.args = options
    this.initialize() // XXX: no build_views()
    this.render()     // XXX: this isn't governed by layout
  }

  override initialize(): void {
    super.initialize()
    this.defaultValue = null
  }

  override async lazy_initialize(): Promise<void> {
    throw new Error("unsupported")
  }

  override css_classes(): string[] {
    return super.css_classes().concat(tables.cell_editor)
  }

  override stylesheets(): StyleSheetLike[] {
    return [...super.stylesheets(), tables_css]
  }

  // Stable, so that preact doesn't call it on every render.
  protected readonly _input_ref = (el: EditorInput | null): void => {
    if (el != null) {
      this.inputEl = el
    }
  }

  // Keep the cursor's navigation keys in the editor, instead of moving to another cell.
  // Also these pressed on other elements than the input, e.g. its buttons.
  protected readonly _key_down = (event: TargetedKeyboardEvent<HTMLElement>): void => {
    switch (event.key) {
      case "ArrowLeft":
      case "ArrowRight":
      case "ArrowUp":
      case "ArrowDown":
      case "PageUp":
      case "PageDown": {
        event.stopPropagation()
        break
      }
    }
  }

  override component(): VNode {
    const input = this.input({ref: this._input_ref})
    return (
      <UIComponent parent={this.resolved_props}>
        <div class={tables.cell_editor_content} onKeyDown={this._key_down}>{input}</div>
      </UIComponent>
    )
  }

  override render(): void {
    this.args.container.append(this.el) // vDOM is rendered in place of this element
    super.render() // renders synchronously, so `inputEl` is available here
    this.renderEditor()
  }

  renderEditor(): void {}

  destroy(): void {
    this.remove()
  }

  focus(): void {
    this.inputEl.focus()
  }

  show(): void {}

  hide(): void {}

  position(): any {}

  getValue(): any {
    return this.inputEl.value
  }

  setValue(val: any): void {
    this.inputEl.value = val
  }

  serializeValue(): any {
    return this.getValue()
  }

  isValueChanged(): boolean {
    return !(this.getValue() == "" && this.defaultValue == null) && this.getValue() !== this.defaultValue
  }

  applyValue(item: Item, state: any): void {
    const grid_data = this.args.grid.getData()
    const offset = grid_data.index.indexOf(item[DTINDEX_NAME])
    grid_data.setField(offset, this.args.column.field, state)
  }

  loadValue(item: Item): void {
    const value = item[this.args.column.field]
    this.defaultValue = value ?? this.emptyValue
    this.setValue(this.defaultValue)
  }

  validateValue(value: any): any {
    if (this.args.column.validator) {
      const result = this.args.column.validator(value)
      if (!result.valid) {
        return result
      }
    }

    return {valid: true, msg: null}
  }

  validate(): any {
    return this.validateValue(this.getValue())
  }
}

export namespace CellEditor {
  export type Attrs = p.AttrsOf<Props>

  export type Props = Model.Props
}

export interface CellEditor extends CellEditor.Attrs {}

export abstract class CellEditor extends Model {
  declare properties: CellEditor.Props
  declare __view_type__: CellEditorView
}
