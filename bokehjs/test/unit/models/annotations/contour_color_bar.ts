import * as sinon from "sinon"

import {expect} from "#framework/assertions"
import {display, fig, row} from "#framework/layouts"
import {restorable} from "#framework/util"

import {ColumnDataSource, ContourColorBar, ContourRenderer, Geometry, GlyphRenderer} from "@bokehjs/models"
import type {ContourColorBarView} from "@bokehjs/models/annotations/contour_color_bar"
import {GeometryView} from "@bokehjs/models/glyphs/geometry"
import type {PlotView} from "@bokehjs/models/plots/plot"
import {GlyphRendererView} from "@bokehjs/models/renderers/glyph_renderer"

function contours() {
  const levels = [0, 1, 2]
  const fills = ColumnDataSource.create({data: {geometry: [null, null], color: ["red", "yellow"]}})
  const lines = ColumnDataSource.create({data: {geometry: [null, null, null]}})
  const fill_renderer = GlyphRenderer.create({
    glyph: Geometry.create({geometry: {field: "geometry"}, geometry_types: ["polygon"], fill_color: {field: "color"}}),
    data_source: fills,
  })
  const line_renderer = GlyphRenderer.create({
    glyph: Geometry.create({geometry: {field: "geometry"}, geometry_types: ["line"], line_color: "blue", line_width: 6}),
    data_source: lines,
  })
  const contour = ContourRenderer.create({fill_renderer, line_renderer, levels})
  const bar = ContourColorBar.create({fill_renderer, line_renderer, levels, padding: 0, width: 30, background_fill_alpha: 1})
  const plot = fig([300, 240], {x_range: [0, 1], y_range: [0, 1], renderers: [contour]})
  plot.add_layout(bar, "right")
  return {plot, contour, bar, fills, lines, fill_renderer, line_renderer}
}

function expect_shared_views(plot: PlotView, contour: ContourRenderer) {
  const view = plot.views.get_one(contour)
  expect(plot.views.find_all(contour.fill_renderer)).to.be.equal([view.fill_view])
  expect(plot.views.find_all(contour.line_renderer)).to.be.equal([view.line_view])
  return view
}

function bar_pixel(view: ContourColorBarView, fraction: number, offset = 15) {
  const {ctx, pixel_ratio} = view.layer
  const {left, bottom, height} = view.layout.bbox
  return [...ctx.getImageData((left+offset)*pixel_ratio, (bottom-height*fraction)*pixel_ratio, 1, 1).data]
}

describe("ContourColorBar", () => {
  it("prepares and indexes each contour glyph only once at construction and on updates", async () => {
    const {plot, contour, bar, fills, lines} = contours()
    using prepare = restorable(sinon.spy(GlyphRendererView.prototype, "_set_data"))
    using index = restorable(sinon.spy(GeometryView.prototype, "index_data"))
    const {view} = await display(plot)
    const {fill_view, line_view} = expect_shared_views(view, contour)
    expect(prepare.callCount).to.be.equal(2)
    expect(index.callCount).to.be.equal(2)

    prepare.resetHistory()
    index.resetHistory()
    fills.patch({geometry: [[0, {type: "Polygon", coordinates: [[[0, 0], [1, 0], [0, 1], [0, 0]]]}]]})
    lines.patch({geometry: [[1, {type: "LineString", coordinates: [[1, 0], [0, 1]]}]]})
    await view.ready
    expect(prepare.callCount).to.be.equal(2)
    expect(index.callCount).to.be.equal(2)

    plot.right = []
    await view.ready
    expect(view.views.find_one(bar)).to.be.null
    expect(fill_view.is_destroyed).to.be.false
    expect(line_view.is_destroyed).to.be.false
  })

  it("waits for a contour added while the bar is being built", async () => {
    const {plot, bar, contour} = contours()
    plot.setv({right: [], renderers: []})
    const {view} = await display(plot)
    using prepare = restorable(sinon.spy(GlyphRendererView.prototype, "_set_data"))
    plot.add_layout(bar, "right")
    plot.add_renderers(contour)
    await view.ready
    expect_shared_views(view, contour)
    expect(bar_pixel(view.views.get_one(bar), 0.25)).to.be.equal([255, 0, 0, 255])
    expect(prepare.callCount).to.be.equal(2)
  })

  it("uses only the requested glyph when both roles share an empty renderer", async () => {
    const {plot, contour, bar, fills, lines, fill_renderer, line_renderer} = contours()
    lines.data = {geometry: []}
    bar.fill_renderer = line_renderer
    const {view} = await display(plot)
    expect_shared_views(view, contour)
    expect(bar_pixel(view.views.get_one(bar), 0.25)).to.be.equal([255, 255, 255, 255])

    fills.data = {geometry: [], color: []}
    lines.data = {geometry: [null, null, null]}
    bar.setv({fill_renderer, line_renderer: fill_renderer})
    await view.ready
    expect_shared_views(view, contour)
    expect(bar_pixel(view.views.get_one(bar), 0.5)).to.be.equal([255, 255, 255, 255])
  })

  it("keeps the bar painted while switching to standalone views", async () => {
    const {plot, bar, fills, line_renderer} = contours()
    const {view} = await display(plot)
    const bar_view = view.views.get_one(bar)
    const frames: number[][][] = []
    const sample = () => [bar_pixel(bar_view, 0.25), bar_pixel(bar_view, 0.5)]
    const record = () => frames.push(sample())
    view.repainted.connect(record)
    plot.renderers = []
    await view.ready
    view.repainted.disconnect(record)
    expect(frames.length).to.be.above(0)
    for (const frame of frames) {
      expect(frame).to.be.equal([[255, 0, 0, 255], [0, 0, 255, 255]])
    }

    fills.patch({color: [[0, "lime"]]})
    line_renderer.glyph.line_color = "magenta"
    await view.ready
    expect(sample()).to.be.equal([[0, 255, 0, 255], [255, 0, 255, 255]])
  })

  it("switches between local and shared views as the plot changes", async () => {
    const {plot, contour, bar, fill_renderer, line_renderer} = contours()
    const other = fig([300, 240], {x_range: [0, 1], y_range: [0, 1]})
    other.add_layout(bar, "right")
    const {view} = await display(row([plot, other]))
    const local = view.views.get_one(other)
    const own = local.views.get_one(fill_renderer)
    const original = view.views.get_one(plot).views.get_one(contour)
    expect(own.parent).to.be.identical(local.views.get_one(bar))

    other.add_renderers(contour)
    await view.ready
    const added = expect_shared_views(local, contour)
    expect(own.is_destroyed).to.be.true

    other.renderers = []
    await view.ready
    expect(added.line_view.is_destroyed).to.be.true
    expect(local.views.get_one(line_renderer).parent).to.be.identical(local.views.get_one(bar))
    expect(original.line_view.is_destroyed).to.be.false
    expect(bar_pixel(local.views.get_one(bar), 0.5)).to.be.equal([0, 0, 255, 255])
  })

  it("only borrows views that represent the bar's current renderers", async () => {
    const {plot, contour, bar, fill_renderer, line_renderer} = contours()
    const {view} = await display(plot)
    const bar_view = view.views.get_one(bar)
    const replacement = GlyphRenderer.create({
      glyph: Geometry.create({geometry: {field: "geometry"}, geometry_types: ["polygon"], fill_color: "lime"}),
      data_source: fill_renderer.data_source,
    })
    using prepare = restorable(sinon.spy(GlyphRendererView.prototype, "_set_data"))
    using index = restorable(sinon.spy(GeometryView.prototype, "index_data"))
    contour.fill_renderer = replacement
    bar.fill_renderer = replacement
    await view.ready
    expect(bar_pixel(bar_view, 0.25)).to.be.equal([0, 255, 0, 255])
    expect(view.views.find_all(line_renderer)).to.be.equal([view.views.get_one(contour).line_view])
    expect(prepare.callCount).to.be.equal(1)
    expect(index.callCount).to.be.equal(1)

    contour.fill_renderer = fill_renderer
    bar.fill_renderer = fill_renderer
    await view.ready
    expect_shared_views(view, contour)
    expect(view.views.find_one(replacement)).to.be.null
    expect(bar_pixel(bar_view, 0.25)).to.be.equal([255, 0, 0, 255])
  })

  it("stops listening before removing standalone glyphs", async () => {
    const {plot, bar, fill_renderer} = contours()
    plot.renderers = []
    const {view} = await display(plot)
    const fill = view.views.get_one(fill_renderer)
    const {fill_renderer: replacement} = contours()
    fill.removed.connect(() => { bar.fill_renderer = replacement })
    using build = restorable(sinon.spy(GlyphRendererView.prototype, "lazy_initialize"))
    plot.right = []
    await view.ready
    expect(build.callCount).to.be.equal(0)
  })

  it("follows each owner when the fill and line come from different contours", async () => {
    const {plot, bar, fills, fill_renderer} = contours()
    const {contour, line_renderer} = contours()
    plot.add_renderers(contour)
    bar.setv({line_renderer, level: "overlay"})
    const {view} = await display(plot)
    const bar_view = view.views.get_one(bar)
    expect(view.views.find_all(fill_renderer).length).to.be.equal(1)
    expect(view.views.find_all(line_renderer).length).to.be.equal(1)

    fills.patch({color: [[0, "lime"]]})
    await view.ready
    expect(bar_pixel(bar_view, 0.25)).to.be.equal([0, 255, 0, 255])

    line_renderer.glyph.line_color = "magenta"
    await view.ready
    expect(bar_pixel(bar_view, 0.5)).to.be.equal([255, 0, 255, 255])
  })

  it("repaints current fills, hatches, lines and levels on a separate layer", async () => {
    const {plot, bar, fills, lines, fill_renderer, line_renderer} = contours()
    bar.level = "overlay"
    const {view} = await display(plot)
    const bar_view = view.views.get_one(bar)
    const pixel = (fraction: number, offset?: number) => bar_pixel(bar_view, fraction, offset)
    expect(pixel(0.25)).to.be.equal([255, 0, 0, 255])
    expect(pixel(0.5)).to.be.equal([0, 0, 255, 255])

    fills.patch({color: [[0, "lime"]]})
    line_renderer.glyph.line_color = "magenta"
    await view.ready
    expect(pixel(0.25)).to.be.equal([0, 255, 0, 255])
    expect(pixel(0.5)).to.be.equal([255, 0, 255, 255])

    bar.levels = [0, 0.5, 2]
    await view.ready
    expect(pixel(0.25)).to.be.equal([255, 0, 255, 255])
    expect(pixel(0.5)).to.be.equal([255, 255, 0, 255])

    fill_renderer.glyph.setv({hatch_pattern: "vertical_line", hatch_color: "blue", hatch_scale: 6, hatch_weight: 3})
    await view.ready
    const blues = Array.from({length: 12}, (_, i) => pixel(0.5, i+5)[2])
    expect(blues.includes(255)).to.be.true
    expect(blues.includes(0)).to.be.true

    fills.data = {geometry: [], color: []}
    lines.data = {geometry: []}
    bar.levels = []
    await view.ready
    expect(pixel(0.25)).to.be.equal([255, 255, 255, 255])
  })
})
