import type * as p from "core/properties"
import type {VNode} from "core/vdom"
import {CellEditor, CellEditorView} from "./cell_editor"
import type {EditorInputProps} from "./cell_editor"

import {useLayoutEffect} from "preact/hooks"

export class SelectEditorView extends CellEditorView {
  declare model: SelectEditor

  declare inputEl: HTMLSelectElement

  protected input(props: EditorInputProps): VNode {
    const {options} = this.model

    // Changing options of a `<select>` may change which one is chosen, so keep the
    // one chosen before, or if it's gone, then the value being edited.
    const input_el = this.inputEl as HTMLSelectElement | undefined // not set on the first render
    const chosen = input_el?.value
    useLayoutEffect(() => {
      const {inputEl} = this
      if (chosen != null) {
        inputEl.value = chosen
        if (inputEl.selectedIndex == -1) {
          inputEl.value = this.defaultValue
        }
      }
    }, [options])

    return (
      <select {...props}>
        {options.map((opt) => <option value={opt}>{opt}</option>)}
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
