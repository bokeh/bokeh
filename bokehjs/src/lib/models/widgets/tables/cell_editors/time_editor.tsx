import type * as p from "core/properties"
import type {VNode} from "core/vdom"
import {CellEditor, CellEditorView} from "./cell_editor"
import type {EditorInputProps} from "./cell_editor"

export class TimeEditorView extends CellEditorView {
  declare model: TimeEditor

  declare inputEl: HTMLInputElement

  protected input(props: EditorInputProps): VNode {
    return <input type="text" {...props}/>
  }
}

export namespace TimeEditor {
  export type Attrs = p.AttrsOf<Props>

  export type Props = CellEditor.Props
}

export interface TimeEditor extends TimeEditor.Attrs {}

export class TimeEditor extends CellEditor {
  declare properties: TimeEditor.Props
  declare __view_type__: TimeEditorView

  static {
    this.prototype.default_view = TimeEditorView
  }
}
