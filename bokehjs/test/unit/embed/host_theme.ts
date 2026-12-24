import {expect, expect_not_null} from "#framework/assertions"
import {figure} from "@bokehjs/api/plotting"
import {mount} from "@bokehjs/api/io"
import {Document} from "@bokehjs/document"
import {DocumentTheme} from "@bokehjs/document/theme"
import {ViewQuery} from "@bokehjs/core/view_manager"
import {ColorBar} from "@bokehjs/models/annotations/color_bar"
import {Title, TitleView} from "@bokehjs/models/annotations/title"
import {LinearColorMapper} from "@bokehjs/models/mappers/linear_color_mapper"
import type {PlotView} from "@bokehjs/models/plots/plot_canvas"
import type {LineView} from "@bokehjs/models/glyphs/line"
import {Button} from "@bokehjs/models/widgets/button"

function await_paint(): Promise<void> {
  return new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(() => resolve())))
}

function host_element(): HTMLElement {
  const host = document.createElement("div")
  host.style.colorScheme = "light"
  host.style.setProperty("--app-panel", "#f4f1e9")
  host.style.setProperty("--app-series", "#008080")
  document.body.append(host)
  return host
}

describe("embed/host_theme", () => {
  it("uses the Material UI mount's font for controls and canvas text", async () => {
    const host = host_element()
    host.style.fontFamily = "Georgia, serif"
    host.style.setProperty("--bokeh-base-font", "initial")
    const title = Title.create({text: "Equipment load"})
    const plot = figure({title})
    const button = Button.create({label: "Apply"})
    const doc = new Document({roots: [plot, button], theme: "caliber"})
    const mounted = mount(doc, host, {host_theme: "mui"})
    try {
      await mounted.ready
      const title_view = mounted.view_lookup.get_one(title)
      const button_view = mounted.view_lookup.get_one(button)
      expect(title_view.visuals.text.get_text_font()).to.be.equal("Georgia, serif")
      expect(getComputedStyle(button_view.button_el).fontFamily).to.be.equal("Georgia, serif")

      title.text_font = "monospace"
      host.style.fontFamily = "Arial, sans-serif"
      await await_paint()
      expect(title_view.visuals.text.get_text_font()).to.be.equal("monospace")
      expect(getComputedStyle(button_view.button_el).fontFamily).to.be.equal("Arial, sans-serif")
    } finally {
      await mounted.dispose()
      host.remove()
      doc.destroy()
    }
  })

  it("paints canvas and widgets from one mapping and refreshes on a CSS edit", async () => {
    const host = host_element()
    const plot = figure({name: "plot"})
    const button = Button.create({name: "button", label: "Apply"})
    const doc = new Document({roots: [plot, button], theme: "plum"})
    const mounted = mount(doc, host, {host_theme: {variables: {surface: "--app-panel"}}})
    try {
      await mounted.ready
      const view = mounted.view_lookup.get_one(plot) as PlotView
      const control = mounted.view_lookup.get_one(button)
      expect(view.visuals.background_fill.get_fill_color()).to.be.equal("rgb(244, 241, 233)")
      expect(getComputedStyle(control.button_el).backgroundColor).to.be.equal("rgb(244, 241, 233)")

      host.style.setProperty("--app-panel", "#223344")
      await await_paint()
      expect(view.visuals.background_fill.get_fill_color()).to.be.equal("rgb(34, 51, 68)")
      expect(getComputedStyle(control.button_el).backgroundColor).to.be.equal("rgb(34, 51, 68)")
      expect(plot.background_fill_color).to.be.equal("#fff7fc")
    } finally {
      await mounted.dispose()
      host.remove()
      doc.destroy()
    }
  })

  it("keeps explicit series colors and allows generated colors to use a host role", async () => {
    const host = host_element()
    const plot = figure()
    const inherited = plot.line([1, 2], [2, 3], {theme_role: "load"})
    const authored = plot.line([1, 2], [3, 4], {theme_role: "load", line_color: "#bb3344"})
    const mounted = mount(plot, host, {host_theme: {variables: {"series-load": "--app-series"}}})
    try {
      await mounted.ready
      const view = mounted.view_lookup.get_one(plot) as PlotView
      expect((view.views.get_one(inherited).glyph as LineView).line_color.value).to.be.equal("rgb(0, 128, 128)")
      expect((view.views.get_one(authored).glyph as LineView).line_color.value).to.be.equal("#bb3344")
      expect(inherited.glyph.properties.line_color.dirty).to.be.false

      host.style.setProperty("--app-series", "#2211aa")
      await await_paint()
      expect((view.views.get_one(inherited).glyph as LineView).line_color.value).to.be.equal("rgb(34, 17, 170)")
      expect((view.views.get_one(authored).glyph as LineView).line_color.value).to.be.equal("#bb3344")
    } finally {
      await mounted.dispose()
      host.remove()
    }
  })

  it("paints the color bar's internal title from the host unless it was authored", async () => {
    const host = host_element()
    host.style.setProperty("--app-text", "#006633")
    const plot = figure()
    const color_mapper = LinearColorMapper.create({palette: ["white", "black"], low: 0, high: 1})
    const bar = ColorBar.create({color_mapper, title: "Readings"})
    plot.add_layout(bar, "right")
    const mounted = mount(plot, host, {host_theme: {variables: {text: "--app-text"}}})
    try {
      await mounted.ready
      const title = Array.from(new ViewQuery(mounted.view_lookup.get_one(bar)).all_views()).find((view) => view instanceof TitleView)
      expect_not_null(title)
      expect(title.visuals.text.get_text_color()).to.be.equal("rgb(0, 102, 51)")
      bar.title_text_color = "#442299"
      await await_paint()
      expect(title.visuals.text.get_text_color()).to.be.equal("#442299")
    } finally {
      await mounted.dispose()
      host.remove()
    }
  })

  it("uses one resolved scheme and lets high contrast override ordinary host colors", async () => {
    const host = host_element()
    const plot = figure()
    const doc = new Document({roots: [plot]})
    const mounted = mount(doc, host, {host_theme: {variables: {surface: "--app-panel"}}})
    try {
      await mounted.ready
      const view = mounted.view_lookup.get_one(plot) as PlotView
      host.style.colorScheme = "dark"
      await await_paint()
      expect(doc.appearance.color_scheme).to.be.equal("dark")
      expect(doc.config.color_scheme).to.be.equal("system")
      doc.set_appearance({contrast: "high"})
      await await_paint()
      expect(doc.config.contrast).to.be.equal("auto")
      expect(view.visuals.background_fill.get_fill_color()).to.be.equal("#000000")
    } finally {
      await mounted.dispose()
      host.remove()
      doc.destroy()
    }
  })

  it("preserves legacy theme paint and honors mount opt-out", async () => {
    const host = host_element()
    host.style.colorScheme = "dark"
    const plot = figure()
    const doc = new Document({roots: [plot], theme: new DocumentTheme({attrs: {figure: {background_fill_color: "#ffffff"}}})})
    doc.config.color_scheme = "dark"
    const mounted = mount(doc, host, {host_theme: false})
    try {
      await mounted.ready
      const view = mounted.view_lookup.get_one(plot) as PlotView
      expect(view.visuals.background_fill.get_fill_color()).to.be.equal("#ffffff")
      expect(plot.xaxis.major_label_text_color).to.be.equal("#444444")
    } finally {
      await mounted.dispose()
      host.remove()
      doc.destroy()
    }
  })
})
