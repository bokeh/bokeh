import sinon from "sinon"

import {expect, expect_condition, expect_not_null} from "#framework/assertions"
import {display, fig, row, column, grid} from "#framework/layouts"
import {DelayedInternalProvider} from "#framework/util"
import {PlotActions, actions, xy, tap, press, mouse_enter, mouse_down, mouse_click, show_context_menu} from "#framework/interactive"
import {async_trap} from "#framework/util"

import type {ArrowHead, Image, Line, UIElement, Plot} from "@bokehjs/models"
import {
  NormalHead, OpenHead,
  BoxAnnotation, LabelSet, ColorBar, Slope, Span,
  Range1d, DataRange1d, FactorRange,
  ColumnDataSource, IndexedSubset, BooleanFilter, IndexFilter, Selection,
  LinearAxis, CategoricalAxis,
  GlyphRenderer, GraphRenderer, GridBox,
  Circle, Quad, MultiLine, Scatter, Text,
  StaticLayoutProvider, NodesAndLinkedEdges,
  LinearColorMapper, CategoricalColorMapper,
  TeX,
  Toolbar, ToolProxy,
  PanTool, PolySelectTool, LassoSelectTool, HoverTool, ZoomInTool, ZoomOutTool, RangeTool,
  WheelPanTool, BoxSelectTool, BoxZoomTool, WheelZoomTool, UndoTool, RedoTool, ResetTool,
  TileRenderer, WMTSTileSource,
  ImageURLTexture,
  Row, Column, Spacer,
  Pane,
  Drawer,
  Tabs, TabPanel,
  BasicTicker, FixedTicker, MercatorTicker, MercatorTickFormatter, ContinuousTicker, BasicTickFormatter,
  Jitter,
  ParkMillerLCG,
  GridPlot,
  Tooltip,
  Node, Indexed,
  Dialog,
  Legend, LegendItem, ScaleBar, SizeBar,
  XYPlot,
  LogAxis,
  LogScale,
} from "@bokehjs/models"

import {
  InlineStyleSheet, HTML, ValueOf, Styles,
} from "@bokehjs/models/dom"

import {
  Button, Dropdown, Toggle, Select, MultiSelect, MultiChoice, RadioGroup, RadioButtonGroup,
  Div, TextInput, DatePicker, AutocompleteInput, Switch, DateRangePicker, DatetimePicker, Slider, RangeSlider,
} from "@bokehjs/models/widgets"

import {DataTable, TableColumn, DateFormatter, NumberFormatter} from "@bokehjs/models/widgets/tables"

import type {Factor} from "@bokehjs/models/ranges/factor_range"
import type {GlyphRendererWithSource} from "@bokehjs/models/renderers/glyph_renderer"

import type {Color, Arrayable} from "@bokehjs/core/types"
import type {CorrectionPolicy, LineDash, Location, OutputBackend} from "@bokehjs/core/enums"
import {Anchor, MarkerType} from "@bokehjs/core/enums"
import {subsets, tail} from "@bokehjs/core/util/iterator"
import {isArray, isPlainObject} from "@bokehjs/core/util/types"
import {range, linspace, cumsum, reversed, subselect} from "@bokehjs/core/util/array"
import {ndarray} from "@bokehjs/core/util/ndarray"
import {Random} from "@bokehjs/core/util/random"
import {Matrix} from "@bokehjs/core/util/matrix"
import {delay} from "@bokehjs/core/util/defer"
import {encode_rgba} from "@bokehjs/core/util/color"
import {Figure, figure, show} from "@bokehjs/api/plotting"
import {Spectral3, Spectral11, turbo, plasma} from "@bokehjs/api/palettes"
import type {Keys} from "@bokehjs/core/dom"
import {bounding_box, div} from "@bokehjs/core/dom"
import type {LRTB} from "@bokehjs/core/util/bbox"
import {sprintf} from "@bokehjs/core/util/templating"
import {assert} from "@bokehjs/core/util/assert"
import type * as p from "@bokehjs/core/properties"
import {load_image} from "@bokehjs/core/util/image"

import {MathTextView} from "@bokehjs/models/text/math_text"
import {FigureView} from "@bokehjs/models/plots/figure"
import type {LegendView} from "@bokehjs/models/annotations/legend"
import {MenuView} from "@bokehjs/models/ui/menus/menu"

import {gridplot} from "@bokehjs/api/gridplot"
import {f} from "@bokehjs/api/expr"
import {np} from "@bokehjs/api/linalg"

import {open_picker} from "./widgets"
import {Model} from "@bokehjs/model"

const {abs, cos, PI, round, sin, sqrt, trunc} = Math

function svg_data_url(svg: string): string {
  return `data:image/svg+xml;utf-8,${svg}`
}

function scalar_image(N: number = 100) {
  const x = linspace(0, 10, N)
  const y = linspace(0, 10, N)
  const d = new Float64Array(N*N)
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      d[i*N + j] = sin(x[i])*cos(y[j])
    }
  }
  return ndarray(d, {dtype: "float64", shape: [N, N]})
}

function rgba_image() {
  const N = 20
  const d = new Uint32Array(N*N) // TODO: doesn't allow Uint8Array[N, N, 4]
  const dv = new DataView(d.buffer)

  for (let i = 0; i < N; i++) {
    for (let j = 0; j < N; j++) {
      const r = trunc(i/N*255)
      const g = 158
      const b = trunc(j/N*255)
      const a = 255
      dv.setUint32(4*(i*N + j), encode_rgba([r, g, b, a]))
    }
  }
  return ndarray(d, {dtype: "uint32", shape: [N, N]})
}

function svg_image() {
  return svg_data_url(`\
<svg version="1.1" viewBox="0 0 2 2" xmlns="http://www.w3.org/2000/svg">
<circle cx="1" cy="1" r="1" fill="blue" />
</svg>
`)
}

// only zoom levels 1 and 2 are available as local assets, so `max_zoom` is set
// accordingly, which also makes the tiles requested independent of the display's
// pixel ratio
const osm_source = WMTSTileSource.create({
  // url: "https://c.tile.openstreetmap.org/{Z}/{X}/{Y}.png",
  url: "/assets/tiles/osm/{Z}_{X}_{Y}.png",
  attribution: "&copy; (0) OSM source attribution",
  max_zoom: 2,
})

const esri_source = WMTSTileSource.create({
  // url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{Z}/{Y}/{X}.jpg",
  url: "/assets/tiles/esri/{Z}_{Y}_{X}.jpg",
  attribution: "&copy; (1) Esri source attribution",
  max_zoom: 2,
})

describe("Bug", () => {
  describe("in issue #9879", () => {
    it("disallows to change FactorRange to a lower dimension with a different number of factors", async () => {
      const p = fig([200, 200], {
        x_range: FactorRange.create({factors: [["a", "b"], ["b", "c"]]}),
        y_range: DataRange1d.create(),
      })
      const source = ColumnDataSource.create({data: {x: [["a", "b"], ["b", "c"]], y: [1, 2]}})
      p.vbar({x: {field: "x"}, top: {field: "y"}, width: 0.1, source})
      const {view} = await display(p)

      source.data = {x: ["a"], y: [1]}
      ;(p.x_range as FactorRange).factors = ["a"]
      await view.ready
    })
  })

  describe("in issue #9522", () => {
    it("disallows arrow to be positioned correctly in stacked layouts", async () => {
      const horz = (p: ReturnType<typeof fig>, end?: ArrowHead) =>
        p.arrow({x_start: 1, x_end: 5, y_start: 0, y_end: 0, line_color: "black", end: end ?? "auto"})
      const vert = (p: ReturnType<typeof fig>, end?: ArrowHead) =>
        p.arrow({x_start: 2, x_end: 2, y_start: 1, y_end: -2, line_color: "black", end: end ?? "auto"})

      const p1 = fig([200, 200], {x_range: [0, 6], y_range: [-3, 2]})
      horz(p1, NormalHead.create({fill_color: "blue"}))
      vert(p1)

      const p2 = fig([200, 200], {x_range: [0, 6], y_range: [-3, 2]})
      horz(p2)
      vert(p2, NormalHead.create({fill_color: "green"}))

      await display(row([p1, p2]))
    })
  })

  describe("in issue #9703", () => {
    it("disallows ImageURL glyph to set anchor and angle at the same time", async () => {
      const p = fig([300, 300], {x_range: [-1, 10], y_range: [-1, 10]})

      const img = svg_data_url(`\
<svg version="1.1" viewBox="0 0 2 2" xmlns="http://www.w3.org/2000/svg">
  <path d="M 0,0 2,0 1,2 Z" fill="green" />
</svg>
`)

      let y = 0
      const w = 1, h = 1

      for (const anchor of [...Anchor].slice(0, 9)) {
        p.image_url({url: [img], x: 0, y, w, h, anchor, angle: 0})
        p.image_url({url: [img], x: 1, y, w, h, anchor, angle: PI/6})
        p.image_url({url: [img], x: 2, y, w, h, anchor, angle: PI/4})
        p.image_url({url: [img], x: 3, y, w, h, anchor, angle: PI/3})
        p.image_url({url: [img], x: 4, y, w, h, anchor, angle: PI/2})
        p.image_url({url: [img], x: 5, y, w, h, anchor, angle: PI/1})
        y += 1
      }

      await display(p)
    })
  })

  describe("in issue #9724", () => {
    it("makes automatic padding in data ranges inconsistent", async () => {
      const x = [0.1, 0.5, 1.0, 1.5, 2.0, 2.5, 3.0]

      const padding = {
        range_padding: 1,
        range_padding_units: "absolute" as const,
      }

      const p0 = (() => {
        const x_range = DataRange1d.create()
        const y_range = DataRange1d.create(padding)
        const p = fig([150, 150], {x_range, y_range})
        p.line({x, y: 10, line_width: 2, color: "red"})
        return p
      })()

      const p1 = (() => {
        const x_range = DataRange1d.create()
        const y_range = DataRange1d.create(padding)
        const p = fig([150, 150], {x_range, y_range})
        p.line({x, y: 10, line_width: 2, color: "red"})
        p.line({x, y: 15, line_width: 2, color: "blue"})
        return p
      })()

      const p2 = (() => {
        const x_range = DataRange1d.create()
        const y_range = DataRange1d.create({start: 0, ...padding})
        const p = fig([150, 150], {x_range, y_range})
        p.line({x, y: 10, line_width: 2, color: "red"})
        return p
      })()

      const p3 = (() => {
        const x_range = DataRange1d.create()
        const y_range = DataRange1d.create({start: 0, ...padding})
        const p = fig([150, 150], {x_range, y_range})
        p.line({x, y: 10, line_width: 2, color: "red"})
        p.line({x, y: 15, line_width: 2, color: "blue"})
        return p
      })()

      await display(row([p0, p1, p2, p3]))
    })
  })

  describe("in issue #9877", () => {
    function plot(fill: Color | null, line: Color | null) {
      const p = fig([200, 200], {x_range: [0, 3], y_range: [0, 3]})
      p.circle({x: [1, 1, 2, 2], y: [1, 2, 1, 2], radius: 0.5, line_color: null, fill_color: "red"})

      const box = BoxAnnotation.create({
        bottom: 1, top: 2, left: 1, right: 2,
        fill_color: fill, fill_alpha: 0.5,
        line_color: line, line_alpha: 1.0, line_width: 4,
      })
      p.add_layout(box)
      return p
    }

    it("disallows BoxAnnotation to respect fill_color == null", async () => {
      const p0 = plot("blue", "green")
      const p1 = plot(null, "green")
      await display(row([p0, p1]))
    })

    it("disallows BoxAnnotation to respect line_color == null", async () => {
      const p0 = plot("blue", "green")
      const p1 = plot("blue", null)
      await display(row([p0, p1]))
    })
  })

  describe("in issue #9230", () => {
    function plot(output_backend: OutputBackend, selected?: Selection) {
      const p = fig([200, 200], {tools: "box_select", output_backend})
      const x = [0, 1, 2, 3]
      const y = [0, 1, 2, 3]
      const c = ["black", "red", "green", "blue"]
      const source = ColumnDataSource.create({data: {x, y, c}, selected})
      const view = IndexedSubset.create({filter: BooleanFilter.create({booleans: [false, true, true, true]})})
      p.scatter({field: "x"}, {field: "y"}, {source, view, color: {field: "c"}, size: 20})
      return p
    }

    it("makes GlyphRenderer use incorrect subset indices", async () => {
      const p0 = plot("canvas")
      const p1 = plot("webgl")
      await display(row([p0, p1]))
    })

    it("makes GlyphRenderer use incorrect subset indices after selection", async () => {
      const items = []
      for (const indices of subsets([1, 2, 3])) {
        const selection = Selection.create({indices})
        const p0 = plot("canvas", selection)
        const p1 = plot("webgl", selection)
        items.push(column([p0, p1]))
      }
      await display(row(items))
    })
  })

  describe("in issue #10856", () => {
    it("makes GlyphRenderer ignore changes to secondary glyphs", async () => {
      const p = fig([200, 200])

      const x = [0, 1, 2, 3, 4]
      const y = [0, 1, 2, 3, 4]
      const c = ["red", "orange", "green", "blue", "purple"]

      const selected = Selection.create({indices: [1, 3, 4]})
      const source = ColumnDataSource.create({data: {x, y, c}, selected})
      const r = p.scatter({field: "x"}, {field: "y"}, {
        source,
        color: {field: "c"},
        selection_line_color: "white",
        size: 20,
      })

      const {view} = await display(p)

      const glyph = r.selection_glyph
      assert(glyph instanceof Scatter)
      glyph.line_color = "black"
      glyph.hatch_color = "black"
      glyph.hatch_pattern = "/"

      await view.ready
    })
  })

  describe("in issue #10042", () => {
    it("disallows to set subgroup_label_orientation = 0", async () => {
      const random = new Random(1)

      const factors: Factor[] = [
        ["A", "01", "AA"], ["A", "01", "AB"], ["A", "01", "AC"], ["A", "01", "AD"], ["A", "01", "AE"],
        ["B", "02", "AA"], ["B", "02", "AB"], ["B", "02", "AC"], ["B", "02", "AD"], ["B", "02", "AE"],
      ]
      const y_range = FactorRange.create({factors})

      const p = fig([200, 300], {y_range})
      p.hbar({
        y: factors,
        left: 0,
        right: random.floats(factors.length),
        height: 0.8,
      })

      const {yaxis} = p
      if (yaxis instanceof CategoricalAxis) {
        yaxis.subgroup_label_orientation = 0
      }

      await display(p)
    })
  })

  describe("in issue #10219", () => {
    it("disallows correct placement of Rect glyph with partial categorical ranges", async () => {
      const source = ColumnDataSource.create({data: {
        x: ["A", "A", "A", "B", "B", "B", "C", "C", "C"],
        y: ["A", "B", "C", "A", "B", "C", "A", "B", "C"],
      }})

      const p = fig([300, 300], {x_range: ["B", "C"], y_range: ["C", "B"]})

      p.rect({x: {field: "x"}, y: {field: "y"}, width: 0.9, height: 0.9, source})
      p.circle({x: {field: "x"}, y: {field: "y"}, radius: 0.2, color: "red", source})

      await display(p)
    })
  })

  describe("in issue #10246", () => {
    function make_layout(output_backend: OutputBackend) {
      const x = range(0, 11)
      const y0 = x
      const y1 = x.map((xi) => 10 - xi)
      const y2 = x.map((xi) => abs(xi - 5))

      const s0 = fig([200, 200], {output_backend})
      s0.scatter(x, y0, {size: 12, alpha: 0.8, color: "#53777a"})

      const s1 = fig([200, 200], {output_backend})
      s1.scatter(x, y1, {marker: "triangle", size: 12, alpha: 0.8, color: "#c02942"})

      const s2 = fig([200, 200], {output_backend, visible: false})
      s2.scatter(x, y2, {marker: "square", size: 12, alpha: 0.8, color: "#d95b43"})

      return row([s0, s1, s2])
    }

    it("makes a plot with visible == false throw an exception", async () => {
      const l0 = make_layout("canvas")
      const l1 = make_layout("webgl")
      await display(column([l0, l1]))
    })
  })

  describe("in issue #10195", () => {
    it("makes extra axes render with invalid data ranges", async () => {
      function make_plot(axis_location: Location) {
        const p = fig([200, 200])
        p.extra_y_ranges = {yrangename: Range1d.create({start: 0, end: 1})}
        p.add_layout(LinearAxis.create({y_range_name: "yrangename"}), axis_location)
        return p
      }

      const p0 = make_plot("above")
      const p1 = make_plot("below")
      const p2 = make_plot("left")
      const p3 = make_plot("right")

      await display(row([p0, p1, p2, p3]))
    })
  })

  describe("in issue #10305", () => {
    it("disallows to render lines with NaNs using SVG backend", async () => {
      function make_plot(output_backend: OutputBackend) {
        const p = fig([200, 200], {output_backend, title: output_backend})
        const y = [NaN, 0, 1, 4, NaN, NaN, NaN, 3, 4, NaN, NaN, 5, 6, 9, 10]
        p.line({x: range(y.length), y, line_width: 5, line_dash: "dashed"})
        return p
      }

      const p0 = make_plot("canvas")
      const p1 = make_plot("svg")
      const p2 = make_plot("webgl")

      await display(row([p0, p1, p2]))
    })

    it("disallows to render multi-lines with NaNs using SVG backend", async () => {
      function make_plot(output_backend: OutputBackend) {
        const p = fig([200, 200], {output_backend, title: output_backend})
        const y = [NaN, 0, 1, 4, NaN, NaN, NaN, 3, 4, NaN, NaN, 5, 6, 9, 10]
        p.multi_line({xs: [range(y.length)], ys: [y], line_width: 5, line_dash: "dashed"})
        return p
      }

      const p0 = make_plot("canvas")
      const p1 = make_plot("svg")
      const p2 = make_plot("webgl")

      await display(row([p0, p1, p2]))
    })
  })

  describe("in issue #10725", () => {
    it("renders image glyphs in wrong orientation using SVG backend", async () => {
      function make_plot(output_backend: OutputBackend) {
        const image = scalar_image(500)
        const color_mapper = LinearColorMapper.create({palette: Spectral11})

        const p = fig([200, 200], {output_backend})
        p.image({image: {value: image}, x: 0, y: 0, dw: 10, dh: 10, color_mapper})
        return p
      }

      const p0 = make_plot("canvas")
      const p1 = make_plot("svg")

      await display(row([p0, p1]))
    })
  })

  describe("in issue #10362", () => {
    it("disallows updating layout when changing axis label", async () => {
      const p = fig([200, 100])
      p.circle({x: [0, 1, 2], y: [0, 1, 2], radius: 0.25})
      const {view} = await display(p)
      p.xaxis.axis_label = "X-Axis Label"
      await view.ready
    })
  })

  describe("in issue #10369", () => {
    it("disallows ImageURL glyph to compute correct bounds with different anchors", async () => {
      const img = svg_image()
      const plots = []
      for (const anchor of [...Anchor].slice(0, 9)) {
        const x_range = DataRange1d.create()
        const y_range = DataRange1d.create()
        const p = fig([200, 200], {x_range, y_range, title: anchor, match_aspect: true})
        p.image_url({url: [img], x: 0, y: 0, w: 1, h: 1, anchor})
        plots.push(p)
      }
      const r = grid(Matrix.from(plots, 3))
      await display(r)
    })
  })

  describe("in issue #8446", () => {
    it("disallows correct rendering circle scatter plots with SVG backend", async () => {
      function make_plot(output_backend: OutputBackend) {
        const p = fig([200, 200], {output_backend, title: output_backend})
        p.scatter([-1, -2, -3, -4, -5], [6, 7, 2, 4, 5], {size: 20, color: "navy", alpha: 0.5, marker: "circle"})
        p.scatter([1, 2, 3, 4, 5], [6, 7, 2, 4, 5], {size: 20, color: "red", alpha: 0.5})
        return p
      }

      const p0 = make_plot("canvas")
      const p1 = make_plot("svg")

      await display(row([p0, p1]))
    })
  })

  describe("in issue #6775", () => {
    it("disallows correct rendering of legends with SVG backend", async () => {
      function make_plot(output_backend: OutputBackend) {
        const p = fig([200, 200], {output_backend, title: output_backend})
        p.scatter({x: 1, y: 1, size: 30, marker: "diamond", legend_label: "diamond", color: "red"})
        p.scatter({x: 2, y: 1, size: 30, marker: "square", legend_label: "square"})
        p.legend.location = "top_center"
        return p
      }

      const p0 = make_plot("canvas")
      const p1 = make_plot("svg")

      await display(row([p0, p1]))
    })
  })

  describe("in issue #589", () => {
    it("disallows updating legend when glyphs change", async () => {
      const x = [1, 2, 3, 4, 5, 10]
      const y = [5, 6, 2, 3, 4, 10]

      const p = fig([300, 300])
      const r = p.line(x, y, {legend_label: "foo"})

      const {view} = await display(p)

      p.scatter(x, y, {legend_label: "foo"})
      r.glyph.line_dash = "dotted"
      r.glyph.line_color = "black"
      p.line([1, 4, 8], [2, 12, 6], {line_color: "red", legend_label: "bar"})
      p.legend.background_fill_color = "blue"
      p.legend.background_fill_alpha = 0.2

      await view.ready
    })
  })

  describe("in issue #10454", () => {
    it("disallows using categorical coordinates with LabelSet annotation", async () => {
      const p = fig([300, 300], {x_range: ["X1", "X2", "X3"], y_range: ["Y1", "Y2", "Y3"]})
      p.rect({x: ["X1", "X2", "X3"], y: ["Y1", "Y2", "Y3"], width: 1, height: 1, fill_alpha: 0.3})

      const labels0 = LabelSet.create({x: {value: "X1"}, y: {value: "Y3"}, text: {value: "L0"}, text_color: "red"})
      p.add_layout(labels0)

      const labels1 = LabelSet.create({x: {value: "X3"}, y: {value: "Y1"}, text: {value: "L1"}, text_color: "green"})
      p.add_layout(labels1)

      const source = ColumnDataSource.create({data: {
        x: ["X1", "X2", "X3"],
        y: ["Y1", "Y2", "Y3"],
        text: ["L20", "L21", "L22"],
      }})
      const labels2 = LabelSet.create({x: {field: "x"}, y: {field: "y"}, text: {field: "text"}, source, text_color: "blue"})
      p.add_layout(labels2)

      await display(p)
    })

    it("disallows using categorical coordinates with Arrow annotation", async () => {
      const p = fig([300, 300], {x_range: ["X1", "X2", "X3"], y_range: ["Y1", "Y2", "Y3"]})
      p.rect({x: ["X1", "X2", "X3"], y: ["Y1", "Y2", "Y3"], width: 1, height: 1, fill_alpha: 0.3})

      p.arrow({
        x_start: {value: "X1"}, y_start: {value: "Y1"},
        x_end: {value: "X3"}, y_end: {value: "Y3"},
        line_color: "red",
      })
      p.arrow({
        x_start: {value: "X3"}, y_start: {value: "Y1"},
        x_end: {value: "X1"}, y_end: {value: "Y3"},
        line_color: "green",
      })

      const source = ColumnDataSource.create({data: {
        x_start: ["X2", "X2", "X2", "X2"],
        y_start: ["Y2", "Y2", "Y2", "Y2"],
        x_end: ["X3", "X2", "X1", "X2"],
        y_end: ["Y2", "Y3", "Y2", "Y1"],
      }})
      p.arrow({
        x_start: {field: "x_start"},
        y_start: {field: "y_start"},
        x_end: {field: "x_end"},
        y_end: {field: "y_end"},
        source,
        line_color: "blue",
      })

      await display(p)
    })
  })

  describe("in issue #10136", () => {
    it("prevents correct rendering of overlapping arrows", async () => {
      const p = fig([200, 100], {x_range: [0, 3], y_range: [0, 2]})

      const source = ColumnDataSource.create({data: {
        x_end: [1, 2, 3],
      }})
      const head = OpenHead.create({size: 30, line_width: 3})
      p.arrow({
        end: head,
        x_start: {value: 0},
        y_start: {value: 1},
        x_end: {field: "x_end"},
        y_end: {value: 1},
        line_color: "black",
        line_width: 3,
        source,
      })

      await display(p)
    })
  })

  describe("in issue #10457", () => {
    it("prevents rendering circle glyph with reversed ranges and radius in data units", async () => {
      function plot(x_range: [number, number], y_range: [number, number]) {
        const title = `[${x_range}] × [${y_range}]`
        const p = fig([150, 150], {x_range, y_range, title})
        p.circle({
          x: [0, 50, 100], y: [0, 50, 100], radius: {value: 20},
          fill_color: ["red", "green", "blue"],
          line_color: "black",
          alpha: 0.5,
        })
        return p
      }

      const p1 = plot([0, 100], [0, 100])
      const p2 = plot([100, 0], [0, 100])
      const p3 = plot([0, 100], [100, 0])
      const p4 = plot([100, 0], [100, 0])

      const layout = row([p1, p2, p3, p4])
      await display(layout)
    })

    it("prevents rendering marker glyphs with reversed ranges", async () => {
      function plot(marker: MarkerType, x_range: [number, number], y_range: [number, number]) {
        const p = fig([100, 50], {x_range, y_range, x_axis_type: null, y_axis_type: null})
        p.scatter({
          x: [0, 50, 100],
          y: [0, 50, 100],
          size: {value: 30},
          marker,
          fill_color: ["red", "green", "blue"],
          line_color: "black",
          alpha: 0.5,
        })
        return p
      }

      function plots(marker: MarkerType) {
        const p1 = plot(marker, [0, 100], [0, 100])
        const p2 = plot(marker, [100, 0], [0, 100])
        const p3 = plot(marker, [0, 100], [100, 0])
        const p4 = plot(marker, [100, 0], [100, 0])
        return [p1, p2, p3, p4]
      }

      const layout = column([...MarkerType].map((marker) => row(plots(marker))))
      await display(layout)
    })
  })

  describe("in issue #10472", () => {
    it("prevents GraphRenderer to participate in auto-ranging", async () => {
      const p = fig([200, 200], {
        x_range: DataRange1d.create({range_padding: 0.2}),
        y_range: DataRange1d.create({range_padding: 0.2}),
      })

      const layout_provider = StaticLayoutProvider.create({
        graph_layout: new Map([
          [4, [2, 1]],
          [5, [2, 2]],
          [6, [3, 1]],
          [7, [3, 2]],
        ]),
      })

      const node_renderer = GlyphRenderer.create<GlyphRendererWithSource<Scatter, ColumnDataSource>>({
        glyph: Scatter.create({size: 10, fill_color: "red"}),
        data_source: ColumnDataSource.create({data: {index: [4, 5, 6, 7]}}),
      })
      const edge_renderer = GlyphRenderer.create<GlyphRendererWithSource<MultiLine, ColumnDataSource>>({
        glyph: MultiLine.create({line_width: 2, line_color: "gray"}),
        data_source: ColumnDataSource.create({data: {start: [4, 4, 5, 6], end: [5, 6, 6, 7]}}),
      })

      const graph = GraphRenderer.create({layout_provider, node_renderer, edge_renderer})
      p.add_renderers(graph)

      await display(p)
    })
  })

  describe("in issue #9764", () => {
    it("prevents display of MultiChoice placeholder", async () => {
      const widget = MultiChoice.create({placeholder: "Choose ...", options: ["1", "2", "3"], width: 200})
      await display(widget, [250, 100])
    })
  })

  describe("in issue #10452", () => {
    it("prevents changing MultiChoice.disabled property", async () => {
      const widget = MultiChoice.create({value: ["2", "3"], options: ["1", "2", "3"], width: 200})
      const {view} = await display(widget, [250, 100])
      widget.disabled = true
      await view.ready
    })
  })

  describe("in issue #10507", () => {
    it("prevents changing MultiSelect.disabled property", async () => {
      const widget = MultiSelect.create({value: ["2", "3"], options: ["1", "2", "3"], width: 200})
      const {view} = await display(widget, [250, 100])
      widget.disabled = true
      await view.ready
    })
  })

  describe("in issue #10695", () => {
    it("prevents showing MultiChoice's dropdown menu", async () => {
      const random = new Random(1)

      const N = 10
      const columns = ["Apple", "Pear", "Banana"]

      const source = ColumnDataSource.create({data: {
        Apple: random.floats(N),
        Pear: random.floats(N),
        Banana: random.floats(N),
      }})

      const choices = MultiChoice.create({options: columns})
      const button = Button.create({label: "A button"})
      const table = DataTable.create({
        width: 300,
        height: 100,
        source,
        columns: columns.map((field) => TableColumn.create({title: field, field})),
      })

      const layout = column([choices, button, table])
      const {view} = await display(layout, [350, 250])

      const choices_view = view.owner.get_one(choices)
      choices_view.show_menu()
      await choices_view.ready
    })
  })

  describe("in issue #11365", () => {
    it("prevents showing MultiChoice's dropdown menu over subsequent roots", async () => {
      const columns = ["Apple", "Pear", "Banana"]

      const choices = MultiChoice.create({options: columns})
      const button = Button.create({label: "A button"})

      const layout = column([choices, button])
      const {view, el} = await display(layout, [350, 200])

      // XXX: note that this plot is not going to show up in the baseline (blf) nor will
      // be considered a part of the test by any means by the testing framework (e.g. no
      // cleanup will be made). This needs proper support for multi-root display, which
      // will be increasing more useful in future testing.
      const plot = fig([300, 100])
      plot.scatter([1, 2, 3], [1, 2, 3])
      const mounted = show(plot, el)
      await mounted.ready

      const choices_view = view.owner.get_one(choices)
      choices_view.show_menu()
      await choices_view.ready
    })
  })

  describe("in issue #12115", () => {
    it("prevents showing MultiChoice's dropdown items correctly", async () => {
      const columns = ["Apple", "Pear", "Banana"]
      const choices = MultiChoice.create({options: columns, width: 75, width_policy: "fixed"})

      const {view} = await display(choices, [100, 200])
      view.show_menu()
      await view.ready
    })
  })

  describe("in issue #10749", () => {
    it("prevents DataTable from correctly ordering rows and formatting string dates", async () => {
      const indices = range(0, 22)
      const source = ColumnDataSource.create({
        data: {
          dates: indices.map((i) => `2014-03-${i + 1}`),
          downloads: indices.map((i) => i % 10),
        },
      })

      const columns = [
        TableColumn.create({field: "dates", title: "Date", formatter: DateFormatter.create()}),
        TableColumn.create({field: "downloads", title: "Downloads"}),
      ]

      const table = DataTable.create({source, columns, selectable: "checkbox", width: 300, height: 400})
      const {view} = await display(table, [350, 450])

      source.selected.indices = indices
      await view.ready

      expect(view.get_selected_rows()).to.be.equal(indices)
    })
  })

  describe("in issue #10488", () => {
    it("disallows correct placement of Rect glyph with datetime values", async () => {
      const t0 = 1600755745624.793
      const source = ColumnDataSource.create({data: {
        x: linspace(t0, t0 + 2*3600*1000, 50),
      }})
      const p = fig([800, 300])
      p.rect({x: {field: "x"}, y: 0, width: 100000, height: 1, line_color: "red", fill_alpha: 0.5, line_alpha: 0.5, source})
      await display(p)
    })
  })

  describe("in issue #10498", () => {
    async function plot(orientation: "cols" | "rows") {
      const p1 = fig([300, 300])
      const p2 = fig([300, 300])
      p1.scatter({x: [0, 1], y: [0, 1], color: "red"})
      p2.scatter({x: [1, 0], y: [0, 1], color: "green"})
      const box = GridBox.create({
        children: [
          [p1, 0, 0],
          orientation === "cols" ?
            [p2, 0, 1] :
            [p2, 1, 0],
        ],
        [orientation]: ["300px", "300px"],
        sizing_mode: "fixed",
      })
      const {view} = await display(box, orientation === "cols" ? [600, 300] : [300, 600])
      box[orientation] = ["100px", "500px"]
      await view.ready
    }

    it("prevents GridBox from rebuilding in the x direction when cols are modified", async () => {
      await plot("cols")
    })

    it("prevents GridBox from rebuilding in the y direction when rows are modified", async () => {
      await plot("rows")
    })
  })

  describe("in issue #10541", () => {
    it("prevents Slope with gradient=0", async () => {
      const p = fig([200, 200], {x_range: [-5, 5], y_range: [-5, 5]})

      for (const gradient of [1, -1, 0, 2, -0.5]) {
        const s = Slope.create({gradient, y_intercept: -1})
        p.add_layout(s)
      }

      await display(p)
    })
  })

  describe("in issue #10589", () => {
    it("prevents correctly filtering out indices when using MultiLine glyph", async () => {
      const source = ColumnDataSource.create({data: {
        xs: [[0, 0], [1, 1], [2, 2]],
        ys: [[0, 1], [0, 1], [0, 1]],
      }})
      const filter = IndexFilter.create({indices: [0, 2]})
      const view = IndexedSubset.create({filter})

      function make_plot(output_backend: OutputBackend) {
        const p = fig([200, 200], {output_backend, title: output_backend})
        p.multi_line({field: "xs"}, {field: "ys"}, {view, source, line_width: 8, line_cap: "round"})
        return p
      }

      const p0 = make_plot("canvas")
      const p1 = make_plot("svg")
      const p2 = make_plot("webgl")

      await display(row([p0, p1, p2]))
    })
  })

  describe("in issue #11006", () => {
    it("prevents scaling of superscripts when using non-px font size units", async () => {
      const p = fig([300, 50], {
        x_range: Range1d.create({start: 10**-2, end: 10**11}),
        y_range: Range1d.create({start: 0, end: 1}),
        x_axis_type: "log",
        y_axis_type: null,
        min_border_top: 0,
        min_border_bottom: 0,
        min_border_left: 20,
        min_border_right: 20,
      })
      p.xaxis.major_label_text_font_size = "14pt"
      await display(p)
    })
  })

  describe("in issue #10809", () => {
    it("prevents repaint of resized layoutable renderers", async () => {
      const p = fig([100, 100])
      const {view} = await display(p)

      p.circle({x: 0, y: 0, radius: 1})
      await view.ready
    })
  })

  describe("in issue #11045", () => {
    it("prevents correct paint of glyphs using hatch patterns in SVG backend after pan", async () => {
      const p = fig([200, 200], {x_range: [-1, 1], y_range: [-1, 1], output_backend: "svg"})
      p.circle({x: 0, y: 0, radius: 1, fill_color: "orange", alpha: 0.6, hatch_pattern: "@"})
      const {view} = await display(p)

      const {start: x_start, end: x_end} = p.x_range
      const {start: y_start, end: y_end} = p.y_range
      const pan = 0.5

      const xrs = new Map([[p.x_range, {start: x_start + pan, end: x_end + pan}]])
      const yrs = new Map([[p.y_range, {start: y_start + pan, end: y_end + pan}]])
      view.update_range({xrs, yrs}, {panning: true})

      // TODO: p.pan(0.5, 0.5)

      await view.ready
    })
  })

  describe("in issue #10851", () => {
    function box(width: number, height: number): HTMLElement {
      return div({style: {width: `${width}px`, height: `${height}px`, backgroundColor: "red"}})
    }

    function layout() {
      const p0 = fig([200, 200], {sizing_mode: "scale_width", background_fill_alpha: 0.5, border_fill_alpha: 0.5})
      const p1 = fig([200, 200], {sizing_mode: "scale_width", background_fill_alpha: 0.5, border_fill_alpha: 0.5})
      p0.scatter([0, 1, 2], [3, 4, 5])
      p1.scatter([1, 2, 3], [4, 5, 6])
      return row([p0, p1], {sizing_mode: "scale_width", styles: {background_color: "orange"}})
    }

    it("results in incorrect layout when viewport is smaller than optimal size", async () => {
      await display(layout(), [500, 300], box(350, 175))
    })

    it("results in incorrect layout when viewport is larger than optimal size", async () => {
      await display(layout(), [500, 300], box(450, 225))
    })
  })

  describe("in issue #11154", () => {
    it("does not allow the plotting API to consider hatch visuals", async () => {
      const p = fig([200, 200])
      const r = p.rect({
        x: [0, 1, 2], y: 3, width: 0.7, height: 0.7, angle: [0.0, 0.3, 0.6],
        hatch_pattern: "x", fill_color: "orange",
      })
      r.data_source.selected.indices = [1]
      await display(p)
    })
  })

  describe("in issue #10407", () => {
    it("displays incorrect value in Select widget when options change", async () => {
      const widget = Select.create({options: ["1", "2", "3"], value: "2", width: 200})
      const {view} = await display(widget, [250, 100])
      widget.options = ["1", "2"]
      await view.ready
    })

    it("displays out-of-range value in Select widget when options change", async () => {
      const widget = Select.create({options: ["1", "2", "3"], value: "3", width: 200})
      const {view} = await display(widget, [250, 100])
      widget.options = ["1", "2"]
      await view.ready
    })
  })

  describe("in issue #11203", () => {
    it("doesn't allow to set RadioGroup.active = null", async () => {
      const widget = RadioGroup.create({labels: ["1", "2", "3"], active: 1, inline: true, width: 200})
      const {view} = await display(widget, [250, 50])
      widget.active = null
      await view.ready
    })
  })

  describe("in issue holoviews#4589", () => {
    it("disallows rendering two glyphs sharing a source and view", async () => {
      const source = ColumnDataSource.create({
        data: {
          x: [0],
          y: [0],
          left: [1],
          right: [2],
          bottom: [1],
          top: [2],
        },
      })

      const view = IndexedSubset.create() // shared view between renderers

      const scatter_renderer = GlyphRenderer.create({
        data_source: source,
        glyph: Scatter.create(),
        view,
      })

      const quad_renderer = GlyphRenderer.create({
        data_source: source,
        glyph: Quad.create(),
        view,
      })

      const x_range = Range1d.create({start: -1, end: 3})
      const y_range = Range1d.create({start: -1, end: 3})

      const p = XYPlot.create({
        width: 200, height: 200,
        x_range, y_range,
        title: null, toolbar_location: null,
        renderers: [scatter_renderer, quad_renderer],
      })

      await display(p)
    })
  })

  describe("in issue #11149", () => {
    it("makes hatch patterns rotate with glyph's rotation", async () => {
      const p = fig([300, 300])

      const x = [0, 1, 2]
      const angle = [0.0, 0.3, 0.6]
      const common = {x, angle, hatch_pattern: "|", fill_color: "orange"}

      p.rect({y: 3, width: 0.7, height: 0.7, ...common})
      p.scatter({y: 2, size: 50, marker: "square", ...common})
      p.ellipse({y: 1, width: 0.8, height: 0.5, ...common})
      p.scatter({y: 0, size: 50, marker: "hex", ...common})

      await display(p)
    })
  })

  describe("in issue #11162", () => {
    it("makes axis allocate space for invisible tick labels", async () => {
      const p = fig([200, 200])
      p.line([0, 1], [0, 1])

      p.add_layout(LinearAxis.create({major_label_text_color: null}), "right")
      p.add_layout(LinearAxis.create({major_label_text_color: null}), "above")

      p.axes.major_tick_in = 10
      p.axes.major_tick_out = 0
      p.axes.minor_tick_in = 5
      p.axes.minor_tick_out = 0

      await display(p)
    })
  })

  describe("in issue #11231", () => {
    it("doesn't allow to reposition inner axes after layout", async () => {
      const random = new Random(1)
      const p = fig([200, 200])

      const color_mapper = LinearColorMapper.create({palette: turbo(50), low: 0, high: 1})
      const color_bar = ColorBar.create({color_mapper, label_standoff: 12})
      p.add_layout(color_bar, "right")

      const dw = 10
      const dh = 10
      const img = ndarray(random.floats(dw*dh), {dtype: "float64", shape: [dw, dw]})
      p.image({image: [img], x: 0, y: 0, dw, dh, color_mapper})

      const {view} = await display(p, [350, 350])

      p.width = 300
      p.height = 300

      await view.ready
    })
  })

  describe("in issue #11367", () => {
    it("doesn't allow to render legend for ellipse glyph", async () => {
      const p = fig([200, 100], {x_axis_type: null, y_axis_type: null})
      p.circle({x: [0, 1], y: [0, 1], radius: 0.1, legend_label: "circles"})
      p.ellipse({x: [0, 1], y: [1, 0], width: 0.2, height: 0.1, legend_label: "ellipses"})
      p.legend.location = "center"
      await display(p)
    })
  })

  describe("in issue #11378", () => {
    it("doesn't allow to correctly compute bounds when using MultiLine Glyph with a log axis", async () => {
      const xs = [[0, 1], [0, 1], [0, 1]]
      const ys = [[2, 1], [100, 200], [10, 20]]

      const p = fig([200, 200], {y_axis_type: "log"})
      p.multi_line({xs, ys})
      await display(p)
    })
  })

  describe("in issue #11110", () => {
    function plot(axis: "linear" | "log") {
      const x = [1, 2, 3, 4, 5]
      const y = [6e-2, 7e-4, 6e-6, 4e-8, 5e-10]

      const p = fig([200, 200], {y_axis_type: axis})
      p.yaxis.major_label_text_font_size = "1.5em"
      p.line({x, y})

      return p
    }

    it("doesn't correctly measure fonts if font size is provided in relative units", async () => {
      await display(row([plot("linear"), plot("log")]))
    })
  })

  describe("in issue #11479", () => {
    it("doesn't allow to render math text in multiple plots", async () => {
      const stub = sinon.stub(MathTextView.prototype, "provider")
      stub.value(new DelayedInternalProvider())
      try {
        const p0 = fig([200, 150], {
          x_axis_label: TeX.create({text: "\\theta\\cdot\\left(\\frac{\\sin(x) + 1}{\\Gamma}\\right)"}),
        })
        p0.scatter([1, 2, 3], [1, 2, 3])
        const p1 = fig([200, 150], {
          x_axis_label: TeX.create({text: "\\theta\\cdot\\left(\\frac{\\cos(x) + 1}{\\Omega}\\right)"}),
        })
        p1.scatter([1, 2, 3], [1, 2, 3])
        await display(row([p0, p1]))
      } finally {
        stub.restore()
      }
    })
  })

  describe("in issue #11508", () => {
    it("doesn't allow to correctly compute log bounds for data ranging", async () => {
      const y = [
        0.000000000000000000e+00,
        8.164452529434230836e+22,
        0.000000000000000000e+00,
        0.000000000000000000e+00,
        7.314143412752266717e+22,
        0.000000000000000000e+00,
        6.232344689415452361e+22,
        0.000000000000000000e+00,
        0.000000000000000000e+00,
        0.000000000000000000e+00,
        0.000000000000000000e+00,
        1.661581512390552584e+21,
        1.005171116507131360e+17,
        8.466177779596089600e+16,
        7.311184945273668800e+16,
        6.434035489362382400e+16,
        5.745531645071752000e+16,
        0.000000000000000000e+00,
        4.731234037419803200e+16,
      ]
      const x = range(y.length)

      const p = fig([200, 200], {y_axis_type: "log"})
      p.line(x, y, {line_width: 2})
      p.scatter(x, y, {size: 10, fill_alpha: 0.3})
      await display(p)
    })
  })

  describe("in issue #11446", () => {
    it("doesn't allow to correctly compute inspection indices in vline or hline mode", async () => {
      const p = fig([200, 200])
      const cr = p.scatter([1, 2, 3, 4], [1, 2, 3, 4], {
        size: 20, fill_color: "steelblue", hover_fill_color: "red", hover_alpha: 0.1,
      })
      p.add_tools(HoverTool.create({tooltips: null, renderers: [cr], mode: "vline"}))
      const {view: pv} = await display(p)

      await actions(pv).hover(xy(2, 1.5))
      await pv.ready
    })
  })

  describe("in issue #11437", () => {
    it("doesn't allow to use correct subset indices with image glyph during inspection", async () => {
      function plot(indices: number[]) {
        const p = fig([200, 200])
        const source = ColumnDataSource.create({
          data: {
            x: [0, 10],
            image: [
              ndarray([0, 0, 1, 1], {shape: [2, 2]}),
              ndarray([5, 5, 6, 6], {shape: [2, 2]}),
            ],
          },
        })
        const color_mapper = LinearColorMapper.create({low: 0, high: 6, palette: Spectral11})
        const indexed_subset = IndexedSubset.create({filter: IndexFilter.create({indices})})
        const ir = p.image({
          image: {field: "image"},
          x: {field: "x"},
          y: 0,
          dw: 10,
          dh: 20,
          color_mapper,
          source,
          view: indexed_subset,
        })
        p.add_tools(HoverTool.create({
          renderers: [ir],
          tooltips: [
            ["index", "$index"],
            ["value", "@image"],
          ],
        }))
        return p
      }

      const p0 = plot([0])
      const p1 = plot([1])
      const p2 = plot([0, 1])

      const {view} = await display(row([p0, p1, p2]))

      const pv0 = view.owner.get_one(p0)
      const pv1 = view.owner.get_one(p1)
      const pv2 = view.owner.get_one(p2)

      await actions(pv0).hover(xy(2, 5))
      await actions(pv1).hover(xy(12, 5))
      await actions(pv2).hover(xy(2, 5))

      await view.ready
    })
  })

  describe("in issue #11413", () => {
    it("doesn't allow to remove an annotation element associated with a tile renderer", async () => {
      const osm = TileRenderer.create({tile_source: osm_source.clone()})
      const esri = TileRenderer.create({tile_source: esri_source.clone()})

      const p0 = fig([300, 200], {
        x_range: [-2000000, 6000000],
        y_range: [-1000000, 7000000],
        x_axis_type: "mercator",
        y_axis_type: "mercator",
        renderers: [osm],
      })

      const p1 = fig([300, 200], {
        x_range: [-2000000, 6000000],
        y_range: [-1000000, 7000000],
        x_axis_type: "mercator",
        y_axis_type: "mercator",
        renderers: [esri],
      })

      await display(row([p0, p1]))

      p0.renderers = [esri]
      p1.renderers = [osm]
    })
  })

  describe("in issue #11548", () => {
    const global_alpha = [1.0, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3, 0.2]

    const x = [0, 11, 22, 0, 11, 22, 0, 11, 22]
    const y = [0, 0, 0, 11, 11, 11, 22, 22, 22]

    it("doesn't allow vectorized global alpha in Image glyph", async () => {
      function make_plot(output_backend: OutputBackend) {
        const color_mapper = LinearColorMapper.create({palette: Spectral11})

        const p = fig([200, 200], {output_backend, title: output_backend})
        p.image({image: {value: scalar_image()}, x, y, dw: 10, dh: 10, global_alpha, color_mapper})
        return p
      }

      const p0 = make_plot("canvas")
      const p1 = make_plot("svg")

      await display(row([p0, p1]))
    })

    it("doesn't allow vectorized global alpha in ImageRGBA glyph", async () => {
      function make_plot(output_backend: OutputBackend) {
        const p = fig([200, 200], {output_backend, title: output_backend})
        p.image_rgba({image: {value: rgba_image()}, x, y, dw: 10, dh: 10, global_alpha})
        return p
      }

      const p0 = make_plot("canvas")
      const p1 = make_plot("svg")

      await display(row([p0, p1]))
    })

    it("doesn't allow vectorized global alpha in ImageURL glyph", async () => {
      function make_plot(output_backend: OutputBackend) {
        const p = fig([200, 200], {output_backend, title: output_backend})
        p.image_url({url: {value: svg_image()}, x, y, w: 10, h: 10, global_alpha, anchor: "bottom_left"})
        return p
      }

      const p0 = make_plot("canvas")
      const p1 = make_plot("svg")

      await display(row([p0, p1]))
    })
  })

  describe("in issue #11551", () => {
    it("doesn't allow SVG backend to respect clip paths when painting images", async () => {
      const color_mapper = LinearColorMapper.create({palette: Spectral11})

      const x_range: [number, number] = [0, 10]
      const y_range: [number, number] = [0, 10]

      const p0 = fig([100, 100], {output_backend: "svg", x_range, y_range})
      p0.image({image: {value: scalar_image()}, x: -2, y: -2, dw: 10, dh: 10, color_mapper})
      const p1 = fig([100, 100], {output_backend: "svg", x_range, y_range})
      p1.image_rgba({image: {value: rgba_image()}, x: -2, y: -2, dw: 10, dh: 10})
      const p2 = fig([100, 100], {output_backend: "svg", x_range, y_range})
      p2.image_url({url: {value: svg_image()}, x: -2, y: -2, w: 10, h: 10, anchor: "bottom_left"})

      await display(row([p0, p1, p2]))
    })
  })

  describe("in issue #11587", () => {
    it("doesn't allow SVG backend to respect clip paths when painting text", async () => {
      function make_plot(output_backend: OutputBackend) {
        const p = fig([300, 200], {output_backend, title: output_backend, x_range: [0.5, 2.5], y_range: [0.5, 2.5]})
        p.text({x: [0, 1, 2], y: [0, 1, 2], text: ["Some 0", "Some 1", "Some 2"], text_font_size: "60px"})
        return p
      }

      const p0 = make_plot("canvas")
      const p1 = make_plot("svg")

      await display(row([p0, p1]))
    })
  })

  describe("in issue #11547", () => {
    it("doesn't render changes of graph layout provider", async () => {
      const p = fig([200, 200], {
        x_range: DataRange1d.create({range_padding: 0.2}),
        y_range: DataRange1d.create({range_padding: 0.2}),
      })

      const layout_provider = StaticLayoutProvider.create({
        graph_layout: new Map([
          [4, [2, 1]],
          [5, [2, 2]],
          [6, [3, 1]],
          [7, [3, 2]],
        ]),
      })

      const node_renderer = GlyphRenderer.create<GlyphRendererWithSource<Scatter, ColumnDataSource>>({
        glyph: Scatter.create({size: 10, fill_color: "red"}),
        data_source: ColumnDataSource.create({data: {index: [4, 5, 6, 7]}}),
      })
      const edge_renderer = GlyphRenderer.create<GlyphRendererWithSource<MultiLine, ColumnDataSource>>({
        glyph: MultiLine.create({line_width: 2, line_color: "gray"}),
        data_source: ColumnDataSource.create({data: {start: [4, 4, 5, 6], end: [5, 6, 6, 7]}}),
      })

      const graph = GraphRenderer.create({layout_provider, node_renderer, edge_renderer})
      p.add_renderers(graph)
      const {view} = await display(p)

      graph.layout_provider = StaticLayoutProvider.create({
        graph_layout: new Map([
          [4, [1, 1]],
          [5, [1, 2]],
          [6, [2, 2]],
          [7, [2, 1]],
        ]),
      })
      await view.ready
    })
  })

  describe("in issue #11646", () => {
    const url = "/assets/images/pattern.png"

    it("disallows using image texture as grid line's band fill", async () => {
      const p = fig([400, 200])

      p.vbar({x: [0], top: [1], alpha: 0.2, hatch_pattern: "."})

      p.xgrid.band_hatch_extra = {mycustom: ImageURLTexture.create({url})}
      p.xgrid.band_hatch_pattern = "mycustom"

      await display(p)
    })
  })

  describe("in issue #11661", () => {
    it("makes line render incorrectly when painting with a subset of indices", async () => {
      const random = new Random(1)

      const x = range(0, 10)
      const y = random.floats(x.length)

      function plot(indices: number[]) {
        const p = fig([300, 100], {
          title: `Selected: ${indices.length == 0 ? "\u2205" : indices.join(", ")}`,
          x_axis_type: null, y_axis_type: null,
        })

        const selected = Selection.create({indices})
        const source = ColumnDataSource.create({data: {x, y}, selected})

        p.line({x: {field: "x"}, y: {field: "y"}, source, line_width: 3, line_color: "#addd8e"})
        p.scatter({x: {field: "x"}, y: {field: "y"}, source, size: 3, color: "#31a354"})

        return p
      }

      const plots = [
        plot([]),
        plot([3]),
        plot([3, 4]),
        plot([3, 5]),
        plot([3, 6]),
        plot([0, 3, 4, 9]),
      ]

      await display(column(plots))
    })
  })

  describe("in issue #5046", () => {
    it("prevents webgl rendering of streaming markers", async () => {
      const radius = 0.8
      const angles = np.linspace(0, 2*np.pi, 13)
      const x = f`${radius}*np.cos(${angles})`
      const y = f`${radius}*np.sin(${angles})`
      const source = ColumnDataSource.create({data: {x: x.slice(0, 6), y: y.slice(0, 6)}})

      function plot(output_backend: OutputBackend) {
        const p = fig([200, 200], {
          output_backend, title: output_backend,
          x_range: [-1, 1], y_range: [-1, 1],
        })
        p.scatter({x: {field: "x"}, y: {field: "y"}, size: 20, source})
        return p
      }

      const p0 = plot("canvas")
      const p1 = plot("svg")
      const p2 = plot("webgl")

      const {view} = await display(row([p0, p1, p2]))

      source.stream({x: x.slice(6), y: y.slice(6)}, 8)
      await view.ready
    })
  })

  describe("in issue #11462", () => {
    it("doesn't update ColorBar after mapper/axis/title property updates", async () => {
      const random = new Random(1)
      const p = fig([200, 200])

      const color_mapper = LinearColorMapper.create({palette: turbo(50), low: 0, high: 1})
      const color_bar = ColorBar.create({color_mapper, title: "original title", label_standoff: 12})
      p.add_layout(color_bar, "right")

      const dw = 10
      const dh = 10
      const img = ndarray(random.floats(dw*dh), {dtype: "float64", shape: [dw, dw]})
      p.image({image: [img], x: 0, y: 0, dw, dh, color_mapper})

      const {view} = await display(p, [350, 350])

      color_mapper.palette = plasma(50)
      color_bar.major_label_text_font_style = "bold italic"
      color_bar.title = "new title"

      await view.ready
    })
  })

  describe("in issue #11770", () => {
    it("prevents correct computation of linked data ranges and a subset of plots not visible", async () => {
      function vis(visible: boolean) {
        const source = ColumnDataSource.create({data: {x: [0.1], y: [0.1]}})

        const fig0 = fig([200, 200], {visible})
        const fig1 = fig([200, 200], {x_axis_type: "log", y_axis_type: "log"})
        const fig2 = fig([200, 200], {x_axis_type: "log", x_range: fig1.x_range, y_range: fig1.y_range, visible})
        fig0.line({x: {field: "x"}, y: {field: "y"}, source})
        fig1.line({x: {field: "x"}, y: {field: "y"}, source})
        fig2.line({x: {field: "x"}, y: {field: "y"}, source})

        const layout = column([fig0, fig1, fig2])
        return {source, layout}
      }

      const vis0 = vis(true)
      const vis1 = vis(false)

      const {view} = await display(row([vis0.layout, vis1.layout]))

      vis0.source.data = {x: [10, 11], y: [10, 11]}
      vis1.source.data = {x: [10, 11], y: [10, 11]}

      await view.ready
    })
  })

  describe("in issue #11801", () => {
    it("prevents computation of data ranges if a plot was initially not visible", async () => {
      const p = fig([200, 200], {visible: false})
      p.line([1, 2, 3], [1, 2, 3])

      const {view} = await display(p)

      p.visible = true
      await view.ready
    })
  })

  describe("in issue #11832", () => {
    it("should x-zoom the x-axis when the y-axis is bounded", async () => {
      const zoom_in_tool = ZoomInTool.create({dimensions: "width"})

      const p = fig([200, 200], {x_range: [-1, 1], y_range: [-1, 1]})
      p.y_range.bounds = [-1, 1]

      p.add_tools(zoom_in_tool)
      p.line([-1, 0, 1], [-1, 1, 0])

      const {view} = await display(p)

      const zoom_in_tool_view = view.owner.get_one(zoom_in_tool)
      zoom_in_tool_view.doit()

      await view.ready
    })
  })

  describe("in issue #8346", () => {
    it("should support updating line", async () => {
      const p0 = fig([200, 200], {output_backend: "webgl"})
      const p1 = fig([200, 200], {output_backend: "webgl"})

      const source = ColumnDataSource.create({data: {x0: [0, 1], y0: [0, 1], x1: [5, 6], y1: [5, 6]}})
      p0.line({x: {field: "x0"}, y: {field: "y0"}, source})
      p1.line({x: {field: "x1"}, y: {field: "y1"}, source})
      const {view} = await display(row([p0, p1]))

      source.data = {x0: [0, 1], y0: [1, 0], x1: [5, 6], y1: [6, 5]}
      await view.ready
    })
  })

  describe("in issue #9448", () => {
    const url = "/assets/fonts/vujahday/VujahdayScript-Regular.ttf"
    const font = new FontFace("VujahdayScript", `url(${url})`)

    before_each(() => {
      document.fonts.add(font)
    })

    function expect_fonts(status: boolean) {
      expect(document.fonts.check("normal 12px VujahdayScript")).to.be.equal(status)
      expect(document.fonts.check("normal 22px VujahdayScript")).to.be.equal(status)
      expect(document.fonts.check("normal 26px VujahdayScript")).to.be.equal(status)
      expect(document.fonts.check("normal 30px VujahdayScript")).to.be.equal(status)
    }

    it("prevents correct text rendering with lazily loaded fonts", async () => {
      expect_fonts(false)

      const p = fig([200, 200], {x_range: [0, 10], y_range: [0, 3]})

      p.xaxis.axis_label = "X-Axis"
      p.xaxis.axis_label_text_font = "VujahdayScript"
      p.xaxis.axis_label_text_font_size = "22px"
      p.xaxis.major_label_text_font = "VujahdayScript"
      p.xaxis.major_label_text_font_size = "12px"

      p.yaxis.axis_label = "Y-Axis"
      p.yaxis.axis_label_text_font = "VujahdayScript"
      p.yaxis.axis_label_text_font_size = "26px"
      p.yaxis.major_label_text_font = "VujahdayScript"
      p.yaxis.major_label_text_font_size = "12px"

      p.text({
        x: [0, 1, 2], y: [0, 1, 2],
        text: ["Śome 0", "Sómę 1", "Šome 2"],
        text_font: "VujahdayScript", text_font_size: "30px",
      })

      const {view} = await display(p)

      await document.fonts.ready
      expect_fonts(true)

      await view.ready
    })

    after_each(() => {
      const deleted = document.fonts.delete(font)
      expect_condition(deleted, "font cleanup failed")
    })
  })

  describe("in issue #11035", () => {
    it("doesn't allow to use non-Plot models in gridplot()", async () => {
      const plot = fig([200, 200])
      plot.scatter([1, 2, 3], [1, 2, 3])

      const div = Div.create({text: "some text"})
      const button = Button.create({label: "Click!"})

      const gp = gridplot([[plot, div], [null, button]], {merge_tools: true, toolbar_location: "above"})

      gp.rows = "max-content"
      gp.cols = "max-content"

      await display(gp)
    })
  })

  describe("in issue #11623", () => {
    function make_plot(toolbar_location: Location | null) {
      const p = fig([200, 200], {toolbar_location})
      p.scatter([1, 2, 3], [1, 2, 3], {color: "red"})
      return p
    }

    it("doesn't allow changing location of a Plot toolbar from null to 'above'", async () => {
      const p = make_plot(null)
      const {view} = await display(p)

      p.toolbar_location = "above"
      await view.ready
    })

    it("doesn't allow changing location of a Plot toolbar from 'above' to null", async () => {
      const p = make_plot("above")
      const {view} = await display(p)

      p.toolbar_location = null
      await view.ready
    })

    it("doesn't allow changing location of a Plot toolbar from 'above' to 'left'", async () => {
      const p = make_plot("above")
      const {view} = await display(p)

      p.toolbar_location = "left"
      await view.ready
    })

    it("doesn't allow changing location of a Plot toolbar from 'above' to 'right'", async () => {
      const p = make_plot("above")
      const {view} = await display(p)

      p.toolbar_location = "right"
      await view.ready
    })

    it("doesn't allow changing location of a Plot toolbar from 'above' to 'below'", async () => {
      const p = make_plot("above")
      const {view} = await display(p)

      p.toolbar_location = "below"
      await view.ready
    })

    function make_gridplot(toolbar_location: Location | null) {
      const p0 = fig([100, 100])
      p0.scatter([1, 2, 3], [1, 2, 3], {color: "red"})
      const p1 = fig([100, 100])
      p1.scatter([1, 2, 3], [1, 2, 3], {color: "blue"})
      const p2 = fig([100, 100])
      p2.scatter([1, 2, 3], [1, 2, 3], {color: "green"})
      const p3 = fig([100, 100])
      p3.scatter([1, 2, 3], [1, 2, 3], {color: "yellow"})

      return gridplot([[p0, p1], [p2, p3]], {toolbar_location})
    }

    it("doesn't allow changing location of a GridPlot toolbar from null to 'above'", async () => {
      const gp = make_gridplot(null)
      const {view} = await display(gp)

      gp.toolbar_location = "above"
      await view.ready
    })

    it("doesn't allow changing location of a GridPlot toolbar from 'above' to null", async () => {
      const gp = make_gridplot("above")
      const {view} = await display(gp)

      gp.toolbar_location = null
      await view.ready
    })

    it("doesn't allow changing location of a GridPlot toolbar from 'above' to 'left'", async () => {
      const gp = make_gridplot("above")
      const {view} = await display(gp)

      gp.toolbar_location = "left"
      await view.ready
    })

    it("doesn't allow changing location of a GridPlot toolbar from 'above' to 'right'", async () => {
      const gp = make_gridplot("above")
      const {view} = await display(gp)

      gp.toolbar_location = "right"
      await view.ready
    })

    it("doesn't allow changing location of a GridPlot toolbar from 'above' to 'below'", async () => {
      const gp = make_gridplot("above")
      const {view} = await display(gp)

      gp.toolbar_location = "below"
      await view.ready
    })
  })

  describe("in issue #12001", () => {
    async function plot(fn: (color_bar: ColorBar) => void) {
      const random = new Random(1)
      const p = fig([200, 200])

      const color_mapper = LinearColorMapper.create({palette: turbo(50), low: 0, high: 1})
      const color_bar = ColorBar.create({color_mapper, label_standoff: 12})
      p.add_layout(color_bar, "right")

      const dw = 10
      const dh = 10
      const img = ndarray(random.floats(dw*dh), {dtype: "float64", shape: [dw, dw]})
      p.image({image: [img], x: 0, y: 0, dw, dh, color_mapper})

      const {view} = await display(p, [250, 250])

      fn(color_bar)
      await view.ready
    }

    it("doesn't allow updating palette of a color mapper of a color bar", async () => {
      await plot((color_bar) => {
        color_bar.color_mapper.display_mapper.palette = plasma(50)
      })
    })

    it("doesn't allow updating color mapper of a color bar", async () => {
      await plot((color_bar) => {
        color_bar.color_mapper = LinearColorMapper.create({palette: plasma(50), low: 0, high: 1})
      })
    })
  })

  describe("in issue #9763", () => {
    it("incorrectly merges dissimilar tools of the same type", async () => {
      const tools = "xpan,ypan,xwheel_zoom,ywheel_zoom"

      const f0 = fig([100, 100], {tools})
      f0.scatter([0, 1, 2], [0, 1, 2])
      const f1 = fig([100, 100], {tools})
      f1.scatter([3, 4, 5], [3, 4, 5])
      const f2 = fig([100, 100], {tools})
      f2.scatter([6, 7, 8], [6, 7, 8])
      const f3 = fig([100, 100], {tools})
      f3.scatter([9, 10, 11], [9, 10, 11])

      const gp = gridplot([[f0, f1], [f2, f3]], {toolbar_location: "right", merge_tools: true})
      await display(gp)
    })
  })

  describe("in issue #11839", () => {
    it("doesn't allow to use active_ properties with tool proxies", async () => {
      const tools = "xpan,ypan,xwheel_zoom,ywheel_zoom"

      const f0 = fig([100, 100], {tools})
      f0.scatter([0, 1, 2], [0, 1, 2])
      const f1 = fig([100, 100], {tools})
      f1.scatter([3, 4, 5], [3, 4, 5])
      const f2 = fig([100, 100], {tools})
      f2.scatter([6, 7, 8], [6, 7, 8])
      const f3 = fig([100, 100], {tools})
      f3.scatter([9, 10, 11], [9, 10, 11])

      const gp = gridplot([[f0, f1], [f2, f3]], {toolbar_location: "right", merge_tools: true})
      gp.toolbar.active_drag = null

      await display(gp)
    })
  })

  describe("in issue #12058", () => {
    it("renders gaps in straight bevel-joined webgl lines", async () => {
      const p = fig([150, 150], {output_backend: "webgl", x_range: [0, 2.4], y_range: [0, 2.4]})
      p.grids.visible = false
      p.line([0, 1, 2, 2, 2], [2, 2, 2, 1, 0], {line_width: 30, line_join: "bevel"})
      await display(p)
    })
  })

  describe("in issue #11946", () => {
    it("doesn't allow to persist menus after a re-render", async () => {
      const pan = PanTool.create()
      const pan_button = pan.tool_button()
      const toolbar = Toolbar.create({buttons: [pan_button], tools: [pan]})

      const p = fig([200, 100], {toolbar_location: "right", toolbar})
      p.scatter([1, 2, 3], [1, 2, 3])

      const {view} = await display(p)
      view.invalidate_render()

      const pan_button_view = view.owner.get_one(pan_button)
      await press(pan_button_view.el)
    })
  })

  describe("in issue #11704", () => {
    it("doesn't allow inclusion of circle radius in bounds computations", async () => {
      const x = [0.4595279480396895, -0.6065711356206639, -0.0687886392916304, -0.07637863162673651, -0.5244521855365748, 0.46832138015416175]
      const y = [0.604836077992458, 0.5442297884573969, -0.6203208740702811, 0.624789852804971, -0.08487633209696635, -0.08487633209696635]
      const r = [0.16571899322942416, 0.16571899322942416, 0.23436204776786676, 0.37055893402381984, 0.4687240955357335, 0.5240494701550029]

      const p = fig([300, 300], {match_aspect: true})
      p.circle({x, y, radius: r, line_color: "black", fill_alpha: 0.7})
      p.scatter({x, y, size: 4, color: "black"})

      await display(p)
    })

    it("doesn't allow computation of tight bounds for circles", async () => {
      const x = [-5, 0, 10, 15]
      const y = [15, 0, 0, 15]
      const r = [1, 8, 1, 2]

      const p = fig([300, 300], {match_aspect: true})
      p.circle({x, y, radius: r, line_color: "black", fill_alpha: 0.7})
      p.scatter({x, y, size: 4, color: "black"})

      await display(p)
    })
  })

  describe("in issue #11033", () => {
    it("prevents an update of plot layout after adding an axis", async () => {
      const p = fig([350, 200])
      p.scatter({x: [1, 2, 3], y: [1, 2, 3], size: 20})
      const {view} = await display(p)

      for (const i of [1, 2, 3, 4, 5, 6]) {
        const name = `y${i}`
        p.extra_y_ranges = {...p.extra_y_ranges, [name]: Range1d.create({start: 0, end: 10*i})}
        p.add_layout(LinearAxis.create({y_range_name: name}), "right")
        await view.ready
      }
    })
  })

  describe("in issue #12127", () => {
    it("prevents displaying non-text labels in LabelSet", async () => {
      const p = fig([200, 200], {
        x_range: Range1d.create({start: -1, end: 2}),
        y_range: Range1d.create({start: -1, end: 2}),
      })

      const source = ColumnDataSource.create({data: {
        a: [0, 0, 1, 1],
        b: [0, 1, 0, 1],
        c: [6, 7, 8, 9],
      }})

      const labels = LabelSet.create({
        x: {field: "a"},
        y: {field: "b"},
        text: {field: "c"},
        source,
      })

      p.add_layout(labels)

      await display(p)
    })
  })

  describe("in issue #12357", () => {
    it("should not render size 0 webgl markers", async () => {
      const x = [0, 1, 2, 3]
      const size = [5, 0, 0, 5]
      const fill_color = "orange"
      const line_color = "black"

      function make_plot(output_backend: OutputBackend) {
        const p = fig([150, 150], {output_backend, title: output_backend})
        p.xgrid.visible = false
        p.ygrid.visible = false
        p.scatter(x, 0, {marker: "circle", size, fill_color, line_color})
        p.scatter(x, 1, {marker: "circle", size, fill_color, line_color})
        p.scatter(x, 2, {marker: "square", size, fill_color, line_color})
        return p
      }

      const p0 = make_plot("canvas")
      const p1 = make_plot("webgl")

      await display(row([p0, p1]))
    })

    it("and #12429 prevents selection of line segments using indices", async () => {
      const angles = np.linspace(0, 2*np.pi, 13)
      const x = np.cos(angles)
      const y = np.sin(angles)
      y[10] = NaN
      const selected = Selection.create({indices: [0, 1, 2, 4, 6, 7, 9, 10]})
      const source = ColumnDataSource.create({data: {x, y}, selected})

      function make_plot(output_backend: OutputBackend) {
        const p = fig([150, 150], {output_backend, title: output_backend})
        p.line({x: {field: "x"}, y: {field: "y"}, source, line_width: 4})
        p.scatter({x: {field: "x"}, y: {field: "y"}, source, fill_color: "red", size: 8})
        return p
      }

      const p0 = make_plot("canvas")
      const p1 = make_plot("webgl")

      await display(row([p0, p1]))
    })
  })

  describe("in issue #12361", () => {
    it("prevents correct rendering with vectorized line_width == 0", async () => {
      function plot(output_backend: OutputBackend) {
        const p = fig([150, 200], {title: output_backend, output_backend})
        p.scatter({x: 0, y: [0, 1, 2, 3], fill_color: "orange", size: 12, line_width: [0, 5, 0, 5]})
        return p
      }

      const p0 = plot("canvas")
      const p1 = plot("svg")
      const p2 = plot("webgl")

      await display(row([p0, p1, p2]))
    })
  })

  describe("in issue #12155", () => {
    it("prevents computing correct layout for inline radio group", async () => {
      const radio_group = RadioGroup.create({
        labels: ["Option 1", "Option 2", "Option 3", "Option 4", "Option 5"],
        inline: true,
        active: 0,
        styles: {
          "--background-color": "red",
        },
      })
      await display(radio_group, [400, 50])
    })
  })

  describe("in issue #12205", () => {
    it("prevents expansion of Div when using sizing_mode='stretch_width'", async () => {
      const div = Div.create({
        text: "Some text",
        sizing_mode: "stretch_width",
        styles: {border: "1px solid red"},
      })

      const plot = fig([300, 300], {sizing_mode: "stretch_width"})
      plot.scatter([1, 2, 3, 4, 5], [6, 7, 2, 4, 5])

      const col = Column.create({children: [div, plot], sizing_mode: "stretch_width"})
      await display(col, [300, 350])
    })
  })

  describe("in issue #9113", () => {
    it("prevents layout update when adding new toggle group buttons", async () => {
      const group = RadioButtonGroup.create({labels: []})
      const {view} = await display(group, [300, 100])
      let previous_width = bounding_box(view.el).width

      for (const i of [0, 1, 2]) {
        group.labels = [...group.labels, `Button ${i}`]
        await view.ready

        const buttons = view.shadow_el.querySelectorAll("button")
        expect(buttons.length).to.be.equal(i + 1)
        const bounds = bounding_box(view.el)
        expect(bounds.width).to.be.above(previous_width)
        for (const button of buttons) {
          const bbox = bounding_box(button)
          expect(bbox.width).to.be.above(0)
          expect(bbox.height).to.be.above(0)
          expect(bbox.left).to.be.within(bounds.left, bounds.right)
          expect(bbox.right).to.be.within(bounds.left, bounds.right)
          expect(bbox.top).to.be.within(bounds.top, bounds.bottom)
          expect(bbox.bottom).to.be.within(bounds.top, bounds.bottom)
        }
        previous_width = bounds.width
      }
    })
  })

  describe("in issue #9208", () => {
    it("makes a 'stretch_width' and large height child overflow x when y scrollbar is present", async () => {
      const plot = fig([200, 600], {
        width_policy: "max",
        height_policy: "fixed",
        toolbar_location: "right",
      })
      plot.scatter([1, 2, 3], [1, 2, 3], {size: 10})

      const pane = Pane.create({
        styles: {width: "300px", height: "300px", overflow_y: "scroll"},
        elements: [plot],
      })

      await display(pane, [350, 350])
    })
  })

  describe("in issue #11339", () => {
    it("collapses layout after toggling visibility", async () => {
      const toggle = Toggle.create({label: "Click", active: true})
      const select1 = Select.create({title: "Select 1:", options: ["1", "2"], value: "1"})
      const select2 = Select.create({title: "Select 2:", options: ["1", "2"], value: "1"})
      const div = Div.create({text: "Some text"})

      const selects = Column.create({children: [select1, select2]})
      const layout = Column.create({children: [Column.create({children: [toggle, selects]}), div]})

      const {view} = await display(layout, [100, 200])

      // We aren't clicking on the button, because it doesn't affect the outcome.
      selects.visible = false
      await view.ready

      selects.visible = true
      await view.ready
    })
  })

  describe("in issue #4817", () => {
    it("doesn't correctly align widgets after adding text to a widget", async () => {
      const button = Button.create({label: "Say"})
      const input = TextInput.create({value: "Bokeh"})
      const output = Div.create()

      button.on_click(() => {
        output.text = `Hello, ${input.value}!`
      })

      const layout = Column.create({
        children: [
          Row.create({children: [button, input]}),
          output,
        ],
      })

      const {view} = await display(layout, [300, 100])
      const button_view = view.owner.get_one(button)

      await mouse_click(button_view.button_el)
      await view.ready
    })
  })

  describe("in issue #4403", () => {
    it("doesn't allow layout resize when parent element's size changed", async () => {
      const plot = figure({sizing_mode: "stretch_both"})
      plot.scatter([1, 2, 3, 4, 5], [6, 7, 2, 4, 5], {size: 20, color: "navy", alpha: 0.5})

      const pane = Pane.create({styles: {width: "200px", height: "200px"}, elements: [plot]})
      const {view} = await display(pane, [350, 350])

      pane.styles = {width: "300px", height: "300px"}
      await view.ready
    })
  })

  describe("in issue #8469", () => {
    it("makes child layout update invalidate and re-render entire layout", async () => {
      const p0 = figure({width: 300, height: 300})
      p0.scatter([1, 2, 3, 4, 5], [6, 7, 2, 4, 5], {size: 20, color: "navy", alpha: 0.5})
      const button = Button.create({label: "click"})
      const column = Column.create({children: [Column.create({children: [button, p0]})]})
      const tab0 = TabPanel.create({child: column, title: "circle"})

      const p1 = figure({width: 300, height: 300})
      p1.line([1, 2, 3, 4, 5], [6, 7, 2, 4, 5], {line_width: 3, color: "navy", alpha: 0.5})
      const tab1 = TabPanel.create({child: p1, title: "line"})

      const tabs = Tabs.create({tabs: [tab0, tab1]})
      button.on_click(() => {
        column.children = [...column.children, Button.create({label: "new button"})]
      })

      const {view} = await display(tabs, [350, 650])
      const button_view = view.owner.get_one(button)

      for (const _ of range(0, 5)) {
        await mouse_click(button_view.button_el)
        await view.ready
      }
    })
  })

  describe("in issue #9133", () => {
    it("doesn't allow to set fixed size of Tabs layout", async () => {
      const p1 = figure({width: 300, height: 300})
      p1.scatter([1, 2, 3, 4, 5], [6, 7, 2, 4, 5], {size: 20, color: "navy", alpha: 0.5})

      const p2 = figure({width: 300, height: 300})
      p2.line([1, 2, 3, 4, 5], [6, 7, 2, 4, 5], {line_width: 3, color: "navy", alpha: 0.5})

      const tab1 = TabPanel.create({child: p1, title: "circle"})
      const tab2 = TabPanel.create({child: p2, title: "line"})
      const tabs = Tabs.create({tabs: [tab1, tab2], width: 500})

      await display(tabs, [550, 350])
    })
  })

  describe("in issue #9992", () => {
    it("doesn't correctly display layout when visibility changes", async () => {
      function create_figure(x: Arrayable<number>, y: Arrayable<number>, log_scale: boolean = false) {
        const plot = figure({width: 300, height: 300, y_axis_type: log_scale ? "log" : "linear"})
        plot.line(x, y, {line_width: 3, line_alpha: 0.6})
        return plot
      }

      function create_tabs(plot0: Plot, plot1: Plot, name: string) {
        const tab0 = TabPanel.create({child: plot0, title: "Linear"})
        const tab1 = TabPanel.create({child: plot1, title: "Logarithmic"})
        return Tabs.create({tabs: [tab0, tab1], name})
      }

      function create_selector(figs: Tabs[]) {
        const names = figs.map((fig) => fig.name) as string[]
        const selector = Select.create({title: "Select Curve", value: names[0], options: names, width: 200})

        for (const fig of tail(figs)) {
          fig.visible = false
        }

        selector.on_change(selector.properties.value, () => {
          const selected = selector.value
          for (const fig of figs) {
            fig.visible = fig.name == selected
          }
        })

        return selector
      }

      const x = np.linspace(0, 10)

      const fig_lin_lin = create_figure(x, x)
      const fig_lin_log = create_figure(x, x, true)
      const fig_lin = create_tabs(fig_lin_lin, fig_lin_log, "Linear")

      const fig_quad_lin = create_figure(x, np.pow(x, 2))
      const fig_quad_log = create_figure(x, np.pow(x, 2), true)
      const fig_quad = create_tabs(fig_quad_lin, fig_quad_log, "Quadratic")

      const fig_exp_lin = create_figure(x, np.exp(x))
      const fig_exp_log = create_figure(x, np.exp(x), true)
      const fig_exp = create_tabs(fig_exp_lin, fig_exp_log, "Exponential")

      const figs = [fig_lin, fig_quad, fig_exp]

      const selector = create_selector(figs)
      const layout = column([selector, ...figs])

      const {view} = await display(layout, [450, 450])

      selector.value = "Exponential"
      await view.ready

      fig_exp.active = 1
      await view.ready
    })
  })

  describe("in issue #10125", () => {
    function make() {
      const button = Button.create({label: "Click me!"})

      const radios = RadioGroup.create({
        labels: ["hello", "there"],
        active: 0,
        inline: true,
      })

      const text_input1 = TextInput.create({value: "0.0", title: "text-input1"})
      const text_input2 = TextInput.create({value: "1.0", title: "text-input2"})
      const text_input3 = TextInput.create({value: "2.0", title: "text-input3"})

      const plot = figure({width: 300, height: 300, title: "test plot"})
      plot.line({x: [1, 2, 3], y: [2, 4, 6]})

      const hidden_widgets = Row.create({
        children: [
          Column.create({children: [radios, text_input1, text_input2, text_input3]}),
          plot,
        ],
        visible: false,
      })
      button.on_click(() => hidden_widgets.visible = true)

      const layout = Column.create({children: [button, hidden_widgets]})
      return {layout, button}
    }

    it("doesn't allow signal idle with invisible UI components", async () => {
      const {layout} = make()
      await display(layout, [100, 50])
    })

    it("doesn't correctly display layout when visibility changes", async () => {
      const {layout, button} = make()

      const {view} = await display(layout, [550, 350])
      const button_view = view.owner.get_one(button)

      await mouse_click(button_view.button_el)
      await view.ready
    })
  })

  describe("in issue #12412", () => {
    it("displays canvas step glyph with incorrect alpha", async () => {
      function make_plot(output_backend: OutputBackend) {
        const p = fig([200, 200], {output_backend, title: output_backend})
        p.step({mode: "before", x: [0, 1], y: [0.1, 1.1], line_width: 10, alpha: 0.5})
        p.step({mode: "center", x: [0.1, 1.1], y: [0, 1], line_width: 10, alpha: 0.5})
        p.step({mode: "after", x: [0.2, 1.2], y: [-0.1, 0.9], line_width: 10, alpha: 0.5})
        return p
      }

      const p0 = make_plot("canvas")
      const p1 = make_plot("webgl")

      await display(row([p0, p1]))
    })
  })

  describe("in issue #12418", () => {
    function plot(color: Color) {
      const lasso = LassoSelectTool.create({persistent: true})
      lasso.overlay.line_dash = "solid"
      const p = fig([200, 200], {tools: [lasso]})
      p.scatter([-2, -1, 0, 1, 2], [-2, -1, 0, 1, 2], {size: 10, color})
      return p
    }

    const path = {
      type: "poly" as const,
      xys: [xy(0, -1), xy(2, -1), xy(2, 1), xy(1, 2), xy(-1, 0), xy(0, -1)],
    }

    it("doesn't allow to correctly display lasso select overlay in single plots", async () => {
      const p = plot("red")
      const {view: pv} = await display(p)
      await actions(pv).pan_along(path)
    })

    it("doesn't allow to correctly display lasso select overlay in layouts", async () => {
      const p0 = plot("red")
      const p1 = plot("green")
      const {view} = await display(Row.create({children: [p0, p1]}))

      const pv0 = view.owner.get_one(p0)
      const pv1 = view.owner.get_one(p1)

      await actions(pv0).pan_along(path)
      await actions(pv1).pan_along(path)
    })
  })

  describe("in issue #12404", () => {
    it("doesn't allow to correctly apply jitter transform with Int32Array inputs", async () => {
      const mpg81 = [27, 26, 25, 23, 30, 39, 39, 35, 32, 37, 37, 34, 34, 34, 29, 33, 33, 32, 32, 31, 28, 30, 25, 24, 22, 26, 20, 17]
      const mpg82 = [28, 27, 34, 31, 29, 27, 24, 36, 37, 31, 38, 36, 36, 36, 34, 38, 32, 38, 25, 38, 26, 22, 32, 36, 27, 27, 44, 32]

      const yr81 = Int32Array.from({length: mpg81.length}, () => 81)
      const yr82 = Int32Array.from({length: mpg82.length}, () => 82)

      const source = ColumnDataSource.create({
        data: {
          yr: new Int32Array([...yr81, ...yr82]),
          mpg: new Float64Array([...mpg81, ...mpg82]),
        },
      })

      function plot(title: string, transform?: Jitter) {
        const p = fig([200, 300], {title})
        p.xgrid.grid_line_color = null
        p.xaxis.ticker = FixedTicker.create({ticks: [81, 82]})
        p.scatter({x: {field: "yr", transform}, y: {field: "mpg"}, size: 9, alpha: 0.4, source})
        return p
      }

      const p0 = plot("no jitter")
      const p1 = plot("jitter", Jitter.create({width: 0.4, random_generator: ParkMillerLCG.create({seed: 54235})}))

      await display(Row.create({children: [p0, p1]}))
    })
  })

  describe("in issue #12405", () => {
    it("doesn't allow to propagate computed layouts in nested CSS layouts", async () => {
      const p0 = fig([200, 200])
      p0.scatter([1, 2, 3], [1, 2, 3], {color: "red"})
      const p1 = fig([200, 200])
      p1.scatter([1, 2, 3], [1, 2, 3], {color: "green"})

      const g = GridPlot.create({children: [[p0, 0, 0], [p1, 0, 1]]})
      const r = Row.create({children: [g]})
      const c = Column.create({children: [r]})

      await display(c)
    })
  })

  describe("in issue #12447", () => {
    it("make tooltips interfere with toolbars", async () => {
      const p = fig([200, 200], {toolbar_location: "above"})
      p.add_tools(HoverTool.create())
      p.scatter([1, 2, 3], [1, 2, 3], {size: 20})

      const {view: pv} = await display(p)
      await actions(pv).hover(xy(3, 3))
    })
  })

  describe("in issue #12448", () => {
    it("doesn't allow for good rows and cols sizing defaults in GridPlot", async () => {
      function p(x: boolean, y: boolean) {
        const p = fig([200 + (x ? 20 : 0), 200 + (y ? 20 : 0)], {
          x_axis_location: x ? "left" : null,
          y_axis_location: y ? "below" : null,
        })

        p.scatter([1, 2, 3], [1, 2, 3], {size: 10})
        return p
      }

      const g = GridPlot.create({
        children: [
          [p(true, false), 0, 0], [p(false, false), 0, 1], [p(false, false), 0, 2],
          [p(true, false), 1, 0], [p(false, false), 1, 1], [p(false, false), 1, 2],
          [p(true, true),  2, 0], [p(false, true),  2, 1], [p(false, true),  2, 2],
        ],
      })

      await display(g)
    })
  })

  describe("in issue #12479", () => {
    function plot(a: number, b: number, color: Color, plot_args?: Partial<XYPlot.Attrs>) {
      const p = fig([200, 200], plot_args)
      p.add_layout(LinearAxis.create(), "above")
      p.add_layout(LinearAxis.create(), "right")
      p.xaxes.forEach((axis) => (axis.formatter as BasicTickFormatter).use_scientific = false)
      p.yaxes.forEach((axis) => (axis.formatter as BasicTickFormatter).use_scientific = false)
      p.xaxes.major_label_orientation = "vertical"
      p.yaxes.major_label_orientation = "horizontal"
      const xs = [1, 2, 3].map((c) => c*a)
      const ys = [1, 2, 3].map((c) => c*b)
      p.scatter(xs, ys, {size: 10, color})
      return p
    }

    it("doesn't allow computing grid plot layout in nested layouts", async () => {
      const row = Row.create({
        children: [
          plot(10**1, 10**1, "red"),
          plot(10**2, 10**2, "green"),
          plot(10**3, 10**3, "blue"),
        ],
      })

      const grid = GridPlot.create({
        children: [
          [plot(10**1, 10**1, "red"), 0, 0],
          [plot(10**2, 10**2, "green"), 0, 1],
          [plot(10**3, 10**3, "blue"), 1, 0],
          [plot(10**4, 10**4, "yellow"), 1, 1],
        ],
      })

      const col = Column.create({
        children: [row, grid],
      })

      await display(col)
    })
  })

  describe("in issue #12465", () => {
    it("doesn't allow to correctly display DataTable in Tabs", async () => {
      function table(n: number) {
        const source = ColumnDataSource.create({
          data: {
            col1: [1*n, 2*n, 3*n],
            col2: [55*n, 66*n, 77*n],
          },
        })
        const columns = [
          TableColumn.create({field: "col1", title: "Column 1"}),
          TableColumn.create({field: "col2", title: "Column 2"}),
        ]
        const table = DataTable.create({
          width: 300,
          height: 150,
          source,
          columns,
        })
        return table
      }

      const tabs = Tabs.create({
        tabs: [
          TabPanel.create({title: "Table 0", closable: true, child: table(1)}),
          TabPanel.create({title: "Table 1", closable: true, child: table(10)}),
        ],
      })

      await display(tabs, [350, 200])
    })
  })

  describe("in issue #4930", () => {
    function plot(color: Color) {
      const p = fig([150, 150])
      const source = ColumnDataSource.create({
        data: {
          foo: ["foo1", "foo2", "foo3"],
          bar: ["bar1", "bar2", "bar3"],
          baz: ["baz1", "baz2", "baz3"],
        },
      })
      p.scatter([1, 2, 3], [3, 1, 2], {size: 10, color, source})
      const hover = HoverTool.create({
        tooltips: [
          ["index",         "$index"],
          ["data (x, y)",   "($x, $y)"],
          ["screen (x, y)", "($sx, $sy)"],
          ["foo",           "@foo"],
          ["bar",           "@bar"],
          ["baz",           "@baz"],
        ],
        attachment: "right",
      })
      p.add_tools(hover)
      return p
    }

    it("allows to cut tooltips short in grid plots", async () => {
      const p00 = plot("red")
      const p01 = plot("green")
      const p10 = plot("blue")
      const p11 = plot("yellow")

      const layout = GridPlot.create({
        toolbar_location: null,
        children: [
          [p00, 0, 0],
          [p01, 0, 1],
          [p10, 1, 0],
          [p11, 1, 1],
        ],
      })

      const {view} = await display(layout)

      const pv = view.owner.get_one(p00)
      await actions(pv).hover(xy(2, 1))
    })

    it("allows to cut tooltips short in layouts", async () => {
      const p00 = plot("red")
      const p01 = plot("green")
      const p10 = plot("blue")
      const p11 = plot("yellow")

      const layout = Column.create({
        children: [
          Row.create({children: [p00, p01]}),
          Row.create({children: [p10, p11]}),
        ],
      })

      const {view} = await display(layout)

      const pv = view.owner.get_one(p00)
      await actions(pv).hover(xy(2, 1))
    })
  })

  describe("in issue #4888", () => {
    const N = 50
    const M = 10

    function plot(output_backend: OutputBackend) {
      const random = new Random(1)

      const p = fig([300, 300], {output_backend})

      for (let i = 0; i < N; i++) {
        const x = random.floats(M)
        const y = random.floats(M)
        p.line({x, y})
      }

      return p
    }

    it(`doesn't allow to render many (N=${N}) canvas glyphs efficiently`, async () => {
      const p = plot("canvas")
      await display(p)
    })

    it(`doesn't allow to render many (N=${N}) svg glyphs efficiently`, async () => {
      const p = plot("svg")
      await display(p)
    })

    it(`doesn't allow to render many (N=${N}) webgl glyphs efficiently`, async () => {
      const p = plot("webgl")
      await display(p)
    })
  })

  describe("in issue #12578", () => {
    it("doesn't allow to use proxied action tools on all plots", async () => {
      function plot(color: Color) {
        const tool = ZoomInTool.create()
        const plot = fig([300, 300], {toolbar_location: null, tools: [tool]})
        plot.scatter([1, 2, 3, 4, 5], [1, 2, 3, 4, 5], {size: 10, color})
        return {plot, tool}
      }

      const p00 = plot("red")
      const p01 = plot("green")
      const p10 = plot("blue")
      const p11 = plot("purple")

      const zoom_in = ToolProxy.create({
        tools: [
          p00.tool,
          p01.tool,
          p10.tool,
          p11.tool,
        ],
      })
      const zoom_in_btn = zoom_in.tool_button()

      const toolbar = Toolbar.create({
        tools: [zoom_in],
        buttons: [zoom_in_btn],
      })

      const gp = GridPlot.create({
        children: [
          [p00.plot, 0, 0],
          [p01.plot, 0, 1],
          [p10.plot, 1, 0],
          [p11.plot, 1, 1],
        ],
        toolbar,
      })

      const {view} = await display(gp)

      const btn = view.owner.get_one(zoom_in_btn)
      await tap(btn.el)
    })
  })

  describe("in issue #12585", () => {
    it("doesn't allow support for line_policy=none with mode=vline", async () => {
      const hover = HoverTool.create({
        mode: "vline",
        line_policy: "none",
        tooltips: [["x", "$x"], ["y", "$y"]],
      })
      const p = fig([200, 200], {tools: [hover]})
      const r = p.line([1, 2, 3], [1, 1, 1])

      const {view} = await display(p)

      const pt = xy(1.8, 1.5)
      await actions(view).hover(pt)
      await view.ready

      const hover_view = view.owner.get_one(hover)
      const [tt] = hover_view.ttmodels.values()

      const crv = view.owner.get_one(r)
      const [[sx], [sy]] = crv.coordinates.map_to_screen([pt.x], [pt.y])

      // TODO: tt.position is not guaranteed to be whole pixels (?)
      expect_condition(isArray(tt.position), "tt.position must be a tuple")
      const [px, py] = tt.position
      expect([px|0, py|0]).to.be.equal([sx|0, sy|0])
    })
  })

  describe("in issue #12583", () => {
    function plot(color: Color) {
      const p = fig([100, 100])
      p.scatter([1, 2, 3], [1, 2, 3], {size: 10, color})
      return p
    }

    function gp() {
      return GridPlot.create({
        toolbar_location: null,
        children: [
          [plot("red"), 0, 0],
          [plot("green"), 0, 1],
          [plot("blue"), 1, 0],
          [plot("purple"), 1, 1],
        ],
      })
    }

    function row() {
      return Row.create({children: [plot("lime"), plot("orange")]})
    }

    it("doesn't allow layout propagation in Column(Column(GridPlot()))", async () => {
      const layout = Column.create({
        children: [
          Column.create({children: [gp()]}),
        ],
      })
      await display(layout)
    })

    it("doesn't allow layout propagation in Column(GridPlot, Row)", async () => {
      const layout = Column.create({
        children: [gp(), row()],
      })
      await display(layout)
    })

    it("doesn't allow layout propagation in Column(Column(GridPlot(), Row()))", async () => {
      const layout = Column.create({
        children: [
          Column.create({children: [gp(), row()]}),
        ],
      })
      await display(layout)
    })
  })

  describe("in issue #12640", () => {
    it("doesn't allow layout computation for initially undisplayed components", async () => {
      const plot = fig([200, 200])
      plot.scatter([1, 2, 3], [1, 2, 3], {size: 10})

      const pane = Pane.create({
        stylesheets: [`
          :host {
            display: flex;
            align-items: center;
            justify-content: center;
            width: 250px;
            height: 250px;
            background-color: gray;
          }
        `],
        styles: {display: "none"},
        elements: [plot],
      })

      const {view} = await display(pane, [300, 300])

      pane.styles = {display: "flex"}
      await view.ready
    })
  })

  describe("in issue #12410", () => {
    it("allows positioning of hover tool tooltips outside the frame", async () => {
      const plot = fig([200, 200], {x_range: [1, 2], y_range: [1, 2], tools: "hover"})
      plot.circle({x: [0.9], y: [0.9], radius: 0.5})

      const {view: pv} = await display(plot)
      await actions(pv).hover(xy(1.1, 1.1))
    })
  })

  describe("in issue #12592", () => {
    it("allows to select circles outside the selection geometry", async () => {
      const p = fig([200, 200], {
        x_axis_location: null,
        y_axis_location: null,
        outline_line_color: "black",
      })
      const g = p.circle({x: [1, 2, 3], y: [1, 2, 3], radius: 0.5})

      const {view: pv} = await display(p)
      const gv = pv.owner.get_one(g)
      const sel = gv.model.get_selection_manager()
      const [sx0, sx1] = pv.frame.x_scale.r_compute(1.25, 2.25)
      const [sy0, sy1] = pv.frame.y_scale.r_compute(1.25, 2.25)
      sel.select([gv], {type: "rect", sx0, sy0, sx1, sy1}, true, "append")
      await pv.ready
    })
  })

  describe("in issue #12735", () => {
    describe("doesn't allow correct rendering of hatch patterns", () => {
      function plot(output_backend: OutputBackend) {
        const p = fig([200, 200], {output_backend, title: output_backend})
        p.quad({
          left: 0, right: 1, top: 1, bottom: 0,
          fill_color: "orange", line_color: "blue",
          alpha: 0.5, hatch_pattern: "x",
        })
        return p
      }

      it.dpr(1)("with devicePixelRatio == 1", async () => {
        await display(row([plot("canvas"), plot("svg"), plot("webgl")]))
      })

      it.dpr(2)("with devicePixelRatio == 2", async () => {
        await display(row([plot("canvas"), plot("svg"), plot("webgl")]))
      })

      it.dpr(3)("with devicePixelRatio == 3", async () => {
        await display(row([plot("canvas"), plot("svg"), plot("webgl")]))
      })
    })
  })

  describe("in issue #5829", () => {
    it("allows PolySelectTool's overlay to stay the same at all zoom levels", async () => {
      const poly_select = PolySelectTool.create()
      const poly_select_button = poly_select.tool_button()
      const zoom_out = ZoomOutTool.create()
      const zoom_out_button = zoom_out.tool_button()
      const toolbar = Toolbar.create({tools: [poly_select, zoom_out], buttons: [poly_select_button, zoom_out_button]})
      const p = fig([200, 200], {toolbar, toolbar_location: "right"})
      p.scatter([10, 20, 30, 40], [10, 20, 30, 40], {size: 10})

      const {view} = await display(p)

      const actions = new PlotActions(view)
      await actions.tap({x: 15, y: 15})
      await actions.tap({x: 15, y: 35})
      await actions.tap({x: 35, y: 35})

      const zoom_out_button_view = view.owner.get_one(zoom_out_button)
      for (let i = 0; i < 5; i++) {
        await tap(zoom_out_button_view.el)
      }

      await view.ready
    })
  })

  describe("in issue #8180", () => {
    it("does not allow propagation of UI events through RangeTool's overlay", async () => {
      const p = fig([200, 200], {tools: "pan"})
      p.quad({left: 0, right: 9, top: 0, bottom: 9})

      const range_tool = RangeTool.create({
        x_range: Range1d.create({start: 2, end: 7}),
        y_range: Range1d.create({start: 2, end: 7}),
      })

      const hover_tool = HoverTool.create({
        tooltips: [
          ["(dx,dy)", "($x, $y)"],
          ["(sx,sy)", "($sx, $sy)"],
        ],
        point_policy: "follow_mouse",
      })

      p.add_tools(range_tool, hover_tool)

      const {view: pv} = await display(p)

      await actions(pv).hover({x: 3, y: 3})
    })
  })

  describe("in issue #9047", () => {
    it("does not allow to interact with multiple RangeTools", async () => {
      const p = fig([400, 200], {tools: "pan", toolbar_location: "above"})

      const random = new Random(1)
      const x = random.floats(100, 0, 9)
      const y = random.floats(100, 0, 1)
      p.scatter(x, y, {size: 10})

      const tool0 = RangeTool.create({
        x_range: Range1d.create({start: 1, end: 2}),
        y_range: Range1d.create({start: 0, end: 1}),
        y_interaction: false,
      })

      const tool1 = RangeTool.create({
        x_range: Range1d.create({start: 3, end: 4}),
        y_range: Range1d.create({start: 0, end: 1}),
        y_interaction: false,
      })

      const tool2 = RangeTool.create({
        x_range: Range1d.create({start: 5, end: 6}),
        y_range: Range1d.create({start: 0, end: 1}),
        y_interaction: false,
      })

      const tool3 = RangeTool.create({
        x_range: Range1d.create({start: 7, end: 8}),
        y_range: Range1d.create({start: 0, end: 1}),
        y_interaction: false,
      })

      p.add_tools(tool0, tool1, tool2, tool3)

      const {view} = await display(p)

      const actions = new PlotActions(view)
      await actions.pan_along({type: "line", xy0: {x: 1.5, y: 0.5}, xy1: {x: 0.0, y: 0.5}})
      await actions.pan_along({type: "line", xy0: {x: 3.5, y: 0.5}, xy1: {x: 2.0, y: 0.5}})
      await actions.pan_along({type: "line", xy0: {x: 5.5, y: 0.5}, xy1: {x: 6.0, y: 0.5}})
      await actions.pan_along({type: "line", xy0: {x: 7.5, y: 0.5}, xy1: {x: 8.5, y: 0.5}})
    })
  })

  describe("in issue #9381", () => {
    it("does not allow RangeTool to work on axes with inverted ranges", async () => {
      const xx = [20, 22, 21]
      const yy = [2, 3, 4]

      const overview_rng = Range1d.create({start: 5, end: 0})
      const zoomed_rng = Range1d.create({start: 4, end: 2})

      const fig_overview = fig([200, 200], {y_range: overview_rng})
      fig_overview.line(xx, yy)

      const range_tool = RangeTool.create({y_range: zoomed_rng})
      fig_overview.add_tools(range_tool)

      const fig_zoomed = fig([200, 200], {y_range: zoomed_rng})
      fig_zoomed.line(xx, yy)

      const {view} = await display(row([fig_overview, fig_zoomed]))

      const overview_view = view.owner.get_one(fig_overview)

      const actions = new PlotActions(overview_view)
      await actions.pan_along({type: "line", xy0: {x: 21, y: 2.0}, xy1: {x: 21, y: 3.0}}) // drag top edge down
      await actions.pan_along({type: "line", xy0: {x: 21, y: 3.5}, xy1: {x: 21, y: 3.0}}) // move up
      await actions.pan_along({type: "line", xy0: {x: 21, y: 3.5}, xy1: {x: 21, y: 3.1}}) // drag bottom edge up
    })
  })

  describe("in issue #11955", () => {
    it("does not allow updating DataTable when its IndexedSubset's filters change", async () => {
      const source = ColumnDataSource.create({
        data: {
          col1: ["a", "b", "c", "d"],
          col2: [1, 2, 3, 4],
          col3: [10, 20, 30, 40],
        },
      })

      const indexed_subset = IndexedSubset.create({filter: IndexFilter.create({indices: [1, 2, 3]})})

      const columns = [
        TableColumn.create({field: "col1", title: "col1"}),
        TableColumn.create({field: "col2", title: "col2"}),
        TableColumn.create({field: "col3", title: "col3"}),
      ]
      const table = DataTable.create({source, columns, view: indexed_subset, width: 200})

      const p = fig([200, 200])
      p.scatter({x: {field: "col2"}, y: {field: "col3"}, size: 10, source, view: indexed_subset})

      const {view} = await display(row([table, p]))

      indexed_subset.filter = IndexFilter.create({indices: [1, 2]})
      await view.ready
    })
  })

  describe("in issue #12157", () => {
    it("doesn't allow MultiChoice widget's menu to persist after selection an option", async () => {
      const input = MultiChoice.create({options: ["A", "B", "C", "D"], width: 200})
      const {view} = await display(input, [300, 200])

      const option = (value: string) => {
        const el = view.shadow_el.querySelector(`[data-value='${value}']`)
        expect_not_null(el)
        return el
      }

      const search_el = view.shadow_el.querySelector("input")
      expect_not_null(search_el)
      await mouse_down(search_el)
      await view.ready

      for (const value of ["D", "A", "B"]) {
        await mouse_click(option(value))
        await view.ready
      }

      expect(input.value).to.be.equal(["D", "A", "B"])
    })
  })

  describe("in issue #12584", () => {
    it("doesn't allow auto-completion to work correctly in MultiChoice widget", async () => {
      const input = MultiChoice.create({options: ["A1", "B1", "B2", "B3", "C1", "C2"], search_option_limit: 2, width: 200})
      const {view} = await display(input, [300, 300])

      const search_el = view.shadow_el.querySelector("input")
      expect_not_null(search_el)
      search_el.value = "B"
      search_el.dispatchEvent(new Event("input"))
      await view.ready

      expect(view.menu_items.value.map((item) => item.value)).to.be.equal(["B1", "B2"])
    })
  })

  describe("in issue #12709", () => {
    it("doesn't allow using DatePicker widget in complex layouts", async () => {
      const plot = fig([200, 200])
      const xs = [0, 1, 2, 3, 4, 5]
      const ys = [0, 1, 4, 9, 16, 25]
      plot.line(xs, ys, {line_width: 2})

      const select = Select.create({options: ["A", "B"], value: "A", width: 100})
      const date_picker = DatePicker.create({value: "2023-02-26", width: 100})

      const col = column([select, date_picker])
      const layout = row([col, plot])

      await display(layout, [350, 250])
    })
  })

  describe("in issue #12863", () => {
    it("doesn't allow GridPlot with plots all with sizing_mode='stretch_width'", async () => {
      function plot(color: Color) {
        const p = figure({sizing_mode: "stretch_width", height: 200})
        p.scatter([1, 2, 3], [1, 2, 3], {size: 10, color})
        return p
      }

      const p0 = plot("red")
      const p1 = plot("green")
      const p2 = plot("blue")
      const p3 = plot("purple")

      const gp = gridplot([[p0, p1], [p2, p3]], {sizing_mode: "stretch_width", toolbar_location: "right"})
      await display(gp, [600, 450])
    })
  })

  describe("in issue #12880", () => {
    it("doesn't allow editable BoxAnnotation to respect frame bounds", async () => {
      async function box() {
        const frame_top = Node.create({target: "frame", symbol: "top"})
        const frame_bottom = Node.create({target: "frame", symbol: "bottom"})

        const box = BoxAnnotation.create({
          left: 1, right: 3, top: frame_top, bottom: frame_bottom,
          editable: true,
          line_color: "blue",
        })

        const p = fig([300, 300], {tools: ["pan"], renderers: [box], x_range: [0, 6], y_range: [0, 6]})
        const {view} = await display(p)
        return view
      }

      const view = await box()
      const actions = new PlotActions(view, {units: "screen"})
      await actions.pan_along({type: "line", xy0: xy(250, 50), xy1: xy(250, 250)}) // pan the plot up
      await actions.pan_along({type: "line", xy0: xy(100, 150), xy1: xy(200, 150)}) // move the box right
    })
  })

  describe("in issue #12917", () => {
    it("doesn't allow BoxAnnotation to participate in auto-ranging when its edges are bound to the frame", async () => {
      function plot(lrtb: LRTB<number | Node>) {
        const box = BoxAnnotation.create({...lrtb, line_color: "blue"})
        const p = fig([200, 200], {
          renderers: [box],
          x_range: DataRange1d.create({range_padding: 0.3}),
          y_range: DataRange1d.create({range_padding: 0.3}),
        })
        p.circle({x: 0, y: 0, radius: 1, fill_color: null})
        return p
      }

      const left = Node.create({target: "frame", symbol: "left"})
      const right = Node.create({target: "frame", symbol: "right"})
      const top = Node.create({target: "frame", symbol: "top"})
      const bottom = Node.create({target: "frame", symbol: "bottom"})

      const p00 = plot({left, right, top, bottom})
      const p01 = plot({left: -2, right, top, bottom})
      const p02 = plot({left, right: 2, top, bottom})
      const p03 = plot({left: -2, right: 2, top, bottom})
      const p10 = plot({left, right, top: 2, bottom})
      const p11 = plot({left, right, top, bottom: -2})
      const p12 = plot({left, right, top: 2, bottom: -2})
      const p13 = plot({left: -2, right, top, bottom: -2})
      const p20 = plot({left, right: 2, top: 2, bottom})
      const p21 = plot({left: -2, right, top: 2, bottom})
      const p22 = plot({left, right: 2, top, bottom: -2})
      const p23 = plot({left: -2, right: 2, top: 2, bottom: -2})

      const gp = gridplot([
        [p00, p01, p02, p03],
        [p10, p11, p12, p13],
        [p20, p21, p22, p23],
      ], {toolbar_location: null})

      await display(gp)
    })
  })

  describe("in issue #12913", () => {
    it("incorrectly renders webgl lines with very small angular separation", async () => {
      const x = [0, 0.5, 0.5+1e-8, 0.5, 1]
      const y = [0.4, 0, 1, 0.4, 0]
      const line_join = "round"
      const line_width = 20
      const line_alpha = 0.8
      const x_range = Range1d.create({start: -0.2, end: 1.2})
      const y_range = Range1d.create({start: -0.2, end: 1.2})

      function make_plot(output_backend: OutputBackend) {
        const p = fig([150, 150], {output_backend, title: output_backend, x_range, y_range})
        p.line(x, y, {line_width, line_join, line_alpha})
        return p
      }

      const p0 = make_plot("canvas")
      const p1 = make_plot("webgl")

      await display(row([p0, p1]))
    })
  })

  describe("in issue #13104", () => {
    it("results in a race condition in the layout if lazy_initialize() takes time", async () => {
      class CustomFigureView extends FigureView {
        declare model: CustomFigure

        override async lazy_initialize(): Promise<void> {
          await super.lazy_initialize()
          await delay(5)
        }
      }

      class CustomFigure extends Figure {
        declare __view_type__: CustomFigureView

        static {
          this.prototype.default_view = CustomFigureView
        }
      }

      const p00 = CustomFigure.create()
      p00.scatter([1, 2, 3], [1, 2, 3], {fill_color: "red"})
      const p01 = CustomFigure.create()
      p01.scatter([1, 2, 3], [1, 2, 3], {fill_color: "green"})
      const p10 = CustomFigure.create()
      p10.scatter([1, 2, 3], [1, 2, 3], {fill_color: "blue"})
      const p11 = CustomFigure.create()
      p11.scatter([1, 2, 3], [1, 2, 3], {fill_color: "yellow"})

      const gp = GridBox.create({
        children: [
          [p00, 0, 0], [p01, 0, 1],
          [p10, 1, 0], [p11, 1, 1],
        ],
      })

      await display(gp)
    })
  })

  describe("in issue #13112", () => {
    it("doesn't allow to render Text glyph when using selection indices", async () => {
      const p = fig([200, 200])

      const source = ColumnDataSource.create({
        data: {
          x: [1, 2, 3],
          y: [2, 5, 8],
          color: ["blue", "orange", "green"],
          text: ["A", "B", "C"],
        },
        selected: Selection.create({indices: [0, 2]}),
      })

      const selected_glyph = Circle.create({x: {field: "x"}, y: {field: "y"}, radius: 0.5, line_color: "red"})
      const nonselected_glyph = Circle.create({x: {field: "x"}, y: {field: "y"}, radius: 0.5, line_color: "white"})
      p.add_glyph(nonselected_glyph, source, {selection_glyph: selected_glyph, nonselection_glyph: nonselected_glyph})

      const selected_labels = Text.create({x: {field: "x"}, y: {field: "y"}, text: {field: "text"}, anchor: "center", text_color: "red"})
      const nonselected_labels = Text.create({x: {field: "x"}, y: {field: "y"}, text: {field: "text"}, anchor: "center", text_color: "white"})
      p.add_glyph(nonselected_labels, source, {selection_glyph: selected_labels, nonselection_glyph: nonselected_labels})

      await display(p)
    })
  })

  describe("in issue #13150", () => {
    it("doesn't allow correctly render GraphRenderer with output_backend='webgl'", async () => {
      function plot(output_backend: OutputBackend) {
        const layout_provider = StaticLayoutProvider.create({
          graph_layout: new Map([
            [4, [2, 1]],
            [5, [2, 2]],
            [6, [3, 1]],
            [7, [3, 2]],
          ]),
        })

        const node_renderer = GlyphRenderer.create<GlyphRendererWithSource<Scatter, ColumnDataSource>>({
          glyph: Scatter.create({size: 10, fill_color: "red"}),
          data_source: ColumnDataSource.create({data: {index: [4, 5, 6, 7]}}),
        })
        const edge_renderer = GlyphRenderer.create<GlyphRendererWithSource<MultiLine, ColumnDataSource>>({
          glyph: MultiLine.create({line_width: 2, line_color: "gray"}),
          data_source: ColumnDataSource.create({data: {start: [4, 4, 5, 6], end: [5, 6, 6, 7]}}),
        })

        const graph = GraphRenderer.create({layout_provider, node_renderer, edge_renderer})
        return fig([200, 200], {output_backend, title: output_backend, renderers: [graph]})
      }

      const p0 = plot("canvas")
      const p1 = plot("svg")
      const p2 = plot("webgl")

      await display(row([p0, p1, p2]))
    })
  })

  describe("in issue #12951", () => {
    it("doesn't allow usage of Tooltip in description context", async () => {
      const tooltip = Tooltip.create({content: "Select widget description.", position: "right"})
      const widget = Select.create({title: "A dropdown", value: "Test", options: ["Test"], description: tooltip})
      const {doc, view} = await display(widget, [300, 100])

      const doc_json = doc.to_json()
      expect(isPlainObject(doc_json)).to.be.true

      const {desc_el} = view.owner.get_one(widget)
      expect_not_null(desc_el)
      await mouse_enter(desc_el)
    })
  })

  describe("in issue #13192", () => {
    it("doesn't to clear DatePicker.enabled_dates", async () => {
      const dp = DatePicker.create({enabled_dates: ["2023-05-08"], min_date: "2023-05-01", max_date: "2023-05-31"})
      const {view} = await display(dp, [500, 400])
      dp.enabled_dates = null
      await view.ready
      await open_picker(view)
    })
  })

  describe("in issue #13182", () => {
    it("doesn't allow update of legend when data changes", async () => {
      const orange = "#ef8a62"
      const blue = "#67a9cf"

      const data = {
        x: [1, 2, 3, 4, 5, 6],
        y: [2, 1, 2, 1, 2, 1],
        color: [orange, blue, orange, blue, orange, blue],
        label: ["hi", "lo", "hi", "lo", "hi", "lo"],
      }

      const data_hi = {
        x: [1, 3, 5],
        y: [2, 2, 2],
        color: [orange, orange, orange],
        label: ["hi", "hi", "hi"],
      }

      const source = ColumnDataSource.create({data})

      const p = fig([200, 200], {x_range: [0, 7], y_range: [0, 3]})
      p.circle({x: {field: "x"}, y: {field: "y"}, radius: 0.5, color: {field: "color"}, legend_field: "label", source})
      p.legend.location = "bottom_right"

      const {view} = await display(p)

      source.data = data_hi
      await view.ready
    })
  })

  describe("in issue #12718", () => {
    it("doesn't render Legend correctly when LegendItem.index is filtered out by IndexedSubset", async () => {
      const data = {
        values: [0, 1, 2],
        type: [0, 1, 2],
        color: ["red", "blue", "green"],
      }

      const source = ColumnDataSource.create({data})
      const indexed_subset = IndexedSubset.create()

      const p = fig([200, 200])
      p.scatter({
        x: {field: "values"},
        y: {value: 1},
        fill_color: {field: "color"},
        size: 20,
        source,
        view: indexed_subset,
        legend_group: "type",
      })

      p.legend.orientation = "horizontal"
      p.legend.location = "top"

      const {view} = await display(p)

      indexed_subset.filter = IndexFilter.create({indices: [1, 2]})
      await view.ready
    })
  })

  describe("in issue #13195", () => {
    describe("doesn't render line dashes in derived glyphs", () => {
      const x = [0, 1, 2, 3, 4]
      const y = [1.5, 2.5, 1.5, 2.5, 1.5]
      const selected = Selection.create({indices: [0, 1, 3, 4]})
      const source = ColumnDataSource.create({data: {x, y}, selected})

      const x2 = [[0, 1, 2], [2, 3, 4]]
      const y2 = [[0, 1, 0], [1, 0, 1]]
      const selected2 = Selection.create({indices: [1]})
      const source2 = ColumnDataSource.create({data: {x: x2, y: y2}, selected: selected2})

      function single_plot(line_dash: LineDash, nonselection_line_dash: LineDash, output_backend: OutputBackend) {
        const p = fig([200, 200], {output_backend, title: output_backend})
        const r = p.line({x: {field: "x"}, y: {field: "y"}, source, line_width: 10, line_dash})
        const glyph = r.nonselection_glyph as Line
        glyph.line_dash = nonselection_line_dash

        const r2 = p.multi_line({xs: {field: "x"}, ys: {field: "y"}, source: source2, line_width: 10, line_color: "red", line_dash})
        const glyph2 = r2.nonselection_glyph as MultiLine
        glyph2.line_dash = nonselection_line_dash

        return p
      }

      function multi_plot(line_dash: LineDash, nonselection_line_dash: LineDash) {
        const p0 = single_plot(line_dash, nonselection_line_dash, "canvas")
        const p1 = single_plot(line_dash, nonselection_line_dash, "svg")
        const p2 = single_plot(line_dash, nonselection_line_dash, "webgl")
        return row([p0, p1, p2])
      }

      it("solid to dashed", async () => {
        await display(multi_plot("solid", "dashed"))
      })

      it("dashed to dashdot", async () => {
        await display(multi_plot("dashed", "dashdot"))
      })
    })
  })

  describe("in issue #13225", () => {
    it.no_image("crops the x axis of a plot with frame_height next to a plot with a title in a grid plot", async () => {
      const p0 = figure({title: "title", x_axis_label: "x", y_axis_label: "y"})
      p0.line([0, 1], [0, 1])

      const p1 = figure({x_axis_label: "x", y_axis_label: "y", frame_height: 200})
      p1.line([0, 1], [0, 1])

      const gp = gridplot([[p0, p1]])
      const {view} = await display(gp, [1250, 650])

      for (const plot of [p0, p1]) {
        const plot_view = view.owner.get_one(plot)
        const [xaxis] = plot.xaxes
        const axis_view = view.owner.get_one(xaxis)
        expect(axis_view.bbox.bottom).to.be.within(0, plot_view.bbox.height)
      }
    })
  })

  describe("in issue #13252", () => {
    describe("doesn't allow to correctly export GridPlot", () => {
      function plot(color: Color) {
        const p = fig([200, 200])
        const x = range(10)
        const y = range(10)
        p.scatter(x, y, {marker: "circle", color})
        return p
      }

      function gridplot() {
        return GridPlot.create({
          children: [
            [plot("red"),    0, 0],
            [plot("green"),  0, 1],
            [plot("blue"),   1, 0],
            [plot("purple"), 1, 1],
          ],
        })
      }

      // TODO Allow to generate additional baselines for image diff.
      it.dpr(1)("with devicePixelRatio == 1", async () => {
        const {view} = await display(gridplot())
        await view.export("png").to_blob()
      })

      it.dpr(2)("with devicePixelRatio == 2", async () => {
        const {view} = await display(gridplot())
        await view.export("png").to_blob()
      })

      it.dpr(3)("with devicePixelRatio == 3", async () => {
        const {view} = await display(gridplot())
        await view.export("png").to_blob()
      })
    })
  })

  describe("in issue #13255", () => {
    it("doesn't allow to disable DatePicker after display", async () => {
      const date_picker = DatePicker.create({value: "2023-02-26", width: 100})
      const {view} = await display(date_picker, [150, 100])
      date_picker.disabled = true
      await view.ready
    })
  })

  describe("in issue #13262", () => {
    describe("doesn't allow to correctly compute grid layout in Legend with uneven number of items", () => {
      function plot() {
        const x = np.linspace(0, 4*np.pi, 100)
        const y = np.sin(x)

        const p = fig([450, 200])
        for (const i of range(7)) {
          p.line(x, f`${1 + i/20}*${y}`, {legend_label: `${sprintf("%.2f", 1 + i/20)}*sin(x)`})
        }
        return p
      }

      it("in vertical orientation and ncols", async () => {
        const p = plot()
        p.legend.orientation = "vertical"
        p.legend.ncols = 2
        await display(p)
      })

      it("in horizontal orientation and nrows", async () => {
        const p = plot()
        p.legend.orientation = "horizontal"
        p.legend.nrows = 2
        await display(p)
      })
    })
  })

  describe("in issue #13315", () => {
    it("doesn't allow Range.start and Range.end updates to respect bounds", async () => {
      const random = new Random(1)
      const [a, b, n] = [1, 4, 100]

      const x_range = Range1d.create({start: a + 1, end: b - 1, bounds: [a, b]})
      const y_range = Range1d.create({start: a + 1, end: b - 1, bounds: [a, b]})

      const p = fig([300, 300], {x_range, y_range, tools: ["pan", "wheel_zoom"]})

      const x = linspace(a, b, n)
      const y = random.floats(n, a, b)

      p.line(x, y)

      const {view} = await display(p)

      x_range.start = a - 1
      x_range.end = b + 1

      y_range.start = a - 1
      y_range.end = b + 1

      await view.ready

      expect(x_range.start).to.be.equal(a)
      expect(x_range.end).to.be.equal(b)

      expect(y_range.start).to.be.equal(a)
      expect(y_range.end).to.be.equal(b)
    })
  })

  describe("in issue #7671", () => {
    it("doesn't to refresh tooltips when plot is updated", async () => {
      function plot(title: string) {
        const hover = HoverTool.create({
          tooltips: [
            ["i",  "$index"],
            ["sx", "$sx"   ],
            ["sy", "$sy"   ],
          ],
        })
        const wheel_pan = WheelPanTool.create({dimension: "width"})

        const p = fig([200, 200], {
          title,
          x_range: [-5, 5],
          y_range: [-5, 5],
          tools: [hover, wheel_pan],
          active_scroll: wheel_pan,
        })
        p.scatter({x: [0, 2], y: [0, 0], color: ["red", "green"], size: 20})

        return p
      }

      const p0 = plot("initial hover")
      const p1 = plot("updates to i=1")
      const p2 = plot("clears tooltip")
      const {view} = await display(row([p0, p1, p2]))

      const pv0 = view.owner.get_one(p0)
      const pv1 = view.owner.get_one(p1)
      const pv2 = view.owner.get_one(p2)

      const delta = 160

      const actions0 = new PlotActions(pv0)
      await actions0.hover(xy(0, 0))

      const actions1 = new PlotActions(pv1)
      await actions1.hover(xy(0, 0))
      await actions1.scroll(xy(0, 0), delta)

      const actions2 = new PlotActions(pv2)
      await actions2.hover(xy(0, 0))
      await actions2.scroll(xy(0, 0), -delta)

      await view.ready
    })
  })

  describe("in issue #13323", () => {
    it("doesn't allow to repaint plots in layouts when only their inner layout bbox changed", async () => {
      const p0 = fig([200, 200])
      p0.scatter([1, 2, 3], [1, 2, 3], {size: 20, color: "blue"})

      const p1 = fig([200, 200], {y_axis_type: null})
      p1.scatter([1, 2, 3], [1, 2, 3], {size: 20, color: "red"})

      const {view} = await display(column([p0, p1]))

      p0.x_range.setv({start: 1, end: 1})
      await view.ready
    })
  })

  describe("in issue #13264", () => {
    it("doesn't allow to correctly update children in a complex layout", async () => {
      function make_tab(title: string, color: Color) {
        const plot = fig([200, 200])
        const r = plot.scatter([1, 2, 3], [1, 2, 3], {color})
        const columns = [
          TableColumn.create({field: "x", title: "X"}),
          TableColumn.create({field: "y", title: "Y"}),
        ]
        const data_table = DataTable.create({source: r.data_source, columns, width: 200, height: 100})

        const layout = column([plot, data_table])
        return TabPanel.create({child: layout, title})
      }

      const initial_tab = make_tab("Initial tab", "red")
      const tabs = Tabs.create({tabs: [initial_tab]})

      const {view} = await display(tabs, [250, 350])

      const new_tab = make_tab("New tab", "green")
      tabs.tabs = [...tabs.tabs, new_tab]
      tabs.active = 1

      await view.ready
    })
  })

  describe("in issue #13428", () => {
    it("doesn't allow to correctly position Tooltip under 'contain: strict' and other", async () => {
      const box = div({
        style: {
          position: "relative",
          contain: "strict",
          left: "50px",
          top: "50px",
          width: "200px",
          height: "200px",
          overflow: "auto",
        },
      })

      const p = fig([300, 300], {tools: "hover"})
      p.scatter([0], [0], {size: 10})

      const {view: pv} = await display(p, [400, 300], box)
      box.scroll({left: 100, top: 100})

      await actions(pv).hover(xy(0, 0))
      await pv.ready
    })
  })

  describe("in issue #13478", () => {
    it("doesn't render webgl zero-width/height vstrip/hstrip glyphs", async () => {
      function make_plot(output_backend: OutputBackend) {
        const p = fig([150, 150], {output_backend, title: output_backend})
        p.xgrid.visible = false
        p.ygrid.visible = false
        p.vstrip({x0: [2, 4, 6], x1: [2, 4, 6]})
        p.hstrip({y0: [3, 5, 7], y1: [3, 5, 7]})
        return p
      }

      const p0 = make_plot("canvas")
      const p1 = make_plot("webgl")

      await display(row([p0, p1]))
    })
  })

  describe("in issue #13362", () => {
    it("doesn't correctly apply background and border visuals in SVG backend", async () => {
      const stylesheet = InlineStyleSheet.create({css: ":host { background-color: lightgreen; }"})

      function plot(backend: OutputBackend) {
        const p = fig([200, 200], {
          title: backend,
          output_backend: backend,
          stylesheets: [stylesheet],
          background_fill_alpha: 0.25,
          background_fill_color: "red",
          border_fill_alpha: 0.25,
          border_fill_color: "blue",
        })

        p.line({x: [0, 1], y: [0, 1], line_color: "black", line_width: 8})
        return p
      }

      const layout = row([plot("canvas"), plot("svg"), plot("webgl")])
      await display(layout)
    })
  })

  describe("in issue #8890", () => {
    it("doesn't allow to render newly added Span annotation", async () => {
      const span0 = Span.create({location: 0.5, dimension: "width", line_color: "red"})
      const span1 = Span.create({location: 0.5, dimension: "height", line_color: "blue"})

      const plot = fig([200, 200], {x_range: [0, 1], y_range: [0, 1], renderers: [span0]})
      const {view} = await display(plot)

      plot.add_layout(span1)
      await view.ready
    })
  })

  describe("in issue #13574", () => {
    it("doesn't allow to correctly change active menu item with arrows in AutocompleteInput", async () => {
      const widget = AutocompleteInput.create({completions: ["aaa", "aab", "aac", "aad", "aae"], min_characters: 0})
      const {view} = await display(widget, [300, 200])
      const input_el = view.shadow_el.querySelector("input")!
      input_el.dispatchEvent(new FocusEvent("focusin"))
      input_el.dispatchEvent(new KeyboardEvent("keyup", {key: "ArrowDown" satisfies Keys}))
      input_el.dispatchEvent(new KeyboardEvent("keyup", {key: "ArrowDown" satisfies Keys}))
      await view.ready
    })
  })

  describe("in issue #13678", () => {
    it("doesn't render unselected WebGL Image glyphs", async () => {
      const data = scalar_image(5)
      const selected = Selection.create({indices: [1]})
      const source = ColumnDataSource.create({data: {image: [data, data], x: [0, 1.1]}, selected})

      function make_plot(output_backend: OutputBackend) {
        const p = fig([200, 200], {output_backend, title: output_backend})
        const im = p.image({source, image: {field: "image"}, x: {field: "x"}, y: 0, dw: 1, dh: 1})
        const glyph = im.nonselection_glyph as Image
        glyph.global_alpha = 0.3
        return p
      }

      const p0 = make_plot("canvas")
      const p1 = make_plot("webgl")

      await display(row([p0, p1]))
    })
  })

  describe("in issue #13755", () => {
    it("doesn't allow to re-render when Button.label changes", async () => {
      const button = Button.create({label: "Initial label"})
      const {view} = await display(button, [150, 50])
      button.label = "Updated label"
      await view.ready
    })
  })

  describe("in issue #13756", () => {
    it("doesn't correctly position Tooltip when using nodes", async () => {
      const [left, top] = [100, 50]
      const p = fig([300, 300], {
        stylesheets: [`
        :host {
            position: relative;
            left: ${left}px;
            top: ${top}px;
        }
        `],
      })
      const cr = p.scatter([1, 2, 3], [1, 2, 3], {size: 20, fill_color: Spectral3})

      const tooltip1 = Tooltip.create({
        position: Indexed.create({renderer: cr, index: 1}),
        content: "Hover over me!",
        attachment: "right",
        visible: true,
      })
      p.elements.push(tooltip1)

      const box = BoxAnnotation.create({left: 1, right: 2, top: 2, bottom: 1})
      const tooltip2 = Tooltip.create({
        position: Node.create({target: box, symbol: "top_center"}),
        content: "Select me!",
        attachment: "above",
        visible: true,
      })
      box.elements.push(tooltip2)
      p.renderers.push(box)

      await display(p, [p.width! + left + 50, p.height! + top + 50])
    })
  })

  describe("in issue #13692", () => {
    describe("doesn't scale webgl antialiasing by pixel ratio", () => {
      function plot(output_backend: OutputBackend) {
        const p = fig([150, 150], {output_backend, title: output_backend})
        p.line({x: [0, 1], y: [0, 1], line_width: 10})
        return p
      }

      it.dpr(1)("with devicePixelRatio == 1", async () => {
        await display(row([plot("canvas"), plot("svg"), plot("webgl")]))
      })

      it.dpr(2)("with devicePixelRatio == 2", async () => {
        await display(row([plot("canvas"), plot("svg"), plot("webgl")]))
      })

      it.dpr(3)("with devicePixelRatio == 3", async () => {
        await display(row([plot("canvas"), plot("svg"), plot("webgl")]))
      })
    })
  })

  describe("in issue #13804", () => {
    it("doesn't allow to update InputWidget.title", async () => {
      const input = Select.create({title: "Original title", value: "Value 0", options: ["Value 0", "Value 1"]})
      const {view} = await display(input, [300, 100])
      input.title = "New title"
      await view.ready
    })
  })

  describe("in issue #13806", () => {
    it("doesn't allow to change the order of LayoutDOM.children", async () => {
      const red = Spacer.create({width: 50, height: 50, styles: {background_color: "red"}})
      const green = Spacer.create({width: 50, height: 50, styles: {background_color: "green"}})
      const blue = Spacer.create({width: 50, height: 50, styles: {background_color: "blue"}})
      const layout = Row.create({children: [red, green, blue]})
      const {view} = await display(layout, [200, 100])
      layout.children = [blue, red, green]
      await view.ready
    })

    it("doesn't allow to change the order of Pane.elements", async () => {
      const red = Pane.create({styles: {width: "50px", height: "50px", background_color: "red"}})
      const green = Pane.create({styles: {width: "50px", height: "50px", background_color: "green"}})
      const blue = Pane.create({styles: {width: "50px", height: "50px", background_color: "blue"}})
      const layout = Pane.create({elements: [red, green, blue], styles: {display: "flex", flex_direction: "row"}})
      const {view} = await display(layout, [200, 100])
      layout.elements = [blue, red, green]
      await view.ready
    })
  })

  describe("in issue #13803", () => {
    it("doesn't allow GraphRenderer to utilize secondary glyphs", async () => {
      const p = fig([200, 200], {
        x_range: DataRange1d.create({range_padding: 0.2}),
        y_range: DataRange1d.create({range_padding: 0.2}),
      })

      const layout_provider = StaticLayoutProvider.create({
        graph_layout: new Map([
          [4, [2, 1]],
          [5, [2, 2]],
          [6, [3, 1]],
          [7, [3, 2]],
        ]),
      })

      const node_renderer = GlyphRenderer.create<GlyphRendererWithSource<Scatter, ColumnDataSource>>({
        glyph: Scatter.create({size: 10, fill_color: "red"}),
        selection_glyph: Scatter.create({size: 20, fill_color: "yellow"}),
        nonselection_glyph: Scatter.create({size: 10, fill_color: "pink"}),
        data_source: ColumnDataSource.create({data: {index: [4, 5, 6, 7]}}),
      })
      const edge_renderer = GlyphRenderer.create<GlyphRendererWithSource<MultiLine, ColumnDataSource>>({
        glyph: MultiLine.create({line_width: 2, line_color: "gray"}),
        selection_glyph: MultiLine.create({line_width: 4, line_color: "blue"}),
        nonselection_glyph: MultiLine.create({line_width: 2, line_color: "gray", line_dash: "dashed"}),
        data_source: ColumnDataSource.create({data: {start: [4, 4, 5, 6], end: [5, 6, 6, 7]}}),
      })

      node_renderer.data_source.selected.indices = [0, 3]
      edge_renderer.data_source.selected.indices = [0, 3]

      const graph = GraphRenderer.create({
        layout_provider,
        node_renderer,
        edge_renderer,
        selection_policy: NodesAndLinkedEdges.create(),
        inspection_policy: NodesAndLinkedEdges.create(),
      })
      p.add_renderers(graph)

      await display(p)
    })
  })

  describe("in issue #13725", () => {
    it("doesn't allow DataRange1d to respect min_interval and max_interval", async () => {
      const n_points = 3000
      const x_values = np.linspace(0, 100, n_points)
      const y_values = cumsum(np.random.default_rng(1).normal(0, 1, n_points))

      const source = ColumnDataSource.create({data: {x: x_values, y: y_values}})

      const p = figure({
        width: 600, height: 300,
        tools: ["xpan", "xzoom_in", "xzoom_out", "reset"],
        background_fill_color: "#efefef",
      })
      p.yaxis.axis_label = "Value"
      p.x_range.max_interval = 10

      p.line({x: {field: "x"}, y: {field: "y"}, source})

      const select = figure({
        width: 600, height: 100,
        y_range: p.y_range,
        toolbar_location: null,
        background_fill_color: "#efefef",
      })
      select.ygrid.grid_line_color = null

      select.line({x: {field: "x"}, y: {field: "y"}, source})

      const range_tool = RangeTool.create({x_range: p.x_range})
      range_tool.overlay.fill_color = "navy"
      range_tool.overlay.fill_alpha = 0.2
      select.add_tools(range_tool)

      await display(column([p, select]))
    })
  })

  describe("in issue #13771", () => {
    it("doesn't allow to correctly maintain projections in secondary glyphs", async () => {
      class MapFigureView extends FigureView {
        declare model: MapFigure
      }
      class MapFigure extends Figure {
        declare __view_type__: MapFigureView
        override use_map = true
        static {
          this.prototype.default_view = MapFigureView
        }
      }

      const xf = MercatorTickFormatter.create({dimension: "lon"})
      const xt = MercatorTicker.create({dimension: "lon"})
      const xa = LinearAxis.create({formatter: xf, ticker: xt, axis_label: "Longitude"})

      const yf = MercatorTickFormatter.create({dimension: "lat"})
      const yt = MercatorTicker.create({dimension: "lat"})
      const ya = LinearAxis.create({formatter: yf, ticker: yt, axis_label: "Latitude"})

      const plot = MapFigure.create({
        x_axis_type: null,
        y_axis_type: null,
        below: [xa],
        left: [ya],
        width: 300,
        height: 300,
      })

      const lat = [ 30.29,  30.20,  30.29]
      const lon = [-97.70, -97.74, -97.78]
      plot.scatter(lon, lat, {size: 15, fill_color: ["red", "green", "blue"], fill_alpha: 0.8})

      await display(plot)
    })
  })

  describe("in issue #13787", () => {
    it("doesn't allow to render a DataTable in a Dialog", async () => {
      const source = ColumnDataSource.create({
        data: {
          col1: ["a", "b", "c", "d"],
          col2: [1, 2, 3, 4],
          col3: [10, 20, 30, 40],
        },
      })

      const columns = [
        TableColumn.create({field: "col1", title: "col1"}),
        TableColumn.create({field: "col2", title: "col2"}),
        TableColumn.create({field: "col3", title: "col3"}),
      ]
      const data_table = DataTable.create({source, columns, sizing_mode: "stretch_both"})

      const dialog = Dialog.create({
        title: "Dialog with a data table",
        content: data_table,
        stylesheets: [`
        :host {
          position: relative; /* the default is fixed */
          left: 10px;
          top: 10px;
          width: 400px;
          height: 200px;
        }
        `],
      })
      await display(dialog, [450, 250])
    })
  })

  describe("in issue #13912", () => {
    it("doesn't allow stacking Dialog above non-floating UI elements", async () => {
      const source = ColumnDataSource.create({
        data: {
          col1: range(0, 10).map((i) => String.fromCodePoint(0x61 + i)),
          col2: range(0, 10),
          col3: range(0, 10).map((i) => 1_000_000 + i),
        },
      })

      const columns = [
        TableColumn.create({field: "col1", title: "col1"}),
        TableColumn.create({field: "col2", title: "col2"}),
        TableColumn.create({field: "col3", title: "col3"}),
      ]
      const data_table = DataTable.create({source, columns, width: 300, height: 300})

      const plot0 = figure({sizing_mode: "stretch_both", tools: "pan,hover"})
      plot0.circle({x: 0, y: 0, radius: 1, color: "red"})

      const dialog0 = Dialog.create({
        title: "Dialog #0",
        content: plot0,
        stylesheets: [`
        :host {
          position: absolute; /* the default is fixed */
          left: 50px;
          top: 50px;
          width: 200px;
          height: 200px;
        }
        `],
      })

      const plot1 = figure({sizing_mode: "stretch_both", tools: "pan,hover"})
      plot1.circle({x: 0, y: 0, radius: 1, color: "blue"})

      const dialog1 = Dialog.create({
        title: "Dialog #1",
        content: plot1,
        stylesheets: [`
        :host {
          position: absolute; /* the default is fixed */
          left: 70px;
          top: 70px;
          width: 200px;
          height: 200px;
        }
        `],
      })

      const layout = Column.create({children: [data_table, dialog0, dialog1]})
      const {view} = await display(layout, [350, 350])

      const pv1 = view.owner.get_one(plot1)
      await actions(pv1).hover(xy(0, 0))
    })
  })

  describe("in issue #13895", () => {
    it("allows elements associated with renderers to overflow the canvas", async () => {
      const box = div({
        style: {
          width: "250px",
          height: "250px",
          overflow: "scroll",
        },
      })
      const p = fig([200, 200], {x_range: [0, 1], y_range: [0, 1]})
      p.circle({x: [0, 10], y: [0, 10], radius: 1})
      await display(p, [300, 300], box)
    })
  })

  describe("in issue #13923", () => {
    it("doesn't allow to rebuild views when Tooltip.contents changes", async () => {
      const box = div({
        style: {
          width: "150px",
          height: "50px",
        },
      })
      const content = HTML.create({html: ["HTML content"]})
      const tooltip = Tooltip.create({content, attachment: "right", target: box, position: "center_left", visible: true})
      const {view} = await display(tooltip, [200, 100], box)

      tooltip.content = HTML.create({html: ["<b>New</b> HTML content"]})
      await view.ready
    })
  })

  describe("in issue #13766", () => {
    it("doesn't allow to rebuild Dropdown.menu on change", async () => {
      const dropdown = Dropdown.create({menu: ["Action 1", "Action 2"], label: "Click action"})
      const {view} = await display(dropdown, [150, 200])

      await mouse_click(view.button_el) // TODO make tap(view.el) work
      await view.ready

      dropdown.menu = ["New Action 1", "New Action 2", "New Action 3"]
      await view.ready
    })
  })

  describe("in issue #13827", () => {
    it("doesn't allow to respect maintain_focus=false when zooming", async () => {
      const p = fig([200, 200], {
        x_range: Range1d.create({bounds: [1, 5], start: 1, end: 2}),
        y_range: Range1d.create({bounds: [2, 7], start: 4, end: 6.5}),
        tools: "reset,pan",
      })

      p.line({
        x: [1, 2, 3, 4, 5],
        y: [6, 7, 2, 4, 5],
      })

      const wheel_zoom = WheelZoomTool.create({maintain_focus: false})
      p.add_tools(wheel_zoom)
      p.toolbar.active_scroll = wheel_zoom

      const {view} = await display(p)
      const ac = actions(view, {units: "screen"})

      for (const _ of range(0, 10)) {
        await ac.scroll_down(xy(100, 100))
        await view.ready
      }
    })
  })

  describe("in issue #14013", () => {
    async function test(fn: (p: Figure) => GlyphRenderer) {
      const p = fig([300, 150])

      p.x_range = Range1d.create({start: 0, end: 1000})
      p.y_range = Range1d.create({start: -1000, end: 1000})

      // Set the second Y axis range to be offset from the primary Y axis range
      p.extra_y_ranges = {
        y_range2: Range1d.create({start: 250, end: -750}),
      }

      p.add_layout(LinearAxis.create({y_range_name: "y_range2"}), "left")

      const gr = fn(p)
      gr.y_range_name = "y_range2"

      const {view} = await display(p)

      const [sx0, sx1] = view.frame.x_scale.r_compute(500, 500)
      const [sy0, sy1] = view.frame.y_scale.r_compute(-500, 550)

      await actions(view, {units: "screen"}).pan(xy(sx0, sy0), xy(sx1, sy1))
    }

    const coords = [[100, 0], [900, 0], [900, -500], [100, -500]]
    const xs = coords.map(([x, _]) => x)
    const ys = coords.map(([_, y]) => y)

    it("doesn't allow to respect secondary ranges when masking data in Patches glyph", async () => {
      await test((p) => p.patches([xs], [ys]))
    })

    it("doesn't allow to respect secondary ranges when masking data in MultiPolygons glyph", async () => {
      await test((p) => p.multi_polygons([[[xs]]], [[[ys]]]))
    })
  })

  describe("in issue #14068", () => {
    it("doesn't allow update of GridPlot.children", async () => {
      const p0 = fig([200, 200])
      p0.scatter({x: 1, y: 1, size: 10, color: "red"})
      const p1 = fig([200, 200])
      p1.scatter({x: 1, y: 1, size: 20, color: "green"})
      const p2 = fig([200, 200])
      p2.scatter({x: 1, y: 1, size: 30, color: "blue"})
      const p3 = fig([200, 200])
      p3.scatter({x: 1, y: 1, size: 40, color: "yellow"})
      const p4 = fig([200, 200])
      p4.scatter({x: 1, y: 1, size: 50, color: "purple"})

      const gp = GridPlot.create({
        children: [
          [p0, 0, 0],
          [p1, 0, 1],
          [p2, 1, 0],
          [p3, 1, 1],
        ],
        toolbar_location: null,
      })
      const {view} = await display(gp, [600, 600])

      gp.children = [
        [p0, 0, 0],
        [p3, 1, 1],
        [p4, 2, 2],
      ]
      await view.ready
    })
  })

  describe("in issue #13566", () => {
    function expect_legend_layout(view: FigureView, legend_view: LegendView): void {
      const bbox = bounding_box(legend_view.el).relative_to(bounding_box(view.canvas.el))
      expect(legend_view.bbox).to.be.equal(bbox)
      expect_not_null(legend_view.layout)
      expect(legend_view.layout.bbox.width).to.be.equal(round(bbox.width + 2*legend_view.model.margin))
    }

    it("doesn't allot to recompute the layout when dimensions of Legend change", async () => {
      const p = fig([400, 200])
      const scatter = p.scatter([1, 2, 3], [1, 2, 3], {size: 20})

      const legend = Legend.create({
        items: [
          LegendItem.create({label: "Short label", renderers: [scatter]}),
        ],
      })
      p.add_layout(legend, "left")

      const {view} = await display(p)

      const legend_view = view.owner.get_one(legend)
      const before = round(legend_view.bbox.width)
      const frame_left = view.frame.bbox.left

      legend.items[0].label = "Long ....... label"
      await view.ready

      expect_legend_layout(view, legend_view)
      expect(view.frame.bbox.left - frame_left).to.be.equal(round(legend_view.bbox.width) - before)
    })

    it("doesn't allot to recompute the layout when a Legend without margin grows", async () => {
      const p = fig([600, 200])
      const scatter = p.scatter([1, 2, 3], [1, 2, 3], {size: 20})

      const legend = Legend.create({
        items: [
          LegendItem.create({label: "Short", renderers: [scatter]}),
        ],
        margin: 0,
      })
      p.add_layout(legend, "left")

      const {view} = await display(p)
      const legend_view = view.owner.get_one(legend)
      const before = bounding_box(legend_view.el).width
      const frame_left = view.frame.bbox.left

      legend.items[0].label = "A very much longer legend label than before"
      await view.ready

      // the side panel derives its width from the legend, so the legend must
      // stay free to grow along that axis
      expect(bounding_box(legend_view.el).width).to.be.above(before)
      expect_legend_layout(view, legend_view)
      expect(view.frame.bbox.left - frame_left).to.be.equal(round(legend_view.bbox.width) - round(before))
    })
  })

  describe("in issue #14153", () => {
    it("doesn't allow correctly position ScaleBar annotation", async () => {
      const p = fig([400, 200], {toolbar_location: "above"})
      p.scatter([1, 2, 3], [1, 2, 3], {size: 20})

      const scale_bar = ScaleBar.create({
        margin: 0,
        padding: 0,
        range: p.x_range,
        orientation: "horizontal",
        location: "bottom_right",
      })
      p.add_layout(scale_bar)

      await display(p)
    })
  })

  describe("in issue #14168", () => {
    it("doesn't allow to add multiple TileRenderer instances to a plot", async () => {
      const osm = TileRenderer.create({tile_source: osm_source.clone()})
      const esri = TileRenderer.create({tile_source: esri_source.clone(), alpha: 0.4})

      const p = fig([300, 200], {
        x_range: [-2000000, 6000000],
        y_range: [-1000000, 7000000],
        x_axis_type: "mercator",
        y_axis_type: "mercator",
        renderers: [osm, esri],
      })

      await display(p)
    })
  })

  describe("in issue #14120", () => {
    type FooAttrs = p.AttrsOf<FooProps>

    type FooProps = Model.Props & {
      value: p.Property<number>
    }

    interface Foo extends FooAttrs {}

    class Foo extends Model {
      declare properties: FooProps

      constructor(attrs?: Partial<FooAttrs>) {
        super(attrs)
      }

      static {
        this.define<FooProps>(({Float}) => ({
          value: [ Float ],
        }))
      }
    }

    it("doesn't allow updates when properties of ValueOf change", async () => {
      const obj = Foo.create({value: 127})
      const val = ValueOf.create({obj, attr: "value"})

      const html = HTML.create({html: ["Value of <tt>Foo.value</tt> is <b>", val, "<b/>"]})
      const pane = Pane.create({elements: [html]})
      const {view} = await display(pane, [200, 50])

      obj.value = 128
      await view.ready
    })
  })

  describe("in issue #14310", () => {
    it("doesn't allow Axis background to have a hatch pattern", async () => {
      const p = fig([200, 200])
      p.scatter([1, 2, 3], [1, 2, 3], {size: 20, color: ["red", "green", "blue"]})

      p.xaxis.background_hatch_pattern = "/"
      p.xaxis.background_hatch_color = "pink"

      p.yaxis.background_hatch_pattern = "\\"
      p.yaxis.background_hatch_color = "purple"

      await display(p)
    })
  })

  describe("in issue #14246", () => {
    it("doesn't allow to correctly update Toolbar after changing Tool visiblity", async () => {
      const pan = PanTool.create()
      const box_select = BoxSelectTool.create()
      const wheel_zoom = WheelZoomTool.create()
      const undo = UndoTool.create()
      const redo = RedoTool.create()
      const reset = ResetTool.create()
      const hover = HoverTool.create()
      const tools = [pan, box_select, wheel_zoom, undo, redo, reset, hover]
      const toolbar = Toolbar.create({tools})

      const plot = fig([200, 200], {toolbar, toolbar_location: "above"})
      plot.scatter([1, 2, 3], [1, 2, 3], {size: 20, color: ["red", "green", "blue"]})

      const {view} = await display(plot)

      undo.visible = false
      redo.visible = false
      reset.visible = false
      await view.ready

      wheel_zoom.visible = false
      reset.visible = true
      await view.ready
    })
  })

  describe("in issue #14265", () => {
    it("doesn't allow to correctly drawImage in SVG backend with transform and clip-path", async () => {
      const plot = fig([200, 200], {output_backend: "svg"})
      plot.line([1, 2, 3, 4, 5], [6, 7, 2, 4, 5], {line_width: 2, legend_label: "Temp.", color: "#ff0000"})
      plot.scatter([1, 2, 3, 4, 5], [6, 7, 2, 4, 5], {line_width: 2, legend_label: "Temp.", color: "#ff0000"})
      plot.line([1, 2, 3, 4, 5], [3, 4, 1, 6, 15], {line_width: 2, legend_label: "Other.", color: "#0000ff"})
      plot.scatter([1, 2, 3, 4, 5], [3, 4, 1, 6, 15], {line_width: 2, legend_label: "Other.", color: "#0000ff"})

      const html = HTML.create({html: "", style: {width: "200px", height: "200px"}})
      const pane = Pane.create({elements: [html]})

      const {view} = await display(row([plot, pane]), [400, 200])

      const pv = view.owner.get_one(plot)
      const blob = await pv.export().to_blob()
      html.html = await blob.text()
      await view.ready
    })
  })

  describe("in issue #14280", () => {
    it("triggers JS error when adding tile without defining range", async () => {
      const osm = TileRenderer.create({tile_source: osm_source.clone()})

      const p0 = fig([300, 200], {
        x_range: DataRange1d.create(),
        y_range: DataRange1d.create(),
        x_axis_type: "mercator",
        y_axis_type: "mercator",
      })

      const {view} = await display(p0)

      p0.renderers = [osm]

      await view.ready
    })
  })

  describe("in issue #14207", () => {
    it("has zoom in when visibility changes", async () => {
      const osm = TileRenderer.create({tile_source: osm_source.clone()})

      const p0 = fig([300, 200], {
        x_range: [-2000000, 6000000],
        y_range: [-1000000, 7000000],
        x_axis_type: "mercator",
        y_axis_type: "mercator",
        sizing_mode: "stretch_height",
        renderers: [osm],
      })

      const sw0 = Switch.create({active: false})
      const s0 = Select.create({
        value: "foo",
        options: ["foo", "baz"],
        sizing_mode: "fixed",
        visible: false,
      })

      const col1 = Column.create({children: [p0], sizing_mode: "stretch_height"})
      const col2 = Column.create({children: [sw0, s0], sizing_mode: "stretch_both"})
      const layout = Row.create({children: [col1, col2], sizing_mode: "stretch_both"})

      const {view} = await display(layout, [400, 500])
      const select_view = view.owner.get_one(s0)

      s0.visible = true
      // The visibility update invalidates the root layout synchronously after
      // the Select's deferred CSS update. Don't join unrelated tile requests
      // through the root view's readiness chain.
      await select_view.ready

      expect(p0.y_range.start).to.be.similar(-4033457.249070633)
      expect(p0.y_range.end).to.be.similar(10033457.249070633)
    })
  })

  describe("in issue #14422", () => {
    it.scale(3)("doesn't allow to correctly export image with Legend annotation with scaling", async () => {
      const plot = fig([200, 200])
      plot.line([1, 2, 3, 4, 5], [6, 7, 2, 4, 5], {line_width: 2, legend_label: "Temp.", color: "#ff0000"})
      plot.scatter([1, 2, 3, 4, 5], [6, 7, 2, 4, 5], {line_width: 2, legend_label: "Temp.", color: "#ff0000"})
      plot.line([1, 2, 3, 4, 5], [3, 4, 1, 6, 15], {line_width: 2, legend_label: "Other.", color: "#0000ff"})
      plot.scatter([1, 2, 3, 4, 5], [3, 4, 1, 6, 15], {line_width: 2, legend_label: "Other.", color: "#0000ff"})

      const canvas = document.createElement("canvas")
      canvas.width = 200
      canvas.height = 200

      const html = HTML.create({html: canvas, style: {width: "200px", height: "200px"}})
      const pane = Pane.create({elements: [html]})

      const {view} = await display(row([plot, pane]), [400, 200])

      const pv = view.owner.get_one(plot)
      const blob = await pv.export().to_blob()
      const ctx = canvas.getContext("2d")!
      const url = URL.createObjectURL(blob)
      const image = await load_image(url)
      ctx.drawImage(image, 0, 0, 200, 200)
    })
  })

  describe("in issue #14442", () => {
    it("doesn't allow to correctly render Legend with inactive items", async () => {
      const x = np.linspace(0, 4*np.pi, 50)
      const y = np.sin(x)

      const p = fig([200, 200])

      const r0 = p.scatter(x, y)
      r0.muted = true
      const r1 = p.line(x, y)
      r1.muted = true

      const r2 = p.line(x, f`2*${y}`, {line_dash: [4, 4], line_color: "orange", line_width: 2})
      r2.muted = true

      const r3 = p.scatter(x, f`3*${y}`, {marker: "square", fill_color: null, line_color: "green"})
      const r4 = p.line(x, f`3*${y}`, {line_color: "green"})

      const legend = Legend.create({
        items: [
          LegendItem.create({label: "sin(x)",   renderers: [r0, r1]}),
          LegendItem.create({label: "2*sin(x)", renderers: [r2]}),
          LegendItem.create({label: "3*sin(x)", renderers: [r3, r4]}),
        ],
        location: "top_right",
        click_policy: "mute",
      })
      p.add_layout(legend)

      await display(p)
    })
  })

  describe("in issue #14458", () => {
    it("doesn't allow to update layout children without removing them from DOM", async () => {
      function f(color: Color) {
        const p = fig([200, 200])
        p.scatter([1, 2, 3], [1, 2, 3], {size: 30, color})
        return p
      }

      const layout = Row.create({
        children: [f("red"), f("green"), f("blue"), f("yellow"), f("purple")],
      })
      const {view} = await display(layout)

      function figs() {
        return [...view.shadow_el.children].filter((el) => el.classList.contains("bk-Figure"))
      }

      const pre_update = figs()
      layout.children = reversed(layout.children)
      await view.ready
      const post_update = figs()

      expect(reversed(pre_update)).to.be.equal(post_update)
    })
  })

  describe("in issue #14451", () => {
    describe("doesn't allow to correctly position Legend annotation in side panel", () => {
      function make(location: Location, options?: {multiple: boolean}) {
        const x = np.linspace(0, 4*np.pi, 50)
        const y = np.sin(x)

        const p = figure({frame_width: 250, frame_height: 250, toolbar_location: location})

        const r0 = p.scatter(x, y)
        const r1 = p.line(x, y)

        const r2 = p.line(x, f`2*${y}`, {line_dash: [4, 4], line_color: "orange", line_width: 2})

        const r3 = p.scatter(x, f`3*${y}`, {marker: "square", fill_color: null, line_color: "green"})
        const r4 = p.line(x, f`3*${y}`, {line_color: "green"})

        const legend = Legend.create({
          items: [
            LegendItem.create({label: "sin(x)",   renderers: [r0, r1]}),
            LegendItem.create({label: "2*sin(x)", renderers: [r2]}),
            LegendItem.create({label: "3*sin(x)", renderers: [r3, r4]}),
          ],
          location: "center",
          margin: 0,
          click_policy: "mute",
        })
        p.add_layout(legend, location)

        if (options?.multiple ?? false) {
          const legend = Legend.create({
            items: [
              LegendItem.create({label: "sin(x)", renderers: [r0, r1]}),
            ],
            location: "center",
            margin: 0,
            click_policy: "mute",
          })
          p.add_layout(legend, location)
        }

        return p
      }
      it("above", async () => {
        await display(make("above"), [350, 450])
      })
      it("below", async () => {
        await display(make("below"), [350, 450])
      })
      it("left", async () => {
        await display(make("left"), [450, 300])
      })
      it("right", async () => {
        await display(make("right"), [450, 300])
      })

      it("above with multiple legends", async () => {
        await display(make("above", {multiple: true}), [350, 500])
      })
      it("below with multiple legends", async () => {
        await display(make("below", {multiple: true}), [350, 500])
      })
      it("left with multiple legends", async () => {
        await display(make("left", {multiple: true}), [500, 300])
      })
      it("right with multiple legends", async () => {
        await display(make("right", {multiple: true}), [500, 300])
      })
    })

    it("doesn't allow to keep toolbar visible if renderers change", async () => {
      const p = fig([200, 200], {toolbar_location: "right"})
      p.scatter([1, 2, 3], [1, 2, 3], {color: "red"})

      const {view} = await display(p)

      p.scatter([1, 2, 3], [2, 3, 4], {color: "blue"})
      await view.ready

      p.scatter([1, 2, 3], [3, 4, 5], {color: "green"})
      await view.ready
    })
  })

  describe("in issue #12430", () => {
    it("doesn't correctly show selected indices of Step glyph", async () => {
      const source = ColumnDataSource.create({
        data: {
          x0: [0, 1, 2, 3, 4, 5, 6],
          x1: [0, 1, 2, 3, 4, 5, 6],
          x2: [0, 1, 2, 3.25, 4, 5, 6],
          y0: [0.2, 1.2, 1.5, 2.0, 1.5, 1.0, 0.0],
          y1: [0.1, 1.1, 1.4, 1.9, 1.6, 1.1, 0.1],
          y2: [0.0, 1.0, 1.3, 1.8, 1.7, 1.2, 0.2],
        },
      })

      function p(output_backend: OutputBackend) {
        const p = fig([200, 300], {output_backend, title: output_backend})
        p.step({x: {field: "x0"}, y: {field: "y0"}, source, line_width: 5, line_cap: "round", mode: "before", line_color: "red"})
        p.step({x: {field: "x1"}, y: {field: "y1"}, source, line_width: 5, line_cap: "round", mode: "center", line_color: "green"})
        p.step({x: {field: "x2"}, y: {field: "y2"}, source, line_width: 5, line_cap: "round", mode: "after", line_color: "blue"})
        return p
      }
      source.selected.indices = [0, 1, 5, 6]
      await display(row([p("canvas"), p("svg"), p("webgl")]))
    })
  })

  describe("in issue #13616", () => {
    it("doesn't reset value when picker is closed mid selection", async () => {
      const d0 = "2023-01-18"
      const d1 = "2023-01-23"
      const obj = DateRangePicker.create({value: [d0, d1], width: 400})
      const {view} = await display(obj, [600, 500])
      await open_picker(view)
      const days_el = view.shadow_el.querySelectorAll<HTMLElement>(".flatpickr-day")
      expect_not_null(days_el)
      await view.ready
      await mouse_click(days_el[2])
      await view.ready
      view.picker.close()
      expect(obj.value).to.be.equal(null)
    })
  })

  describe("in issue #14503", () => {
    it("doesn't keep picked datetime value after closing", async () => {
      const d0 = "2023-01-23 08:30"
      const obj = DatetimePicker.create({value: d0, width: 400})
      const {view} = await display(obj, [600, 500])
      await open_picker(view)
      const days_el = view.shadow_el.querySelectorAll<HTMLElement>(".flatpickr-day")
      expect_not_null(days_el)
      await view.ready
      await mouse_click(days_el[2])
      await view.ready
      view.picker.close()
      expect(obj.value).to.not.be.equal(null)
    })
  })

  describe("in issue #12994", () => {
    it("doesn't render patch for certain inputs", async () => {
      const p = fig([200, 200])
      const N = 15000
      const _x = linspace(0, 1000, N)
      const x = [..._x, ..._x]
      const y = Array(x.length).fill(0)

      p.patch(x, y)

      await display(p, [350, 250])
    })
  })

  describe("in issue #14536", () => {
    it("doesn't allow a responsive overflowing child layout to fit into the parent flex container", async () => {
      const html = Pane.create({elements: [
        HTML.create({html: `
          <div style="display: flex; flex-direction: row; width: 300px; height: 50px; background-color: pink;">
            <div style="height: 25px; background-color: red; ">Aaaaaaaaaaaaaa</div>
            <div style="height: 25px; background-color: green; ">Baaaaaaaaaaaaa</div>
            <div style="height: 25px; background-color: blue; ">Caaaaaaaaaaaaa</div>
            <div style="height: 25px; background-color: yellow; flex: 1; min-width: 0">Daaaaaaaaaaaaa</div>
          </div>
        `}),
      ]})

      const text = (content: string) => HTML.create({html: content, style: {display: "inline"}})

      const s0 = Spacer.create({width_policy: "auto", height_policy: "fixed", height: 25, styles: Styles.create({background_color: "red"}), elements: [text("Aaaaaaaaaaaaaa")]})
      const s1 = Spacer.create({width_policy: "auto", height_policy: "fixed", height: 25, styles: Styles.create({background_color: "green"}), elements: [text("Baaaaaaaaaaaaa")]})
      const s2 = Spacer.create({width_policy: "auto", height_policy: "fixed", height: 25, styles: Styles.create({background_color: "blue"}), elements: [text("Caaaaaaaaaaaaa")]})
      const s3 = Spacer.create({width_policy: "min",  height_policy: "fixed", height: 25, styles: Styles.create({background_color: "yellow"}), elements: [text("Daaaaaaaaaaaaa")]})

      const row = Row.create({children: [s0, s1, s2, s3], width: 300, height: 50, sizing_mode: "fixed", styles: Styles.create({background_color: "pink"})})

      const both = Pane.create({
        elements: [
          text("HTML:"), html,
          text("Layout:"), row,
        ],
      })

      await display(both, [350, 200])
    })
  })

  describe("in issue #14520", () => {
    it("doesn't allow BoxAnnotation to support categorical coordinates", async () => {
      const p = fig([300, 200], {y_range: ["A", "B", "C", "D", "E", "F"]})

      const box = BoxAnnotation.create({bottom: "B", top: "D", fill_alpha: 0.2, fill_color: "green"})
      p.add_layout(box)

      p.scatter({
        x: [0, 10, 20, 30, 40, 50],
        y: ["A", "B", "C", "D", "E", "F"],
        marker: "circle",
        size: 10,
      })

      await display(p)
    })
  })

  describe("in issue #14602", () => {
    it("doesn't allow to correctly export plots with inner plots", async () => {
      const plot = fig([200, 200])
      const cr = plot.circle({x: [1, 2, 3], y: [1, 2, 3], radius: [0.2, 0.3, 0.4]})
      const size_bar = SizeBar.create({renderer: cr, orientation: "horizontal", width: "max", glyph_fill_alpha: 0.8, border_line_color: "violet"})
      plot.add_layout(size_bar, "below")

      const canvas = document.createElement("canvas")
      canvas.width = 200
      canvas.height = 200

      const html = HTML.create({html: canvas, style: {width: "200px", height: "200px"}})
      const pane = Pane.create({elements: [html]})

      const {view} = await display(row([plot, pane]), [400, 200])

      const pv = view.owner.get_one(plot)
      await pv.ready
      const blob = await pv.export().to_blob()
      const ctx = canvas.getContext("2d")!
      const url = URL.createObjectURL(blob)
      const image = await load_image(url)
      ctx.drawImage(image, 0, 0, 200, 200)
    })
  })

  describe("in issue #14549", () => {
    // TODO This test can produce to marginally different states, that cause
    // tests to fail at random. Re-enable this when vDOM migration and layout
    // redesign are completed.
    it.skip("doesn't prevent hover action upon bbox change", async () => {
      const n = 1000
      const x = linspace(0, 20, n)
      const y = x

      const div = Div.create({text: "some text"})
      const source = ColumnDataSource.create({data: {x, y}})

      function hover_cb(_model: HoverTool, options: {index: Selection}) {
        const {index} = options
        const idx = index.line_indices
        const _y_data = source.get_column("y")!
        const _y = subselect(_y_data, idx)[0]

        const y = new Intl.NumberFormat("en-IN", {
          minimumFractionDigits: 1,
          maximumFractionDigits: 2,
        }).format(_y)

        div.text = `${y}`
      }

      const hover = HoverTool.create({
        mode: "vline",
        tooltips: [
          ["i",  "$index"],
          ["sx", "$sx"   ],
          ["sy", "$sy"   ],
        ],
        callback: hover_cb,
      })
      const wheel_pan = WheelPanTool.create({dimension: "width"})

      const p = fig([200, 200], {
        title: "hover",
        tools: [hover, wheel_pan],
        active_scroll: wheel_pan,
        sizing_mode: "stretch_both",
      })
      p.line({x: {field: "x"}, y: {field: "y"}, color: "red", source})

      const {view} = await display(row([div, p], {sizing_mode: "stretch_both"}))

      const pv0 = view.owner.get_one(p)

      const actions0 = new PlotActions(pv0)
      await actions0.hover(xy(0, 0))
      await actions0.scroll(xy(0, 0), 250)

      view.invalidate_layout() // TODO remove this when pure CSS layout is implemented
      await view.ready
    })
  })

  describe("in issue #14750", () => {
    it("doesn't allow to render Block glyph with reversed axes", async () => {
      const xdata = [1, 2, 3]
      const ydata = [1, 2, 3]

      const range_original = Range1d.create({start: -0.5, end: 4.5})
      const range_reversed = Range1d.create({start: 4.5, end: -0.5})

      function _fig(x_range: Range1d, y_range: Range1d) {
        const p = fig([200, 200], {x_range, y_range})
        p.block({x: xdata, y: ydata, width: 1, height: 1})
        return p
      }

      const fig0 = _fig(range_original, range_original)
      const fig1 = _fig(range_original, range_reversed)
      const fig2 = _fig(range_reversed, range_original)
      const fig3 = _fig(range_reversed, range_reversed)

      await display(grid([[fig0, fig1], [fig2, fig3]]))
    })
  })

  describe("in issue #14417", () => {
    it("allows scrolling tab headers when there are many tabs", async () => {
      const tab_panels = []
      for (let i = 0; i < 20; i++) {
        const p = fig([200, 200])
        p.scatter([1, 2, 3, 4, 5], [i+1, i+2, i+3, i+4, i+5], {size: 20, color: "navy", alpha: 0.5})
        tab_panels.push(TabPanel.create({child: p, title: `Tab ${i + 1}`}))
      }

      const tabs = Tabs.create({tabs: tab_panels, width: 400, height: 300, tabs_location: "above"})
      const {view} = await display(tabs, [450, 350])

      const headers_wrapper_el = view.shadow_el.querySelector("[role=tablist]")
      expect_not_null(headers_wrapper_el)

      const wrapper_styles = window.getComputedStyle(headers_wrapper_el)
      expect(wrapper_styles.overflowX).to.be.equal("auto")

      const has_scroll = headers_wrapper_el.scrollWidth > headers_wrapper_el.clientWidth
      expect(has_scroll).to.be.true
    })

    it("supports scrollable headers for vertical tabs", async () => {
      const tab_panels = []
      for (let i = 0; i < 20; i++) {
        const p = fig([200, 200])
        p.scatter([1, 2, 3], [4, 5, 6], {size: 20, color: "blue"})
        tab_panels.push(TabPanel.create({child: p, title: `Long Tab Name ${i + 1}`}))
      }

      const tabs = Tabs.create({tabs: tab_panels, width: 450, height: 350, tabs_location: "left"})
      const {view} = await display(tabs, [500, 400])

      const headers_wrapper_el = view.shadow_el.querySelector("[role=tablist]")
      expect_not_null(headers_wrapper_el)

      const wrapper_styles = window.getComputedStyle(headers_wrapper_el)
      expect(wrapper_styles.overflowY).to.be.equal("auto")
    })
  })

  describe("in issue #14491", () => {
    it("doesn't update legend item alpha when glyph visibility changes", async () => {
      const p = fig([200, 200])
      const s1 = p.scatter({x: 1, y: 1, size: 30, marker: "diamond", legend_label: "diamond", color: "red"})
      p.scatter({x: 2, y: 1, size: 30, marker: "square", legend_label: "square"})
      p.legend.click_policy = "hide"

      const {view} = await display(p)

      s1.visible = false

      await view.ready
    })
  })

  describe("in issue #14665", () => {
    it("triggers call stack size error for certain inputs", async () => {
      const p = fig([200, 200])
      const N = 30000
      const x = range(0, N)
      const y = Array(N).fill(0)
      y[0] = 1
      y[N-1] = 1

      p.scatter(x, y)

      await display(p, [350, 250])
    })
  })

  describe("in issue #15004", () => {
    it("doesn't allow to recalculate layout when min_border property is changed", async () => {
      const p = fig([400, 400], {
        min_border: 0,
      })
      p.scatter([1, 2, 3], [1, 2, 3])
      const {view} = await display(p)
      const plot_view = view.owner.get_one(p)
      const initial_width = plot_view.frame.bbox.width
      p.min_border = 100
      await view.ready
      const new_width = plot_view.frame.bbox.width
      expect(new_width).to.be.below(initial_width)
    })
  })

  describe("in issue #8787", () => {
    it("doesn't show hover for multi line when values decrease", async () => {
      const source = ColumnDataSource.create({data: {xs: [[-1, -2, -3]], ys: [[1, 2, 1]]}})
      const p = fig([200, 200])
      const ml = p.multi_line({xs: {field: "xs"}, ys: {field: "ys"}, line_width: 5, hover_line_color: "red", source})

      p.add_tools(HoverTool.create({tooltips: null, renderers: [ml], mode: "vline"}))

      const {view} = await display(p)

      const pv0 = view.owner.get_one(p)

      const actions0 = new PlotActions(pv0)
      await actions0.hover(xy(-2, 1.5))

      await view.ready
    })
  })

  describe("in issue #14218", () => {
    it("allows RangeTool with start gesture pan and PanTool to be active at the same time", async () => {
      const range_tool = RangeTool.create({
        x_range: Range1d.create({start: 2, end: 4}),
        start_gesture: "pan",
      })
      const p = fig([400, 200], {tools: ["pan", range_tool], toolbar_location: "above"})
      const random = new Random(1)
      const x = random.floats(100, 0, 9)
      const y = random.floats(100, 0, 1)
      p.scatter(x, y, {size: 10})
      await display(p)
    })

    it("should respect active setting", async () => {
      const range_tool = RangeTool.create({
        x_range: Range1d.create({start: 1, end: 2}),
        start_gesture: "pan",
      })
      const box_zoom_tool = BoxZoomTool.create()
      const p = fig([400, 200], {tools: ["pan", range_tool, box_zoom_tool], toolbar_location: "above"})
      const random = new Random(1)
      const x = random.floats(100, 0, 9)
      const y = random.floats(100, 0, 1)
      p.scatter(x, y, {size: 10})
      p.toolbar.active_drag = range_tool
      await display(p)
    })
  })

  describe("in issue #15015", () => {
    it("doesn't show updates to num_minor_ticks", async () => {
      const p = fig([200, 200], {x_range: [0, 5], y_range: [0, 5]})
      const {view} = await display(p)
      const {ticker} = p.yaxis
      assert(ticker instanceof ContinuousTicker)
      ticker.num_minor_ticks = 0
      await view.ready
    })
  })

  describe("in issue #15031", () => {
    it("doesn't show correct tick label when scientific notation is disabled", async () => {
      const p = figure({x_range: [0, 1e-5], y_range: [0, 1e-5], width: 350, height: 350})
      p.line({x: [0, 1e-5], y: [0, 1e-5], color: "black", line_width: 4})
      const {view} = await display(p)
      const x_formatter = p.xaxis.formatter
      const y_formatter = p.yaxis.formatter
      assert(x_formatter instanceof BasicTickFormatter)
      assert(y_formatter instanceof BasicTickFormatter)
      x_formatter.use_scientific = false
      y_formatter.use_scientific = false
      await view.ready
    })

    it("doesn't show correct tick labels when scientific notation is toggled repeatedly", async () => {
      const p = figure({x_range: [0, 1e-5], y_range: [0, 1e-5], width: 350, height: 350})
      p.line({x: [0, 1e-5], y: [0, 1e-5], color: "black", line_width: 4})
      const {view} = await display(p)
      const x_formatter = p.xaxis.formatter
      const y_formatter = p.yaxis.formatter
      assert(x_formatter instanceof BasicTickFormatter)
      assert(y_formatter instanceof BasicTickFormatter)
      x_formatter.use_scientific = false
      y_formatter.use_scientific = false
      await view.ready
      x_formatter.use_scientific = true
      y_formatter.use_scientific = true
      await view.ready
    })
  })

  describe("in issue #15123", () => {
    it("doesn't allow to render the content of all columns in DataTable with autosize_mode='fit_columns'", async () => {
      const source = ColumnDataSource.create({
        data: {
          dates:     [1393632000000, 1393718400000, 1393804800000],  // 2014-03-{01,02,03} as ms
          downloads: [10, 20, 30],
        },
      })

      const columns = [
        TableColumn.create({field: "dates",     title: "Date",      formatter: DateFormatter.create(), width: 80}),
        TableColumn.create({field: "downloads", title: "Downloads",                                 width: 80}),
      ]

      const table = DataTable.create({
        source,
        columns,
        width: 200,
        height: 280,
        autosize_mode: "fit_columns",
      })

      await display(table, [200, 280])
    })
  })

  describe("in issue #13859", () => {
    it("doesn't show updates of ColumnDataSource in DataTable", async () => {
      const source = ColumnDataSource.create({
        data: {x: ["init"]},
      })

      const columns = [
        TableColumn.create({field: "x", title: "x"}),
      ]

      const table = DataTable.create({
        source,
        columns,
        autosize_mode: "fit_columns",
        width: 400,
        height: 300,
      })

      const {view} = await display(table)
      source.data = {x: ["a"]}
      await view.ready
    })
  })

  describe("in issue #13244", () => {
    it("doesn't render DataTable when an IndexedSubset with BooleanFilter is shared with a plot that renders first", async () => {
      const source = ColumnDataSource.create({data: {
        x: [1, 2, 3, 4, 5],
        y: [10, 11, 12, 13, 14],
      }})

      const view = IndexedSubset.create({filter: BooleanFilter.create({booleans: [true, true, false, true, false]})})

      const table = DataTable.create({
        source,
        view,
        columns: [TableColumn.create({field: "x", title: "X", width: 150})],
        width: 200,
        height: 200,
      })

      const p = figure({width: 200, height: 200})
      p.scatter({field: "x"}, {field: "y"}, {source, view})

      await display(Row.create({children: [Column.create({children: [table]}), p]}), [450, 250])
    })
  })
  describe("in PR #15184", () => {
    it("should maintain consistent tab widths regardless of the active tab", async () => {
      const p1 = () => TabPanel.create({title: "Short", child: Div.create({text: "Tab 1"})})
      const p2 = () => TabPanel.create({title: "Very Long Tab Title", child: Div.create({text: "Tab 2"})})

      const tabs0 = Tabs.create({tabs: [p1(), p2()], active: 0})
      const tabs1 = Tabs.create({tabs: [p1(), p2()], active: 1})

      await display(Column.create({children: [tabs0, tabs1]}), [500, 500])
    })
  })

  describe("in issue #15026", () => {
    it("ArrowHead properties not updating from JS callbacks", async () => {
      const p = fig([200, 200], {x_range: [0, 2], y_range: [0, 2]})
      const arrow_head = OpenHead.create({line_color: "blue", size: 20, line_width: 2})
      p.arrow({end: arrow_head, x_start: 0.5, y_start: 0.5, x_end: 1.5, y_end: 1.5})

      const {view} = await display(p)

      arrow_head.line_color = "red"
      arrow_head.line_width = 5

      await view.ready
    })
  })

  describe("in issue #14565", () => {
    it("doesn't allow to correctly remove items from a DataTable", async () => {
      const source = ColumnDataSource.create({data: {my_col: ["a", "b", "c", "d", "e"]}})
      const columns = [
        TableColumn.create({field: "my_col", title: "My Column"}),
      ]

      const table = DataTable.create({source, columns})
      const {view} = await display(table)

      source.selected.indices = [0, 3, 4]
      source.data = {my_col: ["a", "b", "c", "d"]}
      await view.ready
    })
  })

  describe("in issue #13857", () => {
    function make_table() {
      const source = ColumnDataSource.create({
        data: {
          name:   ["Alice", "Bob", "Carol"],
          salary: [50000,   70000,  90000],
          bonus:  [1000,    2000,   3000],
        },
      })

      const col_name   = TableColumn.create({field: "name",   title: "Name",   width: 150})
      const col_salary = TableColumn.create({field: "salary", title: "Salary", width: 150})
      const col_bonus  = TableColumn.create({field: "bonus",  title: "Bonus",  width: 150})

      const table = DataTable.create({
        source,
        columns: [col_name, col_salary],
        width: 600,
        height: 200,
      })

      return {table, col_name, col_salary, col_bonus}
    }

    it("doesn't hide a column appended after construction when visible is set to false", async () => {
      const {table, col_bonus} = make_table()
      const {view} = await display(table, [620, 220])

      table.columns = [...table.columns, col_bonus]
      await view.ready

      col_bonus.visible = false
      await view.ready
    })

    it("doesn't show a hidden column appended after construction when visible is set back to true", async () => {
      const {table, col_bonus} = make_table()
      const {view} = await display(table, [620, 220])

      table.columns = [...table.columns, col_bonus]
      await view.ready

      col_bonus.visible = false
      await view.ready

      col_bonus.visible = true
      await view.ready
    })
  })

  describe("in issue #15121", () => {
    it("doesn't allow to correctly render time stamps with the format TIMESTAMP", async () => {
      const indices = range(0, 5)
      const source = ColumnDataSource.create({
        data: {
          dates: indices.map((i) => `1970-01-${i + 1}`),
          downloads: indices,
        },
      })

      const columns = [
        TableColumn.create({field: "dates", title: "Date", formatter: DateFormatter.create({format: "TIMESTAMP"})}),
        TableColumn.create({field: "downloads", title: "Downloads"}),
      ]

      const table = DataTable.create({source, columns, width: 300, height: 400})
      await display(table, [350, 450])
    })
  })

  describe("in issue #15120", () => {
    it("doesn't allow to render a Plot when Axis.fixed_location points to nowhere", async () => {
      const plot = fig([200, 200])
      plot.scatter([1, 3, 5, 7], [2, 5, 3, 8], {size: 12})
      const axis = LinearAxis.create({fixed_location: "nowhere"})
      plot.add_layout(axis, "below")

      const output = await async_trap(async () => {
        await display(plot)
      })
      expect(output.warn.includes("cannot determine location of axis based on its fixed_location")).to.be.true
    })
  })

  describe("in issue #15159", () => {
    it("doesn't autosize individual columns in DataTable with autosize_mode='fit_viewport'", async () => {
      const source = ColumnDataSource.create({
        data: {
          short: ["a", "b", "c"],
          long: [
            "a much much much longer piece of text here",
            "another quite long piece of text as well",
            "yet another rather lengthy string of text",
          ],
          number: [1, 2, 3],
        },
      })

      const columns = [
        TableColumn.create({field: "short", title: "Short"}),
        TableColumn.create({field: "long", title: "Long"}),
        TableColumn.create({field: "number", title: "Number"}),
      ]

      const table = DataTable.create({
        source,
        columns,
        width: 800,
        height: 200,
        width_policy: "fixed",
        autosize_mode: "fit_viewport",
      })

      await display(table, [1000, 250])
    })
  })

  describe("in issue #15119", () => {
    it("doesn't render if desired_tick_numbers are too large", async () => {
      const p = fig([200, 200])
      p.xaxis.ticker = BasicTicker.create({desired_num_ticks: 100000000000000000000000000000})
      p.scatter([1, 3, 5, 7], [2, 5, 3, 8], {size: 12})

      const output = await async_trap(async () => {
        await display(p)
      })
      expect(output.error.includes("Caught a structural array size limit error, not an JS engine-wide out-of-memory error:")).to.be.true
      expect(
        output.warn.includes(
          "Caught an error calculating the ticks for 1e+29 desired_num_ticks and 5 num_minor_ticks. The default values are used instead.",
        ),
      ).to.be.true
    })
  })

  describe("in issue #11436", () => {
    it("doesn't fit column to rounded number in DataTable with autosize_mode='fit_viewport'", async () => {
      const source = ColumnDataSource.create({
        data: {
          text: ["something"],
          number: [0.333333333333333333],
          other_number: [12345],
        },
      })

      const columns = [
        TableColumn.create({field: "text", title: "Text"}),
        TableColumn.create({field: "number", title: "Number", formatter: NumberFormatter.create({format: ".00"})}),
        TableColumn.create({field: "other_number", title: "Other number"}),
      ]

      const table = DataTable.create({
        source,
        columns,
        autosize_mode: "fit_viewport",
      })

      await display(table, [400, 400])
    })
  })

  describe("in issue #10512", () => {
    it("doesn't completely render a DataTable with autosize_mode='fit_columns' and many numeric columns", async () => {
      const source = ColumnDataSource.create({
        data: {
          c1: [5, 40000],
          c2: [5, 40001],
          c3: [5, 40002],
          c4: [5, 40003],
          c5: [5, 40004],
          c6: [5, 40005],
        },
      })

      const columns = [
        TableColumn.create({field: "c1", title: "c1"}),
        TableColumn.create({field: "c2", title: "c2"}),
        TableColumn.create({field: "c3", title: "c3"}),
        TableColumn.create({field: "c4", title: "c4"}),
        TableColumn.create({field: "c5", title: "c5"}),
        TableColumn.create({field: "c6", title: "c6"}),
      ]

      const table = DataTable.create({
        source,
        columns,
        autosize_mode: "fit_columns",
      })
      await display(table, [600, 400])
    })
  })

  describe("in issue #13460", () => {
    it("raises a ReferenceError with autosize_mode='fit_viewport'", async () => {
      const source = ColumnDataSource.create({
        data: {
          column_1: ["a", "b", "c"],
          column_2: [4, 5, 6],
          column_3: [7, 8, 9],
        },
      })

      const columns = [
        TableColumn.create({field: "column_1", title: "column_1"}),
        TableColumn.create({field: "column_2", title: "column_2"}),
        TableColumn.create({field: "column_3", title: "column_3"}),
      ]

      const table = DataTable.create({
        source,
        columns,
        width: 400,
        height: 280,
        autosize_mode: "fit_viewport",
      })

      await display(table, [450, 320])
    })
  })

  describe("in issue #13340", () => {
    it("corrupts DataTable rendering when children are updated in a Row layout", async () => {
      const source = ColumnDataSource.create({
        data: {
          A: ["seize", "cereal", "notebook", "translate"],
          B: ["talented", "bang", "seed", "occupation"],
          C: ["price", "preach", "leave", "dance"],
          D: ["general", "endure", "monster", "divorce"],
          E: [0, 1, 2, 3],
          F: [0, 1, 4, 9],
        },
      })

      const columns = [
        TableColumn.create({field: "A", title: "A"}),
        TableColumn.create({field: "B", title: "B"}),
        TableColumn.create({field: "C", title: "C"}),
        TableColumn.create({field: "D", title: "D"}),
        TableColumn.create({field: "E", title: "E"}),
        TableColumn.create({field: "F", title: "F"}),
      ]
      const table = DataTable.create({source, columns})

      const button = Button.create({label: "Button"})
      const space_A = Spacer.create()
      const space_B = Spacer.create()

      const layout = Row.create({children: [button, space_A, table]})
      button.on_click(() => {
        layout.children = [layout.children[0], space_B, layout.children[2]]
      })

      const {view} = await display(layout, [700, 450])
      const button_view = view.owner.get_one(button)

      await mouse_click(button_view.button_el)
      await view.ready
    })
  })

  describe("in issue #15328", () => {
    it("doesn't update a DataTable when its source's data is mutated in place and change.emit() is called", async () => {
      const source = ColumnDataSource.create({
        data: {
          name: ["A", "B", "C"],
          value: [10, 20, 30],
        },
      })
      const columns = [
        TableColumn.create({field: "name", title: "Name"}),
        TableColumn.create({field: "value", title: "Value"}),
      ]
      const table = DataTable.create({source, columns, index_position: null, width: 320, height: 180})
      const {view} = await display(table, [350, 200])
      const values = source.get_array<number>("value")
      for (let i = 0; i < values.length; i++) {
        values[i] = values[i] + 1
      }
      source.change.emit()
      await view.ready
    })
  })

  describe("in issue #8010", () => {
    it("doesn't respect IndexedSubset filters when creating the legend via legend_field", async () => {
      const source = ColumnDataSource.create({
        data: {
          x_values: [1, 2, 3, 4, 5],
          y_values: [1, 0, 1, 0, 1],
          animal: ["cat", "cat", "dog", "bird", "cat"],
        },
      })

      const filter = BooleanFilter.create({booleans: [true, false, true, false, true]})
      const view = IndexedSubset.create({filter})

      view.compute_indices(source)

      const color_mapper = CategoricalColorMapper.create({
        factors: ["cat", "dog", "bird"],
        palette: ["red", "black", "yellow"],
      })

      const p = fig([400, 400])
      p.scatter({
        x: {field: "x_values"},
        y: {field: "y_values"},
        source,
        view,
        size: 20,
        legend_field: "animal",
        color: {field: "animal", transform: color_mapper},
      })

      await display(p, [400, 400])
    })
  })

  describe("in issue #14593", () => {
    it.no_image("doesn't allow a plot's context menu to work after repeated toolbar property changes", async () => {
      const pan = PanTool.create()
      const box_select = BoxSelectTool.create()

      const p = fig([300, 300], {tools: [pan, box_select], toolbar_location: null})
      p.scatter([1, 2, 3], [1, 2, 3], {size: 15})

      const {view} = await display(p)

      // emulates a keydown/keyup pair toggling the active drag tool
      for (let i = 0; i < 5; i++) {
        p.toolbar.active_drag = box_select
        p.toolbar.active_drag = pan
      }
      await view.ready

      const menu_view = show_context_menu(view, 50, 50)
      expect_not_null(menu_view)
      expect(menu_view.is_open).to.be.true

      const items = menu_view.shadow_el.querySelectorAll(".bk-item.bk-menu")
      expect(items.length).to.be.equal(2)

      // every item resolved a submenu view
      const submenu_views = menu_view._children_views().filter((view) => view instanceof MenuView)
      expect(submenu_views.length).to.be.equal(2)

      items[0].dispatchEvent(new PointerEvent("pointerenter"))
      await view.ready
      expect(submenu_views.some((view) => view.is_open)).to.be.true
    })
  })

  describe("in issue #15376", () => {
    function make(side: "above" | "right", location: Legend["location"] = [0, 0]) {
      const p = fig([400, 200], {toolbar_location: null})
      const items = []
      for (let i = 0; i < 8; i++) {
        const r = p.line([1, 2], [i, i + 1])
        items.push(LegendItem.create({label: `item ${i}`, renderers: [r]}))
      }
      const orientation = side == "above" ? "horizontal" : "vertical"
      const legend = Legend.create({items, location, orientation})
      p.add_layout(legend, side)
      return {gp: gridplot([[p]], {toolbar_location: "above"}), plot: p, legend}
    }

    async function expect_contained(side: "above" | "right", size: [number, number],
        location: Legend["location"] = [0, 0]) {
      const {gp, plot, legend} = make(side, location)
      const {view} = await display(gp, size)

      // an oversized legend used to paint outside its panel, and then outside
      // the plot itself, over the grid's toolbar
      const plot_view = view.owner.get_one(plot)
      const panel_view = side == "above" ? plot_view.top_panel : plot_view.right_panel
      const panel_bbox = bounding_box(panel_view.el)
      const legend_bbox = bounding_box(view.owner.get_one(legend).el)

      expect(legend_bbox.left).to.be.within(panel_bbox.left, panel_bbox.right)
      expect(legend_bbox.right).to.be.within(panel_bbox.left, panel_bbox.right)
      expect(legend_bbox.top).to.be.within(panel_bbox.top, panel_bbox.bottom)
      expect(legend_bbox.bottom).to.be.within(panel_bbox.top, panel_bbox.bottom)
    }

    it("allows a legend taller than its side panel to overlap a grid plot's toolbar", async () => {
      await expect_contained("right", [450, 300])
    })

    it("allows a legend wider than its side panel to overflow its plot", async () => {
      await expect_contained("above", [450, 350])
    })

    it.no_image("allows a legend positioned by a named location to escape its side panel", async () => {
      await expect_contained("right", [450, 300], "bottom_right")
      await expect_contained("above", [450, 350], "top_right")
    })
  })

  describe("in issue #12187", () => {
    it("shows dates as zero epoch in a DataTable if the date column contains a NaN", async () => {
      const source = ColumnDataSource.create({
        data: {
          dates: [
            NaN,
            1393632000000, // 2014-03-01
            1393718400000, // 2014-03-02
            1393804800000, // 2014-03-03
            1393891200000, // 2014-03-04
          ],
          downloads: [0, 10, 20, 30, 40],
        },
      })

      const columns = [
        TableColumn.create({field: "dates", title: "Date", formatter: DateFormatter.create()}),
        TableColumn.create({field: "downloads", title: "Downloads"}),
      ]

      const table = DataTable.create({source, columns})

      await display(table, [600, 400])
    })
  })

  describe("in issue #14492", () => {
    it.no_image("doesn't allot enough room for an outer legend when aligning frames in a grid plot", async () => {
      const sides = ["right", "left", "above", "below"] as const

      const entries = sides.map((side) => {
        const plot = figure({frame_width: 100, frame_height: 100, title: side})
        const r = plot.scatter([1, 2], [1, 2])
        const legend = Legend.create({
          items: [LegendItem.create({label: side, renderers: [r]})],
          title: side,
        })
        plot.add_layout(legend, side)
        return {plot, legend}
      })

      const [p0, p1, p2, p3] = entries.map(({plot}) => plot)
      const gp = gridplot([[p0, p1], [p2, p3]], {toolbar_location: "above"})
      const {view} = await display(gp, [600, 600])

      for (const {plot, legend} of entries) {
        const plot_bbox = bounding_box(view.owner.get_one(plot).el)
        const legend_bbox = bounding_box(view.owner.get_one(legend).el)

        expect(legend_bbox.left).to.be.within(plot_bbox.left, plot_bbox.right)
        expect(legend_bbox.right).to.be.within(plot_bbox.left, plot_bbox.right)
        expect(legend_bbox.top).to.be.within(plot_bbox.top, plot_bbox.bottom)
        expect(legend_bbox.bottom).to.be.within(plot_bbox.top, plot_bbox.bottom)

        const {frame} = view.owner.get_one(plot)
        expect([frame.bbox.width, frame.bbox.height]).to.be.equal([100, 100])
      }
    })

    it.no_image("crops a frame aligned past the edge of its plot in a grid plot", async () => {
      // The y axis is shown only in the first column, with labels of a
      // different width in every row, so that aligning the column's frames has
      // to move the first row's frame further right than its own borders allow.
      const ranges: [number, number][] = [[0, 1], [0, 100000], [0, 1000000000]]

      const plots = ranges.map(([lo, hi], r) => {
        return range(0, 3).map((c) => {
          const plot = figure({
            frame_width: 120,
            frame_height: 120,
            toolbar_location: null,
            min_border: 3,
            x_range: Range1d.create({start: 0, end: 1}),
            y_range: Range1d.create({start: lo, end: hi}),
          })
          plot.scatter([0.1, 0.9], [hi*0.1, hi*0.9])
          plot.yaxis.visible = c == 0
          plot.xaxis.visible = r == ranges.length - 1
          return plot
        })
      })

      const gp = gridplot(plots, {merge_tools: false, toolbar_location: null})
      const {view} = await display(gp, [500, 450])

      for (const plot of plots.flat()) {
        const plot_view = view.owner.get_one(plot)
        const {bbox} = plot_view.frame

        expect([bbox.width, bbox.height]).to.be.equal([120, 120])
        expect(bbox.left).to.be.within(0, plot_view.bbox.width)
        expect(bbox.right).to.be.within(0, plot_view.bbox.width)
        expect(bbox.top).to.be.within(0, plot_view.bbox.height)
        expect(bbox.bottom).to.be.within(0, plot_view.bbox.height)
      }
    })

    it.no_image("aligns frames to the borders of a hidden plot in a grid plot", async () => {
      function plot(end: number, visible: boolean = true) {
        const plot = figure({
          frame_width: 120,
          frame_height: 120,
          toolbar_location: null,
          x_range: Range1d.create({start: 0, end: 1}),
          y_range: Range1d.create({start: 0, end}),
          visible,
        })
        plot.scatter([0.1, 0.9], [end*0.1, end*0.9])
        return plot
      }

      const hidden = plot(1000000000, false)
      const narrow = plot(1)
      const gp = gridplot([[hidden, plot(1)], [narrow, plot(1)]], {toolbar_location: null})
      const {view} = await display(gp, [400, 400])

      const narrow_view = view.owner.get_one(narrow)
      const yaxis_view = view.owner.get_one(narrow.yaxes[0])
      expect(narrow_view.frame.bbox.left).to.be.equal(yaxis_view.bbox.width)
    })
  })

  describe("in issue #15456", () => {
    const sides = ["right", "left", "above", "below"] as const

    function legend_plots() {
      return sides.map((side) => {
        const plot = figure({frame_width: 150, frame_height: 150, title: side})
        const r = plot.scatter([1, 2], [1, 2])
        const legend = Legend.create({
          items: [LegendItem.create({label: "test", renderers: [r]})],
          title: side,
        })
        plot.add_layout(legend, side)
        return {plot, legend}
      })
    }

    function tick_plots() {
      return [1, 100000, 1000000000].map((end) => {
        const plot = figure({
          frame_width: 150,
          frame_height: 150,
          toolbar_location: null,
          min_border: 3,
          x_range: Range1d.create({start: 0, end: 1}),
          y_range: Range1d.create({start: 0, end}),
        })
        plot.scatter([0.1, 0.9], [end*0.1, end*0.9])
        return plot
      })
    }

    function expect_not_cropped(plot_view: FigureView): void {
      const {width, height} = plot_view.bbox
      const {frame} = plot_view
      expect([frame.bbox.width, frame.bbox.height]).to.be.equal([150, 150])

      for (const bbox of [frame.bbox, ...plot_view.axis_views.map((view) => view.bbox)]) {
        expect(bbox.left).to.be.within(0, width)
        expect(bbox.right).to.be.within(0, width)
        expect(bbox.top).to.be.within(0, height)
        expect(bbox.bottom).to.be.within(0, height)
      }
    }

    function expect_legend_inside(plot_view: FigureView, legend: Legend): void {
      // A legend's box is placed with sub-pixel precision, so it can overhang
      // its plot's edge by a fraction of a pixel even in a standalone plot
      // (e.g. 9.953 vs 10). A cropped legend overhangs by tens of pixels.
      const plot_bbox = bounding_box(plot_view.el).grow_by(1)
      const legend_bbox = bounding_box(plot_view.owner.get_one(legend).el)
      expect(legend_bbox.left).to.be.within(plot_bbox.left, plot_bbox.right)
      expect(legend_bbox.right).to.be.within(plot_bbox.left, plot_bbox.right)
      expect(legend_bbox.top).to.be.within(plot_bbox.top, plot_bbox.bottom)
      expect(legend_bbox.bottom).to.be.within(plot_bbox.top, plot_bbox.bottom)
    }

    it.no_image("doesn't allot enough room for outer legends when aligning frames in a row", async () => {
      const entries = legend_plots()
      const {view} = await display(row(entries.map(({plot}) => plot)), null)

      const heights: number[] = []
      for (const {plot, legend} of entries) {
        const plot_view = view.owner.get_one(plot)
        expect_not_cropped(plot_view)
        expect_legend_inside(plot_view, legend)
        heights.push(plot_view.bbox.height)
      }
      expect(heights).to.be.equal(heights.map(() => heights[0]))
    })

    it.no_image("doesn't allot enough room for y axis labels when aligning frames in a column", async () => {
      const plots = tick_plots()
      const {view} = await display(column(plots), null)

      const widths: number[] = []
      for (const plot of plots) {
        const plot_view = view.owner.get_one(plot)
        expect_not_cropped(plot_view)
        widths.push(plot_view.bbox.width)
      }
      expect(widths).to.be.equal(widths.map(() => widths[0]))
    })

    it.no_image("crops plots in nested rows and columns", async () => {
      const entries = legend_plots()
      const plots = tick_plots()
      const layout = column([row(entries.map(({plot}) => plot)), column(plots)])
      const {view} = await display(layout, null)

      for (const {plot, legend} of entries) {
        const plot_view = view.owner.get_one(plot)
        expect_not_cropped(plot_view)
        expect_legend_inside(plot_view, legend)
      }
      for (const plot of plots) {
        expect_not_cropped(view.owner.get_one(plot))
      }
    })
  })

  describe("in issue #13384", () => {
    function grid_layout() {
      const s1 = fig([200, 200])
      const s2 = fig([150, 150])
      const s3 = fig([150, 150])
      const x = [0, 1, 2, 3, 4]
      s1.scatter(x, x, {size: 10, color: "#53777a"})
      s2.scatter(x, x.map((xi) => 4 - xi), {size: 10, color: "#c02942"})
      s3.scatter(x, x.map((xi) => abs(xi - 2)), {size: 10, color: "#d95b43"})
      const grid = gridplot([[s2, s3]], {width: 150, height: 150})
      return {layout: column([s1, grid]), plots: [s1, s2, s3]}
    }

    async function expect_frames_laid_out(root: UIElement, viewport: [number, number], plots: Figure[]): Promise<void> {
      const {view} = await display(root, viewport)
      for (const plot of plots) {
        const {width, height} = view.owner.get_one(plot).frame.bbox
        expect(width).to.be.within(100, plot.width ?? 0)
        expect(height).to.be.within(100, plot.height ?? 0)
      }
    }

    it("doesn't lay out a grid plot in Tabs with linked layouts in a row", async () => {
      const {layout, plots} = grid_layout()
      const tabs = Tabs.create({
        tabs: [TabPanel.create({title: "Tab with grid", child: layout})],
        link_layouts: true,
      })
      await expect_frames_laid_out(row([tabs]), [320, 430], plots)
    })

    it("doesn't lay out a grid plot in a column in a column in a row", async () => {
      const {layout, plots} = grid_layout()
      await expect_frames_laid_out(row([column([layout])]), [320, 400], plots)
    })
  })

  describe("in issue #14359", () => {
    function make_tabs(children: UIElement[], prefix: string, link_layouts: boolean) {
      const tabs = children.map((child, i) => TabPanel.create({title: `${prefix}${i}`, child}))
      return Tabs.create({tabs, link_layouts})
    }

    function inner_tabs(link_layouts: boolean) {
      const plots = range(0, 6).map((i) => {
        const plot = fig([i == 0 ? 180 : 150, 150])
        plot.line([i, i + 1, i + 2], [i + 2, i + 3, i + 5])
        return plot
      })
      const [p0, p1, p2, p3, p4, p5] = plots
      const grid = gridplot([[p0, null], [p1, p2]])
      const lay = column([row([p3]), row([p4, p5])])
      return {tabs: make_tabs([grid, lay], "inner", link_layouts), grid_plots: [p0, p1, p2]}
    }

    async function nested_tabs(link_layouts: boolean): Promise<void> {
      const inner0 = inner_tabs(link_layouts)
      const inner1 = inner_tabs(link_layouts)
      const outer = make_tabs([inner0.tabs, inner1.tabs], "outer", link_layouts)
      const toggle = Toggle.create({label: "button1"})
      const {view} = await display(column([toggle, outer]), [350, 450])

      for (const plot of inner0.grid_plots) {
        const {width, height} = view.owner.get_one(plot).frame.bbox
        expect(width).to.be.within(100, plot.width ?? 0)
        expect(height).to.be.within(100, plot.height ?? 0)
      }
    }

    it("doesn't lay out a grid plot in nested Tabs with linked layouts", async () => {
      await nested_tabs(true)
    })

    it("doesn't lay out a grid plot in nested Tabs", async () => {
      await nested_tabs(false)
    })
  })

  describe("in issue #14388", () => {
    it("values is outside range bounds when end is changed", async () => {
      const slider = RangeSlider.create({start: 0, end: 10, step: 1, value: [4, 8]})

      const {view} = await display(slider, [500, 100])
      slider.start = 5
      slider.end = 7

      await view.ready

      expect(slider.value).to.be.equal([5, 7])
    })
  })

  describe("in issue #15712", () => {
    it("renders wedges with start_angle == end_angle as full discs", async () => {
      // one zero-valued category; its empty slice sits on the seam between its neighbours
      const values = [3, 2, 0, 1, 2]
      const total = values.reduce((a, b) => a + b, 0)
      const end_angle = values.map((_, i) => 2*PI*values.slice(0, i + 1).reduce((a, b) => a + b, 0)/total)
      const start_angle = end_angle.map((end, i) => end - 2*PI*values[i]/total)
      const fill_color = ["#1f77b4", "#ff7f0e", "#2ca02c", "#d62728", "#9467bd"]
      const neg = (xs: number[]) => xs.map((x) => -x)

      function plot(output_backend: OutputBackend) {
        const p = fig([200, 200], {output_backend, title: output_backend, x_range: [0, 4], y_range: [0, 4]})
        p.xgrid.visible = false
        p.ygrid.visible = false
        const common = {fill_color, line_color: "white", line_width: 2}
        // top: Wedge; bottom: AnnularWedge; left: anticlock; right: clock
        p.wedge({x: 1, y: 3, radius: 0.9, start_angle, end_angle, ...common})
        p.wedge({x: 3, y: 3, radius: 0.9, start_angle: neg(start_angle), end_angle: neg(end_angle), direction: "clock", ...common})
        p.annular_wedge({x: 1, y: 1, inner_radius: 0.4, outer_radius: 0.9, start_angle, end_angle, ...common})
        p.annular_wedge({x: 3, y: 1, inner_radius: 0.4, outer_radius: 0.9, start_angle: neg(start_angle), end_angle: neg(end_angle), direction: "clock", ...common})
        return p
      }

      await display(row([plot("canvas"), plot("svg"), plot("webgl")]))
    })
  })

  describe("in issue #15797", () => {
    it("allows for slider's handles to bleed through overlapping UI components", async () => {
      const slider_size = ":host { --default-size: 180px; }"
      const slider = Slider.create({start: 0, end: 10, value: 3, title: "Slider", stylesheets: [slider_size]})
      const range_slider = RangeSlider.create({start: 0, end: 10, value: [2, 8], title: "Range", stylesheets: [slider_size]})
      const drawer = Drawer.create({location: "left", open: true, size: "100px"})
      const pane = Pane.create({
        elements: [slider, range_slider, drawer],
        stylesheets: [":host { width: 200px; height: 200px; }"],
      })
      await display(pane, [250, 250])
    })
  })

  describe("in issue #12069", () => {
    it("long axis labels can be misaligned", async () => {
      const fruits = ["Strawberries with a multi\nline label", "Oranges", "Apples"]
      const counts = [500, 600, 100]

      function plot(axis_label_correction_policy: CorrectionPolicy) {
        const title = `axis_label_correction_policy=${axis_label_correction_policy}`
        const p = fig([300, 300], {toolbar_location: null, x_range: fruits, title})
        p.vbar({x: fruits, top: counts, width: 0.9})
        p.xaxis.major_label_orientation = 3.1415 / 4
        p.xaxis.axis_label_correction_policy = axis_label_correction_policy
        return p
      }

      const p1 = plot("never")
      const p2 = plot("always")
      await display(gridplot([[p1, p2]], {toolbar_location: "above"}))
    })
  })

  describe("in issue #11291", () => {
    function plot(title: string, axis_type: "linear" | "log", [x0, x1]: [number, number], [y0, y1]: [number, number]) {
      const p = fig([300, 400], {
        title,
        x_range: Range1d.create({start: x0, end: x1}),
        y_range: Range1d.create({start: y0, end: y1}),
        x_axis_type: axis_type,
        y_axis_type: axis_type,
        tools: "wheel_zoom",
        active_scroll: "wheel_zoom",
      })
      p.xaxis.major_label_orientation = "vertical"
      // a point in the middle of the plot, so that there's always something to see
      const mid = (a: number, b: number) => axis_type == "log" ? a*sqrt(b/a) : (a + b)/2
      p.scatter({x: [mid(x0, x1)], y: [mid(y0, y1)], size: 20})
      return p
    }

    function ranges({x_range, y_range}: Figure): number[] {
      const {start: x0, end: x1} = x_range as Range1d
      const {start: y0, end: y1} = y_range as Range1d
      return [x0, x1, y0, y1]
    }

    async function scroll(pv: FigureView, direction: "in" | "out", count: number) {
      const ac = actions(pv, {units: "screen"})
      // one event per step: the tool limits how far a single event can zoom
      for (let i = 0; i < count; i++) {
        const {x_center, y_center} = pv.frame.bbox
        const center = xy(x_center, y_center)
        await (direction == "in" ? ac.scroll_up(center) : ac.scroll_down(center))
        await pv.ready
      }
    }

    async function test_zoom_in(axis_type: "linear" | "log", x: [number, number], y: [number, number]) {
      const p0 = plot("initial", axis_type, x, y)
      const p1 = plot("max zoomed in", axis_type, x, y)
      const p2 = plot("zoomed back out", axis_type, x, y)
      const {view} = await display(row([p0, p1, p2]))

      await scroll(view.owner.get_one(p1), "in", 40)
      const at_limit = ranges(p1)
      await scroll(view.owner.get_one(p1), "in", 5)
      expect(ranges(p1)).to.be.equal(at_limit)
      expect(at_limit.every(isFinite)).to.be.true
      expect(at_limit[0] < at_limit[1] && at_limit[2] < at_limit[3]).to.be.true

      await scroll(view.owner.get_one(p2), "in", 40)
      await scroll(view.owner.get_one(p2), "out", 5)
      const [x0, x1, y0, y1] = ranges(p2)
      expect(x1 - x0 > 2*(at_limit[1] - at_limit[0])).to.be.true
      expect(y1 - y0 > 2*(at_limit[3] - at_limit[2])).to.be.true
    }

    it("should stop zooming in on linear axes and allow zooming out", async () => {
      await test_zoom_in("linear", [1.7e12, 1.7e12 + 20], [1, 1 + 1e-11])
    })

    it("should stop zooming in on log axes and allow zooming out", async () => {
      await test_zoom_in("log", [1e10, 1e10*(1 + 1e-10)], [1, 1 + 1e-11])
    })

    it("should stop zooming out on log axes before values overflow", async () => {
      // end/start must stay below ~1.8e308, otherwise the log scale itself overflows
      const x: [number, number] = [1e-100, 1e100]
      const p0 = plot("initial", "log", x, x)
      const p1 = plot("max zoomed out", "log", x, x)
      const p2 = plot("zoomed back in", "log", x, x)
      const {view} = await display(row([p0, p1, p2]))

      await scroll(view.owner.get_one(p1), "out", 30)
      const at_limit = ranges(p1)
      await scroll(view.owner.get_one(p1), "out", 5)
      expect(ranges(p1)).to.be.equal(at_limit)

      const [x0, x1, y0, y1] = at_limit
      expect([x0, x1, y0, y1, x1/x0, y1/y0].every((v) => isFinite(v) && v > 0)).to.be.true
      expect(x1/x0 > 1e200).to.be.true // it did zoom out before stopping

      await scroll(view.owner.get_one(p2), "out", 30)
      await scroll(view.owner.get_one(p2), "in", 5)
      const [u0, u1] = ranges(p2)
      expect(u1/u0 < x1/x0).to.be.true
    })

    it("should apply min_interval before rejecting a zoom past precision limits", async () => {
      const x: [number, number] = [1e12, 1e12 + 1]
      const p0 = plot("initial", "linear", x, [1, 2])
      const p1 = plot("one big zoom step", "linear", x, [1, 2])
      for (const p of [p0, p1]) {
        (p.x_range as Range1d).min_interval = 0.5
        // a single step proposes a span below the precision limit
        ;(p.toolbar.tools[0] as WheelZoomTool).speed = 1
      }
      const {view} = await display(row([p0, p1]))

      await scroll(view.owner.get_one(p1), "in", 1)
      const [x0, x1] = ranges(p1)
      expect(x1 - x0).to.be.similar(0.5, 1e-3)
    })

    it("should stop zooming in before linear scale coefficients overflow", async () => {
      const x: [number, number] = [-1e-305, 1e-305]
      const p0 = plot("initial", "linear", x, [0, 2])
      const p1 = plot("max zoomed in", "linear", x, [0, 2])
      const p2 = plot("zoomed back out", "linear", x, [0, 2])
      const {view} = await display(row([p0, p1, p2]))

      await scroll(view.owner.get_one(p1), "in", 30)
      const at_limit = ranges(p1)
      await scroll(view.owner.get_one(p1), "in", 5)
      expect(ranges(p1)).to.be.equal(at_limit)

      const [x0, x1] = at_limit
      const {width} = view.owner.get_one(p1).frame.bbox
      expect(isFinite(width/(x1 - x0))).to.be.true

      await scroll(view.owner.get_one(p2), "in", 30)
      await scroll(view.owner.get_one(p2), "out", 5)
      const [u0, u1] = ranges(p2)
      expect(u1 - u0 > 2*(x1 - x0)).to.be.true
    })

    it("should respect limits of log scales of sub-coordinates", async () => {
      function subplot(title: string) {
        const x_source = Range1d.create({start: 1e-100, end: 1e100})
        const p = fig([300, 400], {title, x_range: [0, 1], y_range: [0, 2], tools: ""})
        const renderer = p.subplot({
          x_source, x_scale: LogScale.create(), x_target: Range1d.create({start: 0, end: 1}),
          y_source: Range1d.create({start: 0, end: 2}), y_target: Range1d.create({start: 0, end: 2}),
        }).scatter({x: [1], y: [1], size: 20})
        const tool = WheelZoomTool.create({dimensions: "width", level: 1, renderers: [renderer]})
        p.add_tools(tool)
        p.toolbar.active_scroll = tool
        // show the axis of the sub-coordinates instead of the frame's
        p.xaxis.visible = false
        const axis = LogAxis.create({coordinates: renderer.coordinates, major_label_orientation: "vertical"})
        p.add_layout(axis, "below")
        return {p, x_source}
      }

      const s0 = subplot("initial")
      const s1 = subplot("max zoomed out")
      const s2 = subplot("zoomed back in")
      const {view} = await display(row([s0.p, s1.p, s2.p]))

      await scroll(view.owner.get_one(s1.p), "out", 30)
      const {start, end} = s1.x_source
      await scroll(view.owner.get_one(s1.p), "out", 5)
      expect([s1.x_source.start, s1.x_source.end]).to.be.equal([start, end])
      expect(isFinite(end/start)).to.be.true
      expect(end/start > 1e200).to.be.true // it did zoom out before stopping

      await scroll(view.owner.get_one(s2.p), "out", 30)
      await scroll(view.owner.get_one(s2.p), "in", 5)
      expect(s2.x_source.end/s2.x_source.start < end/start).to.be.true
    })

    it.no_image("should not allow the categorical scale coefficient to overflow", async () => {
      const plot = fig([600, 300], {x_range: ["a", "b", "c"]})
      const {view} = await display(plot)
      view.update_range({xrs: new Map([[plot.x_range, {start: 0, end: 1e-307}]]), yrs: new Map()})
      await view.ready
      expect(plot.x_range.end).to.be.equal(3)
    })
  })
})
