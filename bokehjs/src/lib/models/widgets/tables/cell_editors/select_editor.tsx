import type * as p from "core/properties"
import type {VNode} from "core/vdom"
import {CellEditor, CellEditorView} from "./cell_editor"
import type {EditorInputProps} from "./cell_editor"

export class SelectEditorView extends CellEditorView {
  declare model: SelectEditor

  declare inputEl: HTMLSelectElement

  protected input(props: EditorInputProps): VNode {
    return (
      <select {...props}>
        {this.model.options.map((opt) => <option value={opt}>{opt}</option>)}
      </select>
    )
  }

  override renderEditor(): void {
    this.focus()
  }
}

export namespace SelectEditor {
  export type Attrs = p.AttrsOf<Props>

  export type Props = CellEditor.Props & {
    options: p.Property<string[]>
  }
}

export interface SelectEditor extends SelectEditor.Attrs {}

export class SelectEditor extends CellEditor {
  declare properties: SelectEditor.Props
  declare __view_type__: SelectEditorView

  static {
    this.prototype.default_view = SelectEditorView
    this.define<SelectEditor.Props>(({List, Str}) => ({
      options: [ List(Str), [] ],
    }))
  }
}
