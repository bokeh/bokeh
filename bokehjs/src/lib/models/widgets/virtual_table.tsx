import {Widget, WidgetView} from "./widget"
import {Model} from "../../model"
import {ColumnarDataSource} from "../sources/columnar_data_source"
import {ColumnDataSource} from "../sources/column_data_source"
import {IndexedSubset} from "../sources/indexed_subset"
import type {ChildView, ViewStorage} from "core/build_views"
import {build_views, remove_views} from "core/build_views"
import type {VNode, TargetedEvent} from "core/vdom"
import {UIComponent, cls} from "core/vdom"
import type {StyleSheetLike} from "core/dom"
import type {Keys} from "core/dom"
import type {Arrayable, Color} from "core/types"
import type {PatchSet} from "core/patching"
import {TextAlign, BuiltinFormatter} from "core/enums"
import * as p from "core/properties"
import {isValue} from "core/vectorization"
import {color2css} from "core/util/color"
import {isNumber, isBoolean} from "core/util/types"
import {is_NDArray} from "core/util/ndarray"
import {clamp} from "core/util/math"
import {sorted} from "core/util/array"
import {DEFAULT_FORMATTERS} from "core/util/templating"
import {logger} from "core/logging"
import type {GestureHandlers, PanEvent} from "core/ui_gestures"
import {UIGestures} from "core/ui_gestures"
import {CustomJSHover} from "../tools/inspectors/customjs_hover"
import type {ReadonlySignal} from "@preact/signals"
import {signal, computed} from "@preact/signals"
import * as virtual_table_css from "styles/widgets/virtual_table.css"

const {min, max, floor, ceil, round} = Math

/** Rows rendered above and below the viewport, to avoid flicker when scrolling. */
const OVERSCAN = 8

/** Minimum width of a column without an explicit width. */
const MIN_COLUMN_WIDTH = 80

/** Maximum number of rows that determine the natural height of the table, when its height isn't constrained. */
const MAX_NATURAL_ROWS = 10

/** Minimum width of a column when resizing it. */
const MIN_RESIZED_WIDTH = 20

/** Width of the column with row selection checkboxes. */
const CHECKBOX_COLUMN_WIDTH = 28

type Cell = {
  /** Row position in the displayed (possibly sorted) order. */
  row: number
  /** Column position among visible columns. */
  col: number
}

/**
 * Colors of all rows of a column, resolved from fields or expressions (with their
 * transforms, e.g. color mappers), or `null` when a column has a single color.
 */
type ColumnColors = {
  text: Arrayable<unknown> | null
  background: Arrayable<unknown> | null
}

type SortKey = {
  column: VirtualColumn
  ascending: boolean
}

/**
 * Orders values for sorting: numbers numerically, everything else as strings
 * with numeric collation, and `null`, `undefined` and `NaN` last.
 */
function compare(a: unknown, b: unknown): number {
  const a_missing = a == null || (isNumber(a) && Number.isNaN(a))
  const b_missing = b == null || (isNumber(b) && Number.isNaN(b))
  if (a_missing || b_missing) {
    return Number(a_missing) - Number(b_missing)
  }
  if (isNumber(a) && isNumber(b)) {
    return a - b
  }
  return `${a}`.localeCompare(`${b}`, undefined, {numeric: true})
}

function to_text(value: unknown): string {
  if (value == null) {
    return ""
  } else if (isNumber(value) && Number.isNaN(value)) {
    return "NaN"
  } else {
    return `${value}`
  }
}

/**
 * Parses text of a cell editor into a value of the same type as the edited value.
 * Returns `undefined` for text that doesn't parse, which discards the edit.
 *
 * Booleans accept `true`/`false` (in any case) and `1`/`0`. This includes columns
 * of NumPy booleans, which are stored as numbers.
 */
function parse_value(text: string, old_value: unknown, column: Arrayable<unknown> | null): unknown {
  const trimmed = text.trim()
  if (isBoolean(old_value) || (is_NDArray(column) && column.dtype == "bool")) {
    switch (trimmed.toLowerCase()) {
      case "true":
      case "1":
        return true
      case "false":
      case "0":
        return false
      default:
        return undefined
    }
  } else if (isNumber(old_value)) {
    const value = Number(trimmed)
    return trimmed == "" || (Number.isNaN(value) && trimmed != "NaN") ? undefined : value
  } else {
    return text
  }
}

/**
 * Quotes a value for tab-separated text, if it contains tabs, line breaks or quotes,
 * like spreadsheet applications do.
 */
function quote_tsv(text: string): string {
  return /[\t\n\r"]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text
}

/** Columns that failed to format a value, to warn only once per column. */
const failed_columns = new WeakSet<VirtualColumn>()

/**
 * Formats a cell's value with the column's formatter. Missing values aren't formatted,
 * and a value that fails to format is displayed as is.
 */
function format_value(column: VirtualColumn, value: unknown, index: number): string {
  const {format, formatter} = column
  if (value == null || (format == null && !(formatter instanceof CustomJSHover))) {
    return to_text(value)
  }
  const vars = {index, field: column.field}
  try {
    if (formatter instanceof CustomJSHover) {
      return formatter.format(value, format ?? "", vars)
    } else {
      return DEFAULT_FORMATTERS[formatter](value, format ?? "", vars)
    }
  } catch (error) {
    if (!failed_columns.has(column)) {
      failed_columns.add(column)
      logger.warn(`failed to format values of column '${column.field}': ${error}`)
    }
    return to_text(value)
  }
}

export class VirtualTableView extends WidgetView {
  declare model: VirtualTable

  protected override readonly _auto_width = "auto"
  protected override readonly _auto_height = "auto"

  /** Bumped on in-place data changes (streaming, patching), which don't replace `source.data`. */
  protected readonly _version = signal(0)

  protected readonly _scroll_top = signal(0)
  protected readonly _viewport_height = signal(0)

  /** Columns to sort by, in order of priority. */
  protected readonly _sort = signal<SortKey[]>([])
  protected readonly _active = signal<Cell | null>(null)
  protected readonly _editing = signal<Cell | null>(null)

  /** Width of a column that is being resized, until the drag ends and sets its `width`. */
  protected readonly _resizing = signal<{column: VirtualColumn, width: number} | null>(null)

  /** Row position where a Shift-extended selection starts. */
  protected _anchor: number | null = null

  protected _viewport_el: HTMLElement | null = null
  protected _viewport_observer: ResizeObserver | null = null

  /** Set while this view updates the selection, to not scroll to it. */
  protected _in_selection_update = false

  protected readonly _subset_views: ViewStorage<IndexedSubset> = new Map()

  /** The data source of the view's subset (see `IndexedSubsetView`). */
  get data_source(): p.Property<ColumnarDataSource> {
    return this.model.properties.source
  }

  /** Data indices in display order, i.e. of rows that weren't filtered out, possibly sorted. */
  protected readonly _order = computed((): number[] => {
    void this._version.value
    const {source, view} = this.model
    const order = [...view.indices_array]
    const keys = this._sort.value.flatMap(({column, ascending}) => {
      const data = source.get_column(column.field)
      return data != null ? [{data, sign: ascending ? 1 : -1}] : []
    })
    if (keys.length != 0) {
      // Stable, so rows that are equal in all columns keep data order.
      order.sort((i, j) => {
        for (const {data, sign} of keys) {
          const result = compare(data[i], data[j])
          if (result != 0) {
            return sign*result
          }
        }
        return 0
      })
    }
    return order
  })

  /** Data indices of displayed rows. */
  protected readonly _displayed = computed((): Set<number> => new Set(this._order.value))

  /** First rendered row position. */
  protected readonly _first_row = computed((): number => {
    const {row_height} = this.model
    return max(0, floor(this._scroll_top.value/row_height) - OVERSCAN)
  })

  /** One past the last rendered row position. */
  protected readonly _last_row = computed((): number => {
    const {row_height, show_header} = this.model
    const header_height = show_header ? row_height : 0
    const bottom = this._scroll_top.value + this._viewport_height.value - header_height
    const n = this._order.value.length
    return min(n, ceil(bottom/row_height) + OVERSCAN)
  })

  override stylesheets(): StyleSheetLike[] {
    return [...super.stylesheets(), virtual_table_css.default]
  }

  override _children_views(): ChildView[] {
    return [...super._children_views(), ...this._subset_views.values()]
  }

  override async lazy_initialize(): Promise<void> {
    await super.lazy_initialize()
    await build_views(this._subset_views, [this.model.view], {parent: this})
  }

  override connect_signals(): void {
    super.connect_signals()

    const {view} = this.model.properties
    this.on_change(view, async () => {
      await build_views(this._subset_views, [this.model.view], {parent: this})
    })
    this.on_transitive_change(view, () => this._on_filter(), {
      signals: () => [this.model.view.properties.indices.change],
    })

    const {source} = this.model.properties
    this.on_transitive_change(source, () => this._version.value += 1, {
      signals: () => [this.model.source.data_changed],
      on_replace: () => {
        this._sort.value = []
        this._active.value = null
        this._editing.value = null
        this._anchor = null
      },
    })
    this.on_transitive_change(source, () => this._on_external_selection(), {
      signals: () => [this.model.source.selected.properties.indices.change],
      on_replace: null,
    })
  }

  override remove(): void {
    remove_views(this._subset_views)
    this._viewport_observer?.disconnect()
    this._viewport_observer = null
    for (const gestures of this._resize_gestures.values()) {
      gestures.remove()
    }
    this._resize_gestures.clear()
    super.remove()
  }

  get visible_columns(): VirtualColumn[] {
    return this.model.columns.filter((column) => column.visible)
  }

  protected readonly _viewport_ref = (el: HTMLElement | null): void => {
    if (el == this._viewport_el) {
      return
    }
    this._viewport_observer?.disconnect()
    this._viewport_observer = null
    this._viewport_el = el
    if (el != null) {
      this._viewport_observer = new ResizeObserver(() => {
        this._viewport_height.value = el.clientHeight
      })
      this._viewport_observer.observe(el)
      this._viewport_height.value = el.clientHeight
      el.scrollTop = this._scroll_top.value
    }
  }

  /**
   * Keeps keyboard focus on the viewport when clicking checkboxes. The table is a single
   * tab stop, and a focused checkbox would keep focus while the active row moves (or
   * lose it to the document, when its row isn't rendered anymore).
   */
  protected _keep_focus(event: TargetedEvent<HTMLElement, MouseEvent>): void {
    event.preventDefault()
    this._viewport_el?.focus({preventScroll: true})
  }

  protected _on_scroll(event: TargetedEvent<HTMLElement, Event>): void {
    this._scroll_top.value = event.currentTarget.scrollTop
  }

  /** Scrolls the viewport, so that the row at the given position is fully visible. */
  protected _scroll_into_view(row: number): void {
    const el = this._viewport_el
    if (el == null) {
      return
    }
    const {row_height, show_header} = this.model
    const header_height = show_header ? row_height : 0
    const top = row*row_height
    const bottom = top + row_height
    const visible_height = el.clientHeight - header_height
    if (top < el.scrollTop) {
      el.scrollTop = top
    } else if (bottom > el.scrollTop + visible_height) {
      el.scrollTop = bottom - visible_height
    }
    this._scroll_top.value = el.scrollTop
  }

  protected _on_external_selection(): void {
    if (this._in_selection_update || !this.model.scroll_to_selection) {
      return
    }
    const el = this._viewport_el
    const selected = new Set(this.model.source.selected.indices)
    if (el == null || selected.size == 0) {
      return
    }
    const order = this._order.value
    const {row_height, show_header} = this.model
    const header_height = show_header ? row_height : 0
    const first = ceil(el.scrollTop/row_height)
    const last = floor((el.scrollTop + el.clientHeight - header_height)/row_height)
    let nearest: number | null = null
    for (let row = 0, n = order.length; row < n; row++) {
      if (selected.has(order[row])) {
        if (first <= row && row < last) {
          return
        }
        nearest ??= row
      }
    }
    if (nearest != null) {
      this._scroll_into_view(nearest)
    }
  }

  /** Updates the displayed rows after the view's filter or data source changed. */
  protected _on_filter(): void {
    this._version.value += 1
    this._editing.value = null
    this._anchor = null
  }

  /** The number of displayed rows that are selected. */
  protected _n_selected(selected: Iterable<number>): number {
    const displayed = this._displayed.value
    let n = 0
    for (const index of selected) {
      if (displayed.has(index)) {
        n++
      }
    }
    return n
  }

  /**
   * Sets the selection of displayed rows. If `multi_selectable`, rows that are
   * filtered out keep their selection, otherwise the selection is replaced.
   */
  protected _select(indices: Iterable<number>): void {
    const selection = new Set(indices)
    if (this.model.multi_selectable) {
      const displayed = this._displayed.value
      for (const index of this.model.source.selected.indices) {
        if (!displayed.has(index)) {
          selection.add(index)
        }
      }
    }
    this._in_selection_update = true
    try {
      this.model.source.selected.indices = sorted(selection)
    } finally {
      this._in_selection_update = false
    }
  }

  protected get _is_selectable(): boolean {
    const {selectable, disabled} = this.model
    return selectable !== false && !disabled
  }

  /**
   * Updates the selection for an interaction with the row at the given position.
   *
   * `toggle` adds or removes the row, `extend` selects the range from the anchor row
   * (the row of the previous selection change), and otherwise only this row is selected.
   * With `additive`, an extended range is added to the selection instead of replacing it.
   */
  protected _select_row(row: number, options: {toggle?: boolean, extend?: boolean, additive?: boolean} = {}): void {
    const {toggle = false, extend = false, additive = false} = options
    if (!this._is_selectable) {
      return
    }
    const order = this._order.value
    const index = order[row]
    const {multi_selectable} = this.model
    const selected = new Set(this.model.source.selected.indices)

    if (multi_selectable && extend && this._anchor != null) {
      const start = min(this._anchor, row)
      const end = max(this._anchor, row)
      const range = order.slice(start, end + 1)
      this._select(additive ? new Set([...selected, ...range]) : range)
      return
    }

    if (toggle) {
      if (selected.has(index)) {
        selected.delete(index)
        this._select(selected)
      } else {
        this._select(multi_selectable ? [...selected, index] : [index])
      }
    } else {
      this._select([index])
    }
    this._anchor = row
  }

  protected _toggle_all(): void {
    if (!this._is_selectable) {
      return
    }
    const order = this._order.value
    const all_selected = this._n_selected(this.model.source.selected.indices) == order.length
    this._select(all_selected ? [] : order)
    this._anchor = null
  }

  /**
   * Sorts by the given column, cycling through ascending, descending and unsorted
   * order. Without `extend`, only this column is sorted by (starting in ascending
   * order, unless it's the only sorted column). With `extend`, the column is added
   * as the lowest priority column, or its order changes if it's already sorted.
   */
  protected _toggle_sort(column: VirtualColumn, {extend = false}: {extend?: boolean} = {}): void {
    if (!this.model.sortable || !column.sortable || this.model.disabled) {
      return
    }
    const sort = this._sort.value
    const current = extend || sort.length == 1 ? sort.find((key) => key.column == column) : undefined
    const next = current == null ? {column, ascending: true} : current.ascending ? {column, ascending: false} : null
    if (!extend) {
      this._sort.value = next != null ? [next] : []
    } else if (current == null) {
      this._sort.value = [...sort, {column, ascending: true}]
    } else {
      this._sort.value = sort.flatMap((key) => key != current ? [key] : next != null ? [next] : [])
    }
    this._editing.value = null
    this._anchor = null
  }

  /** Gestures of resize handles of columns, while the handles are mounted. */
  protected readonly _resize_gestures = new Map<VirtualColumn, UIGestures>()
  protected readonly _resize_refs = new WeakMap<VirtualColumn, (el: HTMLElement | null) => void>()

  /**
   * A (stable) ref of a column's resize handle, which connects the handle's gestures
   * when it's mounted and removes them when it's unmounted.
   */
  protected _resize_ref(column: VirtualColumn): (el: HTMLElement | null) => void {
    let ref = this._resize_refs.get(column)
    if (ref == null) {
      ref = (el: HTMLElement | null) => {
        this._resize_gestures.get(column)?.remove()
        this._resize_gestures.delete(column)
        if (el != null) {
          const gestures = new UIGestures(el, this._resize_handlers(column, el))
          gestures.connect_signals()
          this._resize_gestures.set(column, gestures)
        }
      }
      this._resize_refs.set(column, ref)
    }
    return ref
  }

  /**
   * Resizes a column by dragging the right edge of its header cell. While dragging,
   * only the rendered width changes, and the column's `width` is set when the drag
   * ends, to not update the model (and possibly the server) on every pointer move.
   * Escape or a canceled pointer restores the original width.
   */
  protected _resize_handlers(column: VirtualColumn, handle: HTMLElement): GestureHandlers {
    let start_width = 0
    return {
      on_pan_start: () => {
        start_width = handle.parentElement?.getBoundingClientRect().width ?? column.width ?? MIN_COLUMN_WIDTH
        this._resizing.value = {column, width: round(start_width)}
      },
      on_pan: (event: PanEvent) => {
        this._resizing.value = {column, width: max(MIN_RESIZED_WIDTH, round(start_width + event.dx))}
      },
      on_pan_end: () => {
        const resizing = this._resizing.value
        this._resizing.value = null
        if (resizing != null) {
          column.width = resizing.width
        }
      },
      on_pan_cancel: () => {
        this._resizing.value = null
      },
    }
  }

  protected _is_editable(column: VirtualColumn): boolean {
    return this.model.editable && column.editable && !this.model.disabled
  }

  protected _start_editing(cell: Cell): void {
    const column = this.visible_columns.at(cell.col)
    if (column != null && this._is_editable(column) && cell.row < this._order.value.length) {
      this._active.value = cell
      this._editing.value = cell
    }
  }

  protected _stop_editing(): void {
    this._editing.value = null
    this._viewport_el?.focus({preventScroll: true})
  }

  /**
   * Commits text of a cell editor to the data source. Numeric and boolean columns
   * get numbers and booleans, and text that doesn't parse as such is discarded.
   */
  protected _commit(cell: Cell, text: string): void {
    const editing = this._editing.value
    if (editing == null || editing.row != cell.row || editing.col != cell.col) {
      return // already committed or cancelled
    }
    this._stop_editing()

    const column = this.visible_columns.at(cell.col)
    const index = this._order.value.at(cell.row)
    if (column == null || index == null) {
      return
    }
    const data = this.model.source.get_column(column.field)
    const old_value = data?.[index]
    const new_value = parse_value(text, old_value, data ?? null)
    if (new_value !== undefined && new_value !== old_value) {
      const patches: PatchSet<unknown> = new Map([[column.field, [[index, new_value]]]])
      this.model.source.patch(patches)
    }
  }

  /**
   * Moves the active (highlighted) cell, which selects its row only with `select_on_activate`.
   */
  protected _move_active(row: number, col: number, {extend = false}: {extend?: boolean} = {}): void {
    const n_rows = this._order.value.length
    const n_cols = this.visible_columns.length
    if (n_rows == 0 || n_cols == 0) {
      return
    }
    const cell = {row: clamp(row, 0, n_rows - 1), col: clamp(col, 0, n_cols - 1)}
    const prev = this._active.value
    this._active.value = cell
    this._scroll_into_view(cell.row)
    if (this.model.select_on_activate && (prev == null || prev.row != cell.row)) {
      this._select_row(cell.row, {extend})
      if (extend && this._anchor == null) {
        this._anchor = cell.row
      }
    }
  }

  protected _on_key_down(event: TargetedEvent<HTMLElement, KeyboardEvent>): void {
    if (this._editing.value != null || this.model.disabled) {
      return
    }
    const active = this._active.value ?? {row: -1, col: 0}
    const {row_height, show_header} = this.model
    const el = this._viewport_el
    const page = el == null ? 10 : max(1, floor((el.clientHeight - (show_header ? row_height : 0))/row_height) - 1)
    const extend = event.shiftKey

    if ((event.ctrlKey || event.metaKey) && event.shiftKey && !event.altKey && event.key.toLowerCase() == "c") {
      this._copy_raw()
      event.preventDefault()
      return
    }

    switch (event.key as Keys) {
      case "ArrowUp": {
        this._move_active(active.row - 1, active.col, {extend})
        break
      }
      case "ArrowDown": {
        this._move_active(active.row + 1, active.col, {extend})
        break
      }
      case "PageUp": {
        this._move_active(active.row - page, active.col, {extend})
        break
      }
      case "PageDown": {
        this._move_active(active.row + page, active.col, {extend})
        break
      }
      case "Home": {
        this._move_active(0, active.col, {extend})
        break
      }
      case "End": {
        this._move_active(this._order.value.length - 1, active.col, {extend})
        break
      }
      case "ArrowLeft": {
        this._move_active(active.row, active.col - 1)
        break
      }
      case "ArrowRight": {
        this._move_active(active.row, active.col + 1)
        break
      }
      case " ":
      case "Enter": {
        // Toggle the active row, or with Shift add the range from the anchor row.
        if (this._active.value != null) {
          this._select_row(this._active.value.row, {toggle: !extend, extend, additive: true})
        }
        break
      }
      case "F2": {
        if (this._active.value != null) {
          this._start_editing(this._active.value)
        }
        break
      }
      default: {
        return
      }
    }
    event.preventDefault()
  }

  protected _on_editor_key_down(cell: Cell, event: TargetedEvent<HTMLInputElement, KeyboardEvent>): void {
    switch (event.key as Keys) {
      case "Enter": {
        this._commit(cell, event.currentTarget.value)
        break
      }
      case "Escape": {
        this._stop_editing()
        break
      }
      case "Tab": {
        this._commit(cell, event.currentTarget.value)
        const columns = this.visible_columns
        const step = event.shiftKey ? -1 : 1
        for (let col = cell.col + step; 0 <= col && col < columns.length; col += step) {
          if (this._is_editable(columns[col])) {
            this._start_editing({row: cell.row, col})
            break
          }
        }
        break
      }
      default: {
        event.stopPropagation()
        return
      }
    }
    event.preventDefault()
    event.stopPropagation()
  }

  /**
   * A click selects the row only with `select_on_activate`. Otherwise it only activates
   * (highlights) the row, and Ctrl/Cmd + click or Shift + click change the selection.
   */
  protected _on_row_click(row: number, event: MouseEvent): void {
    // A clicked cell already set the active column, so keep it.
    this._active.value = {row, col: this._active.value?.col ?? 0}
    const toggle = event.ctrlKey || event.metaKey
    const extend = event.shiftKey
    if (this.model.select_on_activate) {
      this._select_row(row, {toggle, extend})
    } else if (toggle || extend) {
      this._select_row(row, {toggle, extend, additive: true})
    }
  }

  /**
   * Text to copy to the clipboard: selected (displayed) rows in display order, with a
   * header row of column titles, or the active cell if no rows are selected. Values
   * are formatted as displayed, unless `raw`, and rows are separated by line breaks
   * and columns by tabs, so that they can be pasted into spreadsheet applications.
   */
  protected _copy_text({raw = false}: {raw?: boolean} = {}): string | null {
    const {source} = this.model
    const columns = this.visible_columns
    const data_columns = columns.map((column) => source.get_column(column.field) ?? [])
    const text = (column: VirtualColumn, value: unknown, index: number) => {
      return raw ? to_text(value) : format_value(column, value, index)
    }

    const selected = new Set(source.selected.indices)
    const indices = this._order.value.filter((index) => selected.has(index))

    if (indices.length != 0) {
      const lines = [columns.map((column) => quote_tsv(column.title ?? column.field)).join("\t")]
      for (const index of indices) {
        const values = columns.map((column, col) => text(column, data_columns[col][index], index))
        lines.push(values.map(quote_tsv).join("\t"))
      }
      return lines.join("\n")
    }

    const active = this._active.value
    if (active != null) {
      const index = this._order.value.at(active.row)
      const col = columns.at(active.col)
      if (index != null && col != null) {
        return text(col, data_columns[active.col][index], index)
      }
    }

    return null
  }

  /**
   * Copies raw (unformatted) values on Ctrl/Cmd + Shift + C. Unlike Ctrl/Cmd + C, this
   * doesn't trigger a `copy` event, so the clipboard is written to directly.
   */
  protected _copy_raw(): void {
    const text = this._copy_text({raw: true})
    if (text == null) {
      return
    }
    // Not available in insecure contexts, i.e. served over plain HTTP but not from localhost.
    if (typeof navigator.clipboard === "undefined") {
      logger.warn("can't copy values, because the clipboard isn't available in insecure contexts")
      return
    }
    navigator.clipboard.writeText(text).catch((error) => logger.warn(`failed to copy values: ${error}`))
  }

  protected _on_copy(event: TargetedEvent<HTMLElement, ClipboardEvent>): void {
    // Copy the cell editor's text or text selected by the user as usual.
    if (this._editing.value != null || event.clipboardData == null) {
      return
    }
    const selection = document.getSelection()
    if (selection != null && !selection.isCollapsed) {
      return
    }
    const text = this._copy_text()
    if (text != null) {
      event.clipboardData.setData("text/plain", text)
      event.preventDefault()
    }
  }

  protected readonly _column_colors = new WeakMap<VirtualColumn, ReadonlySignal<ColumnColors>>()

  /**
   * Resolves colors of a column for all rows at once, because transforms like color
   * mappers without `low` and `high` depend on all values. The result is recomputed
   * when data, the column's colors or their transforms change.
   */
  protected _colors(column: VirtualColumn): ColumnColors {
    let colors = this._column_colors.get(column)
    if (colors == null) {
      const resolve = (property: p.ColorSpec): Arrayable<unknown> | null => {
        const spec = property.signal.value
        if (isValue(spec) && spec.transform == null) {
          return null
        }
        return property.array(this.model.source)
      }
      colors = computed((): ColumnColors => {
        void this._version.value
        const {text_color, background_color} = column.properties
        return {text: resolve(text_color), background: resolve(background_color)}
      })
      this._column_colors.set(column, colors)
    }
    return colors.value
  }

  protected _cell_style(column: VirtualColumn, index: number): {[key: string]: string} {
    const style: {[key: string]: string} = {}
    const {text_color, background_color} = column
    const colors = this._colors(column)
    const resolve = (spec: typeof text_color, values: Arrayable<unknown> | null): Color | null => {
      const color = values != null ? values[index] : isValue(spec) ? spec.value : null
      return color == null || (isNumber(color) && Number.isNaN(color)) ? null : color as Color
    }
    const color = resolve(text_color, colors.text)
    if (color != null) {
      style.color = color2css(color)
    }
    const bg_color = resolve(background_color, colors.background)
    if (bg_color != null) {
      style.backgroundColor = color2css(bg_color)
    }
    if (column.align != "left") {
      style.textAlign = column.align
    }
    return style
  }

  protected _editor(cell: Cell, text: string): VNode {
    // The ref is called on every render, so focus only once, to not reset text selection.
    const focus = (el: HTMLInputElement | null) => {
      if (el != null && !el.matches(":focus")) {
        el.focus({preventScroll: true})
        el.select()
      }
    }
    return (
      <input
        class={virtual_table_css.cell_editor}
        type="text"
        defaultValue={text}
        ref={focus}
        onKeyDown={(event) => this._on_editor_key_down(cell, event)}
        onBlur={(event) => this._commit(cell, event.currentTarget.value)}
        onClick={(event) => event.stopPropagation()}
        onDblClick={(event) => event.stopPropagation()}
      />
    )
  }

  override component(): VNode {
    const {
      source, row_height, show_header, show_index, index_header, index_width,
      selectable, multi_selectable, sortable, resizable_columns, disabled,
    } = this.model

    const columns = this.visible_columns
    const order = this._order.value
    const n_rows = order.length
    const first = this._first_row.value
    const last = this._last_row.value
    const selected = new Set(source.selected.indices)
    const active = this._active.value
    const editing = this._editing.value
    const sort = this._sort.value
    const with_checkbox = selectable == "checkbox"

    const tracks: string[] = []
    let min_width = 0
    if (with_checkbox) {
      tracks.push(`${CHECKBOX_COLUMN_WIDTH}px`)
      min_width += CHECKBOX_COLUMN_WIDTH
    }
    if (show_index) {
      if (index_width != null) {
        tracks.push(`${index_width}px`)
        min_width += index_width
      } else {
        // Fit the largest index, which doesn't depend on which rows are rendered or filtered out.
        const digits = `${max((source.get_length() ?? 0) - 1, 0)}`.length
        tracks.push(`calc(${digits}ch + 9px)`)
        min_width += 8*digits + 9
      }
    }
    const resizing = this._resizing.value
    for (const column of columns) {
      const width = resizing?.column == column ? resizing.width : column.width
      tracks.push(width != null ? `${width}px` : `minmax(${MIN_COLUMN_WIDTH}px, 1fr)`)
      min_width += width ?? MIN_COLUMN_WIDTH
    }

    // The viewport's natural size doesn't depend on its contents (see `contain: size`),
    // otherwise all rows would be rendered until the table's height is constrained.
    const header_height = show_header ? row_height : 0
    const natural_height = header_height + min(n_rows, MAX_NATURAL_ROWS)*row_height

    const grid_style = {
      "--columns": tracks.join(" "),
      "--row-height": `${row_height}px`,
      "--min-width": `${min_width}px`,
      "--natural-height": `${natural_height}px`,
    }

    const header = (() => {
      if (!show_header) {
        return null
      }
      const n_selected = this._n_selected(selected)
      const all_selected = n_rows != 0 && n_selected == n_rows
      const set_indeterminate = (el: HTMLInputElement | null) => {
        if (el != null) {
          el.indeterminate = n_selected != 0 && !all_selected
        }
      }
      return (
        <div class={virtual_table_css.header} role="row" aria-rowindex={1}>
          {with_checkbox ? (
            <div class={cls(virtual_table_css.header_cell, virtual_table_css.checkbox_cell)} role="columnheader">
              {multi_selectable ? (
                <input
                  type="checkbox"
                  aria-label="Select all rows"
                  checked={all_selected}
                  disabled={disabled}
                  ref={set_indeterminate}
                  tabIndex={-1}
                  onMouseDown={(event) => this._keep_focus(event)}
                  onChange={() => this._toggle_all()}
                />
              ) : null}
            </div>
          ) : null}
          {show_index ? (
            <div class={cls(virtual_table_css.header_cell, virtual_table_css.index_cell)} role="columnheader">{index_header}</div>
          ) : null}
          {columns.map((column) => {
            const is_sortable = sortable && column.sortable
            const rank = sort.findIndex((key) => key.column == column)
            const sorted = rank != -1 ? (sort[rank].ascending ? "ascending" : "descending") : null
            // Only the primary sorted column is announced, as recommended for `aria-sort`.
            const aria_sort = is_sortable ? (rank == 0 && sorted != null ? sorted : "none") : undefined
            const is_resizable = resizable_columns && column.resizable && !disabled
            const style = column.align != "left" ? {textAlign: column.align} : undefined
            return (
              <div
                key={column.id}
                class={cls(virtual_table_css.header_cell, is_sortable ? virtual_table_css.sortable : null)}
                role="columnheader"
                aria-sort={aria_sort}
                title={column.title ?? column.field}
                style={style}
                onClick={(event) => this._toggle_sort(column, {extend: event.shiftKey})}
              >
                <span class={virtual_table_css.title}>{column.title ?? column.field}</span>
                {sorted != null ? <span class={cls(virtual_table_css.sort_indicator, sorted == "ascending" ? virtual_table_css.ascending : virtual_table_css.descending)}></span> : null}
                {sorted != null && sort.length > 1 ? <span class={virtual_table_css.sort_rank}>{rank + 1}</span> : null}
                {is_resizable ? (
                  <div
                    class={virtual_table_css.resize_handle}
                    role="separator"
                    aria-orientation="vertical"
                    aria-label={`Resize column ${column.title ?? column.field}`}
                    ref={this._resize_ref(column)}
                    onClick={(event) => event.stopPropagation()}
                    onDblClick={(event) => event.stopPropagation()}
                  />
                ) : null}
              </div>
            )
          })}
        </div>
      )
    })()

    const data_columns = columns.map((column) => source.get_column(column.field) ?? [] as Arrayable<unknown>)

    const rows: VNode[] = []
    for (let row = first; row < last; row++) {
      const index = order[row]
      const is_selected = selected.has(index)
      const cells: VNode[] = []
      if (with_checkbox) {
        cells.push(
          <div class={cls(virtual_table_css.cell, virtual_table_css.checkbox_cell)} role="gridcell">
            <input
              type="checkbox"
              aria-label={`Select row ${index}`}
              checked={is_selected}
              disabled={disabled}
              tabIndex={-1}
              onMouseDown={(event) => this._keep_focus(event)}
              onClick={(event) => {
                event.stopPropagation()
                this._active.value = {row, col: active?.col ?? 0}
                this._select_row(row, {toggle: !event.shiftKey, extend: event.shiftKey, additive: true})
              }}
            />
          </div>,
        )
      }
      if (show_index) {
        cells.push(<div class={cls(virtual_table_css.cell, virtual_table_css.index_cell)} role="rowheader">{index}</div>)
      }
      columns.forEach((column, col) => {
        const cell = {row, col}
        const value = data_columns[col][index]
        const text = format_value(column, value, index)
        const is_active = active != null && active.row == row && active.col == col
        const is_editing = editing != null && editing.row == row && editing.col == col
        cells.push(
          <div
            key={column.id}
            class={cls(virtual_table_css.cell, is_active ? virtual_table_css.active : null, is_editing ? virtual_table_css.editing : null)}
            role="gridcell"
            style={this._cell_style(column, index)}
            title={text}
            onClick={() => this._active.value = cell}
            onDblClick={() => this._start_editing(cell)}
          >
            {is_editing ? this._editor(cell, to_text(value)) : text}
          </div>,
        )
      })
      rows.push(
        <div
          key={index}
          class={cls(
            virtual_table_css.row,
            row % 2 == 1 ? virtual_table_css.odd : null,
            is_selected ? virtual_table_css.selected : null,
            active?.row == row ? virtual_table_css.active : null,
          )}
          role="row"
          aria-rowindex={row + 2}
          aria-selected={selectable !== false ? is_selected : undefined}
          style={{top: `${row*row_height}px`}}
          onClick={(event) => this._on_row_click(row, event)}
        >
          {cells}
        </div>,
      )
    }

    return (
      <UIComponent parent={this.resolved_props} class={cls(disabled ? virtual_table_css.disabled : null)}>
        <div
          class={virtual_table_css.viewport}
          style={grid_style}
          ref={this._viewport_ref}
          tabIndex={disabled ? -1 : 0}
          role="grid"
          aria-rowcount={n_rows + 1}
          aria-colcount={tracks.length}
          aria-multiselectable={selectable !== false && multi_selectable}
          onScroll={(event) => this._on_scroll(event)}
          onKeyDown={(event) => this._on_key_down(event)}
          onCopy={(event) => this._on_copy(event)}
        >
          {header}
          <div class={virtual_table_css.body} role="rowgroup" style={{height: `${n_rows*row_height}px`}}>
            {rows}
          </div>
        </div>
      </UIComponent>
    )
  }
}

export namespace VirtualColumn {
  export type Attrs = p.AttrsOf<Props>

  export type Props = Model.Props & {
    field: p.Property<string>
    title: p.Property<string | null>
    width: p.Property<number | null>
    align: p.Property<TextAlign>
    text_color: p.ColorSpec
    background_color: p.ColorSpec
    format: p.Property<string | null>
    formatter: p.Property<BuiltinFormatter | CustomJSHover>
    sortable: p.Property<boolean>
    resizable: p.Property<boolean>
    editable: p.Property<boolean>
    visible: p.Property<boolean>
  }
}

export interface VirtualColumn extends VirtualColumn.Attrs {}

export class VirtualColumn extends Model {
  declare properties: VirtualColumn.Props

  static {
    this.define<VirtualColumn.Props>(({Bool, Int, NonNegative, Nullable, Or, Ref, Str}) => ({
      field:            [ Str ],
      title:            [ Nullable(Str), null ],
      width:            [ Nullable(NonNegative(Int)), null ],
      align:            [ TextAlign, "left" ],
      text_color:       [ p.ColorSpec, null ],
      background_color: [ p.ColorSpec, null ],
      format:           [ Nullable(Str), null ],
      formatter:        [ Or(BuiltinFormatter, Ref(CustomJSHover)), "numeral" ],
      sortable:         [ Bool, true ],
      resizable:        [ Bool, true ],
      editable:         [ Bool, true ],
      visible:          [ Bool, true ],
    }))
  }
}

export namespace VirtualTable {
  export type Attrs = p.AttrsOf<Props>

  export type Props = Widget.Props & {
    source: p.Property<ColumnarDataSource>
    view: p.Property<IndexedSubset>
    columns: p.Property<VirtualColumn[]>
    selectable: p.Property<boolean | "checkbox">
    multi_selectable: p.Property<boolean>
    select_on_activate: p.Property<boolean>
    sortable: p.Property<boolean>
    resizable_columns: p.Property<boolean>
    editable: p.Property<boolean>
    show_header: p.Property<boolean>
    show_index: p.Property<boolean>
    index_header: p.Property<string>
    index_width: p.Property<number | null>
    row_height: p.Property<number>
    scroll_to_selection: p.Property<boolean>
  }
}

export interface VirtualTable extends VirtualTable.Attrs {}

export class VirtualTable extends Widget {
  declare properties: VirtualTable.Props
  declare __view_type__: VirtualTableView

  static {
    this.prototype.default_view = VirtualTableView

    this.define<VirtualTable.Props>(({Bool, Enum, Int, List, NonNegative, Nullable, Or, Positive, Ref, Str}) => ({
      source:              [ Ref(ColumnarDataSource), () => ColumnDataSource.create() ],
      view:                [ Ref(IndexedSubset), () => IndexedSubset.create() ],
      columns:             [ List(Ref(VirtualColumn)), [] ],
      selectable:          [ Or(Bool, Enum("checkbox")), true ],
      multi_selectable:    [ Bool, true ],
      select_on_activate:  [ Bool, false ],
      sortable:            [ Bool, true ],
      resizable_columns:   [ Bool, false ],
      editable:            [ Bool, false ],
      show_header:         [ Bool, true ],
      show_index:          [ Bool, false ],
      index_header:        [ Str, "#" ],
      index_width:         [ Nullable(NonNegative(Int)), null ],
      row_height:          [ Positive(Int), 25 ],
      scroll_to_selection: [ Bool, true ],
    }))

    this.override<VirtualTable.Props>({
      width: 600,
      height: 400,
    })
  }
}
