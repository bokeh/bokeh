import {
  SlickGrid, SlickCellExternalCopyManager, SlickRowSelectionModel,
  SlickCheckboxSelectColumn, RowSelectionMode,
} from "slickgrid"
import type {
  SlickDataView, Column, ItemMetadata, GridOption, ColumnSort, OnSelectedRowsChangedEventArgs,
  MultiColumnSort, SingleColumnSort, SlickEventData,
} from "slickgrid"
import type * as p from "core/properties"
import type {StyleSheetLike} from "core/dom"
import {div} from "core/dom"
import type {Arrayable} from "core/types"
import {dict} from "core/util/object"
import {unique_id} from "core/util/string"
import {logger} from "core/logging"
import {isString, isNumber} from "core/util/types"
import {some, range, sort, sorted} from "core/util/array"
import {filter} from "core/util/arrayable"
import {is_NDArray} from "core/util/ndarray"
import type {DOMBoxSizing} from "../../layouts/layout_dom"

import {WidgetView} from "../widget"
import type {ColumnType, Item} from "./definitions"
import {DTINDEX_NAME} from "./definitions"
import {TableWidget} from "./table_widget"
import {TableColumn} from "./table_column"
import {CellEditor} from "./cell_editors"
import type {ColumnarDataSource} from "../../sources/columnar_data_source"
import type {IndexedSubset} from "../../sources/indexed_subset"
import type {ChildView, ViewStorage} from "core/build_views"
import {build_views, remove_views} from "core/build_views"
import type {PatchSet} from "core/patching"

import tables_css, * as tables from "styles/widgets/tables.css"
import slickgrid_css from "styles/widgets/slickgrid.css"

const {abs, ceil, max, min} = Math

type Pinning = NonNullable<GridOption<Column<Item>>["pinning"]>

export const AutosizeModes = {
  fit_columns: "FCV" as const,
  fit_viewport: "FVC" as const,
  force_fit: "LFF" as const,
  ignore_viewport: "IGV" as const,
  none: "NOA" as const,
}
export type AutosizeMode = "FCV" | "FVC" | "LFF" | "IGV" | "NOA"

export class TableDataProvider implements Partial<SlickDataView<Item>> {
  index: number[]
  source: ColumnarDataSource
  view: IndexedSubset

  constructor(source: ColumnarDataSource, view: IndexedSubset) {
    this.init(source, view)
  }

  init(source: ColumnarDataSource, view: IndexedSubset): void {
    if (DTINDEX_NAME in source.data) {
      throw new Error(`special name ${DTINDEX_NAME} cannot be used as a data table column`)
    }

    this.source = source
    this.view = view
    this.index = [...this.view.indices]
  }

  getLength(): number {
    return this.index.length
  }

  getItem<T extends Item>(offset: number): T {
    const item: Item = {}
    const data = dict(this.source.data)
    for (const [field, column] of data) {
      const i = this.index[offset]
      const value = is_NDArray(column) ? column.get(i) : column[i]
      item[field] = value
    }
    item[DTINDEX_NAME] = this.index[offset]
    return item as T
  }

  getCellValue(i: number, field: string): unknown {
    return this.getField(i, field)
  }

  getItemMetadata(_index: number): ItemMetadata | null {
    return null
  }

  getField(offset: number, field: string): unknown {
    if (field == DTINDEX_NAME) {
      return this.index[offset]
    } else {
      const data = dict(this.source.data)
      const column = data.get(field) ?? []
      const i = this.index[offset]
      return is_NDArray(column) ? column.get(i) : column[i]
    }
  }

  setField(offset: number, field: string, value: unknown): void {
    // field assumed never to be internal index name (ctor would throw)
    const index = this.index[offset]
    const patches: PatchSet<unknown> = new Map([
      [field, [[index, value]]],
    ])
    this.source.patch(patches)
  }

  getRecords(): Item[] {
    return range(0, this.getLength()).map((i) => this.getItem(i))
  }

  getItems(): Item[] {
    return this.getRecords()
  }

  slice(start: number, end: number | null, step: number = 1): Item[] {
    end ??= this.getLength()
    return range(start, end, step).map((i) => this.getItem(i))
  }

  sort_data(columns: ColumnSort[]): void {
    let cols = columns.map((column) => [column.sortCol as ColumnType, column.sortAsc ? 1 : -1] as const)

    if (cols.length == 0) {
      cols = [[{id: unique_id(), field: DTINDEX_NAME}, 1]]
    }

    const records = this.getRecords()

    const lookup: {[key: number]: number} = {}
    this.index.forEach((v, i) => lookup[v] = i)

    this.index.sort((i0, i1) => {
      for (const [col, sign] of cols) {
        const field = col.field
        const v0 = records[lookup[i0]][field]
        const v1 = records[lookup[i1]][field]
        if (col.sorter != null) {
          return sign * col.sorter.compute(v0, v1)
        }
        if (v0 === v1) {
          continue
        }
        if (isNumber(v0) && isNumber(v1)) {
          /* eslint-disable @typescript-eslint/strict-boolean-expressions */
          return sign*(v0 - v1 || +isNaN(v0) - +isNaN(v1))
        } else {
          const result = `${v0}`.localeCompare(`${v1}`)
          if (result == 0) {
            continue
          } else {
            return sign*result
          }
        }
      }
      return 0
    })
  }
}

export class DataTableView extends WidgetView {
  declare model: DataTable

  protected readonly _subset_views: ViewStorage<IndexedSubset> = new Map()
  protected _column_views: ViewStorage<TableColumn> = new Map()

  protected data: TableDataProvider
  protected grid: SlickGrid<Item>

  protected _in_selection_update = false
  protected _width: number | null = null

  private _needs_full_row_flush = true

  get data_source(): p.Property<ColumnarDataSource> {
    return this.model.properties.source
  }

  protected wrapper_el: HTMLElement

  override _children_views(): ChildView[] {
    return [...super._children_views(), ...this._subset_views.values(), ...this._column_views.values()]
  }

  override async lazy_initialize(): Promise<void> {
    await super.lazy_initialize()
    await build_views(this._subset_views, [this.model.view], {parent: this})
    await build_views(this._column_views, this.model.columns, {parent: this})
  }

  override remove(): void {
    remove_views(this._subset_views)
    remove_views(this._column_views)
    if (this._is_grid_initialized()) {
      this.grid.destroy()
    }
    super.remove()
  }

  override connect_signals(): void {
    super.connect_signals()
    const rerender = () => {
      // Wait for the current data and column views before rendering.
      if (this.is_destroyed || !this._subset_views.has(this.model.view) || this.model.columns.some((col) => !this._column_views.has(col))) {
        return
      }
      this.rerender()
    }
    this.connect(this.model.change, rerender)

    const {columns} = this.model.properties
    this.on_transitive_change(columns, async () => {
      await build_views(this._column_views, this.model.columns, {parent: this})
      rerender()
    }, {
      // Editors are created from their models when editing starts, so changes
      // to editors don't need re-rendering, which would cancel editing, e.g.
      // when an editor's own search buttons change its search options. The same
      // applies to models used only by editors, e.g. sources of completions.
      recursive: (obj) => !(obj instanceof CellEditor),
      signals: (obj) => obj instanceof CellEditor ? [] : [obj.change],
    })

    this.on_change(this.model.properties.view, async () => {
      const {view} = this.model
      await build_views(this._subset_views, [view], {parent: this})
      if (this.model.view == view) {
        rerender()
      }
    })
    const update = () => this.updateGrid()
    this.on_transitive_change(this.model.properties.view, update, {
      signals: () => [this.model.view.properties.indices.change],
    })
    const {source} = this.model.properties
    this.on_transitive_change(source, update, {
      signals: () => {
        const {source} = this.model
        return [source.change, source.data_changed]
      },
    })
    const select = () => this.updateSelection()
    this.on_transitive_change(source, select, {
      signals: () => {
        const {selected} = this.model.source
        return [selected.change, selected.properties.indices.change]
      },
      on_replace: null,
    })
  }

  override stylesheets(): StyleSheetLike[] {
    return [...super.stylesheets(), slickgrid_css, tables_css]
  }

  override _after_resize(): void {
    super._after_resize()
    this.grid.resizeCanvas()
    this.updateLayout(true, false)
  }

  override _after_layout(): void {
    super._after_layout()
    this.grid.resizeCanvas()
    this.updateLayout(true, false)

    if (this._needs_full_row_flush) {
      // The grid was constructed while the container had incorrect/unstable width which
      // needs to be invalidated.
      this._needs_full_row_flush = false
      this.grid.invalidateAllRows()
      this.grid.render()
    }
  }

  override box_sizing(): DOMBoxSizing {
    const sizing = super.box_sizing()
    if (this.model.autosize_mode === "fit_viewport" && this._width != null) {
      sizing.width = this._width
    }
    return sizing
  }

  updateLayout(initialized: boolean, rerender: boolean): void {
    const autosize = this.autosize
    if (autosize === AutosizeModes.fit_columns || autosize === AutosizeModes.force_fit || autosize === AutosizeModes.ignore_viewport) {
      if (!initialized) {
        this.grid.resizeCanvas()
      }
      this.grid.autosizeColumns()
    } else if (initialized && rerender && autosize === AutosizeModes.fit_viewport) {
      this.grid.autosizeColumns()
      const old_width = this._width
      this._calculate_width()
      if (old_width !== this._width) {
        this.invalidate_layout()
      }
    }
  }

  /** SlickGrid pins rows by index, so this depends on the current number of rows. */
  protected _pinned_rows(): Pinning["rows"] | null {
    const {frozen_rows} = this.model
    if (frozen_rows == null || frozen_rows == 0) {
      return null
    }

    const length = this.data.getLength()
    const n = min(abs(frozen_rows), length)

    return frozen_rows > 0
      ? {top: range(0, n), bottom: []}
      : {top: [], bottom: range(length - n, length)}
  }

  updateGrid(): void {
    if (!this._is_grid_initialized() || !this._subset_views.has(this.model.view)) {
      return
    }
    this.data.init(this.model.source, this.model.view)

    // This is obnoxious but there is no better way to programmatically force
    // a re-sort on the existing sorted columns until/if we start using SlickDataView
    if (this.model.sortable) {
      const columns = this.grid.getColumns()
      const sorters = this.grid.getSortColumns().map((x) => ({
        columnId: x.columnId,
        sortCol: columns[this.grid.getColumnIndex(x.columnId)],
        sortAsc: x.sortAsc,
      }))

      this.data.sort_data(sorters)
    }
    const rows = this._pinned_rows()
    if (rows != null) {
      this.grid.setOptions({pinning: {rows}})
    }

    this.updateSelection()
    this.grid.invalidate()
    this.updateLayout(true, true)
  }

  updateSelection(): void {
    if (this.model.selectable === false || this._in_selection_update) {
      return
    }

    const {indices} = this.model.source.selected
    const lookup = new Map<number, number>()
    this.data.index.forEach((v, i) => lookup.set(v, i))
    const permuted_indices: number[] = []
    for (const i of indices) {
      const pos = lookup.get(i)
      if (pos !== undefined) {
        permuted_indices.push(pos)
      }
    }
    sort(permuted_indices)

    this._in_selection_update = true
    try {
      this.grid.setSelectedRows([...permuted_indices])
    } finally {
      this._in_selection_update = false
    }
    // If the selection is not in the current slickgrid viewport, scroll the
    // datatable to start at the row before the first selected row, so that
    // the selection is immediately brought into view. We don't scroll when
    // the selection is already in the viewport so that selecting from the
    // datatable itself does not re-scroll.
    const cur_grid_range = this.grid.getViewport()

    const scroll_index = this.model.get_scroll_index(cur_grid_range, permuted_indices)
    if (scroll_index != null) {
      this.grid.scrollRowToTop(scroll_index)
    }
  }

  newIndexColumn(): ColumnType {
    return {
      id: unique_id(),
      name: this.model.index_header,
      field: DTINDEX_NAME,
      width: this.model.index_width,
      autoSize: {rowSelectionMode: RowSelectionMode.AllRows},
      behavior: "select",
      cannotTriggerInsert: true,
      resizable: false,
      selectable: false,
      sortable: true,
      cssClass: tables.cell_index,
      headerCssClass: tables.header_index,
    }
  }

  get autosize(): AutosizeMode {
    return AutosizeModes[this.model.autosize_mode]
  }

  override render(): void {
    super.render()

    this.wrapper_el = div({class: tables.data_table, style: "width: 100%; height: 100%;"})
    this.shadow_el.appendChild(this.wrapper_el)
  }

  protected _render_table(): void {
    const columns: ColumnType[] = this.model.columns.filter((column) => column.visible).map((column) => {
      const column_view = this._column_views.get(column)!
      return {...column_view.toColumn(), parent: this}
    })

    let checkbox_selector: SlickCheckboxSelectColumn<Item> | null = null
    if (this.model.selectable == "checkbox") {
      checkbox_selector = new SlickCheckboxSelectColumn({cssClass: tables.cell_select})
      columns.unshift(checkbox_selector.getColumnDefinition() as ColumnType)
    }

    if (this.model.index_position != null) {
      const index_position = this.model.index_position
      const index = this.newIndexColumn()
      // This is to be able to provide negative index behaviour that
      // matches what python users will expect
      if (index_position == -1) {
        columns.push(index)
      } else if (index_position < -1) {
        columns.splice(index_position+1, 0, index)
      } else {
        columns.splice(index_position, 0, index)
      }
    }

    this.data = new TableDataProvider(this.model.source, this.model.view)

    const {frozen_columns} = this.model
    const pinning: Pinning = {}

    if (frozen_columns != null && frozen_columns > 0) {
      const left = min(frozen_columns - 1, columns.length - 1)
      if (left >= 0) {
        pinning.columns = {left}
      }
    }

    const rows = this._pinned_rows()
    if (rows != null) {
      pinning.rows = rows
    }

    const options: GridOption<Column<Item>> = {
      enableCellNavigation: this.model.selectable !== false,
      enableColumnReorder: this.model.reorderable,
      autosizeColsMode: this.autosize,
      multiColumnSort: this.model.sortable,
      editable: this.model.editable,
      autoEdit: this.model.auto_edit,
      autoHeight: false,
      rowHeight: this.model.row_height,
      pinning,
      // By default SlickGrid grows the grid to keep 3 unpinned rows visible
      docking: {minCenterRowCount: 0},
      // SlickGrid's default is window.alert()
      errorCallback: (message) => logger.warn(message),
      explicitInitialization: false,
      multiSelect: this.model.multi_selectable,
      shadowRoot: this.shadow_el,
      colAutosizeTreatAsLockedBelowWidth: 0,
      viewportSwitchToScrollModeWidthPercent: 100,
    }

    this.grid = new SlickGrid(this.wrapper_el, this.data, columns, options)

    if (this.autosize == AutosizeModes.fit_viewport) {
      this.grid.autosizeColumns()
      this._calculate_width()
    }

    this.grid.onSort.subscribe((_event: SlickEventData, args: MultiColumnSort | SingleColumnSort) => {
      if (!this.model.sortable) {
        return
      }

      const to_sort: ColumnSort[] = args.multiColumnSort ? args.sortCols : [args]
      if (to_sort.length === 0) {
        return
      }
      this.data.sort_data(to_sort)
      this.grid.invalidate()
      this.updateSelection()
      this.grid.render()
      if (!this.model.header_row) {
        this._hide_header()
      }
      this.model.update_sort_columns(to_sort)
    })

    if (this.model.selectable !== false) {
      this.grid.setSelectionModel(new SlickRowSelectionModel({selectActiveRow: checkbox_selector == null}))
      if (checkbox_selector != null) {
        this.grid.registerPlugin(checkbox_selector)
      }

      const pluginOptions = {
        dataItemColumnValueExtractor(val: Item, col: Column) {
          // As defined in this file, Item can contain any type values
          let value = val[col.field]
          if (isString(value)) {
            value = value.replace(/\n/g, "\\n")
          }
          return value
        },
        includeHeaderWhenCopying: false,
      }

      this.grid.registerPlugin(new SlickCellExternalCopyManager(pluginOptions))

      this.grid.onSelectedRowsChanged.subscribe((_event: SlickEventData, args: OnSelectedRowsChangedEventArgs) => {
        if (this._in_selection_update) {
          return
        }
        const in_view_selected_indices = args.rows.map((i: number) => this.data.index[i])
        const visible_indices = new Set(this.data.index)
        const hidden_selected_indices = filter(this.model.source.selected.indices, (i) => !visible_indices.has(i))
        this.model.source.selected.indices = sorted([...in_view_selected_indices, ...hidden_selected_indices])
      })

      this.updateSelection()

      if (!this.model.header_row) {
        this._hide_header()
      }
    }
  }

  override _after_render(): void {
    this._render_table()
    this.updateLayout(this._is_grid_initialized(), false)
    super._after_render()
  }

  private _is_grid_initialized(): boolean {
    // `grid` is assigned in `render()`, which its type doesn't reflect
    return (this.grid as SlickGrid<Item> | undefined) !== undefined
  }

  private _calculate_width(): void {
    let width = 0
    for (const column of this.grid.getColumns()) {
      width += column.width ?? 0
    }
    this._width = ceil(width)
  }

  _hide_header(): void {
    for (const el of this.shadow_el.querySelectorAll(".slick-header-columns, .slick-header-columns-root")) {
      (el as HTMLElement).style.height = "0px"
    }
    this.grid.resizeCanvas()
  }

  get_selected_rows(): number[] {
    return sorted(this.grid.getSelectedRows())
  }
}

export namespace DataTable {
  export type Attrs = p.AttrsOf<Props>

  export type Props = TableWidget.Props & {
    autosize_mode: p.Property<"fit_columns" | "fit_viewport" | "none" | "force_fit" | "ignore_viewport">
    auto_edit: p.Property<boolean>
    columns: p.Property<TableColumn[]>
    frozen_columns: p.Property<number | null>
    frozen_rows: p.Property<number | null>
    sortable: p.Property<boolean>
    reorderable: p.Property<boolean>
    editable: p.Property<boolean>
    selectable: p.Property<boolean | "checkbox">
    index_position: p.Property<number | null>
    index_header: p.Property<string>
    index_width: p.Property<number>
    scroll_to_selection: p.Property<boolean>
    header_row: p.Property<boolean>
    row_height: p.Property<number>
    multi_selectable: p.Property<boolean>
  }
}

export interface DataTable extends DataTable.Attrs {}

export class DataTable extends TableWidget {
  declare properties: DataTable.Props
  declare __view_type__: DataTableView

  private _sort_columns: ColumnSort[] = []
  get sort_columns(): ColumnSort[] {
    return this._sort_columns
  }

  static {
    this.prototype.default_view = DataTableView

    this.define<DataTable.Props>(({Bool, Enum, Int, List, Nullable, Or, Ref, Str}) => ({
      autosize_mode:       [ Enum("fit_columns", "fit_viewport", "none", "force_fit", "ignore_viewport"), "force_fit" ],
      auto_edit:           [ Bool, false ],
      columns:             [ List(Ref(TableColumn)), [] ],
      frozen_columns:      [ Nullable(Int), null ],
      frozen_rows:         [ Nullable(Int), null ],
      sortable:            [ Bool, true ],
      reorderable:         [ Bool, true ],
      editable:            [ Bool, false ],
      selectable:          [ Or(Bool, Enum("checkbox")), true ],
      index_position:      [ Nullable(Int), 0 ],
      index_header:        [ Str, "#" ],
      index_width:         [ Int, 40 ],
      scroll_to_selection: [ Bool, true ],
      header_row:          [ Bool, true ],
      row_height:          [ Int, 25 ],
      multi_selectable:    [ Bool, true ],
    }))

    this.override<DataTable.Props>({
      width: 600,
      height: 400,
    })
  }

  update_sort_columns(sort_cols: ColumnSort[]): void {
    this._sort_columns = sort_cols.filter((entry) => entry.sortCol != null)
  }

  get_scroll_index(grid_range: {top: number, bottom: number}, selected_indices: Arrayable<number>): number | null {
    if (!this.scroll_to_selection || (selected_indices.length == 0)) {
      return null
    }

    if (!some(selected_indices, i => grid_range.top <= i && i <= grid_range.bottom)) {
      return max(0, min(...selected_indices) - 1)
    }

    return null
  }
}
