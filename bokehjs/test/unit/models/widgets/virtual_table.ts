import {expect} from "#framework/assertions"
import {display} from "#framework/layouts"

import {VirtualTable, VirtualColumn} from "@bokehjs/models/widgets/virtual_table"
import type {VirtualTableView} from "@bokehjs/models/widgets/virtual_table"
import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import {IndexedSubset} from "@bokehjs/models/sources/indexed_subset"
import {IndexFilter} from "@bokehjs/models/filters/index_filter"
import {GroupFilter} from "@bokehjs/models/filters/group_filter"
import {CustomJSHover} from "@bokehjs/models/tools/inspectors/customjs_hover"
import {LinearColorMapper} from "@bokehjs/models/mappers/linear_color_mapper"
import {CategoricalColorMapper} from "@bokehjs/models/mappers/categorical_color_mapper"
import {range} from "@bokehjs/core/util/array"
import {defer} from "@bokehjs/core/util/defer"
import {stub} from "sinon"
import {MouseButton} from "@bokehjs/core/dom"

const {round} = Math

function make_table(n: number, attrs: Partial<VirtualTable.Attrs> = {}): VirtualTable {
  const source = ColumnDataSource.create({
    data: {
      name: range(0, n).map((i) => `item ${i}`),
      value: range(0, n).map((i) => (i*7) % n),
    },
  })
  const columns = [
    VirtualColumn.create({field: "name", title: "Name"}),
    VirtualColumn.create({field: "value", title: "Value", width: 80}),
  ]
  return VirtualTable.create({source, columns, width: 300, height: 200, ...attrs})
}

async function render(table: VirtualTable): Promise<VirtualTableView> {
  const {view} = await display(table, [400, 300])
  await defer()
  return view
}

function query<T extends Element = HTMLElement>(view: VirtualTableView, selector: string): T[] {
  return [...view.shadow_el.querySelectorAll<T>(selector)]
}

function viewport(view: VirtualTableView): HTMLElement {
  const [el] = query(view, ".bk-viewport")
  return el
}

function rows(view: VirtualTableView): HTMLElement[] {
  return query(view, ".bk-row")
}

function texts(view: VirtualTableView, col: number): string[] {
  return rows(view).map((row) => row.querySelectorAll(".bk-cell")[col].textContent)
}

type Modifiers = {shiftKey?: boolean, ctrlKey?: boolean, metaKey?: boolean}

function click(el: Element, modifiers: Modifiers = {}): void {
  el.dispatchEvent(new MouseEvent("click", {bubbles: true, composed: true, ...modifiers}))
}

function dblclick(el: Element): void {
  el.dispatchEvent(new MouseEvent("dblclick", {bubbles: true, composed: true}))
}

function key(el: Element, key: string, modifiers: Modifiers = {}): void {
  el.dispatchEvent(new KeyboardEvent("keydown", {key, bubbles: true, composed: true, cancelable: true, ...modifiers}))
}

/** Presses Ctrl/Cmd + Shift + C and returns the text written to the clipboard, if any. */
async function copy_raw(el: Element, modifiers: Modifiers = {ctrlKey: true}): Promise<string | null> {
  const write_text = stub(navigator.clipboard, "writeText").resolves()
  try {
    key(el, "C", {shiftKey: true, ...modifiers})
    await defer()
    return write_text.calledOnce ? write_text.firstCall.args[0] : null
  } finally {
    write_text.restore()
  }
}

/** Dispatches a copy event and returns the copied text, or `null` if the table didn't handle it. */
function copy(el: Element): string | null {
  const event = new ClipboardEvent("copy", {bubbles: true, composed: true, cancelable: true, clipboardData: new DataTransfer()})
  el.dispatchEvent(event)
  return event.defaultPrevented ? event.clipboardData!.getData("text/plain") : null
}

async function scroll_to(view: VirtualTableView, top: number): Promise<void> {
  const el = viewport(view)
  el.scrollTop = top
  el.dispatchEvent(new Event("scroll"))
  await defer()
}

describe("VirtualTable", () => {

  describe("should render rows", () => {

    it("only near the viewport", async () => {
      const view = await render(make_table(100_000))
      const n = rows(view).length
      expect(n).to.be.above(0)
      expect(n).to.be.below(40)
      expect(texts(view, 0)[0]).to.be.equal("item 0")
    })

    it("only near the viewport when its height isn't constrained", async () => {
      const view = await render(make_table(100_000, {height: null, row_height: 20}))
      const header_height = 20
      expect(viewport(view).clientHeight).to.be.equal(header_height + 10*20)
      expect(rows(view).length).to.be.below(40)
    })

    it("with natural height of fewer rows than the maximum", async () => {
      const view = await render(make_table(3, {height: null, row_height: 20}))
      const header_height = 20
      expect(viewport(view).clientHeight).to.be.equal(header_height + 3*20)
      expect(rows(view).length).to.be.equal(3)
    })

    it("after scrolling", async () => {
      const view = await render(make_table(100_000))
      await scroll_to(view, 50_000*25)
      const names = texts(view, 0)
      expect(names.length).to.be.below(40)
      expect(names.includes("item 50000")).to.be.true
      expect(names.includes("item 0")).to.be.false
    })

    it("with the full scroll height", async () => {
      const view = await render(make_table(1000, {row_height: 20}))
      const header_height = 20
      expect(viewport(view).scrollHeight).to.be.equal(1000*20 + header_height)
    })

    it("after streaming", async () => {
      const table = make_table(3)
      const view = await render(table)
      table.source.stream({name: ["item 3"], value: [100]})
      await defer()
      expect(texts(view, 0)).to.be.equal(["item 0", "item 1", "item 2", "item 3"])
    })

    it("without hidden columns", async () => {
      const table = make_table(3)
      const view = await render(table)
      expect(rows(view)[0].querySelectorAll(".bk-cell").length).to.be.equal(2)
      table.columns[0].visible = false
      await defer()
      expect(texts(view, 0)).to.be.equal(["0", "1", "2"])
    })

    it("with an index column", async () => {
      const view = await render(make_table(3, {show_index: true}))
      expect(texts(view, 0)).to.be.equal(["0", "1", "2"])
      expect(texts(view, 1)).to.be.equal(["item 0", "item 1", "item 2"])
    })
  })

  describe("should support selection", () => {

    it("not with click, but with Ctrl + click and Shift + click", async () => {
      const table = make_table(10)
      const view = await render(table)

      click(rows(view)[2])
      expect(table.source.selected.indices).to.be.equal([])
      await defer()
      expect(rows(view)[2].classList.contains("bk-active")).to.be.true

      click(rows(view)[2], {ctrlKey: true})
      expect(table.source.selected.indices).to.be.equal([2])

      click(rows(view)[4], {shiftKey: true})
      expect(table.source.selected.indices).to.be.equal([2, 3, 4])

      click(rows(view)[8], {ctrlKey: true})
      click(rows(view)[9], {shiftKey: true})
      expect(table.source.selected.indices).to.be.equal([2, 3, 4, 8, 9])

      click(rows(view)[3], {ctrlKey: true})
      expect(table.source.selected.indices).to.be.equal([2, 4, 8, 9])
    })

    it("with click when select_on_activate", async () => {
      const table = make_table(10, {select_on_activate: true})
      const view = await render(table)

      click(rows(view)[2])
      expect(table.source.selected.indices).to.be.equal([2])

      click(rows(view)[6], {shiftKey: true})
      expect(table.source.selected.indices).to.be.equal([2, 3, 4, 5, 6])

      click(rows(view)[4], {ctrlKey: true})
      expect(table.source.selected.indices).to.be.equal([2, 3, 5, 6])

      click(rows(view)[8], {ctrlKey: true})
      expect(table.source.selected.indices).to.be.equal([2, 3, 5, 6, 8])

      // Ctrl + click moves the anchor of Shift + click
      click(rows(view)[9], {shiftKey: true})
      expect(table.source.selected.indices).to.be.equal([8, 9])
    })

    it("of a single row when not multi_selectable", async () => {
      const table = make_table(10, {multi_selectable: false})
      const view = await render(table)
      click(rows(view)[2], {ctrlKey: true})
      click(rows(view)[5], {ctrlKey: true})
      expect(table.source.selected.indices).to.be.equal([5])
      click(rows(view)[7], {shiftKey: true})
      expect(table.source.selected.indices).to.be.equal([7])
    })

    it("not when not selectable", async () => {
      const table = make_table(10, {selectable: false})
      const view = await render(table)
      click(rows(view)[2], {ctrlKey: true})
      key(viewport(view), " ")
      expect(table.source.selected.indices).to.be.equal([])
    })

    it("with checkboxes", async () => {
      const table = make_table(5, {selectable: "checkbox"})
      const view = await render(table)

      const checkbox = (row: number) => rows(view)[row].querySelector<HTMLInputElement>("input[type=checkbox]")!
      click(checkbox(1))
      click(checkbox(3))
      expect(table.source.selected.indices).to.be.equal([1, 3])
      await defer()
      expect(checkbox(1).checked).to.be.true
      expect(checkbox(2).checked).to.be.false

      const [all] = query<HTMLInputElement>(view, ".bk-header input[type=checkbox]")
      expect(all.indeterminate).to.be.true
      click(all)
      expect(table.source.selected.indices).to.be.equal([0, 1, 2, 3, 4])
      click(all)
      expect(table.source.selected.indices).to.be.equal([])
    })

    it("with checkboxes that don't take focus", async () => {
      const table = make_table(5, {selectable: "checkbox"})
      const view = await render(table)

      const checkboxes = query<HTMLInputElement>(view, "input[type=checkbox]")
      expect(checkboxes.length).to.be.equal(6)
      expect(checkboxes.every((checkbox) => checkbox.tabIndex == -1)).to.be.true

      const checkbox = rows(view)[1].querySelector<HTMLInputElement>("input[type=checkbox]")!
      const mousedown = new MouseEvent("mousedown", {bubbles: true, composed: true, cancelable: true})
      checkbox.dispatchEvent(mousedown)
      expect(mousedown.defaultPrevented).to.be.true
      expect(view.shadow_el.activeElement).to.be.equal(viewport(view))
    })

    it("not with navigation keys, but with space and enter", async () => {
      const table = make_table(10)
      const view = await render(table)
      const el = viewport(view)

      key(el, "ArrowDown")
      key(el, "ArrowDown")
      key(el, "PageDown")
      key(el, "Home")
      expect(table.source.selected.indices).to.be.equal([])

      key(el, " ")
      expect(table.source.selected.indices).to.be.equal([0])
      key(el, "ArrowDown")
      key(el, "ArrowDown")
      key(el, "Enter")
      expect(table.source.selected.indices).to.be.equal([0, 2])
      key(el, "ArrowDown")
      key(el, "ArrowDown")
      key(el, " ", {shiftKey: true})
      expect(table.source.selected.indices).to.be.equal([0, 2, 3, 4])
      key(el, "Enter")
      expect(table.source.selected.indices).to.be.equal([0, 2, 3])
    })

    it("with navigation keys when select_on_activate", async () => {
      const table = make_table(10, {select_on_activate: true})
      const view = await render(table)
      const el = viewport(view)

      key(el, "ArrowDown")
      expect(table.source.selected.indices).to.be.equal([0])
      key(el, "ArrowDown")
      key(el, "ArrowDown", {shiftKey: true})
      key(el, "ArrowDown", {shiftKey: true})
      expect(table.source.selected.indices).to.be.equal([1, 2, 3])
      key(el, "End")
      expect(table.source.selected.indices).to.be.equal([9])
    })

    it("and scroll to a selection made elsewhere", async () => {
      const table = make_table(1000)
      const view = await render(table)
      table.source.selected.indices = [500]
      await defer()
      expect(texts(view, 0).includes("item 500")).to.be.true
      expect(viewport(view).scrollTop).to.be.above(0)
    })

    it("and not scroll when scroll_to_selection is false", async () => {
      const table = make_table(1000, {scroll_to_selection: false})
      const view = await render(table)
      table.source.selected.indices = [500]
      await defer()
      expect(viewport(view).scrollTop).to.be.equal(0)
    })
  })

  describe("should support sorting", () => {

    it("by clicking column titles", async () => {
      const table = make_table(5)
      const view = await render(table)
      const value_header = () => query(view, ".bk-header-cell")[1]

      expect(texts(view, 1)).to.be.equal(["0", "2", "4", "1", "3"])
      click(value_header())
      await defer()
      expect(texts(view, 1)).to.be.equal(["0", "1", "2", "3", "4"])
      expect(value_header().getAttribute("aria-sort")).to.be.equal("ascending")
      click(value_header())
      await defer()
      expect(texts(view, 1)).to.be.equal(["4", "3", "2", "1", "0"])
      click(value_header())
      await defer()
      expect(texts(view, 1)).to.be.equal(["0", "2", "4", "1", "3"])
    })

    it("by multiple columns with Shift + click", async () => {
      const source = ColumnDataSource.create({data: {group: ["b", "a", "b", "a", "a"], value: [1, 2, 3, 4, 5]}})
      const columns = [VirtualColumn.create({field: "group"}), VirtualColumn.create({field: "value"})]
      const table = VirtualTable.create({source, columns, width: 300, height: 200})
      const view = await render(table)
      const header = (col: number) => query(view, ".bk-header-cell")[col]
      const ranks = () => query(view, ".bk-header-cell").map((cell) => cell.querySelector(".bk-sort-rank")?.textContent ?? null)

      click(header(0))
      await defer()
      expect(texts(view, 1)).to.be.equal(["2", "4", "5", "1", "3"])
      expect(ranks()).to.be.equal([null, null])

      click(header(1), {shiftKey: true})
      click(header(1), {shiftKey: true})
      await defer()
      expect(texts(view, 0)).to.be.equal(["a", "a", "a", "b", "b"])
      expect(texts(view, 1)).to.be.equal(["5", "4", "2", "3", "1"])
      expect(ranks()).to.be.equal(["1", "2"])
      expect(header(0).getAttribute("aria-sort")).to.be.equal("ascending")
      expect(header(1).getAttribute("aria-sort")).to.be.equal("none")

      click(header(0), {shiftKey: true})
      await defer()
      expect(texts(view, 0)).to.be.equal(["b", "b", "a", "a", "a"])
      expect(texts(view, 1)).to.be.equal(["3", "1", "5", "4", "2"])

      click(header(1), {shiftKey: true})
      await defer()
      expect(texts(view, 1)).to.be.equal(["1", "3", "2", "4", "5"])
      expect(ranks()).to.be.equal([null, null])

      click(header(1), {shiftKey: true})
      await defer()
      click(header(1))
      await defer()
      expect(texts(view, 1)).to.be.equal(["1", "2", "3", "4", "5"])
      expect(ranks()).to.be.equal([null, null])
      expect(header(0).getAttribute("aria-sort")).to.be.equal("none")
      expect(header(1).getAttribute("aria-sort")).to.be.equal("ascending")
    })

    it("and select data indices of sorted rows", async () => {
      const table = make_table(5)
      const view = await render(table)
      click(query(view, ".bk-header-cell")[1])
      await defer()
      click(rows(view).find((row) => row.textContent.includes("item 1"))!, {ctrlKey: true})
      click(rows(view).find((row) => row.textContent.includes("item 4"))!, {shiftKey: true})
      // displayed by value: 0 (item 0), 1 (item 3), 2 (item 1), 3 (item 4), 4 (item 2)
      expect(table.source.selected.indices).to.be.equal([1, 4])
    })

    it("not when not sortable", async () => {
      const table = make_table(5, {sortable: false})
      const view = await render(table)
      click(query(view, ".bk-header-cell")[1])
      await defer()
      expect(texts(view, 1)).to.be.equal(["0", "2", "4", "1", "3"])
    })
  })

  describe("should support filtering", () => {

    function filtered(indices: number[]): IndexedSubset {
      return IndexedSubset.create({filter: IndexFilter.create({indices})})
    }

    it("by displaying only rows of the view", async () => {
      const table = make_table(5, {view: filtered([1, 3, 4])})
      const view = await render(table)
      expect(texts(view, 0)).to.be.equal(["item 1", "item 3", "item 4"])
    })

    it("and update when the filter changes", async () => {
      const table = make_table(5, {view: filtered([1, 3, 4])})
      const view = await render(table)
      table.view.filter = IndexFilter.create({indices: [0, 2]})
      await defer()
      expect(texts(view, 0)).to.be.equal(["item 0", "item 2"])
      const filter = IndexFilter.create({indices: [1]})
      table.view.filter = filter
      await defer()
      expect(texts(view, 0)).to.be.equal(["item 1"])
      filter.indices = [4]
      await defer()
      expect(texts(view, 0)).to.be.equal(["item 4"])
    })

    it("and update when the view is replaced", async () => {
      const table = make_table(5, {view: filtered([1, 3, 4])})
      const view = await render(table)
      table.view = filtered([2])
      await view.ready
      await defer()
      expect(texts(view, 0)).to.be.equal(["item 2"])
    })

    it("and update after streaming", async () => {
      const source = ColumnDataSource.create({data: {name: ["a", "b", "c"], kind: ["x", "y", "x"]}})
      const columns = [VirtualColumn.create({field: "name"})]
      const subset = IndexedSubset.create({filter: GroupFilter.create({field_name: "kind", group: "x"})})
      const table = VirtualTable.create({source, columns, view: subset, width: 300, height: 200})
      const view = await render(table)
      expect(texts(view, 0)).to.be.equal(["a", "c"])
      source.stream({name: ["d", "e"], kind: ["y", "x"]})
      await defer()
      expect(texts(view, 0)).to.be.equal(["a", "c", "e"])
    })

    it("and sort only displayed rows", async () => {
      // values: [0, 2, 4, 1, 3]
      const table = make_table(5, {view: filtered([0, 1, 3, 4])})
      const view = await render(table)
      click(query(view, ".bk-header-cell")[1])
      await defer()
      expect(texts(view, 1)).to.be.equal(["0", "1", "2", "3"])
      expect(texts(view, 0)).to.be.equal(["item 0", "item 3", "item 1", "item 4"])
    })

    it("and keep selection of rows that are filtered out", async () => {
      const table = make_table(5, {view: filtered([1, 3, 4]), selectable: "checkbox"})
      table.source.selected.indices = [0]
      const view = await render(table)

      const [all] = query<HTMLInputElement>(view, ".bk-header input[type=checkbox]")
      expect(all.checked).to.be.false
      expect(all.indeterminate).to.be.false

      click(rows(view)[1].querySelector("input[type=checkbox]")!)
      expect(table.source.selected.indices).to.be.equal([0, 3])
      click(all)
      expect(table.source.selected.indices).to.be.equal([0, 1, 3, 4])
      await defer()
      expect(all.checked).to.be.true
      click(all)
      expect(table.source.selected.indices).to.be.equal([0])
    })

    it("and replace selection when not multi_selectable", async () => {
      const table = make_table(5, {view: filtered([1, 3, 4]), multi_selectable: false, select_on_activate: true})
      table.source.selected.indices = [0]
      const view = await render(table)
      click(rows(view)[1])
      expect(table.source.selected.indices).to.be.equal([3])
    })
  })

  describe("should support editing", () => {

    async function edit(view: VirtualTableView, row: number, col: number): Promise<HTMLInputElement | null> {
      dblclick(rows(view)[row].querySelectorAll(".bk-cell")[col])
      await defer()
      return view.shadow_el.querySelector<HTMLInputElement>(".bk-cell-editor")
    }

    it("of strings", async () => {
      const table = make_table(3, {editable: true})
      const view = await render(table)
      const input = await edit(view, 1, 0)
      expect(input).to.not.be.null
      input!.value = "edited"
      key(input!, "Enter")
      await defer()
      expect(table.source.get_column("name")).to.be.equal(["item 0", "edited", "item 2"])
      expect(view.shadow_el.querySelector(".bk-cell-editor")).to.be.null
    })

    it("of numbers", async () => {
      const table = make_table(3, {editable: true})
      const view = await render(table)
      const input = await edit(view, 1, 1)
      input!.value = "12.5"
      key(input!, "Enter")
      expect(table.source.get_column("value")).to.be.equal([0, 12.5, 2])

      const input2 = await edit(view, 2, 1)
      input2!.value = "not a number"
      key(input2!, "Enter")
      expect(table.source.get_column("value")).to.be.equal([0, 12.5, 2])
    })

    it("of booleans", async () => {
      const source = ColumnDataSource.create({data: {flag: [true, false, true]}})
      const columns = [VirtualColumn.create({field: "flag"})]
      const table = VirtualTable.create({source, columns, editable: true, width: 300, height: 200})
      const view = await render(table)

      const input = await edit(view, 0, 0)
      input!.value = "False"
      key(input!, "Enter")
      expect(table.source.get_column("flag")).to.be.equal([false, false, true])

      const input2 = await edit(view, 1, 0)
      input2!.value = "1"
      key(input2!, "Enter")
      expect(table.source.get_column("flag")).to.be.equal([false, true, true])

      const input3 = await edit(view, 2, 0)
      input3!.value = "not a boolean"
      key(input3!, "Enter")
      expect(table.source.get_column("flag")).to.be.equal([false, true, true])
    })

    it("and cancel with escape", async () => {
      const table = make_table(3, {editable: true})
      const view = await render(table)
      const input = await edit(view, 1, 0)
      input!.value = "edited"
      key(input!, "Escape")
      await defer()
      expect(table.source.get_column("name")).to.be.equal(["item 0", "item 1", "item 2"])
      expect(view.shadow_el.querySelector(".bk-cell-editor")).to.be.null
    })

    it("not when not editable", async () => {
      const table = make_table(3, {editable: false})
      const view = await render(table)
      expect(await edit(view, 1, 0)).to.be.null
    })

    it("not of columns that aren't editable", async () => {
      const table = make_table(3, {editable: true})
      table.columns[0].editable = false
      const view = await render(table)
      expect(await edit(view, 1, 0)).to.be.null
      expect(await edit(view, 1, 1)).to.not.be.null
    })
  })

  describe("should format values", () => {

    async function render_column(values: unknown[], attrs: Partial<VirtualColumn.Attrs>, table_attrs: Partial<VirtualTable.Attrs> = {}) {
      const source = ColumnDataSource.create({data: {value: values}})
      const columns = [VirtualColumn.create({field: "value", ...attrs})]
      const table = VirtualTable.create({source, columns, width: 300, height: 200, ...table_attrs})
      return {table, view: await render(table)}
    }

    it("as they are without a format", async () => {
      const {view} = await render_column([1234.5, "a", null, NaN, true], {})
      expect(texts(view, 0)).to.be.equal(["1234.5", "a", "", "NaN", "true"])
    })

    it("with numeral formatter", async () => {
      const {view} = await render_column([1234.5, -2, null], {format: "0,0.00"})
      expect(texts(view, 0)).to.be.equal(["1,234.50", "-2.00", ""])
    })

    it("with printf formatter", async () => {
      const {view} = await render_column([1234.5, 0.000123], {format: "%.2e", formatter: "printf"})
      expect(texts(view, 0)).to.be.equal(["1.23e+3", "1.23e-4"])
    })

    it("with datetime formatter", async () => {
      const values = [Date.UTC(2026, 0, 2), Date.UTC(2026, 11, 31, 13, 45)]
      const {view} = await render_column(values, {format: "%Y-%m-%d %H:%M", formatter: "datetime"})
      expect(texts(view, 0)).to.be.equal(["2026-01-02 00:00", "2026-12-31 13:45"])
    })

    it("with CustomJSHover formatter, also without a format", async () => {
      const formatter = () => CustomJSHover.create({code: "return value + format + '#' + special_vars.index"})
      const {view: view0} = await render_column([1, 2], {formatter: formatter()})
      expect(texts(view0, 0)).to.be.equal(["1#0", "2#1"])
      const {view: view1} = await render_column([1, 2], {formatter: formatter(), format: "!"})
      expect(texts(view1, 0)).to.be.equal(["1!#0", "2!#1"])
    })

    it("as they are when formatting fails", async () => {
      const {view} = await render_column([1.5], {format: "%y", formatter: "printf"})
      expect(texts(view, 0)).to.be.equal(["1.5"])
    })

    it("but sort by unformatted values", async () => {
      const {view} = await render_column([10, 9, 100], {format: "%d units", formatter: "printf"})
      click(query(view, ".bk-header-cell")[0])
      await defer()
      expect(texts(view, 0)).to.be.equal(["9 units", "10 units", "100 units"])
    })

    it("but edit unformatted values", async () => {
      const {table, view} = await render_column([1234.5], {format: "0,0.00"}, {editable: true})
      dblclick(rows(view)[0].querySelector(".bk-cell")!)
      await defer()
      const input = view.shadow_el.querySelector<HTMLInputElement>(".bk-cell-editor")!
      expect(input.value).to.be.equal("1234.5")
      input.value = "2000"
      key(input, "Enter")
      await defer()
      expect(table.source.get_column("value")).to.be.equal([2000])
      expect(texts(view, 0)).to.be.equal(["2,000.00"])
    })
  })

  describe("should support per-row colors", () => {

    function text_colors(view: VirtualTableView): string[] {
      return rows(view).map((row) => row.querySelector<HTMLElement>(".bk-cell")!.style.color)
    }

    function background_colors(view: VirtualTableView): string[] {
      return rows(view).map((row) => row.querySelector<HTMLElement>(".bk-cell")!.style.backgroundColor)
    }

    it("from a field", async () => {
      const source = ColumnDataSource.create({data: {name: ["a", "b", "c"], color: ["red", null, "blue"]}})
      const columns = [VirtualColumn.create({field: "name", text_color: {field: "color"}})]
      const view = await render(VirtualTable.create({source, columns, width: 300, height: 200}))
      expect(text_colors(view)).to.be.equal(["red", "", "blue"])
    })

    it("with a linear color mapper without low and high", async () => {
      const source = ColumnDataSource.create({data: {value: [0, 5, 10]}})
      const mapper = LinearColorMapper.create({palette: ["#ff0000", "#00ff00", "#0000ff"]})
      const columns = [VirtualColumn.create({field: "value", text_color: {field: "value", transform: mapper}})]
      const view = await render(VirtualTable.create({source, columns, width: 300, height: 200}))
      expect(text_colors(view)).to.be.equal(["rgb(255, 0, 0)", "rgb(0, 255, 0)", "rgb(0, 0, 255)"])

      source.stream({value: [20]})
      await defer()
      expect(text_colors(view)).to.be.equal(["rgb(255, 0, 0)", "rgb(255, 0, 0)", "rgb(0, 255, 0)", "rgb(0, 0, 255)"])

      mapper.palette = ["#000000", "#ffffff"]
      await defer()
      expect(text_colors(view)).to.be.equal(["rgb(0, 0, 0)", "rgb(0, 0, 0)", "rgb(255, 255, 255)", "rgb(255, 255, 255)"])
    })

    it("with a categorical color mapper", async () => {
      const source = ColumnDataSource.create({data: {kind: ["x", "y", "z"]}})
      const mapper = CategoricalColorMapper.create({factors: ["x", "y"], palette: ["#ff0000", "#0000ff"], nan_color: "#808080"})
      const columns = [VirtualColumn.create({field: "kind", background_color: {field: "kind", transform: mapper}})]
      const view = await render(VirtualTable.create({source, columns, width: 300, height: 200}))
      expect(background_colors(view)).to.be.equal(["rgb(255, 0, 0)", "rgb(0, 0, 255)", "rgb(128, 128, 128)"])
    })

    it("when the column's color changes", async () => {
      const source = ColumnDataSource.create({data: {name: ["a", "b"], color: ["red", "blue"]}})
      const column = VirtualColumn.create({field: "name", text_color: "green"})
      const view = await render(VirtualTable.create({source, columns: [column], width: 300, height: 200}))
      expect(text_colors(view)).to.be.equal(["green", "green"])
      column.text_color = {field: "color"}
      await defer()
      expect(text_colors(view)).to.be.equal(["red", "blue"])
    })
  })

  describe("should support copying", () => {

    it("of selected rows in display order with a header", async () => {
      const table = make_table(5)
      const view = await render(table)
      table.source.selected.indices = [3, 1]
      await defer()
      expect(copy(viewport(view))).to.be.equal("Name\tValue\nitem 1\t2\nitem 3\t1")

      click(query(view, ".bk-header-cell")[1]) // sort by value
      await defer()
      expect(copy(viewport(view))).to.be.equal("Name\tValue\nitem 3\t1\nitem 1\t2")
    })

    it("of only displayed rows and visible columns", async () => {
      const table = make_table(5, {view: IndexedSubset.create({filter: IndexFilter.create({indices: [0, 1, 2]})})})
      table.columns[1].visible = false
      const view = await render(table)
      table.source.selected.indices = [1, 4]
      await defer()
      expect(copy(viewport(view))).to.be.equal("Name\nitem 1")
    })

    it("of formatted values", async () => {
      const source = ColumnDataSource.create({data: {price: [1234.5]}})
      const columns = [VirtualColumn.create({field: "price", format: "$0,0.00"})]
      const view = await render(VirtualTable.create({source, columns, width: 300, height: 200}))
      source.selected.indices = [0]
      await defer()
      expect(copy(viewport(view))).to.be.equal("price\n$1,234.50")
    })

    it("of values with tabs, line breaks and quotes quoted", async () => {
      const source = ColumnDataSource.create({data: {text: ["a\tb", "c\nd", 'e "f"', "g"]}})
      const columns = [VirtualColumn.create({field: "text", title: "Text"})]
      const view = await render(VirtualTable.create({source, columns, width: 300, height: 200}))
      source.selected.indices = [0, 1, 2, 3]
      await defer()
      expect(copy(viewport(view))).to.be.equal('Text\n"a\tb"\n"c\nd"\n"e ""f"""\ng')
    })

    it("of the active cell without selected rows", async () => {
      const view = await render(make_table(5))
      expect(copy(viewport(view))).to.be.null
      click(rows(view)[2].querySelectorAll(".bk-cell")[1])
      await defer()
      expect(copy(viewport(view))).to.be.equal("4")
    })

    it("except when editing", async () => {
      const table = make_table(5, {editable: true})
      const view = await render(table)
      table.source.selected.indices = [0]
      dblclick(rows(view)[0].querySelectorAll(".bk-cell")[0])
      await defer()
      const [editor] = query(view, ".bk-cell-editor")
      expect(copy(editor)).to.be.null
      expect(await copy_raw(editor)).to.be.null
    })

    it("of raw values with Ctrl/Cmd + Shift + C", async () => {
      const source = ColumnDataSource.create({data: {name: ["a\tb", "c"], price: [1234.5, NaN], ok: [true, null]}})
      const columns = [
        VirtualColumn.create({field: "name", title: "Name"}),
        VirtualColumn.create({field: "price", title: "Price", format: "$0,0.00"}),
        VirtualColumn.create({field: "ok", title: "OK"}),
      ]
      const view = await render(VirtualTable.create({source, columns, width: 300, height: 200}))
      expect(await copy_raw(viewport(view))).to.be.null

      source.selected.indices = [0, 1]
      await defer()
      const expected = 'Name\tPrice\tOK\n"a\tb"\t1234.5\ttrue\nc\tNaN\t'
      expect(await copy_raw(viewport(view))).to.be.equal(expected)
      expect(await copy_raw(viewport(view), {metaKey: true})).to.be.equal(expected)
      expect(copy(viewport(view))).to.be.equal('Name\tPrice\tOK\n"a\tb"\t$1,234.50\ttrue\nc\t$NaN\t')
    })

    it("of the active cell's raw value with Ctrl/Cmd + Shift + C", async () => {
      const view = await render(make_table(5, {columns: [VirtualColumn.create({field: "value", format: "0.00"})]}))
      click(rows(view)[2].querySelectorAll(".bk-cell")[0])
      await defer()
      expect(copy(viewport(view))).to.be.equal("4.00")
      expect(await copy_raw(viewport(view))).to.be.equal("4")
    })
  })

  describe("should support resizing columns", () => {

    function pointer(type: string, x: number): PointerEvent {
      return new PointerEvent(type, {
        bubbles: true,
        composed: true,
        cancelable: true,
        isPrimary: true,
        pointerType: "mouse",
        pointerId: 1,
        buttons: type == "pointerdown" ? MouseButton.Left : 0,
        clientX: x,
        clientY: 0,
      })
    }

    function handles(view: VirtualTableView): HTMLElement[] {
      return query(view, ".bk-resize-handle")
    }

    function header_width(view: VirtualTableView, col: number): number {
      return query(view, ".bk-header-cell")[col].getBoundingClientRect().width
    }

    it("by dragging the right edge of a column's title", async () => {
      const table = make_table(5, {resizable_columns: true})
      const view = await render(table)
      const [name] = table.columns
      expect(handles(view).length).to.be.equal(2)
      const initial = header_width(view, 0)

      const [handle] = handles(view)
      handle.dispatchEvent(pointer("pointerdown", 100))
      handle.dispatchEvent(pointer("pointermove", 120))
      handle.dispatchEvent(pointer("pointermove", 70))
      await defer()
      // only the rendered width changes while dragging
      expect(name.width).to.be.null
      expect(header_width(view, 0)).to.be.equal(round(initial) - 30)

      handle.dispatchEvent(pointer("pointerup", 70))
      await defer()
      expect(name.width).to.be.equal(round(initial) - 30)
      expect(header_width(view, 0)).to.be.equal(round(initial) - 30)
    })

    it("with a minimum width", async () => {
      const table = make_table(5, {resizable_columns: true})
      const view = await render(table)
      const [, value] = table.columns
      const [, handle] = handles(view)
      handle.dispatchEvent(pointer("pointerdown", 100))
      handle.dispatchEvent(pointer("pointermove", -500))
      handle.dispatchEvent(pointer("pointerup", -500))
      await defer()
      expect(value.width).to.be.equal(20)
    })

    it("and restore the width when cancelled with Escape", async () => {
      const table = make_table(5, {resizable_columns: true})
      const view = await render(table)
      const [, value] = table.columns
      const [, handle] = handles(view)
      handle.dispatchEvent(pointer("pointerdown", 100))
      handle.dispatchEvent(pointer("pointermove", 150))
      await defer()
      expect(header_width(view, 1)).to.be.equal(130)

      document.dispatchEvent(new KeyboardEvent("keydown", {key: "Escape", bubbles: true, cancelable: true}))
      handle.dispatchEvent(pointer("pointerup", 150))
      await defer()
      expect(value.width).to.be.equal(80)
      expect(header_width(view, 1)).to.be.equal(80)
    })

    it("without sorting", async () => {
      const table = make_table(5, {resizable_columns: true})
      const view = await render(table)
      const [, handle] = handles(view)
      handle.dispatchEvent(pointer("pointerdown", 100))
      handle.dispatchEvent(pointer("pointermove", 120))
      handle.dispatchEvent(pointer("pointerup", 120))
      click(handle)
      await defer()
      expect(query(view, ".bk-header-cell")[1].getAttribute("aria-sort")).to.be.equal("none")
    })

    it("only if enabled", async () => {
      const table = make_table(5)
      const view = await render(table)
      expect(handles(view).length).to.be.equal(0)
      table.resizable_columns = true
      await defer()
      expect(handles(view).length).to.be.equal(2)
      table.columns[0].resizable = false
      await defer()
      expect(handles(view).length).to.be.equal(1)
      table.resizable_columns = false
      await defer()
      expect(handles(view).length).to.be.equal(0)
      table.resizable_columns = true
      table.disabled = true
      await defer()
      expect(handles(view).length).to.be.equal(0)
    })
  })
})
