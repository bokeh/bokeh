import * as sinon from "sinon"
import {restorable} from "#framework/util"
import {expect} from "#framework/assertions"
import {display} from "#framework/layouts"
import {polar_figure} from "@bokehjs/api/polar_figure"
import {figure} from "@bokehjs/api/figure"
import {PolarSubplot} from "@bokehjs/models/coordinates/polar_subplot"
import {CoordinateMapping} from "@bokehjs/models/coordinates/coordinate_mapping"
import {Range1d} from "@bokehjs/models/ranges/range1d"
import {BoxAnnotation} from "@bokehjs/models/annotations/box_annotation"
import {Span} from "@bokehjs/models/annotations/span"
import {Band} from "@bokehjs/models/annotations/band"
import {Slope} from "@bokehjs/models/annotations/slope"
import {ScaleBar} from "@bokehjs/models/annotations/scale_bar"
import {LinearAxis} from "@bokehjs/models/axes/linear_axis"
import {Grid} from "@bokehjs/models/grids/grid"
import {Segment} from "@bokehjs/models/glyphs/segment"
import {TileRenderer} from "@bokehjs/models/tiles/tile_renderer"
import {WMTSTileSource} from "@bokehjs/models/tiles/wmts_tile_source"
import {AttachedLabels} from "@bokehjs/models/renderers/attached_labels"
import type {GlyphRenderer} from "@bokehjs/models/renderers/glyph_renderer"
import type {Renderer} from "@bokehjs/models/renderers/renderer"
import {SpatialIndex} from "@bokehjs/core/util/spatial"

const {PI} = Math

const range = (start = 0, end = 10) => Range1d.create({start, end})
type Case = {name: string, create: (coordinates: PolarSubplot | CoordinateMapping) => Renderer}
const cases: Case[] = [
  {name: "BoxAnnotation", create: (coordinates) => BoxAnnotation.create({left: 2, coordinates})},
  {name: "Span", create: (coordinates) => Span.create({location: 2, coordinates})},
  {name: "Band", create: (coordinates) => Band.create({base: {value: 2}, lower: {value: 1}, upper: {value: 3}, coordinates})},
  {name: "Slope", create: (coordinates) => Slope.create({gradient: 1, y_intercept: 0, coordinates})},
  {name: "ScaleBar", create: (coordinates) => ScaleBar.create({coordinates})},
  {name: "LinearAxis", create: (coordinates) => LinearAxis.create({coordinates})},
  {name: "Grid", create: (coordinates) => Grid.create({coordinates})},
]

describe("Effective polar subplot compatibility", () => {
  for (const {name, create} of cases) {
    it(`rejects ${name} with a polar context on a Cartesian parent`, async () => {
      const p = figure({x_range: [0, 10], y_range: [0, 10], tools: []})
      const coordinates = PolarSubplot.create({x_target: range(), y_target: range()})
      p.add_renderers(create(coordinates))
      await expect(async () => await display(p)).to.throw(Error, name)
    })

    it(`validates ordinary Cartesian ${name} without allocating its transform`, async () => {
      const p = figure({x_range: [0, 10], y_range: [0, 10], tools: []})
      const coordinates = CoordinateMapping.create({x_target: p.x_range, y_target: p.y_range,
                                                    x_source: range(), y_source: range()})
      const model = create(coordinates)
      if (model instanceof LinearAxis) {
        p.add_layout(model, "below")
      } else {
        p.add_renderers(model)
      }
      const {view} = await display(p)
      const renderer = view.owner.get_one(model)
      using transform = restorable(sinon.spy(CoordinateMapping.prototype, "get_transform"))
      renderer.invalidate_coordinates()
      renderer.validate_coordinates()
      expect(transform.callCount).to.be.equal(0)
    })
  }

  it("rejects incompatible visual states using the subplot's effective context", async () => {
    const p = figure({x_range: [0, 10], y_range: [0, 10], tools: []})
    const sub = p.polar_subplot({radial_range: range(), x_target: range(), y_target: range()})
    const renderer: GlyphRenderer = sub.scatter([5], [90])
    const {view} = await display(p)
    expect(() => { renderer.hover_glyph = Segment.create() }).to.throw(Error, "not supported by PolarMapping")
    renderer.hover_glyph = null
    await view.ready
    expect(view.owner.get_one(renderer).coordinates.is_separable).to.be.false
  })

  it("keeps the local transform and data through mapping edits and retains unchanged screen indexes", async () => {
    const p = figure({x_range: [0, 10], y_range: [0, 10], tools: []})
    const sub = p.polar_subplot({radial_range: range(), x_target: range(), y_target: range()})
    const model = sub.scatter([5], [90], {size: 12})
    const labels = AttachedLabels.create({text: {value: "point"}})
    model.attachments = [labels]
    const {view} = await display(p)
    const renderer = view.owner.get_one(model)
    const coordinates = renderer.coordinates
    using update = restorable(sinon.spy(renderer, "update_data"))
    using finish = restorable(sinon.spy(SpatialIndex.prototype, "finish"))
    const hit = () => {
      const [sx, sy] = coordinates.compute(5, 90)
      expect(renderer.hit_test({type: "point", sx, sy})!.indices).to.be.equal([0])
    }
    hit()
    expect(finish.callCount).to.be.equal(1)
    view.request_repaint()
    await view.ready
    hit()
    expect(finish.callCount).to.be.equal(1)
    sub.coordinates.coordinate_system.zero_direction = "north"
    await view.ready
    expect(renderer.coordinates).to.be.identical(coordinates)
    expect(update.callCount).to.be.equal(0)
    hit()
    expect(finish.callCount).to.be.equal(2)
    expect(() => { labels.x_offset = {value: 1, units: "data"} }).to.throw(Error, "data offsets are not supported")
    labels.x_offset = {value: 10, units: "screen"}
    await view.ready
  })
  it("rejects tiles before requests or local range rewriting", async () => {
    const p = figure({x_range: [0, 10], y_range: [0, 10], tools: []})
    const coordinates = PolarSubplot.create({radial_range: range(), angular_range: range(0, 360),
                                             x_target: range(), y_target: range()})
    const tile_source = WMTSTileSource.create({url: "https://example.invalid/{Z}/{X}/{Y}.png"})
    p.add_renderers(TileRenderer.create({tile_source, coordinates}))
    using requests = restorable(sinon.stub(WMTSTileSource.prototype, "get_image_url").throws(new Error("unexpected tile request")))
    await expect(async () => await display(p)).to.throw(Error, "TileRenderer")
    expect(requests.callCount).to.be.equal(0)
    expect(coordinates.radial_range.interval).to.be.equal([0, 10])
    expect(coordinates.angular_range.interval).to.be.equal([0, 360])
    expect(p.x_range.interval).to.be.equal([0, 10])
    expect(p.y_range.interval).to.be.equal([0, 10])
  })

  for (const local of [false, true]) {
    it(`refreshes the sector index after ${local ? "subplot" : "plot"} angular units change without reloading data`, async () => {
      const {plot, api, owner} = (() => {
        if (local) {
          const plot = figure({x_range: [0, 10], y_range: [0, 10], tools: []})
          const api = plot.polar_subplot({radial_range: range(), x_target: range(), y_target: range()})
          return {plot, api, owner: api.coordinates}
        } else {
          const plot = polar_figure({radial_range: [0, 10], tools: []})
          return {plot, api: plot, owner: plot}
        }
      })()
      const model = api.polar_sector(2, 8, 7, 8)
      const {view} = await display(plot)
      const renderer = view.owner.get_one(model)
      const transform = renderer.coordinates
      using update = restorable(sinon.spy(renderer, "update_data"))
      const index = renderer.glyph.index
      const hit = () => {
        const [sx, sy] = transform.compute(5, 7.5)
        expect(renderer.hit_test({type: "point", sx, sy})!.indices).to.be.equal([0])
      }
      hit()
      owner.coordinate_system.zero_direction = "north"
      await view.ready
      expect(renderer.glyph.index).to.be.identical(index)
      owner.coordinate_system.angle_units = "rad"
      owner.angular_range.end = 2*PI
      await view.ready
      expect(renderer.coordinates).to.be.identical(transform)
      expect(update.callCount).to.be.equal(0)
      hit()
      expect(renderer.glyph.index == index).to.be.false
    })
  }

})
