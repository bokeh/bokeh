import {expect, expect_instanceof} from "#framework/assertions"
import {display} from "#framework/layouts"
import {actions, xy} from "#framework/interactive"

import json5 from "json5"

import {version} from "@bokehjs/version"
import type {DocJson} from "@bokehjs/document"
import {Document} from "@bokehjs/document"
import {DataModel} from "@bokehjs/model"
import {Column, ColumnDataSource, GlyphRenderer, MultiLine, Rect, Selection, XYPlot} from "@bokehjs/models"
import {XYPlotView} from "@bokehjs/models/plots/xy_plot_canvas"
import {GridPlotView} from "@bokehjs/models/plots/grid_plot"
import {DataTableView} from "@bokehjs/models/widgets/tables/data_table"

async function load_document(name: string) {
  const response = await fetch(`/cases/${name}`)
  const text = await response.text()
  const doc_json = json5.parse<DocJson>(text)
  doc_json.version = version // can't include version field in test cases; prevent spurious warnings
  return Document.from_json(doc_json)
}

async function test(name: string) {
  return await display(await load_document(name), null)
}

describe("Bug", () => {
  describe("in issue #11694", () => {
    it.no_image("doesn't allow 'id' key in mappings and confuses them with refs", async () => {
      await test("regressions/issue_11694.json5")
    })
  })

  describe("in issue #11930", () => {
    it("doesn't allow overriding int major axis labels with floats", async () => {
      await test("regressions/issue_11930.json5")
    })
  })

  describe("in issue #13134", () => {
    it.no_image("doesn't allow using ndarrays in IndexFilter.indices", async () => {
      await test("regressions/issue_13134.json5")
    })
  })

  describe("in issue #13660", () => {
    it.no_image("doesn't allow using ndarrays in BooleanFilter.booleans", async () => {
      await test("regressions/issue_13660.json5")
    })
  })

  describe("in issue #13637", () => {
    it("doesn't allow using dict-based pseudo structs in model APIs", async () => {
      await test("regressions/issue_13637.json5")
    })

    it.no_image("doesn't allow deserialization of an empty dict as an empty Map", async () => {
      const doc = await load_document("regressions/issue_13637_empty_map.json5")
      const [selection] = doc.roots()
      expect_instanceof(selection, Selection)
      expect(selection.properties.multiline_indices.dirty).to.be.true
      expect(selection.multiline_indices).to.be.equal(new Map())

      // Keep the plot layout baseline without serializing all the plot defaults in the fixture.
      const source = ColumnDataSource.create({selected: selection})
      const plot = XYPlot.create()
      plot.add_glyph(Rect.create({x: 0, y: 0, width: 1, height: 1}))
      plot.add_glyph(MultiLine.create({xs: {value: [1, 2, 3]}, ys: {value: [1, 2, 3]}}), source)
      doc.add_root(plot)
      doc.remove_root(selection)
      await display(doc, null)
    })
  })

  describe("in issue #8766", () => {
    it("doesn't allow activation of proxied box zoom tools", async () => {
      const {views} = await test("regressions/issue_8766.json5")

      const [gp] = views
      expect_instanceof(gp, GridPlotView)
      const gb = gp.grid_box_view

      for (const pv of gb.child_views) {
        expect_instanceof(pv, XYPlotView)

        await actions(pv).pan(xy(0.5, 0.5), xy(1.5, 1.5))
        await pv.ready

        const [gr] = pv.model.renderers.filter((r) => r instanceof GlyphRenderer)
        expect(gr.data_source.selected.indices).to.be.equal([1])
      }
    })
  })

  describe("in issue #13964", () => {
    it.no_image("doesn't allow using 'constructor' key in maps or plain objects in may have refs contexts", async () => {
      await test("regressions/issue_13964.json5")
    })
  })

  describe("in issue #15778", () => {
    it.no_image("loads Python DataModel properties referencing Model and DataModel", async () => {
      const {views: [view]} = await test("regressions/issue_15778.json5")
      const column = view.model
      expect_instanceof(column, Column)

      const holder = column.user_data
      expect_instanceof(holder, DataModel)
      expect(holder.type).to.be.equal("builtins.Holder")
      expect(holder.property("child").get_value()).to.be.identical(column.children[0])

      const data = holder.property("data")
      const nested = data.get_value()
      expect_instanceof(nested, DataModel)
      expect(nested.type).to.be.equal("builtins.DerivedHolder")
      expect(nested).to.be.instanceof(holder.constructor)
      expect(nested.property("child").get_value()).to.be.identical(column.children[0])
      expect(data.valid(column.children[0])).to.be.false
    })
  })

  describe("in issue #12187", () => {
    it("displays dates as zero epoch in a DataTable if one element isn't a date", async () => {
      const {views} = await test("regressions/issue_12187.json5")
      const [t] = views
      expect_instanceof(t, DataTableView)

      const source = t.model.source
      const dates = source.get_array("dates")

      expect(dates.length).to.be.equal(10)
      expect(Number.isNaN(dates[0])).to.be.true
      for (let i = 1, n = dates.length; i < n; i++) {
        const day = String(i + 1).padStart(2, "0")
        expect(dates[i]).to.be.equal(`2014-03-${day}`)
      }
    })
  })
})

describe("Cross-language definitions", () => {
  it.no_image("decode Python-generated DataModel definitions", async () => {
    await test("data_models.json5")
  })
})
