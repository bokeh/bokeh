import type * as p from "core/properties"
import type {VNode} from "core/vdom"
import {CellEditor, CellEditorView} from "./cell_editor"
import type {EditorInputProps} from "./cell_editor"

export class TextEditorView extends CellEditorView {
  declare model: TextEditor

  declare inputEl: HTMLTextAreaElement

  protected input(props: EditorInputProps): VNode {
    return <textarea {...props}/>
  }

  override renderEditor(): void {
    this.inputEl.focus()
    this.inputEl.select()
  }
}

export namespace TextEditor {
  export type Attrs = p.AttrsOf<Props>

  export type Props = CellEditor.Props
}

export interface TextEditor extends TextEditor.Attrs {}

export class TextEditor extends CellEditor {
  declare properties: TextEditor.Props
  declare __view_type__: TextEditorView

  static {
    this.prototype.default_view = TextEditorView
  }
}
