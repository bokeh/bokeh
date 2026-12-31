import {display} from "#framework/layouts"
import {mouse_click} from "#framework/interactive"
import {expect} from "#framework/assertions"

import {ColumnDataSource, CustomJSCompare, NanCompare} from "@bokehjs/models"
import {DataTable, TableColumn} from "@bokehjs/models/widgets/tables"
import type {DataTableView} from "@bokehjs/models/widgets/tables/data_table"

describe("DataTable", () => {

  it("should allow sorting a non-selectable table", async () => {
    const source = ColumnDataSource.create({data: {foo: [10, 20, 30, 40], bar: [3.4, 1.2, 0, -10]}})

    const foo_col = TableColumn.create({field: "foo", title: "Foo", width: 200})
    const bar_col = TableColumn.create({field: "bar", title: "Bar", width: 200})
    const columns = [foo_col, bar_col]

    const table = DataTable.create({source, columns, sortable: true, selectable: false})
    const {view} = await display(table, [600, 400])

    const el = view.shadow_el.querySelectorAll(".slick-header-column")[2]
    await mouse_click(el)
    await view.ready
  })

  it("should allow sorting with a NanCompare", async () => {
    const source = ColumnDataSource.create({data: {foo: [10, 20, 30, 40], bar: [3.4, NaN, 0, -10]}})

    const foo_col = TableColumn.create({field: "foo", title: "Foo", width: 200})
    const bar_col = TableColumn.create({field: "bar", title: "Bar", width: 200, sorter: NanCompare.create()})
    const columns = [foo_col, bar_col]

    const table = DataTable.create({source, columns, sortable: true})
    const {view} = await display(table, [600, 400])

    const el = view.shadow_el.querySelectorAll(".slick-header-column")[2]
    await mouse_click(el)
    await view.ready
  })

  it("should allow sorting with a CustomJSCompare", async () => {
    const source = ColumnDataSource.create({data: {foo: [10, 20, 30, 40], bar: ["a 1", "a 10", "a 100", "a 2"]}})

    const foo_col = TableColumn.create({field: "foo", title: "Foo", width: 200})

    const sorter = CustomJSCompare.create({
      code: `
            const xn = Number(x.split(" ")[1])
            const yn = Number(y.split(" ")[1])
            return xn == yn ? 0 : (xn < yn ? -1 : 1)
         `,
    })
    const bar_col = TableColumn.create({field: "bar", title: "Bar", width: 200, sorter})
    const columns = [foo_col, bar_col]

    const table = DataTable.create({source, columns, sortable: true})
    const {view} = await display(table, [600, 400])

    const el = view.shadow_el.querySelectorAll(".slick-header-column")[2]
    await mouse_click(el)
    await view.ready
  })

  it("should create a horizontal scrollbar with autosize_mode='fit_columns' inside a narrow layout", async () => {
    const source = ColumnDataSource.create({
      data: {
        text: ["something", "something"],
        number: [0.33, 0.33],
        other_number: [12345, 12345],
      },
    })

    const columns = [
      TableColumn.create({field: "text", title: "Text"}),
      TableColumn.create({field: "number", title: "Number"}),
      TableColumn.create({field: "other_number", title: "Other number"}),
    ]

    const table = DataTable.create({
      source,
      columns,
      width: 150,
      height: 200,
      autosize_mode: "fit_columns",
    })

    await display(table, [150, 200])
  })

  it("should leave whitespace when viewport exceeds total column width with autosize_mode='ignore_viewport'", async () => {
    const source = ColumnDataSource.create({
      data: {
        text: ["something", "something"],
        number: [0.33, 0.33],
        other_number: [12345, 12345],
      },
    })

    const columns = [
      TableColumn.create({field: "text", title: "Text"}),
      TableColumn.create({field: "number", title: "Number"}),
      TableColumn.create({field: "other_number", title: "Other number"}),
    ]

    const table = DataTable.create({
      source,
      columns,
      width: 450,
      height: 200,
      autosize_mode: "ignore_viewport",
    })

    await display(table, [450, 200])
  })

  function make_frozen_table(attrs: Partial<DataTable.Attrs>) {
    const n = 20
    const source = ColumnDataSource.create({
      data: {
        a: Array.from({length: n}, (_, i) => `a${i}`),
        b: Array.from({length: n}, (_, i) => `b${i}`),
        c: Array.from({length: n}, (_, i) => `c${i}`),
        d: Array.from({length: n}, (_, i) => `d${i}`),
        e: Array.from({length: n}, (_, i) => `e${i}`),
      },
    })

    // wide enough in total to overflow the viewport, so that frozen columns matter
    const columns = ["a", "b", "c", "d", "e"].map((field) => {
      return TableColumn.create({field, title: field.toUpperCase(), width: 150})
    })

    return DataTable.create({
      source,
      columns,
      width: 400,
      height: 250,
      index_position: null,
      autosize_mode: "none",
      ...attrs,
    })
  }

  // Frozen columns/rows are only distinguishable from regular ones once the
  // grid is scrolled, so scroll every viewport before the baseline is taken.
  async function show_frozen_scrolled(attrs: Partial<DataTable.Attrs>, left: number, top: number) {
    const {view} = await display(make_frozen_table(attrs), [400, 250])
    const viewports = view.shadow_el.querySelectorAll<HTMLElement>(".slick-viewport")
    expect(viewports.length).to.be.above(0)
    for (const el of viewports) {
      el.scrollLeft = left
      el.scrollTop = top
      el.dispatchEvent(new Event("scroll"))
    }
    await view.ready
  }

  it("should keep the first column in place after scrolling right with frozen_columns=1", async () => {
    await show_frozen_scrolled({frozen_columns: 1}, 300, 0)
  })

  it("should keep the first two columns in place after scrolling right with frozen_columns=2", async () => {
    await show_frozen_scrolled({frozen_columns: 2}, 300, 0)
  })

  it("should keep the first rows in place after scrolling down with frozen_rows=2", async () => {
    await show_frozen_scrolled({frozen_rows: 2}, 0, 100)
  })

  it("should keep the last rows in place after scrolling up with frozen_rows=-2", async () => {
    await show_frozen_scrolled({frozen_rows: -2}, 0, 0)
  })

  it("should keep frozen columns and rows in place after scrolling both ways", async () => {
    await show_frozen_scrolled({frozen_columns: 1, frozen_rows: 1}, 300, 100)
  })

  it("should keep the first column in place with the index column present and frozen_columns=1", async () => {
    await show_frozen_scrolled({frozen_columns: 1, index_position: 0}, 300, 0)
  })

  async function scroll_viewports(view: DataTableView, left: number, top: number) {
    const viewports = view.shadow_el.querySelectorAll<HTMLElement>(".slick-viewport")
    expect(viewports.length).to.be.above(0)
    for (const el of viewports) {
      el.scrollLeft = left
      el.scrollTop = top
      el.dispatchEvent(new Event("scroll"))
    }
    await view.ready
    // give the grid a chance to render the rows that scrolled into view
    await new Promise<void>((resolve) => setTimeout(resolve, 100))
    await view.ready
  }

  // Columns are sized from their content, which has to include rows far beyond the first
  // few, so these tests scroll to rows with the widest values before the baseline is taken.
  it("should size the index column to fit the largest index with autosize_mode='fit_columns'", async () => {
    const n = 100_000
    const source = ColumnDataSource.create({data: {x: Array.from({length: n}, (_, i) => i % 10)}})
    const columns = [TableColumn.create({field: "x", title: "X", width: 50})]
    const table = DataTable.create({
      source, columns, width: 400, height: 250, row_height: 25,
      index_position: 0, autosize_mode: "ignore_viewport",
    })
    const {view} = await display(table, [400, 250])
    await scroll_viewports(view, 0, (n - 10)*25)
  })

  it("should size string columns to fit wide values far below the first rows with autosize_mode='fit_columns'", async () => {
    const n = 10_000
    const wide_from = 5_000
    const source = ColumnDataSource.create({
      data: {
        text: Array.from({length: n}, (_, i) => i < wide_from ? `s${i % 10}` : `a-much-wider-value-${i}`),
      },
    })
    const columns = [TableColumn.create({field: "text", title: "Text", width: 50})]
    const table = DataTable.create({
      source, columns, width: 450, height: 250, row_height: 25,
      index_position: null, autosize_mode: "ignore_viewport",
    })
    const {view} = await display(table, [450, 250])
    await scroll_viewports(view, 0, (wide_from + 100)*25)
  })

})
