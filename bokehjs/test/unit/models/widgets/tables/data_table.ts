import {display, column} from "#framework/layouts"
import {restorable} from "#framework/util"
import {spy} from "sinon"
import {TableColumn} from "@bokehjs/models/widgets/tables/table_column"
import {BooleanFormatter} from "@bokehjs/models/widgets/tables/cell_formatters"
import {StringEditor} from "@bokehjs/models/widgets/tables/cell_editors"
import {DataSourceCompletions} from "@bokehjs/models/widgets/data_source_completions"
import {GroupFilter} from "@bokehjs/models/filters/group_filter"
import {IndexFilter} from "@bokehjs/models/filters/index_filter"
import {expect, expect_not_null} from "#framework/assertions"

import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import {IndexedSubset} from "@bokehjs/models/sources/indexed_subset"

import {TableDataProvider, DataTable} from "@bokehjs/models/widgets/tables/data_table"
import {DTINDEX_NAME} from "@bokehjs/models/widgets/tables/definitions"

import {range} from "@bokehjs/core/util/array"

import type {SlickGrid} from "slickgrid"

import {build} from "../../sources/indexed_subset"

describe("data_table module", () => {

  it("should define DTINDEX_NAME", () => {
    expect(DTINDEX_NAME).to.be.equal("__bkdt_internal_index__")
  })

  it("refreshes filtered rows edited inside a data callback", async () => {
    const source = ColumnDataSource.create({data: {kind: ["b", "b"]}})
    const table = DataTable.create({
      source,
      view: IndexedSubset.create({filter: GroupFilter.create({field_name: "kind", group: "a"})}),
      columns: [TableColumn.create({field: "kind"})],
    })
    const {view} = await display(table)
    source.properties.data.change.connect(() => {
      source.get("kind")[1] = "a"
      source.change.emit()
    })
    source.data = {kind: ["a", "b"]}
    await view.ready
    expect([...table.view.indices]).to.be.equal([0, 1])
    const {data} = view as unknown as {data: TableDataProvider}
    expect(data.index).to.be.equal([0, 1])
  })

  it("refreshes filtered rows once per in-place edit after replacing the view and source", async () => {
    const table = DataTable.create({
      source: ColumnDataSource.create({data: {x: [1, 2]}}),
      view: IndexedSubset.create({filter: IndexFilter.create({indices: [0]})}),
      columns: [TableColumn.create({field: "x"})],
    })
    const {view} = await display(table)
    table.view = IndexedSubset.create({filter: IndexFilter.create({indices: [1]})})
    await view.ready
    const replacement = ColumnDataSource.create({data: {x: [10, 20]}})
    table.source = replacement
    await view.ready

    using update = restorable(spy(view, "updateGrid"))
    replacement.get("x")[1] = 26
    replacement.change.emit()
    const state = view as unknown as {data: TableDataProvider}
    expect(update.callCount).to.be.equal(1)
    expect(state.data.getField(0, "x")).to.be.equal(26)
  })

  it("reconnects replacement views, sources and selections and disposes obsolete views", async () => {
    const old_source = ColumnDataSource.create({data: {x: [1, 2, 3]}})
    const old_view = IndexedSubset.create({filter: IndexFilter.create({indices: [0, 2]})})
    const table = DataTable.create({
      source: old_source, view: old_view, columns: [TableColumn.create({field: "x"})], width: 300, height: 200,
    })
    const {view} = await display(table)
    const old_child = view.owner.get_one(old_view)
    const old_column = view.owner.get_one(table.columns[0])
    const state = view as unknown as {data: TableDataProvider, grid: {getSelectedRows(): number[]}}
    const current = IndexedSubset.create({filter: IndexFilter.create({indices: [1]})})
    table.setv({view: current, columns: [TableColumn.create({field: "x"})]})
    await view.ready
    expect(old_child.is_destroyed).to.be.true
    expect(old_column.is_destroyed).to.be.true
    expect(state.data.index).to.be.equal([1])
    const replacement = ColumnDataSource.create({data: {x: [10, 20, 30]}})
    using update = restorable(spy(view, "updateGrid"))
    table.source = replacement
    expect(update.callCount).to.be.equal(1)
    replacement.patch({x: [[1, 25]]})
    replacement.selected.indices = [1]
    await view.ready
    expect(state.data.getField(0, "x")).to.be.equal(25)
    expect(state.grid.getSelectedRows()).to.be.equal([0])
    update.resetHistory()
    using select = restorable(spy(view, "updateSelection"))
    old_source.stream({x: [4]})
    old_source.selected.indices = [0]
    old_view.filter = IndexFilter.create({indices: [0]})
    await view.ready
    expect(update.callCount).to.be.equal(0)
    expect(select.callCount).to.be.equal(0)
    current.filter = IndexFilter.create({indices: [0, 2]})
    await view.ready
    expect(state.data.index).to.be.equal([0, 2])
    expect(state.data.getField(1, "x")).to.be.equal(30)
  })

  it("re-renders when columns change, but not when their editors change", async () => {
    const source = ColumnDataSource.create({data: {x: ["a", "b"]}})
    const editor = StringEditor.create({completions: ["a", "b"]})
    const column = TableColumn.create({field: "x", editor})
    const table = DataTable.create({source, columns: [column], editable: true, width: 300, height: 200})
    const {view} = await display(table)
    using rerender = restorable(spy(view, "rerender"))
    // Changing an editor while editing would cancel the edit if the table re-rendered.
    editor.case_sensitive = !editor.case_sensitive
    await view.ready
    expect(rerender.callCount).to.be.equal(0)
    column.title = "X"
    await view.ready
    expect(rerender.called).to.be.true
    rerender.resetHistory()
    column.editor = StringEditor.create()
    await view.ready
    expect(rerender.called).to.be.true
  })

  it("keeps an edit in progress when models used by its editor change", async () => {
    const source = ColumnDataSource.create({data: {x: ["a", "b"]}})
    const cities = ColumnDataSource.create({data: {city: ["Kraków"]}})
    const completions = DataSourceCompletions.create({source: cities, column: "city"})
    const column = TableColumn.create({field: "x", editor: StringEditor.create({completions})})
    const table = DataTable.create({source, columns: [column], editable: true, width: 300, height: 200})
    const {view} = await display(table)
    const {grid} = view as unknown as {grid: SlickGrid}
    using rerender = restorable(spy(view, "rerender"))

    grid.setActiveCell(0, 1)
    grid.editActiveCell()
    const editor = grid.getCellEditor()
    expect_not_null(editor)
    editor.setValue?.("typed")

    cities.data = {city: ["Kraków", "Toruń"]}
    completions.column = "city2"
    await view.ready
    expect(rerender.callCount).to.be.equal(0)
    expect(grid.getCellEditor()).to.be.equal(editor)
    expect(editor.serializeValue()).to.be.equal("typed")

    // Other models used by columns still re-render the table.
    column.formatter.tags = ["changed"]
    await view.ready
    expect(rerender.called).to.be.true
  })

  it("cancels pending table data and column view replacements when the table is removed", async () => {
    const source = ColumnDataSource.create({data: {x: [1, 2, 3]}})
    const table = DataTable.create({source, columns: [TableColumn.create({field: "x"})], width: 300, height: 200})
    const layout = column([table])
    const {view} = await display(layout)
    const table_view = view.owner.get_one(table)
    using rerender = restorable(spy(table_view, "rerender"))
    table.setv({view: IndexedSubset.create({filter: IndexFilter.create({indices: [1]})}), columns: [TableColumn.create({field: "x"})]})
    layout.children = []
    await view.ready
    expect(table_view.is_destroyed).to.be.true
    expect(rerender.callCount).to.be.equal(0)
    using update = restorable(spy(table_view, "updateGrid"))
    source.stream({x: [4]})
    table.view.filter = IndexFilter.create({indices: [0]})
    await view.ready
    expect(update.callCount).to.be.equal(0)
    expect(table_view._children_views().filter((child) => child?.model instanceof IndexedSubset).length).to.be.equal(0)
  })

  describe("DataTable class", () => {

    describe("get_scroll_index method", () => {

      it("should return null when scroll_to_selection=false", () => {
        const t = DataTable.create({scroll_to_selection: false})
        expect(t.get_scroll_index({top: 0, bottom: 16}, [])).to.be.null
        expect(t.get_scroll_index({top: 0, bottom: 16}, [10])).to.be.null
        expect(t.get_scroll_index({top: 0, bottom: 16}, [18])).to.be.null
      })

      it("should return null when scroll_to_selection=true but selection is empty", () => {
        const t = DataTable.create({scroll_to_selection: true})
        expect(t.get_scroll_index({top: 0, bottom: 16}, [])).to.be.null
      })

      it("should return null when scroll_to_selection=true but any selection is already in range", () => {
        const t = DataTable.create({scroll_to_selection: true})
        expect(t.get_scroll_index({top: 0, bottom: 16}, [2])).to.be.null
        expect(t.get_scroll_index({top: 5, bottom: 16}, [2, 10])).to.be.null
        expect(t.get_scroll_index({top: 5, bottom: 16}, [2, 10, 18])).to.be.null
      })

      it("should return (min-1) when scroll_to_selection=true but no selection is in range", () => {
        const t = DataTable.create({scroll_to_selection: true})
        expect(t.get_scroll_index({top: 5, bottom: 16}, [2])).to.be.equal(1)
        expect(t.get_scroll_index({top: 5, bottom: 16}, [2, 18])).to.be.equal(1)
        expect(t.get_scroll_index({top: 5, bottom: 16}, [18])).to.be.equal(17)
      })
    })
  })

  describe("DataProvider class", () => {

    it("should raise an error if DTINDEX_NAME is in source", async () => {
      const bad = ColumnDataSource.create({data: {__bkdt_internal_index__: [0, 1, 2, 10], bar: [3.4, 1.2, 0, -10]}})
      const view = IndexedSubset.create()
      await build(view, bad)
      expect(() => new TableDataProvider(bad, view)).to.throw()
    })

    it("should construct an internal index", async () => {
      const source = ColumnDataSource.create({data: {index: [0, 1, 2, 10], bar: [3.4, 1.2, 0, -10]}})
      const view = IndexedSubset.create()
      await build(view, source)
      const dp = new TableDataProvider(source, view)
      expect(dp.index).to.be.equal([0, 1, 2, 3])
    })

    it("should report the data source length", async () => {
      const source = ColumnDataSource.create({data: {index: [0, 1, 2, 10], bar: [3.4, 1.2, 0, -10]}})
      const view = IndexedSubset.create()
      await build(view, source)
      const dp = new TableDataProvider(source, view)
      expect(dp.getLength()).to.be.equal(4)
    })

    it("should return items when unsorted", async () => {
      const source = ColumnDataSource.create({data: {index: [0, 1, 2, 10], bar: [3.4, 1.2, 0, -10]}})
      const view = IndexedSubset.create()
      await build(view, source)
      const dp = new TableDataProvider(source, view)

      expect(dp.getItems()).to.be.equal([
        {__bkdt_internal_index__: 0, index: 0,  bar: 3.4},
        {__bkdt_internal_index__: 1, index: 1,  bar: 1.2},
        {__bkdt_internal_index__: 2, index: 2,  bar: 0},
        {__bkdt_internal_index__: 3, index: 10, bar: -10},
      ])
    })

    it("should return all items when unsorted", async () => {
      const source = ColumnDataSource.create({data: {index: [0, 1, 2, 10], bar: [3.4, 1.2, 0, -10]}})
      const view = IndexedSubset.create()
      await build(view, source)
      const dp = new TableDataProvider(source, view)

      expect(dp.getItems()).to.be.equal([
        {__bkdt_internal_index__: 0, index: 0,  bar: 3.4},
        {__bkdt_internal_index__: 1, index: 1,  bar: 1.2},
        {__bkdt_internal_index__: 2, index: 2,  bar: 0},
        {__bkdt_internal_index__: 3, index: 10, bar: -10},
      ])
    })

    it("should return items when sorted", async () => {
      const source = ColumnDataSource.create({data: {index: [0, 1, 2, 10], bar: [3.4, 1.2, 0, -10]}})
      const view = IndexedSubset.create()
      await build(view, source)
      const dp = new TableDataProvider(source, view)
      const fake_col = {columnId: "bar", sortAsc: true, sortCol: {id: "bar", field: "bar"}}
      dp.sort_data([fake_col])

      expect(dp.getItems()).to.be.equal([
        {__bkdt_internal_index__: 3, index: 10, bar: -10},
        {__bkdt_internal_index__: 2, index: 2,  bar: 0},
        {__bkdt_internal_index__: 1, index: 1,  bar: 1.2},
        {__bkdt_internal_index__: 0, index: 0,  bar: 3.4},
      ])
    })

    it("should return fields when unsorted", async () => {
      const source = ColumnDataSource.create({data: {index: [0, 1, 2, 10], bar: [3.4, 1.2, 0, -10]}})
      const view = IndexedSubset.create()
      await build(view, source)
      const dp = new TableDataProvider(source, view)

      expect(dp.getField(0, "index")).to.be.equal(0)
      expect(dp.getField(1, "index")).to.be.equal(1)
      expect(dp.getField(2, "index")).to.be.equal(2)
      expect(dp.getField(3, "index")).to.be.equal(10)

      expect(dp.getField(0, "bar")).to.be.equal(3.4)
      expect(dp.getField(1, "bar")).to.be.equal(1.2)
      expect(dp.getField(2, "bar")).to.be.equal(0)
      expect(dp.getField(3, "bar")).to.be.equal(-10)

      expect(dp.getField(0, DTINDEX_NAME)).to.be.equal(0)
      expect(dp.getField(1, DTINDEX_NAME)).to.be.equal(1)
      expect(dp.getField(2, DTINDEX_NAME)).to.be.equal(2)
      expect(dp.getField(3, DTINDEX_NAME)).to.be.equal(3)
    })

    it("should return fields when sorted", async () => {
      const source = ColumnDataSource.create({data: {index: [0, 1, 2, 10], bar: [3.4, 1.2, 0, -10]}})
      const view = IndexedSubset.create()
      await build(view, source)
      const dp = new TableDataProvider(source, view)

      const fake_col = {columnId: "bar", sortAsc: true, sortCol: {id: "bar", field: "bar"}}
      dp.sort_data([fake_col])

      expect(dp.getField(0, "index")).to.be.equal(10)
      expect(dp.getField(1, "index")).to.be.equal(2)
      expect(dp.getField(2, "index")).to.be.equal(1)
      expect(dp.getField(3, "index")).to.be.equal(0)

      expect(dp.getField(0, "bar")).to.be.equal(-10)
      expect(dp.getField(1, "bar")).to.be.equal(0)
      expect(dp.getField(2, "bar")).to.be.equal(1.2)
      expect(dp.getField(3, "bar")).to.be.equal(3.4)

      expect(dp.getField(0, DTINDEX_NAME)).to.be.equal(3)
      expect(dp.getField(1, DTINDEX_NAME)).to.be.equal(2)
      expect(dp.getField(2, DTINDEX_NAME)).to.be.equal(1)
      expect(dp.getField(3, DTINDEX_NAME)).to.be.equal(0)
    })

    it("should get all records", async () => {
      const source = ColumnDataSource.create({data: {index: [0, 1, 2, 10], bar: [3.4, 1.2, 0, -10]}})
      const view = IndexedSubset.create()
      await build(view, source)
      const dp = new TableDataProvider(source, view)
      expect(dp.getRecords()).to.be.equal(range(0, dp.getLength()).map((i) => dp.getItem(i)))

      const fake_col = {columnId: "bar", sortAsc: true, sortCol: {id: "bar", field: "bar"}}
      dp.sort_data([fake_col])
      expect(dp.getRecords()).to.be.equal(range(0, dp.getLength()).map((i) => dp.getItem(i)))
    })

    it("should re-order only the index when sorted", async () => {
      const source = ColumnDataSource.create({data: {index: [0, 1, 2, 10], bar: [3.4, 1.2, 0, -10]}})
      const view = IndexedSubset.create()
      await build(view, source)
      const dp = new TableDataProvider(source, view)
      expect(dp.index).to.be.equal([0, 1, 2, 3])

      const fake_col = {columnId: "bar", sortAsc: true, sortCol: {id: "bar", field: "bar"}}
      dp.sort_data([fake_col])
      expect(dp.index).to.be.equal([3, 2, 1, 0])
      expect(dp.source.data).to.be.equal({index: [0, 1, 2, 10], bar: [3.4, 1.2, 0, -10]})
    })

    it("should set fields when unsorted", async () => {
      const source = ColumnDataSource.create({data: {index: [0, 1, 2, 10], bar: [3.4, 1.2, 0, -10]}})
      const view = IndexedSubset.create()
      await build(view, source)
      const dp = new TableDataProvider(source, view)

      dp.setField(0, "index", 10.1)
      expect(dp.source.data).to.be.equal({index: [10.1, 1, 2, 10], bar: [3.4, 1.2, 0, -10]})

      dp.setField(2, "bar", 100)
      expect(dp.source.data).to.be.equal({index: [10.1, 1, 2, 10], bar: [3.4, 1.2, 100, -10]})
    })

    it("should set fields when sorted", async () => {
      const source = ColumnDataSource.create({data: {index: [0, 1, 2, 10], bar: [3.4, 1.2, 0, -10]}})
      const view = IndexedSubset.create()
      await build(view, source)
      const dp = new TableDataProvider(source, view)
      const fake_col = {columnId: "bar", sortAsc: true, sortCol: {id: "bar", field: "bar"}}
      dp.sort_data([fake_col])

      dp.setField(0, "index", 10.1)
      expect(dp.source.data).to.be.equal({index: [0, 1, 2, 10.1], bar: [3.4, 1.2, 0, -10]})

      dp.setField(2, "bar", 100)
      expect(dp.source.data).to.be.equal({index: [0, 1, 2, 10.1], bar: [3.4, 100, 0, -10]})
    })

    it("should support sorting NaNs and infinities", async () => {
      const source = ColumnDataSource.create({
        data: {
          index: ["A", "B", "C", "D", "E", "F", "G", "H", "I", "J"],
          col0: [3.4, -Infinity, NaN, 1.21, 1.2, -Infinity, Infinity, 0, NaN, -10],
        },
      })
      const view = IndexedSubset.create()
      await build(view, source)
      const dp = new TableDataProvider(source, view)

      expect(dp.getItems()).to.be.equal([
        {__bkdt_internal_index__: 0, index: "A", col0: 3.4},
        {__bkdt_internal_index__: 1, index: "B", col0: -Infinity},
        {__bkdt_internal_index__: 2, index: "C", col0: NaN},
        {__bkdt_internal_index__: 3, index: "D", col0: 1.21},
        {__bkdt_internal_index__: 4, index: "E", col0: 1.2},
        {__bkdt_internal_index__: 5, index: "F", col0: -Infinity},
        {__bkdt_internal_index__: 6, index: "G", col0: Infinity},
        {__bkdt_internal_index__: 7, index: "H", col0: 0},
        {__bkdt_internal_index__: 8, index: "I", col0: NaN},
        {__bkdt_internal_index__: 9, index: "J", col0: -10},
      ])

      dp.sort_data([{columnId: "col0", sortCol: {id: "col0", field: "col0"}, sortAsc: true}])

      expect(dp.getItems()).to.be.equal([
        {__bkdt_internal_index__: 1, index: "B", col0: -Infinity},
        {__bkdt_internal_index__: 5, index: "F", col0: -Infinity},
        {__bkdt_internal_index__: 9, index: "J", col0: -10},
        {__bkdt_internal_index__: 7, index: "H", col0: 0},
        {__bkdt_internal_index__: 4, index: "E", col0: 1.2},
        {__bkdt_internal_index__: 3, index: "D", col0: 1.21},
        {__bkdt_internal_index__: 0, index: "A", col0: 3.4},
        {__bkdt_internal_index__: 6, index: "G", col0: Infinity},
        {__bkdt_internal_index__: 2, index: "C", col0: NaN},
        {__bkdt_internal_index__: 8, index: "I", col0: NaN},
      ])

      dp.sort_data([{columnId: "col0", sortCol: {id: "col0", field: "col0"}, sortAsc: false}])

      expect(dp.getItems()).to.be.equal([
        {__bkdt_internal_index__: 2, index: "C", col0: NaN},
        {__bkdt_internal_index__: 8, index: "I", col0: NaN},
        {__bkdt_internal_index__: 6, index: "G", col0: Infinity},
        {__bkdt_internal_index__: 0, index: "A", col0: 3.4},
        {__bkdt_internal_index__: 3, index: "D", col0: 1.21},
        {__bkdt_internal_index__: 4, index: "E", col0: 1.2},
        {__bkdt_internal_index__: 7, index: "H", col0: 0},
        {__bkdt_internal_index__: 9, index: "J", col0: -10},
        {__bkdt_internal_index__: 1, index: "B", col0: -Infinity},
        {__bkdt_internal_index__: 5, index: "F", col0: -Infinity},
      ])
    })

    it("renders visible non-zero-sized icons for BooleanFormatter in DataTable", async () => {
      const icons = ["check", "check-circle", "check-circle-o", "check-square", "check-square-o"] as const
      const source = ColumnDataSource.create({data: {flag: [true, false]}})
      const columns = icons.map((icon) =>
        TableColumn.create({field: "flag", title: icon, formatter: BooleanFormatter.create({icon})}),
      )
      const table = DataTable.create({
        source,
        columns,
        index_position: null,
        width: 500,
        height: 100,
      })
      const {view} = await display(table, [500, 100])
      const rows = view.shadow_el.querySelectorAll(".slick-row")
      expect(rows.length).to.be.equal(2)

      const true_cells = rows[0].querySelectorAll(".slick-cell")
      const false_cells = rows[1].querySelectorAll(".slick-cell")
      expect(true_cells.length).to.be.equal(icons.length)
      expect(false_cells.length).to.be.equal(icons.length)

      for (let j = 0, n = icons.length; j < n; j++) {
        const icon_el = true_cells[j].querySelector("i")
        expect(icon_el).to.not.be.null
        expect(icon_el!.classList.contains(icons[j])).to.be.true

        const rect = icon_el!.getBoundingClientRect()
        expect(rect.width).to.be.above(0)
        expect(rect.height).to.be.above(0)

        const style = getComputedStyle(icon_el!)
        const mask = style.maskImage != "none" ? style.maskImage : style.webkitMaskImage
        expect(mask.includes("data:image/svg+xml")).to.be.true
        expect(style.backgroundColor).to.not.be.equal("rgba(0, 0, 0, 0)")

        expect(false_cells[j].querySelector("i")).to.be.null
        expect(false_cells[j].textContent).to.be.equal("")
      }
    })
  })

  describe("DataTable with frozen rows and columns", () => {

    async function make_table(n: number, attrs: Partial<DataTable.Attrs>) {
      const source = ColumnDataSource.create({data: {x: range(0, n)}})
      const columns = [TableColumn.create({field: "x"}), TableColumn.create({field: "x"})]
      const table = DataTable.create({source, columns, width: 400, height: 250, index_position: null, ...attrs})
      const {view} = await display(table, [400, 250])
      const grid = (view as any).grid
      return {source, view, grid}
    }

    it("should keep frozen_rows in sync with the number of rows", async () => {
      const {source, view, grid} = await make_table(0, {frozen_rows: 2})
      expect(grid.getOptions().pinning.rows).to.be.equal({top: [], bottom: []})

      source.stream({x: range(0, 10)})
      await view.ready
      expect(grid.getOptions().pinning.rows).to.be.equal({top: [0, 1], bottom: []})
    })

    it("should keep the last rows frozen when data changes with negative frozen_rows", async () => {
      const {source, view, grid} = await make_table(20, {frozen_rows: -2})

      source.stream({x: range(20, 30)})
      await view.ready
      expect(grid.getOptions().pinning.rows).to.be.equal({top: [], bottom: [28, 29]})

      source.data = {x: range(0, 5)}
      await view.ready
      expect(grid.getOptions().pinning.rows).to.be.equal({top: [], bottom: [3, 4]})
    })

    it("should not grow a short table to make room for unfrozen rows", async () => {
      for (const frozen_rows of [6, -6]) {
        const {view} = await make_table(20, {frozen_rows, height: 200})
        const viewport = view.shadow_el.querySelector<HTMLElement>(".slick-viewport")!
        expect(viewport.getBoundingClientRect().bottom).to.be.below(view.el.getBoundingClientRect().bottom + 1)
      }
    })

    it("should not open an alert when columns can't be frozen", async () => {
      const alert = spy(window, "alert")
      try {
        await make_table(5, {frozen_columns: 2})
        expect(alert.called).to.be.false
      } finally {
        alert.restore()
      }
    })

    it("should hide the header with header_row=false and frozen_columns", async () => {
      const {view} = await make_table(5, {frozen_columns: 1, header_row: false})
      const header = view.shadow_el.querySelector<HTMLElement>(".slick-header")!
      expect(header.offsetHeight).to.be.below(2)
    })
  })
})
