import type * as p from "core/properties"
import type {StyleSheetLike} from "core/dom"
import {input, textarea, select, option, div, button} from "core/dom"
import {isInteger, isString} from "core/util/types"
import {clamp} from "core/util/math"
import {unique_id} from "core/util/string"
import {DropPane} from "core/util/panes"
import {fetch_completions} from "../completions"
import {h, render} from "preact"

import {DOMComponentView} from "core/dom_view"
import {Model} from "../../../model"
import type {Item} from "./definitions"
import {DTINDEX_NAME} from "./definitions"

import tables_css, * as tables from "styles/widgets/tables.css"
import dropdown_css, * as dropdown from "styles/dropdown.css"

export abstract class CellEditorView extends DOMComponentView {
  declare model: CellEditor

  defaultValue: any

  get emptyValue(): any {
    return null
  }

  inputEl: HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement

  protected args: any

  protected abstract _createInput(): HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement

  constructor(options: any) {
    const {model, parent} = options.column
    super({model, parent, ...options})
    this.args = options
    this.initialize() // XXX: no build_views()
    this.render()     // XXX: this isn't governed by layout
  }

  override initialize(): void {
    super.initialize()
    this.inputEl = this._createInput()
    this.defaultValue = null
  }

  override async lazy_initialize(): Promise<void> {
    throw new Error("unsupported")
  }

  override css_classes(): string[] {
    return super.css_classes().concat(tables.cell_editor)
  }

  override render(): void {
    this.args.container.append(this.el)
    this.shadow_el.appendChild(this.inputEl)
    this.renderEditor()
    this.disableNavigation()
  }

  renderEditor(): void {}

  disableNavigation(): void {
    // XXX: without cast `event` is of non-specific type `Event`
    (this.inputEl as HTMLElement).addEventListener("keydown", (event) => {
      switch (event.key) {
        case "ArrowLeft":
        case "ArrowRight":
        case "ArrowUp":
        case "ArrowDown":
        case "PageUp":
        case "PageDown": {
          event.stopImmediatePropagation()
          break
        }
      }
    })
  }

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
    this.defaultValue = value != null ? value : this.emptyValue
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

export class StringEditorView extends CellEditorView {
  declare model: StringEditor

  declare inputEl: HTMLInputElement

  declare protected _completions: string[]
  declare protected _menu_host: HTMLDivElement
  declare protected _menu_id: string
  declare protected _toggle: HTMLButtonElement
  declare protected _menu_requested: boolean
  declare protected _hidden: boolean
  declare protected _loading: boolean
  declare protected _hover_index: number
  declare protected _request: AbortController | null

  override get emptyValue(): string {
    return ""
  }

  override stylesheets(): StyleSheetLike[] {
    return [...super.stylesheets(), tables_css, dropdown_css]
  }

  protected _createInput(): HTMLInputElement {
    this._request = null
    this._completions = []
    this._menu_requested = false
    this._hidden = false
    this._loading = false
    this._hover_index = -1
    this._menu_id = unique_id()
    return input({type: "text"})
  }

  override renderEditor(): void {
    this._apply_stylesheets()
    this.el.style.setProperty("--data-table-font-size", "inherit")
    this._toggle = button({type: "button", class: tables.cell_editor_completion_toggle}, "▾")
    this._toggle.setAttribute("aria-label", "Show completions")
    this._toggle.tabIndex = -1
    this._toggle.addEventListener("pointerdown", (event) => event.preventDefault())
    this._toggle.addEventListener("click", () => {
      this._menu_requested = !this._menu_requested
      this._sync_menu()
      this.inputEl.focus()
    })
    this._menu_host = div({class: tables.cell_editor_completion_host})
    const control = div({class: tables.cell_editor_completion}, this.inputEl, this._toggle, this._menu_host)
    this.shadow_el.append(control)
    this._toggle.setAttribute("aria-controls", this._menu_id)

    this._update_completions(this.model.completions_url == null ? this.model.completions : [])
    this.inputEl.addEventListener("input", () => {
      this._menu_requested = this._has_completions()
      void this._refresh_completions()
    })
    this.inputEl.addEventListener("keydown", (event) => {
      switch (event.key) {
        case "ArrowDown":
        case "ArrowUp": {
          if (!this._has_completions()) {
            break
          }
          this._menu_requested = true
          this._sync_menu()
          this._bump_hover(this._hover_index + (event.key == "ArrowDown" ? 1 : -1))
          event.preventDefault()
          event.stopImmediatePropagation()
          break
        }
        case "Enter": {
          if (this._menu_requested && this._hover_index >= 0) {
            this._select_completion(this._completions[this._hover_index])
            event.preventDefault()
            event.stopImmediatePropagation()
          }
          break
        }
        case "Escape": {
          if (this._menu_open()) {
            this._dismiss_menu()
            event.stopImmediatePropagation()
          }
          break
        }
      }
    }, {capture: true})
    this.inputEl.addEventListener("blur", () => {
      this._dismiss_menu()
    })
    window.addEventListener("scroll", () => this._position_menu(), {capture: true, signal: this.abort_signal})
    window.addEventListener("resize", () => this._position_menu(), {signal: this.abort_signal})
    this.connect(this.model.properties.completions.change, () => {
      if (this.model.completions_url == null) {
        void this._refresh_completions()
      }
    })
    this.connect(this.model.properties.completions_url.change, () => {
      this._request?.abort()
      void this._refresh_completions()
    })
    this.inputEl.focus()
    this.inputEl.select()
    void this._refresh_completions()
  }

  override remove(): void {
    this._request?.abort()
    const menu = this._menu_element()
    if (menu?.matches(":popover-open") == true) {
      menu.hidePopover()
    }
    render(null, this._menu_host)
    super.remove()
  }

  override hide(): void {
    this._hidden = true
    this._sync_menu()
  }

  override show(): void {
    this._hidden = false
    this._sync_menu()
  }

  override position(): void {
    this._position_menu()
  }

  protected _menu_element(): HTMLDivElement | null {
    return this.shadow_el.getElementById(this._menu_id) as HTMLDivElement | null
  }

  protected _position_menu(): void {
    const menu = this._menu_element()
    if (menu?.matches(":popover-open") == true) {
      const rect = this.inputEl.getBoundingClientRect()
      menu.style.left = `${rect.left}px`
      menu.style.top = `${rect.bottom}px`
      menu.style.width = `${rect.width}px`
    }
  }

  protected _has_completions(): boolean {
    return this.model.completions_url != null || this.model.completions.length != 0
  }

  protected _menu_open(): boolean {
    return !this._hidden && this._menu_requested && (this._loading || this._completions.length != 0)
  }

  protected _dismiss_menu(): void {
    this._menu_requested = false
    this._sync_menu()
  }

  protected _update_completions(completions: string[]): void {
    this._loading = false
    this._completions = completions
    this._hover_index = -1
    this.inputEl.removeAttribute("aria-activedescendant")
    this._sync_menu()
  }

  protected _select_completion(value: string): void {
    this.inputEl.value = value
    this._menu_requested = false
    this._sync_menu()
    this.inputEl.focus()
    void this._refresh_completions()
  }

  protected _bump_hover(index: number): void {
    const n = this._completions.length
    if (n != 0) {
      this._hover_index = clamp(index, 0, n - 1)
      this._sync_menu()
      this.shadow_el.getElementById(`${this._menu_id}-option-${this._hover_index}`)?.scrollIntoView({block: "nearest"})
    }
  }

  protected _sync_menu(): void {
    const has_completions = this._has_completions()
    this._toggle.hidden = !has_completions
    if (has_completions) {
      this.inputEl.setAttribute("role", "combobox")
      this.inputEl.setAttribute("aria-autocomplete", "list")
      this.inputEl.setAttribute("aria-controls", this._menu_id)
    } else {
      this.inputEl.removeAttribute("role")
      this.inputEl.removeAttribute("aria-autocomplete")
      this.inputEl.removeAttribute("aria-controls")
    }
    const open = this._menu_open()
    const items = this._loading
      ? [h("div", {role: "status"}, "Loading…")]
      : this._completions.map((value, i) => h("div", {
        id: `${this._menu_id}-option-${i}`,
        role: "option",
        "aria-selected": i == this._hover_index,
        class: i == this._hover_index ? dropdown.active : undefined,
        onClick: () => this._select_completion(value),
        onMouseOver: () => this._bump_hover(i),
      }, value))
    render(h(DropPane, {
      open,
      on_dismiss: () => this._dismiss_menu(),
      ignore: this.el,
      on_mouse_down: (event: MouseEvent) => event.preventDefault(),
      popover: "manual",
      class: `${dropdown.menu} ${tables.cell_editor_completion_menu}`,
      id: this._menu_id,
      role: "listbox",
    }, items), this._menu_host)
    const menu = this._menu_element()
    // SlickGrid clips cell contents, so show the pane in the browser's top layer.
    if (open && menu != null && !menu.matches(":popover-open")) {
      menu.showPopover()
    } else if (!open && menu?.matches(":popover-open") == true) {
      menu.hidePopover()
    }
    this._position_menu()
    const expanded = `${open}`
    this._toggle.setAttribute("aria-expanded", expanded)
    if (has_completions) {
      this.inputEl.setAttribute("aria-expanded", expanded)
      if (this._hover_index >= 0 && open) {
        this.inputEl.setAttribute("aria-activedescendant", `${this._menu_id}-option-${this._hover_index}`)
      } else {
        this.inputEl.removeAttribute("aria-activedescendant")
      }
    } else {
      this.inputEl.removeAttribute("aria-expanded")
    }
  }

  protected async _refresh_completions(): Promise<void> {
    this._request?.abort()
    const {completions_url} = this.model
    if (completions_url == null) {
      const term = this.inputEl.value.toLowerCase()
      this._update_completions(this.model.completions.filter((value) => value.toLowerCase().includes(term)))
      return
    }
    this._loading = true
    this._completions = []
    this._hover_index = -1
    this.inputEl.removeAttribute("aria-activedescendant")
    this._sync_menu()
    const request = new AbortController()
    this._request = request
    try {
      const completions = await fetch_completions(completions_url, this.inputEl.value, request.signal)
      if (!request.signal.aborted) {
        this._update_completions(completions)
      }
    } catch (error) {
      if (!request.signal.aborted) {
        console.warn(error)
        this._update_completions([])
      }
    }
  }

  override loadValue(item: Item): void {
    super.loadValue(item)
    this.inputEl.defaultValue = this.defaultValue
    this.inputEl.select()
  }
}

export namespace StringEditor {
  export type Attrs = p.AttrsOf<Props>

  export type Props = CellEditor.Props & {
    completions: p.Property<string[]>
    completions_url: p.Property<string | null>
  }
}

export interface StringEditor extends StringEditor.Attrs {}

export class StringEditor extends CellEditor {
  declare properties: StringEditor.Props
  declare __view_type__: StringEditorView

  static {
    this.prototype.default_view = StringEditorView
    this.define<StringEditor.Props>(({Str, List, Nullable}) => ({
      completions: [ List(Str), [] ],
      completions_url: [ Nullable(Str), null ],
    }))
  }
}

export class TextEditorView extends CellEditorView {
  declare model: TextEditor

  declare inputEl: HTMLTextAreaElement

  protected _createInput(): HTMLTextAreaElement {
    return textarea()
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

export class SelectEditorView extends CellEditorView {
  declare model: SelectEditor

  declare inputEl: HTMLSelectElement

  protected _createInput(): HTMLSelectElement {
    return select()
  }

  override renderEditor(): void {
    for (const opt of this.model.options) {
      this.inputEl.appendChild(option({value: opt}, opt))
    }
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
    this.define<SelectEditor.Props>(({Str, List}) => ({
      options: [ List(Str), [] ],
    }))
  }
}

export class PercentEditorView extends CellEditorView {
  declare model: PercentEditor

  declare inputEl: HTMLInputElement

  protected _createInput(): HTMLInputElement {
    return input({type: "text"})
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

export class CheckboxEditorView extends CellEditorView {
  declare model: CheckboxEditor

  declare inputEl: HTMLInputElement

  protected _createInput(): HTMLInputElement {
    return input({type: "checkbox"})
  }

  override renderEditor(): void {
    this.focus()
  }

  override loadValue(item: Item): void {
    this.defaultValue = !!item[this.args.column.field]
    this.inputEl.checked = this.defaultValue
  }

  override serializeValue(): any {
    return this.inputEl.checked
  }
}

export namespace CheckboxEditor {
  export type Attrs = p.AttrsOf<Props>

  export type Props = CellEditor.Props
}

export interface CheckboxEditor extends CheckboxEditor.Attrs {}

export class CheckboxEditor extends CellEditor {
  declare properties: CheckboxEditor.Props
  declare __view_type__: CheckboxEditorView

  static {
    this.prototype.default_view = CheckboxEditorView
  }
}

export class IntEditorView extends CellEditorView {
  declare model: IntEditor

  declare inputEl: HTMLInputElement

  protected _createInput(): HTMLInputElement {
    return input({type: "text"})
  }

  override renderEditor(): void {
    //$(@inputEl).spinner({step: @model.step})
    this.inputEl.focus()
    this.inputEl.select()
  }

  override remove(): void {
    //$(@inputEl).spinner("destroy")
    super.remove()
  }

  override serializeValue(): any {
    const value = parseInt(this.getValue(), 10)
    return isNaN(value) ? 0 : value
  }

  override loadValue(item: Item): void {
    super.loadValue(item)
    this.inputEl.defaultValue = this.defaultValue
    this.inputEl.select()
  }

  override validateValue(value: unknown): any {
    if (isString(value)) {
      value = Number(value)
    }

    if (isInteger(value)) {
      return super.validateValue(value)
    } else {
      return {valid: false, msg: "Please enter a valid integer"}
    }
  }
}

export namespace IntEditor {
  export type Attrs = p.AttrsOf<Props>

  export type Props = CellEditor.Props & {
    step: p.Property<number>
  }
}

export interface IntEditor extends IntEditor.Attrs {}

export class IntEditor extends CellEditor {
  declare properties: IntEditor.Props
  declare __view_type__: IntEditorView

  static {
    this.prototype.default_view = IntEditorView
    this.define<IntEditor.Props>(({Int}) => ({
      step: [ Int, 1 ],
    }))
  }
}

export class NumberEditorView extends CellEditorView {
  declare model: NumberEditor

  declare inputEl: HTMLInputElement

  protected _createInput(): HTMLInputElement {
    return input({type: "text"})
  }

  override renderEditor(): void {
    //$(@inputEl).spinner({step: @model.step})
    this.inputEl.focus()
    this.inputEl.select()
  }

  override remove(): void {
    //$(@inputEl).spinner("destroy")
    super.remove()
  }

  override serializeValue(): any {
    const value = parseFloat(this.getValue())
    return isNaN(value) ? 0.0 : value
  }

  override loadValue(item: Item): void {
    super.loadValue(item)
    this.inputEl.defaultValue = this.defaultValue
    this.inputEl.select()
  }

  override validateValue(value: any): any {
    if (isNaN(value)) {
      return {valid: false, msg: "Please enter a valid number"}
    } else {
      return super.validateValue(value)
    }
  }
}

export namespace NumberEditor {
  export type Attrs = p.AttrsOf<Props>

  export type Props = CellEditor.Props & {
    step: p.Property<number>
  }
}

export interface NumberEditor extends NumberEditor.Attrs {}

export class NumberEditor extends CellEditor {
  declare properties: NumberEditor.Props
  declare __view_type__: NumberEditorView

  static {
    this.prototype.default_view = NumberEditorView
    this.define<NumberEditor.Props>(({Float}) => ({
      step: [ Float, 0.01 ],
    }))
  }
}

export class TimeEditorView extends CellEditorView {
  declare model: TimeEditor

  declare inputEl: HTMLInputElement

  protected _createInput(): HTMLInputElement {
    return input({type: "text"})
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

export class DateEditorView extends CellEditorView {
  declare model: DateEditor

  declare inputEl: HTMLInputElement

  protected _createInput(): HTMLInputElement {
    return input({type: "text"})
  }

  override get emptyValue(): Date {
    return new Date()
  }

  override renderEditor(): void {
    //this.calendarOpen = false

    //@$datepicker = $(@inputEl).datepicker({
    //  showOn: "button"
    //  buttonImageOnly: true
    //  beforeShow: () => @calendarOpen = true
    //  onClose: () => @calendarOpen = false
    //})
    //@$datepicker.siblings(".ui-datepicker-trigger").css("vertical-align": "middle")
    //@$datepicker.width(@$datepicker.width() - (14 + 2*4 + 4)) # img width + margins + edge distance
    this.inputEl.focus()
    this.inputEl.select()
  }

  override destroy(): void {
    //$.datepicker.dpDiv.stop(true, true)
    //@$datepicker.datepicker("hide")
    //@$datepicker.datepicker("destroy")
    super.destroy()
  }

  override show(): void {
    //if @calendarOpen
    //  $.datepicker.dpDiv.stop(true, true).show()
    super.show()
  }

  override hide(): void {
    //if @calendarOpen
    //  $.datepicker.dpDiv.stop(true, true).hide()
    super.hide()
  }

  override position(/*_position*/): any {
    //if @calendarOpen
    //  $.datepicker.dpDiv.css(top: position.top + 30, left: position.left)
    return super.position()
  }

  override getValue(): any {
    //return @$datepicker.datepicker("getDate").getTime()
  }

  override setValue(_val: any): void {
    //@$datepicker.datepicker("setDate", new Date(val))
  }
}

export namespace DateEditor {
  export type Attrs = p.AttrsOf<Props>

  export type Props = CellEditor.Props
}

export interface DateEditor extends DateEditor.Attrs {}

export class DateEditor extends CellEditor {
  declare properties: DateEditor.Props
  declare __view_type__: DateEditorView

  static {
    this.prototype.default_view = DateEditorView
  }
}
