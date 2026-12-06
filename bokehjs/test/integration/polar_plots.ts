import {display} from "#framework/layouts"
import {PolarPlot} from "@bokehjs/models/plots/polar_plot"
import {PolarMapping} from "@bokehjs/models/coordinates/polar_mapping"
import {Range1d} from "@bokehjs/models/ranges/range1d"
import {RadialAxis} from "@bokehjs/models/axes/radial_axis"
import {AngularAxis} from "@bokehjs/models/axes/angular_axis"
import {PolarGrid} from "@bokehjs/models/grids/polar_grid"
import {Scatter} from "@bokehjs/models/glyphs/scatter"
import {GlyphRenderer} from "@bokehjs/models/renderers/glyph_renderer"
import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import {FixedTicker} from "@bokehjs/models/tickers/fixed_ticker"
import {AdaptiveTicker} from "@bokehjs/models/tickers/adaptive_ticker"
import type {MarkerType} from "@bokehjs/core/enums"

const {PI} = Math

function polar_plot(attrs: {
  width: number
  height: number
  radial_range: [number, number]
  angular_range?: [number, number]
  coordinate_system?: PolarMapping
  title?: string
  background_fill_color?: string
}) {
  const {radial_range, angular_range = [0, 360], coordinate_system, ...rest} = attrs
  const radial = RadialAxis.create()
  const angular = AngularAxis.create()
  if (coordinate_system?.angle_units != "rad") {
    angular.ticker = AdaptiveTicker.create({mantissas: [1, 1.5, 3, 4.5]})
  }
  const radial_grid = PolarGrid.create({axis: radial})
  const angular_grid = PolarGrid.create({axis: angular})
  const plot = PolarPlot.create({...rest, radial_range: Range1d.create({start: radial_range[0], end: radial_range[1]}),
                                 angular_range: Range1d.create({start: angular_range[0], end: angular_range[1]}),
                                 ...(coordinate_system == null ? {} : {coordinate_system}), toolbar_location: null,
                                 outline_line_color: null, renderers: [radial_grid, radial, angular_grid, angular]})
  return {plot, radial, angular, radial_grid, angular_grid}
}

function scatter(plot: PolarPlot, radius: number[], theta: number[], attrs: {
  size: number
  fill_color: string
  line_color: string | null
  line_width?: number
  marker?: MarkerType
  angle?: number
}) {
  const source = ColumnDataSource.create({data: {x: radius, y: theta}})
  plot.add_renderers(GlyphRenderer.create({data_source: source, glyph: Scatter.create({x: {field: "x"}, y: {field: "y"}, ...attrs})}))
}

describe("PolarPlot", () => {
  it("should render a full circle in a rectangular plot", async () => {
    const {plot} = polar_plot({width: 400, height: 300, radial_range: [0, 10], title: "Polar scatter"})
    scatter(plot, [2, 4, 6, 8, 10, 7, 5, 3], [25, 45, 90, 135, 180, 225, 270, 285],
      {size: 14, fill_color: "navy", line_color: "white", line_width: 1})
    await display(plot)
  })

  it("should render a sector crossing zero with wrapped labels", async () => {
    const {plot, angular} = polar_plot({width: 400, height: 300, radial_range: [0, 10], angular_range: [300, 420]})
    angular.ticker = FixedTicker.create({ticks: [300, 330, 360, 390, 420]})
    scatter(plot, [3, 5, 7, 9, 6, 8], [320, 330, 350, 0, 30, 60],
      {size: 16, fill_color: "firebrick", line_color: null})
    await display(plot)
  })

  it("should render clockwise radians with a numeric zero direction", async () => {
    const {plot, angular} = polar_plot({width: 350, height: 350, radial_range: [0, 10], angular_range: [0, 3*PI/2],
                                        coordinate_system: PolarMapping.create({angle_units: "rad", zero_direction: PI/2, direction: "clock"})})
    angular.ticker = FixedTicker.create({ticks: [0, PI/2, PI, 3*PI/2, 2*PI]})
    angular.major_label_overrides = new Map([[0, "N"], [PI/2, "E"], [PI, "S"], [3*PI/2, "W"]])
    scatter(plot, [4, 6, 8, 5], [PI/6, PI/2, PI, 3*PI/2],
      {marker: "triangle", angle: PI/6, size: 18, fill_color: "teal", line_color: "black"})
    await display(plot)
  })

  it("should style radial and angular guides independently", async () => {
    const {plot, radial, angular, radial_grid, angular_grid} = polar_plot({width: 350, height: 350,
                                                                           radial_range: [2, 12], background_fill_color: "#f5f5f5"})
    radial.ticker = FixedTicker.create({ticks: [2, 4, 8, 12]})
    angular.ticker = FixedTicker.create({ticks: [0, 90, 180, 270, 360]})
    angular.major_label_overrides = new Map([[0, "East"], [90, "North"], [180, "West"], [270, "South"]])
    radial_grid.grid_line_color = "navy"
    radial_grid.grid_line_dash = "dashed"
    angular_grid.grid_line_color = "gray"
    angular_grid.grid_line_alpha = 0.4
    scatter(plot, [3, 6, 9], [30, 120, 240], {size: 12, fill_color: "orange", line_color: "black"})
    await display(plot)
  })
})
