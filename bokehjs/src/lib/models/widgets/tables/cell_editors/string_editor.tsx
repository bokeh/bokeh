import type * as p from "core/properties"
import type {StyleSheetLike} from "core/dom"
import type {VNode} from "core/vdom"
import {Combobox, CompletionsCommon, completions_of} from "../../completions"
import {isArray} from "core/util/types"
import type {Item} from "../definitions"
import {CellEditor, CellEditorView} from "./cell_editor"
import type {EditorInputProps} from "./cell_editor"
import {InputButton} from "ui/input_button"

import dropdown_css from "styles/dropdown.css"
import completions_css from "styles/completions.css"

export class StringEditorView extends CellEditorView {
  declare model: StringEditor

  declare inputEl: HTMLInputElement

  override get emptyValue(): string {
    return ""
  }

  override stylesheets(): StyleSheetLike[] {
    return [...super.stylesheets(), dropdown_css, InputButton.stylesheet, completions_css]
  }

  protected input({ref}: EditorInputProps): VNode {
    const {
      completions,
      case_sensitive,
      ignore_diacritics,
      search_strategy,
      min_characters,
      max_completions,
      dropdown_button,
      search_buttons,
    } = this.model
    return (
      <Combobox
        tr={(msgid, options) => this.tr(msgid, options)}
        input_ref={ref}
        completions={completions_of(this.model)}
        // Without completions this is a plain input, but always the same element, so
        // that changing completions doesn't affect an edit in progress.
        enabled={!isArray(completions) || completions.length != 0}
        case_sensitive={case_sensitive}
        ignore_diacritics={ignore_diacritics}
        search_strategy={search_strategy}
        min_characters={min_characters}
        max_completions={max_completions}
        toggle={dropdown_button}
        search_buttons={search_buttons}
        on_case_sensitive={(value) => this.model.case_sensitive = value}
        on_ignore_diacritics={(value) => this.model.ignore_diacritics = value}
        on_search_strategy={(value) => this.model.search_strategy = value}
        top_layer={true} // SlickGrid clips the contents of cells
      />
    )
  }

  override renderEditor(): void {
    this.inputEl.focus()
    this.inputEl.select()
  }

  override loadValue(item: Item): void {
    super.loadValue(item)
    this.inputEl.defaultValue = this.defaultValue
    this.inputEl.select()
  }
}

export namespace StringEditor {
  export type Attrs = p.AttrsOf<Props>

  export type Props = CellEditor.Props & CompletionsCommon.Props
}

export interface StringEditor extends StringEditor.Attrs {}

export class StringEditor extends CellEditor {
  declare properties: StringEditor.Props
  declare __view_type__: StringEditorView

  static {
    this.prototype.default_view = StringEditorView

    this.define<StringEditor.Props>(CompletionsCommon)
    this.override<StringEditor.Props>({
      min_characters: 0,
      dropdown_button: true,
      search_buttons: [],
    })
  }
}
