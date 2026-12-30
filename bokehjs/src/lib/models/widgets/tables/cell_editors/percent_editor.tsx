import type * as p from "core/properties"
import type {VNode} from "core/vdom"
import {CellEditor, CellEditorView} from "./cell_editor"
import type {EditorInputProps} from "./cell_editor"

export class PercentEditorView extends CellEditorView {
  declare model: PercentEditor

  declare inputEl: HTMLInputElement

  protected input(props: EditorInputProps): VNode {
    return <input type="text" {...props}/>
  }
}

export namespace PercentEditor {
  export type Attrs = p.AttrsOf<Props>

  export type Props = CellEditor.Props
}

export interface PercentEditor extends PercentEditor.Attrs {}

export class PercentEditor extends CellEditor {
  declare properties: PercentEditor.Props
  declare __view_type__: PercentEditorView

  static {
    this.prototype.default_view = PercentEditorView
  }
}
