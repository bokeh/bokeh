import type {StyleSheetLike} from "core/dom"
import type {VNode} from "core/vdom"
import {cls} from "core/vdom"
import {bind} from "core/class"
import {isString} from "core/util/types"
import {clamp} from "core/util/math"
import {uniq, uniq_by} from "core/util/array"
import {DropPane} from "core/util/panes"
import type * as p from "core/properties"

import * as inputs_css from "styles/widgets/inputs.css"
import * as dropdown_css from "styles/dropdown.css"
import * as multi_choice_css from "styles/widgets/multi_choice.css"

import {InputWidget, InputWidgetView} from "./input_widget"

import type {TargetedKeyboardEvent, TargetedMouseEvent} from "preact"
import {createRef} from "preact"
import {signal, computed} from "@preact/signals"

export type ChoiceOption = {
  readonly value: string
  readonly label: string
}

export type MenuItem = ChoiceOption & {
  /** Whether the option is currently selected (only listed when `hide_selected=false`). */
  readonly selected: boolean
  /** Whether the option can't be added, because `max_items` was reached. */
  readonly disabled: boolean
}

export class MultiChoiceView extends InputWidgetView {
  declare readonly model: MultiChoice
  declare readonly signals: p.SignalsOf<MultiChoice.Props>
  declare readonly values: MultiChoice.Attrs

  protected readonly _search_ref = createRef<HTMLInputElement>()

  protected readonly _open = signal<boolean>(false)
  protected readonly _search = signal<string>("")
  protected readonly _active_index = signal<number>(0)

  /**
   * Normalized `options`, i.e. with plain string options expanded to `{value, label}`,
   * and without options repeating a value (only the first one is kept).
   */
  readonly options = computed<ChoiceOption[]>(() => {
    const options = this.values.options.map((option) => {
      if (isString(option)) {
        return {value: option, label: this.tr(option)}
      } else {
        const [value, label] = option
        return {value, label: this.tr(label)}
      }
    })
    return uniq_by(options, (option) => option.value)
  })

  protected readonly _labels = computed(() => {
    return new Map(this.options.value.map(({value, label}) => [value, label]))
  })

  /**
   * Whether no more options can be added, because `max_items` was reached.
   */
  readonly is_full = computed<boolean>(() => {
    const {value, max_items} = this.values
    return max_items != null && value.length >= max_items
  })

  /**
   * Options listed in the menu, given the current selection and the search text.
   */
  readonly menu_items = computed<MenuItem[]>(() => {
    const {value, hide_selected, option_limit, search_option_limit} = this.values
    const selected = new Set(value)
    const is_full = this.is_full.value
    if (hide_selected && is_full) {
      return [] // nothing can be added, so there's nothing to list
    }
    const search = this._search.value.trim().toLowerCase()
    const matches = (text: string) => text.toLowerCase().includes(search)

    const items: MenuItem[] = []
    for (const option of this.options.value) {
      const is_selected = selected.has(option.value)
      if (hide_selected && is_selected) {
        continue
      }
      if (search != "" && !(matches(option.label) || matches(option.value))) {
        continue
      }
      items.push({...option, selected: is_selected, disabled: is_full && !is_selected})
    }

    const limit = search != "" ? search_option_limit : option_limit
    return limit != null ? items.slice(0, limit) : items
  })

  /**
   * A message shown in the menu instead of (or in addition to) options, if any.
   */
  readonly menu_message = computed<string | null>(() => {
    const {max_items} = this.values
    if (this.is_full.value && max_items != null) {
      return max_items == 1 ? this.tr("Only 1 value can be added") : this.tr("Only {count} values can be added", {args: {count: max_items}})
    } else if (this.menu_items.value.length != 0) {
      return null
    } else if (this._search.value.trim() != "") {
      return this.tr("No results found")
    } else {
      return this.tr("No choices to choose from")
    }
  })

  override connect_signals(): void {
    super.connect_signals()

    this.effect(() => {
      if (this.is_disabled.value) {
        this._open.value = false
      }
    })
  }

  override stylesheets(): StyleSheetLike[] {
    return [...super.stylesheets(), dropdown_css.default, multi_choice_css.default]
  }

  override component(): VNode {
    const {value, solid, delete_button} = this.values
    const placeholder = this.tr(this.model.properties.placeholder)
    const disabled = this.is_disabled.value
    const labels = this._labels.value
    const fill = solid ? multi_choice_css.solid : multi_choice_css.light

    const InputLayout = this._input_layout
    const Menu = this._menu
    const SearchField = this._search_field
    return (
      <InputLayout after={<Menu/>}>
        <div class={multi_choice_css.items} onMouseDown={this._box_mouse_down}>
          {/* `value` may repeat values (e.g. when set from Python), but they're one selection */}
          {uniq(value).map((item) => {
            const label = labels.get(item) ?? item
            return (
              <div key={item} class={cls(multi_choice_css.chip, fill)} title={label}>
                <span class={multi_choice_css.chip_label}>{label}</span>
                {delete_button ? (
                  <button
                    type="button"
                    class={multi_choice_css.chip_delete}
                    aria-label={this.tr("Remove {label}", {args: {label}})}
                    disabled={disabled}
                    tabIndex={-1}
                    onClick={() => this.remove_value(item)}
                  />
                ) : null}
              </div>
            )
          })}
          <SearchField placeholder={value.length == 0 ? placeholder ?? undefined : undefined}/>
        </div>
      </InputLayout>
    )
  }

  protected readonly _menu_id = "menu"
  protected readonly _message_id = "menu-message"

  protected _option_id(index: number): string {
    return `option-${index}`
  }

  /**
   * The search field is a separate component, so that it can track the active
   * option (`aria-activedescendant`) without re-rendering the box.
   */
  @bind
  protected _search_field({placeholder}: {placeholder?: string}): VNode {
    const disabled = this.is_disabled.value
    const open = this._open.value
    const active_index = this._active_index.value
    const active_item = open ? this.menu_items.value[active_index] as MenuItem | undefined : undefined
    const has_message = this.menu_message.value != null
    const described_by = [this.described_by, has_message ? this._message_id : undefined].filter((id) => id != null)
    return (
      <input
        ref={this._search_ref}
        type="text"
        id={this.input_id}
        class={cls(inputs_css.input, multi_choice_css.search)}
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={open}
        aria-controls={this._menu_id}
        aria-activedescendant={active_item != null ? this._option_id(active_index) : undefined}
        aria-describedby={described_by.length != 0 ? described_by.join(" ") : undefined}
        autocomplete="off"
        disabled={disabled}
        value={this._search.value}
        placeholder={placeholder}
        onInput={(event) => this._search_input(event.currentTarget.value)}
        onKeyDown={this._key_down}
        onFocus={() => this.show_menu()}
        onBlur={() => this.hide_menu()}
      />
    )
  }

  /**
   * The menu is a separate component, so that hovering over its items doesn't re-render the box.
   */
  @bind
  protected _menu(): VNode {
    const {hide_selected} = this.values
    const items = this.menu_items.value
    const message = this.menu_message.value
    const active_index = this._active_index.value
    return (
      <DropPane
        open={this._open.value}
        on_dismiss={this.hide_menu}
        ignore={this.el}
        placement="auto"
        // keep the focus in the search field, also when scrolling the menu
        on_mouse_down={(event) => event.preventDefault()}
        class={cls(dropdown_css.menu, !hide_selected ? multi_choice_css.checkable : null)}
        id={this._menu_id}
        role="listbox"
        aria-multiselectable={true}
      >
        {/* a listbox may contain only options, so the message is a description of the search field */}
        {message != null ? <div id={this._message_id} class={multi_choice_css.message} aria-hidden="true">{message}</div> : null}
        {items.map((item, i) => (
          <div
            key={item.value}
            class={cls(
              multi_choice_css.option,
              i == active_index && !item.disabled ? dropdown_css.active : null,
              item.selected ? multi_choice_css.selected : null,
              item.disabled ? multi_choice_css.disabled : null,
            )}
            id={this._option_id(i)}
            role="option"
            data-value={item.value}
            aria-selected={item.selected}
            aria-disabled={item.disabled}
            onClick={() => this._choose(item)}
            onMouseOver={() => this._active_index.value = i}
          >{item.label}</div>
        ))}
      </DropPane>
    )
  }

  /**
   * Adds an option to the selection, unless it's already selected or `max_items` was reached.
   */
  add_value(value: string): void {
    const {value: selection} = this.model
    if (!selection.includes(value) && !this.is_full.peek()) {
      this.model.value = [...selection, value]
    }
  }

  /**
   * Removes an option from the selection.
   */
  remove_value(value: string): void {
    const {value: selection} = this.model
    if (selection.includes(value)) {
      this.model.value = selection.filter((item) => item != value)
    }
  }

  @bind
  show_menu(): void {
    if (!this.is_disabled.peek() && !this._open.peek()) {
      this._open.value = true
      this._active_index.value = 0
    }
  }

  @bind
  hide_menu(): void {
    this._open.value = false
  }

  protected _choose(item: MenuItem): void {
    if (item.selected) {
      this.remove_value(item.value)
    } else if (!item.disabled) {
      this.add_value(item.value)
      this._search.value = ""
    }
    this._bump_active(this._active_index.peek())
  }

  protected _search_input(text: string): void {
    this._search.value = text
    this._active_index.value = 0
    this._open.value = true
  }

  protected _bump_active(index: number): void {
    const n = this.menu_items.peek().length
    this._active_index.value = n != 0 ? clamp(index, 0, n - 1) : 0
  }

  /**
   * Scrolls the menu, if needed, to show the active option.
   */
  protected _scroll_to_active(): void {
    const options = this.shadow_el.querySelectorAll(`.${dropdown_css.menu} > [role=option]`)
    options[this._active_index.peek()]?.scrollIntoView({block: "nearest"})
  }

  /**
   * Pressing anywhere in the box focuses the search field and shows the menu,
   * except for chips' delete buttons, which only remove their chips.
   */
  @bind
  protected _box_mouse_down(event: TargetedMouseEvent<HTMLDivElement>): void {
    const search_el = this._search_ref.current
    if (search_el == null || this.is_disabled.peek()) {
      return
    }
    if (event.target !== search_el) {
      event.preventDefault() // keep the focus in the search field
    }
    const on_button = event.target instanceof Element && event.target.closest("button") != null
    if (!on_button) {
      search_el.focus()
      this.show_menu()
    }
  }

  @bind
  protected _key_down(event: TargetedKeyboardEvent<HTMLInputElement>): void {
    switch (event.key) {
      case "ArrowDown": {
        event.preventDefault()
        if (!this._open.peek()) {
          this.show_menu()
        } else {
          this._bump_active(this._active_index.peek() + 1)
          this._scroll_to_active()
        }
        break
      }
      case "ArrowUp": {
        event.preventDefault()
        this._bump_active(this._active_index.peek() - 1)
        this._scroll_to_active()
        break
      }
      case "Enter": {
        const item = this._open.peek() ? this.menu_items.peek()[this._active_index.peek()] : undefined
        if (item != null) {
          event.preventDefault()
          this._choose(item)
        }
        break
      }
      case "Backspace": {
        const {value} = this.model
        if (event.currentTarget.value == "" && value.length != 0) {
          this.remove_value(value[value.length - 1])
        }
        break
      }
    }
  }
}

export namespace MultiChoice {
  export type Attrs = p.AttrsOf<Props>

  export type Props = InputWidget.Props & {
    value: p.Property<string[]>
    options: p.Property<(string | [string, string])[]>
    max_items: p.Property<number | null>
    delete_button: p.Property<boolean>
    placeholder: p.Property<string | null>
    option_limit: p.Property<number | null>
    search_option_limit: p.Property<number | null>
    solid: p.Property<boolean>
    hide_selected: p.Property<boolean>
  }
}

export interface MultiChoice extends MultiChoice.Attrs {}

export class MultiChoice extends InputWidget {
  declare properties: MultiChoice.Props
  declare __view_type__: MultiChoiceView

  static {
    this.prototype.default_view = MultiChoiceView

    this.define<MultiChoice.Props>(({Bool, Int, List, Nullable, Or, Str, Tuple}) => ({
      value:               [ List(Str), [] ],
      options:             [ List(Or(Str, Tuple(Str, Str))), [], {localized: true} ],
      max_items:           [ Nullable(Int), null ],
      delete_button:       [ Bool, true ],
      placeholder:         [ Nullable(Str), null, {localized: true} ],
      option_limit:        [ Nullable(Int), null ],
      search_option_limit: [ Nullable(Int), null ],
      solid:               [ Bool, true ],
      hide_selected:       [ Bool, true ],
    }))
  }
}
