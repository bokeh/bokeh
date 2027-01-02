import sinon from "sinon"
import pixelmatch from "pixelmatch"

import {expect, expect_instanceof, expect_not_null} from "#framework/assertions"
import {display, fig, row} from "#framework/layouts"
import {expect_pixel} from "#framework/pixels"
import {restorable, spy_instance} from "#framework/util"
import {PlotActions, actions, xy, line, tap, mouse_click, scroll_up, scroll_down, show_context_menu} from "#framework/interactive"
import {convert_to_uint32_palette} from "@bokehjs/models/mappers/color_mapper"
import type {XYPlotView} from "@bokehjs/models/plots/xy_plot_canvas"
import type {ViewOf} from "@bokehjs/core/build_views"
import {build_view} from "@bokehjs/core/build_views"

import {
  AllIndices,
  BooleanFilter,
  BoxAnnotation,
  BoxEditTool,
  BoxSelectTool,
  IndexedSubset,
  Canvas,
  CategoricalColorMapper,
  ColorBar,
  Column,
  ColumnDataSource,
  CopyTool,
  CustomJS,
  DataRange1d,
  Dodge,
  EqHistColorMapper,
  FactorRange,
  GlyphRenderer,
  GroupFilter,
  HArea,
  HoverTool,
  Image,
  IndexFilter,
  Legend,
  LegendItem,
  Line,
  LinearColorMapper,
  LogColorMapper,
  Maximum,
  Node,
  PanTool,
  Pane,
  Patches,
  Range1d,
  RangeTool,
  Rect,
  Row,
  Scatter,
  Spacer,
  TablerIcon,
  TapTool,
  TileRenderer,
  Title,
  Toolbar,
  WMTSTileSource,
  WheelZoomTool,
  XYPlot,
} from "@bokehjs/models"
import {MenuView} from "@bokehjs/models/ui/menus/menu"
import {CumSum} from "@bokehjs/models/expressions/cumsum"
import {Stack} from "@bokehjs/models/expressions/stack"
import {VBarView} from "@bokehjs/models/glyphs/vbar"

import {
  GlobalImportedStyleSheet,
  GlobalInlineStyleSheet,
  ImportedStyleSheet,
  InlineStyleSheet,
} from "@bokehjs/models/dom"

import {
  Button,
  CategoricalSlider,
  Slider,
} from "@bokehjs/models/widgets"

import {version} from "@bokehjs/version"
import {Model} from "@bokehjs/model"
import * as p from "@bokehjs/core/properties"
import {is_equal} from "@bokehjs/core/util/eq"
import {linspace, logspace, range, sorted} from "@bokehjs/core/util/array"
import {keys} from "@bokehjs/core/util/object"
import {ndarray} from "@bokehjs/core/util/ndarray"
import {BitSet} from "@bokehjs/core/util/bitset"
import {b64decode} from "@bokehjs/core/util/buffer"
import type {XY} from "@bokehjs/core/util/bbox"
import {div} from "@bokehjs/core/dom"
import type {Color, Arrayable} from "@bokehjs/core/types"
import type {DocJson, DocumentChangedEvent, DocumentEvent} from "@bokehjs/document"
import {Document, ModelChangedEvent, MessageSentEvent, RootAddedEvent} from "@bokehjs/document"
import {DocumentReady, RangesUpdate} from "@bokehjs/core/bokeh_events"
import {gridplot} from "@bokehjs/api/gridplot"
import {Spectral11, Spectral6, Viridis11, Viridis256} from "@bokehjs/api/palettes"
import {defer, poll} from "@bokehjs/core/util/defer"
import type {Field} from "@bokehjs/core/vectorization"
import type {AxisType, ToolName} from "@bokehjs/api/figure"

import {UIElement, UIElementView} from "@bokehjs/models/ui/ui_element"
import type {GlyphRendererView} from "@bokehjs/models/renderers/glyph_renderer"
import {ImageURLView} from "@bokehjs/models/glyphs/image_url"
import {ImageView} from "@bokehjs/models/glyphs/image"
import {CopyToolView} from "@bokehjs/models/tools/actions/copy_tool"
import {TableDataProvider, DataTable} from "@bokehjs/models/widgets/tables/data_table"
import {TableColumn} from "@bokehjs/models/widgets/tables/table_column"
import {DTINDEX_NAME} from "@bokehjs/models/widgets/tables/definitions"
import {Spinner} from "@bokehjs/models/widgets"

import * as slider_css from "@bokehjs/styles/widgets/sliders.css"
import type {FigureView} from "@bokehjs/models/plots/figure"

const {ceil, cos, floor, max, min, round, sin} = Math

class QualifiedModelView extends UIElementView {
  declare model: QualifiedModel
}
class QualifiedModel extends UIElement {
  declare __view_type__: QualifiedModelView
  static override __module__ = "some.external.provider"
  static {
    this.prototype.default_view = QualifiedModelView
  }
}

namespace ModelWithUnsetReadonly {
  export type Attrs = p.AttrsOf<Props>

  export type Props = Model.Props & {
    p0: p.Property<number>
  }
}

interface ModelWithUnsetReadonly extends ModelWithUnsetReadonly.Attrs {}

class ModelWithUnsetReadonly extends Model {
  declare properties: ModelWithUnsetReadonly.Props

  constructor(attrs?: Partial<ModelWithUnsetReadonly.Attrs>) {
    super(attrs)
  }

  static {
    this.define<ModelWithUnsetReadonly.Props>(({Int}) => ({
      p0: [ Int, p.unset, {readonly: true} ],
    }))
  }
}

function data_url(data: string, mime: string, encoding: string = "base64") {
  return `data:${mime};${encoding},${data}`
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

describe("Bug", () => {
  describe("in issue #10612", () => {
    it("prevents hovering over dynamically added glyphs", async () => {
      const hover = HoverTool.create({renderers: "auto"})
      const plot = fig([200, 200], {tools: [hover]})
      plot.scatter([1, 2, 3], [4, 5, 6])
      const {view} = await display(plot)
      const hover_view = view.owner.get_one(hover)
      expect(hover_view.computed_renderers.length).to.be.equal(1)

      plot.scatter([2, 3, 4], [4, 5, 6])
      plot.scatter([3, 4, 5], [4, 5, 6])
      await view.ready
      expect(hover_view.computed_renderers.length).to.be.equal(3)
    })
  })

  describe("in issue #10784", () => {
    it("doesn't allow to repaint an individual layer of a plot", async () => {
      const plot = fig([200, 200])
      const r0 = plot.scatter([0, 1, 2], [3, 4, 5], {fill_color: "blue", level: "glyph"})
      const r1 = plot.scatter(1, 3, {fill_color: "red", level: "overlay"})
      const r2 = BoxAnnotation.create({left: 0, right: 2, bottom: 3, top: 5, level: "overlay"})
      plot.add_layout(r2)
      const {view} = await display(plot)

      const rv0 = view.owner.get_one(r0)
      const rv1 = view.owner.get_one(r1)
      const rv2 = view.owner.get_one(r2)

      const rv0_spy = sinon.spy(rv0, "paint")
      const rv1_spy = sinon.spy(rv1, "paint")
      const rv2_spy = sinon.spy(rv2, "paint")

      r1.glyph.x = 2
      await view.ready
      await view.ready // wait for request_paint()

      expect(rv0_spy.callCount).to.be.equal(0)
      expect(rv1_spy.callCount).to.be.equal(1)
      expect(rv2_spy.callCount).to.be.equal(1)

      r1.glyph.y = 4
      await view.ready
      await view.ready // wait for request_paint()

      expect(rv0_spy.callCount).to.be.equal(0)
      expect(rv1_spy.callCount).to.be.equal(2)
      expect(rv2_spy.callCount).to.be.equal(2)

      r2.left = 1
      await view.ready
      await view.ready // wait for request_paint()

      expect(rv0_spy.callCount).to.be.equal(0)
      expect(rv1_spy.callCount).to.be.equal(3)
      expect(rv2_spy.callCount).to.be.equal(3)
    })
  })

  describe("in issue #10853", () => {
    it("prevents initializing GlyphRenderer with an empty data source", async () => {
      const plot = fig([200, 200])
      const data_source = ColumnDataSource.create({data: {}})
      const glyph = Scatter.create({x: {field: "x_field"}, y: {field: "y_field"}})
      const renderer = GlyphRenderer.create({data_source, glyph})
      plot.add_renderers(renderer)
      const {view} = await display(plot)
      // XXX: no data (!= empty arrays) implies 1 data point, required for
      // scalar glyphs. This doesn't account for purely expression glyphs.
      // This needs to be refined in future.
      expect(view.owner.get_one(renderer).glyph.data_size).to.be.equal(1)
    })

    // TODO: this should test WebDataSource
  })

  describe("in issue #10935", () => {
    it("prevents to render a plot with a legend and an empty view", async () => {
      const plot = fig([200, 200])
      const filter = BooleanFilter.create({booleans: [false, false]})
      const view = IndexedSubset.create({filter})
      plot.scatter([1, 2], [3, 4], {marker: "square", fill_color: ["red", "green"], view, legend_label: "square"})
      await display(plot)
    })

    it("prevents to render a plot with a legend and a subset of indices", async () => {
      const plot = fig([200, 200])
      const filter = BooleanFilter.create({booleans: [true, true, false, false]})
      const view = IndexedSubset.create({filter})
      const data_source = ColumnDataSource.create({data: {x: [1, 2, 3, 4], y: [5, 6, 7, 8], fld: ["a", "a", "b", "b"]}})
      const r = plot.scatter("x", "y", {marker: "square", fill_color: ["red", "red", "green", "green"], view, source: data_source})
      const legend = Legend.create({items: [LegendItem.create({label: {field: "fld"}, renderers: [r]})]})
      plot.add_layout(legend)
      await display(plot)
    })
  })

  describe("in issue #11038", () => {
    it("doesn't allow for setting plot.title.text when string title was previously set", async () => {
      const plot = fig([200, 200])
      function set_title() {
        plot.title = "some title"
      }
      set_title()                         // indirection to deal with type narrowing to string
      expect_instanceof(plot.title, Title) // expect() can't narrow types
      plot.title.text = "other title"
      expect(plot.title).to.be.instanceof(Title)
      expect(plot.title.text).to.be.equal("other title")
    })
  })

  describe("in issue #11750", () => {
    it("makes plots render unnecessarily when hover glyph wasn't defined", async () => {
      async function test(hover_glyph: Line | null) {
        const data_source = ColumnDataSource.create({data: {x: [0, 1], y: [0.1, 0.1]}})
        const glyph = Line.create({line_color: "red"})
        const renderer = GlyphRenderer.create({data_source, glyph, hover_glyph})
        const plot = fig([200, 200], {tools: [HoverTool.create({mode: "vline", attachment: "above"})]})
        plot.add_renderers(renderer)

        const {view} = await display(plot)

        const lnv = view.owner.get_one(renderer)
        const ln_spy = sinon.spy(lnv, "request_paint")

        await actions(view).hover(xy(0, 0), xy(1, 1), 6)
        await view.ready

        return ln_spy.callCount
      }

      expect(await test(null)).to.be.equal(0)
      expect(await test(Line.create({line_color: "blue"}))).to.be.equal(1)
    })
  })

  describe("in issue #11999", () => {
    it("makes plots render unnecessarily when inspection indices don't change", async () => {
      const data_source = ColumnDataSource.create({data: {x: [0, 0.6], y: [0.6, 0], width: [0.4, 0.4], height: [0.4, 0.4]}})
      const glyph = Rect.create({line_color: "red"})
      const hover_glyph = Rect.create({line_color: "blue"})
      const renderer = GlyphRenderer.create({data_source, glyph, hover_glyph})
      const plot = fig([200, 200], {tools: [HoverTool.create()]})
      plot.add_renderers(renderer)

      const {view} = await display(plot)

      const gv = view.owner.get_one(renderer)
      const gv_spy = sinon.spy(gv, "request_paint")

      await actions(view).hover(xy(0, 0), xy(1, 1), 6)
      await view.ready
      expect(gv_spy.callCount).to.be.equal(0)

      await actions(view).hover(xy(0.6, 1), xy(0.6, 0), 6)
      await view.ready
      expect(gv_spy.callCount).to.be.equal(1)
    })
  })

  describe("in issue #11803", () => {
    it("makes properties containing ndarrays always dirty", async () => {
      const doc_json: DocJson = {
        defs: [],
        roots: [{
          $type: "XYPlot",
          $id: "1002",
          renderers: [{
            $type: "GlyphRenderer",
            $id: "1005",
            data_source: {
              $type: "ColumnDataSource",
              $id: "1003",
              data: {
                x: {
                  type: "ndarray",
                  array: {
                    type: "bytes",
                    data: "H4sIAAAAAAACE2NggIB2l+deEuHX7CH0M/vUYl2LoIMfoPxv9itFF8bee/MbKs7g8C26y9G0h9kBIs/mIKHrEvJbkdMBAOE1l61QAAAA",
                  },
                  dtype: "float64",
                  order: "little",
                  shape: [10],
                },
                y0: {
                  type: "ndarray",
                  array: {
                    type: "bytes",
                    data: "H4sIAAAAAAACE2NgAIEP9j3F3HVSVsfspXWDnL4JvtvPAhZ/sN884Pyi/OYX9lZQ+tN/ELi/Xw6qrhiqjwFqDgAXT+ECUAAAAA==",
                  },
                  dtype: "float64",
                  order: "little",
                  shape: [10],
                },
                y1: {
                  type: "ndarray",
                  array: {
                    type: "bytes",
                    data: "H4sIAAAAAAACE2NggAAZMZug7ROf2IvLNPZ0N7+3X+0T8aJq22v7H9xdJSseX7X/AqH3r4CI75eAqNsvD9G3nz1GxFht2cY9ABjYpdhQAAAA",
                  },
                  dtype: "float64",
                  order: "little",
                  shape: [10],
                },
              },
            },
            glyph: {
              $type: "Line",
              $id: "1004",
              x: {field: "x"},
              y: {field: "y1"},
            },
          }, {
            $type: "GlyphRenderer",
            $id: "1007",
            data_source: {id: "1003"},
            glyph: {
              $type: "Line",
              $id: "1006",
              x: {field: "x"},
              y: {field: "y0"},
            },
          }],
          x_range: {
            $type: "DataRange1d",
            $id: "1008",
          },
          x_scale: {
            $type: "LinearScale",
            $id: "1010",
          },
          y_range: {
            $type: "DataRange1d",
            $id: "1009",
          },
          y_scale: {
            $type: "LinearScale",
            $id: "1011",
          },
        }],
        title: "Bokeh Application",
        version,
      }

      const events0: DocumentEvent[] = []
      const doc = Document.from_json(doc_json, {events: events0})
      expect(events0).to.be.empty

      expect(doc.roots().length).to.be.equal(1)

      const events1: DocumentEvent[] = []
      doc.on_change((event) => events1.push(event))
      await display(doc)

      const m1002 = doc.get_model_by_id("1002")
      const m1008 = doc.get_model_by_id("1008")
      const m1009 = doc.get_model_by_id("1009")

      expect_not_null(m1002)
      expect_not_null(m1008)
      expect_not_null(m1009)

      expect(events1).to.be.similar([
        new ModelChangedEvent(doc, m1008, "start", -0.15707963267948988),
        new ModelChangedEvent(doc, m1008, "end",    3.2986722862692828),
        new ModelChangedEvent(doc, m1009, "start", -1.0840481406628186),
        new ModelChangedEvent(doc, m1009, "end",    1.0992403876506105),
        new ModelChangedEvent(doc, m1002, "inner_width",  565),
        new ModelChangedEvent(doc, m1002, "inner_height", 590),
        new ModelChangedEvent(doc, m1002, "outer_width",  600),
        new ModelChangedEvent(doc, m1002, "outer_height", 600),
        new MessageSentEvent(doc, "bokeh_event", new DocumentReady()),
      ])
    })
  })

  describe("in issue #11877", async () => {
    it("requires two render iterations to paint data URL images", async () => {
      const jpg = "/9j/4AAQSkZJRgABAQEASABIAAD//gATQ3JlYXRlZCB3aXRoIEdJTVD/2wBDAAEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/2wBDAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQEBAQH/wgARCAAUABQDAREAAhEBAxEB/8QAFQABAQAAAAAAAAAAAAAAAAAAAAn/xAAWAQEBAQAAAAAAAAAAAAAAAAAABwn/2gAMAwEAAhADEAAAAbIZ30QAAAD/xAAUEAEAAAAAAAAAAAAAAAAAAAAw/9oACAEBAAEFAh//xAAUEQEAAAAAAAAAAAAAAAAAAAAw/9oACAEDAQE/AR//xAAUEQEAAAAAAAAAAAAAAAAAAAAw/9oACAECAQE/AR//xAAUEAEAAAAAAAAAAAAAAAAAAAAw/9oACAEBAAY/Ah//xAAUEAEAAAAAAAAAAAAAAAAAAAAw/9oACAEBAAE/IR//2gAMAwEAAgADAAAAEAAAAB//xAAUEQEAAAAAAAAAAAAAAAAAAAAw/9oACAEDAQE/EB//xAAUEQEAAAAAAAAAAAAAAAAAAAAw/9oACAECAQE/EB//xAAUEAEAAAAAAAAAAAAAAAAAAAAw/9oACAEBAAE/EB//2Q=="
      const png = "iVBORw0KGgoAAAANSUhEUgAAABQAAAAUCAIAAAAC64paAAAACXBIWXMAAAsTAAALEwEAmpwYAAAAB3RJTUUH5QwMEBEn745HIwAAAB1pVFh0Q29tbWVudAAAAAAAQ3JlYXRlZCB3aXRoIEdJTVBkLmUHAAAAdElEQVQ4y2NkwA/M/uORZGKgAAycZkbCSnB7m8bO/n+SXGf//w91M6M5Bc7Gaj8jMdaiaDAnQjNWnegGvefnh7AEP34kYCeGTQjNECDw4QMx2rAH2AcBASJ1Yg9tZP2MeEMUe1RB9DMSSgW0SZ6Ynh9M+RkAVKIcx4/3GikAAAAASUVORK5CYII="

      using render = restorable(sinon.spy(ImageURLView.prototype, "paint"))

      const p0 = fig([200, 200])
      p0.image_url([data_url(jpg, "image/jpeg")], 0, 0, 10, 10)
      await display(p0)
      expect(render.callCount).to.be.equal(1)
      render.resetHistory()

      const p1 = fig([200, 200])
      p1.image_url([data_url(png, "image/png")], 0, 0, 10, 10)
      await display(p1)
      expect(render.callCount).to.be.equal(1)
      render.resetHistory()

      const url = URL.createObjectURL(new Blob([b64decode(png)]))
      const p2 = fig([200, 200])
      p2.image_url([url], 0, 0, 10, 10)
      await display(p2)
      expect(render.callCount).to.be.within(1, 2)
      render.resetHistory()

      const p3 = fig([200, 200])
      p3.image_url(["/assets/images/pattern.png"], 0, 0, 10, 10)
      await display(p3)
      expect(render.callCount).to.be.within(1, 2)
      render.resetHistory()
    })
  })

  describe("in issue #7390", () => {
    it("allows to trigger tap events when clicking outside the frame area", async () => {
      const p = fig([100, 100], {
        x_range: [0, 2], y_range: [0, 2],
        x_axis_type: null, y_axis_type: null,
        tools: [TapTool.create({mode: "replace"})],
        min_border: 10,
      })
      const r = p.block({x: [0, 1], y: [0, 1], width: 1, height: 1})

      const {view} = await display(p)
      expect(r.data_source.selected.indices).to.be.equal([])

      const actions = new PlotActions(view, {units: "screen"})

      await actions.tap(xy(30, 70)) // click on 0
      expect(r.data_source.selected.indices).to.be.equal([0])

      await actions.tap(xy(30, 30)) // click on empty
      expect(r.data_source.selected.indices).to.be.equal([])

      await actions.tap(xy(70, 30)) // click on 1
      expect(r.data_source.selected.indices).to.be.equal([1])

      await actions.tap(xy(5, 5))   // click off frame
      expect(r.data_source.selected.indices).to.be.equal([1])
    })
  })

  describe("in issue #8531", () => {
    it("initiates multiple downloads when using copy tool in a gridplot", async () => {
      function f(color: Color) {
        const copy = CopyTool.create()
        const copy_btn = copy.tool_button()
        const toolbar = Toolbar.create({tools: [copy], buttons: [copy_btn]})
        const p = fig([100, 100], {toolbar})
        p.scatter({x: [0, 1, 2], y: [0, 1, 2], color})
        return p
      }

      const plots = [
        [f("red"), f("green"), f("blue")],
        [f("yellow"), f("pink"), f("purple")],
      ]

      const grid = gridplot(plots, {merge_tools: true})
      const {view} = await display(grid)

      const {tool_buttons} = view.toolbar_view
      expect(tool_buttons.length).to.be.equal(1)

      const [copy_btn] = tool_buttons
      const copy_btn_view = view.owner.get_one(copy_btn)

      const stub = sinon.stub(CopyToolView.prototype, "copy")
      stub.callsFake(async () => undefined)
      try {
        await tap(copy_btn_view.el)
        await defer()
        expect(stub.callCount).to.be.equal(1)
      } finally {
        stub.restore()
      }
    })
  })

  describe("in issue #8168", () => {
    it("allows to start selection from toolbar or axes", async () => {
      const p = fig([200, 200], {
        tools: [BoxSelectTool.create()],
        toolbar_location: "above",
        x_axis_location: null,
        y_axis_location: null,
        min_border: 0,
      })
      const r = p.scatter([1, 2, 3], [1, 2, 3])

      const {view} = await display(p)
      expect(r.data_source.selected.indices).to.be.equal([])

      const actions = new PlotActions(view, {units: "screen"})

      await actions.pan(xy(0, 0), xy(200, 200))
      expect(r.data_source.selected.indices).to.be.equal([])

      const tbv = view.owner.get_one(p.toolbar)
      await actions.pan(xy(0, tbv.bbox.height + 1), xy(200, 200))
      expect(r.data_source.selected.indices).to.be.equal([0, 1, 2])
    })
  })

  describe("in issue #12678", () => {
    type Range = [number, number]

    async function test(x_range: Range, y_range: Range) {
      const p = fig([200, 200], {x_range, y_range})
      const color_mapper = LinearColorMapper.create({palette: Spectral11})
      const glyph = p.image({image: {value: scalar_image()}, x: -5, y: -5, dw: 10, dh: 10, color_mapper})

      const {view} = await display(p)
      const glyph_view = view.owner.get_one(glyph)

      function hit_test(x: number, y: number): boolean {
        const sx = view.frame.x_scale.compute(x)
        const sy = view.frame.y_scale.compute(y)
        const result = glyph_view.hit_test({type: "point", sx, sy})
        return is_equal(result?.indices, [0])
      }

      expect(hit_test(0, 0)).to.be.true

      expect(hit_test(0, 10)).to.be.false
      expect(hit_test(0, -10)).to.be.false
      expect(hit_test(-10, 10)).to.be.false
      expect(hit_test(-10, -10)).to.be.false
      expect(hit_test(10, 10)).to.be.false
      expect(hit_test(10, -10)).to.be.false
      expect(hit_test(-10, 0)).to.be.false
      expect(hit_test(10, 0)).to.be.false
    }

    describe("doesn't allow correctly hit testing Image glyph", () => {
      it("with normal ranges", async () => {
        await test([-15, 15], [-15, 15])
      })

      it("with reversed ranges", async () => {
        await test([15, -15], [15, -15])
      })

      it("with reversed x-range", async () => {
        await test([15, -15], [-15, 15])
      })

      it("with reversed y-range", async () => {
        await test([-15, 15], [15, -15])
      })
    })
  })

  describe("in issue #9752", () => {
    it("prevents from hit testing Rect glyph with angle != 0", async () => {
      const plot = fig([600, 600], {tools: "pan,wheel_zoom,hover", toolbar_location: "right"})

      const index =  [ 0,  1,  2, 3,  4,  5,  6,   7,   8]
      const x =      [-3, -2, -1, 0,  1,  2,  3,  -2,   2]
      const y =      [-3, -2, -1, 0,  1,  2,  3,   2,  -2]
      const width =  [ 3,  2,  1, 1,  1,  2,  3,   2,   3]
      const height = [ 3,  2,  1, 1,  1,  2,  3,   2,   3]
      const angle =  [45, 30, 15, 0, 15, 30, 45, 270, 450]

      const rect = plot.rect({x, y, width, height, angle, angle_units: "deg", fill_alpha: 0.5})
      plot.text({x, y, text: index.map((i) => `${i}`), anchor: "center"})

      const {view} = await display(plot)
      const rect_view = view.owner.get_one(rect)

      function hit_test(x: number, y: number): Arrayable<number> | undefined {
        const sx = view.frame.x_scale.compute(x)
        const sy = view.frame.y_scale.compute(y)
        return rect_view.hit_test({type: "point", sx, sy})?.indices
      }

      expect(hit_test(0, 0)).to.be.equal([3])
      expect(hit_test(-2, 2)).to.be.equal([7])

      expect(hit_test(-3, -3)).to.be.equal([0])
      expect(hit_test(-2, -2)).to.be.equal([0, 1])
      expect(hit_test(-1, -1)).to.be.equal([2])
      expect(hit_test(0, 0)).to.be.equal([3])
      expect(hit_test(1, 1)).to.be.equal([4])
      expect(hit_test(2, 2)).to.be.equal([5, 6])
      expect(hit_test(3, 3)).to.be.equal([6])
      expect(hit_test(-2, 2)).to.be.equal([7])
      expect(hit_test(2, -2)).to.be.equal([8])

      expect(hit_test(2, -4)).to.be.equal([])
      expect(hit_test(2, 3)).to.be.equal([5, 6])
      expect(hit_test(2.75, 1.2)).to.be.equal([])
      expect(hit_test(-1.1, -2.7)).to.be.equal([])
    })
  })

  describe("in issue #12778", () => {
    it("doesn't allow emitting RangesUpdate event for linked plots", async () => {
      const p0 = fig([200, 200], {tools: "pan"})
      const p1 = fig([200, 200], {tools: "pan", x_range: p0.x_range, y_range: p0.y_range})
      const p2 = fig([200, 200], {tools: "pan", x_range: p0.x_range})

      p0.scatter([1, 2, 3], [0, 1, 2])
      p1.scatter([1, 2, 3], [2, 3, 4])
      p2.scatter([1, 2, 3], [5, 6, 7])

      const events: RangesUpdate[] = []
      p0.on_event(RangesUpdate, (event) => events.push(event))
      p1.on_event(RangesUpdate, (event) => events.push(event))
      p2.on_event(RangesUpdate, (event) => events.push(event))

      const row = Row.create({children: [p0, p1, p2]})
      const {view} = await display(row)

      const pv0 = view.owner.get_one(p0)
      const actions = new PlotActions(pv0)
      await actions.pan(xy(2, 1), xy(2, 3))

      expect(events.length).to.be.equal(3)

      expect(events[0].origin).to.be.equal(p0)
      expect(events[1].origin).to.be.equal(p1)
      expect(events[2].origin).to.be.equal(p2)
    })
  })

  describe("in issue #12797", () => {
    it("allows UIElement with qualified type to use invalid characters in CSS classes", async () => {
      const obj = QualifiedModel.create()
      const {view} = await display(obj, [200, 200])
      const cls = "bk-some-external-provider-QualifiedModel"
      expect(view.el.classList.contains(cls)).to.be.true
    })
  })

  describe("in issue #6683", () => {
    it("doesn't allow TableDataProvider to correctly sort strings with accents", async () => {
      const source = ColumnDataSource.create({
        data: {
          words: ["met", "no", "mute", "méteo", "mill", "mole"],
        },
      })
      const indices = BitSet.from_indices(6, [0, 1, 2, 3, 4, 5])
      const view = IndexedSubset.create({indices})
      const provider = new TableDataProvider(source, view)
      const table_column = TableColumn.create({field: "words"})
      const table_column_view = await build_view(table_column, {parent: null})
      const column = table_column_view.toColumn()

      provider.sort_data([{columnId: column.id, sortCol: column, sortAsc: true}])
      const records_asc = provider.getRecords()
      expect(records_asc).to.be.equal([
        {words: "met",   [DTINDEX_NAME]: 0},
        {words: "méteo", [DTINDEX_NAME]: 3},
        {words: "mill",  [DTINDEX_NAME]: 4},
        {words: "mole",  [DTINDEX_NAME]: 5},
        {words: "mute",  [DTINDEX_NAME]: 2},
        {words: "no",    [DTINDEX_NAME]: 1},
      ])

      provider.sort_data([{columnId: column.id, sortCol: column, sortAsc: false}])
      const records_dsc = provider.getRecords()
      expect(records_dsc).to.be.equal([
        {words: "no",    [DTINDEX_NAME]: 1},
        {words: "mute",  [DTINDEX_NAME]: 2},
        {words: "mole",  [DTINDEX_NAME]: 5},
        {words: "mill",  [DTINDEX_NAME]: 4},
        {words: "méteo", [DTINDEX_NAME]: 3},
        {words: "met",   [DTINDEX_NAME]: 0},
      ])
    })
  })

  describe("in issue #13139", () => {
    function make_plot(width: number, height: number) {
      const p = fig([width, height], {output_backend: "webgl"})
      p.line([0, 1], [0, 1])
      return p
    }

    it("raises DOMException if webgl canvas width is zero", async () => {
      await display(make_plot(0, 100))
    })
    it("raises DOMException if webgl canvas height is zero", async () => {
      await display(make_plot(100, 0))
    })
    it("raises DOMException if webgl canvas area is zero", async () => {
      await display(make_plot(0, 0))
    })
  })

  describe("in issue #12078", () => {
    it("doesn't allow to correctly hit test Marker and Scatter glyphs", async () => {
      const p = XYPlot.create()
      const source = ColumnDataSource.create({
        data: {
          x: [0, 1, 3, 4],
          y: [0, 1, 3, 4],
        },
      })
      const glyph = Scatter.create({marker: "circle", size: 20})
      const r = p.add_glyph(glyph, source)
      const {view: pv} = await display(p)
      const rv = pv.owner.get_one(r)

      function at(x: number, y: number) {
        const sx = pv.frame.x_scale.compute(x)
        const sy = pv.frame.y_scale.compute(y)
        return {sx, sy}
      }

      function rect(x0: number, y0: number, x1: number, y1: number) {
        const {sx: sx0, sy: sy0} = at(x0, y0)
        const {sx: sx1, sy: sy1} = at(x1, y1)
        return {sx0, sy0, sx1, sy1}
      }

      function poly(x0: number, y0: number, x1: number, y1: number) {
        const {sx: sx0, sy: sy0} = at(x0, y0)
        const {sx: sx1, sy: sy1} = at(x1, y1)
        return {sx: [sx0, sx1, sx1, sx0], sy: [sy0, sy0, sy1, sy1]}
      }

      const result0 = rv.hit_test({type: "point", ...at(2, 2)})
      expect(result0?.indices).to.be.equal([])

      const result1 = rv.hit_test({type: "point", ...at(3, 3)})
      expect(result1?.indices).to.be.equal([2])

      const result2 = rv.hit_test({type: "span", direction: "h", ...at(2, 2)})
      expect(result2?.indices).to.be.equal([])

      const result3 = rv.hit_test({type: "span", direction: "h", ...at(3, 3)})
      expect(result3?.indices).to.be.equal([2])

      const result4 = rv.hit_test({type: "span", direction: "v", ...at(2, 2)})
      expect(result4?.indices).to.be.equal([])

      const result5 = rv.hit_test({type: "span", direction: "v", ...at(3, 3)})
      expect(result5?.indices).to.be.equal([2])

      const result6 = rv.hit_test({type: "rect", ...rect(1.5, 1.5, 2.5, 2.5)})
      expect(result6?.indices).to.be.equal([])

      const result7 = rv.hit_test({type: "rect", ...rect(2.5, 2.5, 3.5, 3.5)})
      expect(result7?.indices).to.be.equal([2])

      const result8 = rv.hit_test({type: "poly", ...poly(1.5, 1.5, 2.5, 2.5)})
      expect(result8?.indices).to.be.equal([])

      const result9 = rv.hit_test({type: "poly", ...poly(2.5, 2.5, 3.5, 3.5)})
      expect(result9?.indices).to.be.equal([2])
    })
  })

  describe("in issue #13217", () => {
    it("doesn't allow to bind this in non-module CustomJS", async () => {
      const obj = XYPlot.create()
      const cb = CustomJS.create({args: {arg0: "abc"}, code: "return [this, arg0, cb_obj, cb_data.data0]"})
      const result = await cb.execute(obj, {data0: 123})
      expect(result).to.be.equal([obj, "abc", obj, 123])
    })
  })

  describe("in issue #13248", () => {
    it("doesn't allow to render an invisible plot with a tile renderer", async () => {
      function box(width: number, height: number): HTMLElement {
        return div({style: {width: `${width}px`, height: `${height}px`, display: "none"}})
      }

      const osm_source = WMTSTileSource.create({
        // url: "https://c.tile.openstreetmap.org/{Z}/{X}/{Y}.png",
        url: "/assets/tiles/osm/{Z}_{X}_{Y}.png",
        attribution: "&copy; (0) OSM source attribution",
      })

      const osm = TileRenderer.create({tile_source: osm_source})

      const p = fig([200, 200], {
        x_range: [-2000000, 6000000],
        y_range: [-1000000, 7000000],
        x_axis_type: "mercator",
        y_axis_type: "mercator",
        renderers: [osm],
      })

      using spy = spy_instance(osm_source, "get_tiles_by_extent")
      await display(p, [250, 250], box(200, 200))
      expect(spy.called).to.be.false
    })
  })

  describe("in issue #13299", () => {
    it("doesn't allow to update Button's icon when it's replaced with a new icon", async () => {
      const icon = TablerIcon.create({icon_name: "thumb-up"})
      const button = Button.create({icon, label: "Like"})

      const {view} = await display(button)

      const new_icon = TablerIcon.create({icon_name: "thumb-down"})
      button.icon = new_icon
      await view.ready

      const new_icon_view = view.owner.get_one(new_icon)
      expect(view.button_el.contains(new_icon_view.el)).to.be.true
      expect(view.owner.find_one(icon)).to.be.null
    })
  })

  describe("in issue #13377", () => {
    it("doesn't allow serialization of unset readonly properties", async () => {
      const obj = ModelWithUnsetReadonly.create()
      const doc = new Document()
      doc.add_root(obj)
      expect(doc.to_json()).to.be.equal({
        version,
        title: "Bokeh Application",
        config: {
          $type: "DocumentConfig",
          $id: doc.config.id,
          name: null,
          _js_property_callbacks: {type: "map"},
          _js_property_callback_policies: {type: "map"},
          _js_event_callbacks: {type: "map"},
          _subscribed_changes: {type: "map"},
          _subscribed_events: {type: "set"},
          syncable: true,
          user_data: null,
          tags: [],
          reconnect_session: true,
          notify_connection_status: true,
          notifications: {
            $type: "Notifications",
            $id: doc.config.notifications!.id,
            name: null,
            _js_property_callbacks: {type: "map"},
            _js_property_callback_policies: {type: "map"},
            _js_event_callbacks: {type: "map"},
            _subscribed_changes: {type: "map"},
            _subscribed_events: {type: "set"},
            syncable: true,
            user_data: null,
            tags: [],
            html_attributes: {type: "map"},
            html_id: null,
            css_classes: [],
            css_variables: {type: "map"},
            styles: {type: "map"},
            stylesheets: [],
            visible: true,
            context_menu: null,
          },
          color_scheme: "system",
        },
        roots: [{
          $type: "ModelWithUnsetReadonly",
          $id: obj.id,
          name: null,
          _js_property_callbacks: {type: "map"},
          _js_property_callback_policies: {type: "map"},
          _js_event_callbacks: {type: "map"},
          _subscribed_changes: {type: "map"},
          _subscribed_events: {type: "set"},
          syncable: true,
          user_data: null,
          tags: [],
        }],
      })
    })
  })

  describe("in issue #13416", () => {
    it("doesn't allow categorical mapping of non-factors to nan_color", async () => {
      const mapper = CategoricalColorMapper.create({
        factors: ["a", "b"],
        palette: ["red", "green"],
        nan_color: "black",
      })

      const data = ["a", "c", "a", "b", null, "b", "a", NaN]
      const result = convert_to_uint32_palette(["red", "black", "red", "green", "black", "green", "red", "black"])

      expect(mapper.v_compute(data)).to.be.equal(result)
    })
  })

  describe("in issue #13414", () => {
    it("doesn't allow re-render Icon when its properties change", async () => {
      const icon = TablerIcon.create({icon_name: "eye", size: "1.2em"})
      const button = Button.create({icon, label: "Visibility"})

      const {view} = await display(button)

      const icon_view = view.owner.get_one(icon)
      using render = restorable(sinon.spy(icon_view, "render"))

      icon.icon_name = "eye-off"
      await view.ready

      expect(render.calledOnce).to.be.true
    })
  })

  describe("in issue #13456", () => {
    it("doesn't allow reuse nodes when updating RangeTool's overlay", async () => {
      const x_range = Range1d.create({start: 0, end: 1})
      const x_range_tool = RangeTool.create({x_range})

      x_range_tool.update_overlay_from_ranges()
      expect(x_range_tool.overlay.left).to.be.equal(0)
      expect(x_range_tool.overlay.right).to.be.equal(1)
      expect(x_range_tool.overlay.top).to.be.instanceof(Node)
      expect(x_range_tool.overlay.bottom).to.be.instanceof(Node)

      const prev_top = x_range_tool.overlay.top
      const prev_bottom = x_range_tool.overlay.bottom

      x_range.start = 10
      x_range.end = 20
      x_range_tool.update_overlay_from_ranges()
      expect(x_range_tool.overlay.left).to.be.equal(10)
      expect(x_range_tool.overlay.right).to.be.equal(20)
      expect(x_range_tool.overlay.top).to.be.equal(prev_top)
      expect(x_range_tool.overlay.bottom).to.be.equal(prev_bottom)

      const y_range = Range1d.create({start: 0, end: 1})
      const y_range_tool = RangeTool.create({y_range})

      y_range_tool.update_overlay_from_ranges()
      expect(y_range_tool.overlay.left).to.be.instanceof(Node)
      expect(y_range_tool.overlay.right).to.be.instanceof(Node)
      expect(y_range_tool.overlay.top).to.be.equal(1)
      expect(y_range_tool.overlay.bottom).to.be.equal(0)

      const prev_left = y_range_tool.overlay.left
      const prev_right = y_range_tool.overlay.right

      y_range.start = 10
      y_range.end = 20
      y_range_tool.update_overlay_from_ranges()
      expect(y_range_tool.overlay.left).to.be.equal(prev_left)
      expect(y_range_tool.overlay.right).to.be.equal(prev_right)
      expect(y_range_tool.overlay.top).to.be.equal(20)
      expect(y_range_tool.overlay.bottom).to.be.equal(10)
    })
  })

  describe("in issue #13064", () => {
    it("doesn't allow spinner to follow the correct format when value's precision is higher than step's precision", async () => {
      const obj = Spinner.create({value: 0.3, low: 0, mode: "float", step: 1, format: "0.0"})
      const {view} = await display(obj, [500, 400])
      const button = view.shadow_el.querySelector(".bk-spin-btn-up")!
      const input = view.shadow_el.querySelector(".bk-input") as HTMLInputElement

      expect(input.value).to.be.equal("0.3")

      const ev = new MouseEvent("mousedown")
      const ev2 = new MouseEvent("mouseup")
      button.dispatchEvent(ev)
      button.dispatchEvent(ev2)
      await view.ready
      expect(input.value).to.be.equal("1.3")
    })
  })

  describe("in issue #13556", () => {
    it("doesn't allow creation of correct DOM elements for imported stylesheets", async () => {
      const style0 = GlobalImportedStyleSheet.create({url: "/assets/css/global.css"})
      const style1 = ImportedStyleSheet.create({url: "/assets/css/local.css"})

      const style2 = GlobalInlineStyleSheet.create({css: ":root { --global-inline: 1; }"})
      const style3 = InlineStyleSheet.create({css: ":host { --local-inline: 1; }"})

      const pane = Pane.create({stylesheets: [style0, style1, style2, style3]})
      const {view} = await display(pane, [100, 100])

      expect(document.head.querySelectorAll("link[href='/assets/css/global.css']").length).to.be.equal(1)
      expect(view.shadow_el.querySelectorAll("link[href='/assets/css/local.css']").length).to.be.equal(1)

      const to_css = (stylesheet: CSSStyleSheet) => {
        return [...stylesheet.cssRules].map((r) => r.cssText).join("\n")
      }

      expect([...document.head.querySelectorAll("style")].filter((el) => el.textContent.includes("--global-inline: 1")).length).to.be.equal(1)
      expect(view.shadow_el.adoptedStyleSheets.map(to_css).filter((css) => css.includes("--local-inline: 1")).length).to.be.equal(1)

      await poll(() => [...document.styleSheets].some((style) => style.href?.includes("global.css") ?? false))
      await poll(() => [...view.shadow_el.styleSheets].some((style) => style.href?.includes("global.css") ?? false))

      expect(getComputedStyle(document.documentElement).getPropertyValue("--global-imported")).to.be.equal("1")
      expect(getComputedStyle(view.el).getPropertyValue("--local-imported")).to.be.equal("1")

      expect(getComputedStyle(document.documentElement).getPropertyValue("--global-inline")).to.be.equal("1")
      expect(getComputedStyle(view.el).getPropertyValue("--local-inline")).to.be.equal("1")
    })
  })

  describe("in issue #13500", () => {
    function fields<T extends object>(data: T): {[K in keyof T]: Field} {
      const result: {[key: string]: Field} = {}
      for (const field of keys(data)) {
        result[field] = {field}
      }
      return result as {[K in keyof T]: Field}
    }

    describe("doesn't allow to correctly compute coordinates in BoxEditTool", () => {
      it("of Rect glyph", async () => {
        const p = fig([400, 400], {
          x_range: [0, 10], y_range: [0, 10],
          x_axis_type: null, y_axis_type: null,
          min_border: 0,
        })

        const data = {
          x:      [3.0],
          y:      [2.0],
          width:  [4.0],
          height: [2.0],
          color:  ["red"],
        }
        const source = ColumnDataSource.create({data})
        const {x, y, width, height, color} = fields(data)
        const renderer = p.rect({x, y, width, height, color, source})

        const edit_tool = BoxEditTool.create({renderers: [renderer], default_overrides: {color: "green"}})
        p.add_tools(edit_tool)
        p.toolbar.active_drag = edit_tool

        const {view} = await display(p)

        await actions(view).pan_along(line(xy(7, 4), xy(9, 8)), {shift: true})

        expect(data).to.be.equal({
          x:      [3.0, 8.0],
          y:      [2.0, 6.0],
          width:  [4.0, 2.0],
          height: [2.0, 4.0],
          color:  ["red", "green"],
        })
      })

      it("of Block glyph", async () => {
        const p = fig([400, 400], {
          x_range: [0, 10], y_range: [0, 10],
          x_axis_type: null, y_axis_type: null,
          min_border: 0,
        })

        const data = {
          x:      [3.0],
          y:      [2.0],
          width:  [4.0],
          height: [2.0],
          color:  ["red"],
        }
        const source = ColumnDataSource.create({data})
        const {x, y, width, height, color} = fields(data)
        const renderer = p.rect({x, y, width, height, color, source})

        const edit_tool = BoxEditTool.create({renderers: [renderer], default_overrides: {color: "green"}})
        p.add_tools(edit_tool)
        p.toolbar.active_drag = edit_tool

        const {view} = await display(p)

        await actions(view).pan_along(line(xy(7, 4), xy(9, 8)), {shift: true})

        expect(data).to.be.equal({
          x:      [3.0, 8.0],
          y:      [2.0, 6.0],
          width:  [4.0, 2.0],
          height: [2.0, 4.0],
          color:  ["red", "green"],
        })
      })

      it("of Quad glyph", async () => {
        const p = fig([400, 400], {
          x_range: [0, 10], y_range: [0, 10],
          x_axis_type: null, y_axis_type: null,
          min_border: 0,
        })

        const data = {
          left:   [3.0],
          right:  [2.0],
          top:    [4.0],
          bottom: [2.0],
          color:  ["red"],
        }
        const source = ColumnDataSource.create({data})
        const {left, right, top, bottom, color} = fields(data)
        const renderer = p.quad({left, right, top, bottom, color, source})

        const edit_tool = BoxEditTool.create({renderers: [renderer], default_overrides: {color: "green"}})
        p.add_tools(edit_tool)
        p.toolbar.active_drag = edit_tool

        const {view} = await display(p)

        await actions(view).pan_along(line(xy(7, 4), xy(9, 8)), {shift: true})

        expect(data).to.be.equal({
          left:   [3.0, 7.0],
          right:  [2.0, 9.0],
          top:    [4.0, 8.0],
          bottom: [2.0, 4.0],
          color:  ["red", "green"],
        })
      })

      it("of HBar glyph", async () => {
        const p = fig([400, 400], {
          x_range: [0, 10], y_range: [0, 10],
          x_axis_type: null, y_axis_type: null,
          min_border: 0,
        })

        const data = {
          y:      [3.0],
          height: [2.0],
          left:   [2.0],
          right:  [4.0],
          color:  ["red"],
        }
        const source = ColumnDataSource.create({data})
        const {y, height, left, right, color} = fields(data)
        const renderer = p.hbar({y, height, left, right, color, source})

        const edit_tool = BoxEditTool.create({renderers: [renderer], default_overrides: {color: "green"}})
        p.add_tools(edit_tool)
        p.toolbar.active_drag = edit_tool

        const {view} = await display(p)

        await actions(view).pan_along(line(xy(7, 4), xy(9, 8)), {shift: true})

        expect(data).to.be.equal({
          y:      [3.0, 6.0],
          height: [2.0, 4.0],
          left:   [2.0, 7.0],
          right:  [4.0, 9.0],
          color:  ["red", "green"],
        })
      })

      it("of VBar glyph", async () => {
        const p = fig([400, 400], {
          x_range: [0, 10], y_range: [0, 10],
          x_axis_type: null, y_axis_type: null,
          min_border: 0,
        })

        const data = {
          x:      [3.0],
          width:  [2.0],
          top:    [4.0],
          bottom: [2.0],
          color:  ["red"],
        }
        const source = ColumnDataSource.create({data})
        const {x, width, top, bottom, color} = fields(data)
        const renderer = p.vbar({x, width, top, bottom, color, source})

        const edit_tool = BoxEditTool.create({renderers: [renderer], default_overrides: {color: "green"}})
        p.add_tools(edit_tool)
        p.toolbar.active_drag = edit_tool

        const {view} = await display(p)

        await actions(view).pan_along(line(xy(7, 4), xy(9, 8)), {shift: true})

        expect(data).to.be.equal({
          x:      [3.0, 8.0],
          width:  [2.0, 2.0],
          top:    [4.0, 8.0],
          bottom: [2.0, 4.0],
          color:  ["red", "green"],
        })
      })

      it("of HStrip glyph", async () => {
        const p = fig([400, 400], {
          x_range: [0, 10], y_range: [0, 10],
          x_axis_type: null, y_axis_type: null,
          min_border: 0,
        })

        const data = {
          y0:    [1.0],
          y1:    [3.0],
          color: ["red"],
        }
        const source = ColumnDataSource.create({data})
        const {y0, y1, color} = fields(data)
        const renderer = p.hstrip({y0, y1, color, source})

        const edit_tool = BoxEditTool.create({renderers: [renderer], default_overrides: {color: "green"}})
        p.add_tools(edit_tool)
        p.toolbar.active_drag = edit_tool

        const {view} = await display(p)

        await actions(view).pan_along(line(xy(7, 4), xy(9, 8)), {shift: true})

        expect(data).to.be.equal({
          y0:    [1.0, 4.0],
          y1:    [3.0, 8.0],
          color: ["red", "green"],
        })
      })

      it("of VStrip glyph", async () => {
        const p = fig([400, 400], {
          x_range: [0, 10], y_range: [0, 10],
          x_axis_type: null, y_axis_type: null,
          min_border: 0,
        })

        const data = {
          x0:    [2.0],
          x1:    [4.0],
          color: ["red"],
        }
        const source = ColumnDataSource.create({data})
        const {x0, x1, color} = fields(data)
        const renderer = p.vstrip({x0, x1, color, source})

        const edit_tool = BoxEditTool.create({renderers: [renderer], default_overrides: {color: "green"}})
        p.add_tools(edit_tool)
        p.toolbar.active_drag = edit_tool

        const {view} = await display(p)

        await actions(view).pan_along(line(xy(7, 4), xy(9, 8)), {shift: true})

        expect(data).to.be.equal({
          x0:    [2.0, 7.0],
          x1:    [4.0, 9.0],
          color: ["red", "green"],
        })
      })
    })
  })

  describe("in issue #13555", () => {
    it("doesn't allow to compute correct image index for inverted ranges", async () => {
      const n = 5

      async function plot(x_flipped: boolean, y_flipped: boolean) {
        const x = linspace(0, 10, n)
        const y = linspace(0, 10, n)

        const values: number[] = []
        for (const yi of y) {
          for (const xi of x) {
            values.push(xi + yi)
          }
        }
        const image = ndarray(values, {dtype: "float64", shape: [n, n]})

        const x_range = DataRange1d.create({flipped: x_flipped})
        const y_range = DataRange1d.create({flipped: y_flipped})

        const p = fig([300, 300], {x_range, y_range, toolbar_location: "right"})

        const color_mapper = LinearColorMapper.create({palette: Viridis256})
        const img = p.image({image: [image], x: 0, y: 0, dw: 2*n, dh: 2*n, color_mapper})

        const hover = TapTool.create({renderers: [img], behavior: "select"})
        p.add_tools(hover)

        const {view} = await display(p)
        return {view, img}
      }

      function image_index(i: number, j: number) {
        return [{index: 0, i, j, flat_index: j*n + i}]
      }

      async function test(options: {x_flipped: boolean, y_flipped: boolean}) {
        const {x_flipped, y_flipped} = options

        const {view, img} = await plot(x_flipped, y_flipped)
        const actions = new PlotActions(view)

        await actions.tap({x: 1, y: 1})
        await view.ready
        expect(img.data_source.selected.image_indices).to.be.equal(image_index(0, 0))
        img.data_source.selected.clear()
        await view.ready

        await actions.tap({x: 2*n-1, y: 1})
        await view.ready
        expect(img.data_source.selected.image_indices).to.be.equal(image_index(n-1, 0))
        img.data_source.selected.clear()
        await view.ready

        await actions.tap({x: 1, y: 2*n-1})
        await view.ready
        expect(img.data_source.selected.image_indices).to.be.equal(image_index(0, n-1))
        img.data_source.selected.clear()
        await view.ready

        await actions.tap({x: 2*n-1, y: 2*n-1})
        await view.ready
        expect(img.data_source.selected.image_indices).to.be.equal(image_index(n-1, n-1))
        img.data_source.selected.clear()
        await view.ready
      }

      await test({x_flipped: false, y_flipped: false})
      await test({x_flipped: true,  y_flipped: false})
      await test({x_flipped: false, y_flipped: true})
      await test({x_flipped: true,  y_flipped: true})
    })
  })

  describe("in issue #9663", () => {
    it("doesn't allow to compute correct image index for log scales", async () => {
      const n = 5

      async function plot(x_axis_type: AxisType, y_axis_type: AxisType) {
        const x = x_axis_type == "log" ? logspace(0, n-1, n) : linspace(0, n-1, n)
        const dw = x[n-1] - x[0]

        const y = y_axis_type == "log" ? logspace(0, n-1, n) : linspace(0, n-1, n)
        const dh = y[n-1] - y[0]

        const values: number[] = []
        for (const yi of y) {
          for (const xi of x) {
            values.push(xi + yi)
          }
        }
        const image = ndarray(values, {dtype: "float64", shape: [n, n]})

        const x_range = DataRange1d.create()
        const y_range = DataRange1d.create()

        const p = fig([300, 300], {x_range, y_range, toolbar_location: "right", x_axis_type, y_axis_type})

        const color_mapper = LinearColorMapper.create({palette: Viridis256})
        const img = p.image({image: [image], x: x[0], y: y[0], dw, dh, color_mapper})

        const hover = TapTool.create({renderers: [img], behavior: "select"})
        p.add_tools(hover)

        const {view} = await display(p)
        return {view, img}
      }

      function image_index(i: number, j: number) {
        return [{index: 0, i, j, flat_index: j*n + i}]
      }

      async function test(options: {x_axis_type: AxisType, y_axis_type: AxisType}) {
        const {x_axis_type, y_axis_type} = options

        const x = x_axis_type == "log" ? logspace(0, n-1, n) : linspace(0, n-1, n)
        const y = y_axis_type == "log" ? logspace(0, n-1, n) : linspace(0, n-1, n)

        const {view, img} = await plot(x_axis_type, y_axis_type)
        const actions = new PlotActions(view)

        await actions.tap({x: x[0]+0.1, y: y[0]+0.1})
        await view.ready
        expect(img.data_source.selected.image_indices).to.be.equal(image_index(0, 0))
        img.data_source.selected.clear()
        await view.ready

        await actions.tap({x: x[n-1]-0.1, y: y[0]+0.1})
        await view.ready
        expect(img.data_source.selected.image_indices).to.be.equal(image_index(n-1, 0))
        img.data_source.selected.clear()
        await view.ready

        await actions.tap({x: x[0]+0.1, y: y[n-1]-0.1})
        await view.ready
        expect(img.data_source.selected.image_indices).to.be.equal(image_index(0, n-1))
        img.data_source.selected.clear()
        await view.ready

        await actions.tap({x: x[n-1]-0.1, y: y[n-1]-0.1})
        await view.ready
        expect(img.data_source.selected.image_indices).to.be.equal(image_index(n-1, n-1))
        img.data_source.selected.clear()
        await view.ready
      }

      await test({x_axis_type: "log", y_axis_type: "linear"})
      await test({x_axis_type: "linear", y_axis_type: "log"})
      await test({x_axis_type: "log", y_axis_type: "log"})
    })
  })

  describe("in issue #13293", () => {
    function indices(gv: GlyphRendererView, {x, y}: XY) {
      const sx = gv.coordinates.x_scale.compute(x)
      const sy = gv.coordinates.y_scale.compute(y)
      const htr = gv.hit_test({type: "point", sx, sy})
      expect_not_null(htr)
      return htr.line_indices
    }

    describe("doesn't allow to correctly hit-test VAreaStep", () => {
      it("with step_mode=before", async () => {
        const p = fig([300, 300], {title: "varea_step: before"})
        const g = p.varea_step({
          x: [1, 2, 3, 4, 5],
          y1: [12, 16, 14, 13, 15],
          y2: [1, 4, 2, 1, 3],
          step_mode: "before",
        })
        p.add_tools(HoverTool.create({tooltips: "i=$index, x=@x, y1=@y1, y2=@y2"}))

        const {view} = await display(p)
        const gv = view.owner.get_one(g)

        expect(indices(gv, xy(0.75, 10))).to.be.equal([])
        expect(indices(gv, xy(1.25, 10))).to.be.equal([1])
        expect(indices(gv, xy(1.75, 10))).to.be.equal([1])
        expect(indices(gv, xy(2.25, 10))).to.be.equal([2])
        expect(indices(gv, xy(2.75, 10))).to.be.equal([2])
      })

      it("with step_mode=center", async () => {
        const p = fig([300, 300], {title: "varea_step: center"})
        const g = p.varea_step({
          x: [1, 2, 3, 4, 5],
          y1: [12, 16, 14, 13, 15],
          y2: [1, 4, 2, 1, 3],
          step_mode: "center",
        })
        p.add_tools(HoverTool.create({tooltips: "i=$index, x=@x, y1=@y1, y2=@y2"}))

        const {view} = await display(p)
        const gv = view.owner.get_one(g)

        expect(indices(gv, xy(0.75, 10))).to.be.equal([])
        expect(indices(gv, xy(1.25, 10))).to.be.equal([0])
        expect(indices(gv, xy(1.75, 10))).to.be.equal([1])
        expect(indices(gv, xy(2.25, 10))).to.be.equal([1])
        expect(indices(gv, xy(2.75, 10))).to.be.equal([2])
      })

      it("with step_mode=after", async () => {
        const p = fig([300, 300], {title: "varea_step: after"})
        const g = p.varea_step({
          x: [1, 2, 3, 4, 5],
          y1: [12, 16, 14, 13, 15],
          y2: [1, 4, 2, 1, 3],
          step_mode: "after",
        })
        p.add_tools(HoverTool.create({tooltips: "i=$index, x=@x, y1=@y1, y2=@y2"}))

        const {view} = await display(p)
        const gv = view.owner.get_one(g)

        expect(indices(gv, xy(0.75, 10))).to.be.equal([])
        expect(indices(gv, xy(1.25, 10))).to.be.equal([0])
        expect(indices(gv, xy(1.75, 10))).to.be.equal([0])
        expect(indices(gv, xy(2.25, 10))).to.be.equal([1])
        expect(indices(gv, xy(2.75, 10))).to.be.equal([1])
      })
    })

    describe("doesn't allow to correctly hit-test HAreaStep", () => {
      it("with step_mode=before", async () => {
        const p = fig([300, 300], {title: "harea_step: before"})
        const g = p.harea_step({
          y: [1, 2, 3, 4, 5],
          x1: [1, 4, 2, 1, 3],
          x2: [12, 16, 14, 13, 15],
          step_mode: "before",
        })
        p.add_tools(HoverTool.create({tooltips: "i=$index, x1=@x1, x2=@x2, y=@y"}))

        const {view} = await display(p)
        const gv = view.owner.get_one(g)

        expect(indices(gv, xy(10, 0.75))).to.be.equal([])
        expect(indices(gv, xy(10, 1.25))).to.be.equal([1])
        expect(indices(gv, xy(10, 1.75))).to.be.equal([1])
        expect(indices(gv, xy(10, 2.25))).to.be.equal([2])
        expect(indices(gv, xy(10, 2.75))).to.be.equal([2])
      })

      it("with step_mode=center", async () => {
        const p = fig([300, 300], {title: "harea_step: center"})
        const g = p.harea_step({
          y: [1, 2, 3, 4, 5],
          x1: [1, 4, 2, 1, 3],
          x2: [12, 16, 14, 13, 15],
          step_mode: "center",
        })
        p.add_tools(HoverTool.create({tooltips: "i=$index, x1=@x1, x2=@x2, y=@y"}))

        const {view} = await display(p)
        const gv = view.owner.get_one(g)

        expect(indices(gv, xy(10, 0.75))).to.be.equal([])
        expect(indices(gv, xy(10, 1.25))).to.be.equal([0])
        expect(indices(gv, xy(10, 1.75))).to.be.equal([1])
        expect(indices(gv, xy(10, 2.25))).to.be.equal([1])
        expect(indices(gv, xy(10, 2.75))).to.be.equal([2])
      })

      it("with step_mode=after", async () => {
        const p = fig([300, 300], {title: "harea_step: after"})
        const g = p.harea_step({
          y: [1, 2, 3, 4, 5],
          x1: [1, 4, 2, 1, 3],
          x2: [12, 16, 14, 13, 15],
          step_mode: "after",
        })
        p.add_tools(HoverTool.create({tooltips: "i=$index, x1=@x1, x2=@x2, y=@y"}))

        const {view} = await display(p)
        const gv = view.owner.get_one(g)

        expect(indices(gv, xy(10, 0.75))).to.be.equal([])
        expect(indices(gv, xy(10, 1.25))).to.be.equal([0])
        expect(indices(gv, xy(10, 1.75))).to.be.equal([0])
        expect(indices(gv, xy(10, 2.25))).to.be.equal([1])
        expect(indices(gv, xy(10, 2.75))).to.be.equal([1])
      })
    })
  })

  describe("in issue #13507", () => {
    it("doesn't allow to emit RangesUpdate on plots linked by RangeTool's ranges", async () => {
      const source = ColumnDataSource.create({
        data: {
          x: [1, 2, 3, 4, 5],
          y: [1, 2, 3, 4, 5],
        },
      })

      const target_plot = fig([300, 200], {x_range: [1.5, 3.5], y_range: [1.5, 3.5]})
      target_plot.scatter({size: 20, source})

      const range_plot = fig([300, 200])
      range_plot.scatter({size: 20, source})

      const range_tool = RangeTool.create({
        x_range: target_plot.x_range,
        y_range: target_plot.y_range,
      })
      range_plot.add_tools(range_tool)

      const updates = {target: false, range: false}
      target_plot.on_event(RangesUpdate, () => updates.target = true)
      range_plot.on_event(RangesUpdate, () => updates.range = true)

      const layout = Column.create({children: [target_plot, range_plot]})
      const {view} = await display(layout)

      const pv = view.owner.get_one(range_plot)
      await actions(pv).pan(xy(2.5, 2.5), xy(3.5, 3.5))
      await view.ready

      expect(updates.target && updates.range).to.be.true
    })
  })

  describe("in issue #13536", () => {
    it("doesn't allow selected rows to sync correctly when rows are filtered", async () => {
      const source = ColumnDataSource.create({
        data: {
          index: [0, 1, 2],
          x: [1, 2, 3],
          y: ["a", "b", "c"],
        },
      })

      const columns = [
        TableColumn.create({field: "index", title: "#", width: 50}),
        TableColumn.create({field: "x", title: "x", width: 50}),
        TableColumn.create({field: "y", title: "y", width: 50}),
      ]
      const filter = AllIndices.create()
      const indexed_subset = IndexedSubset.create({filter})

      const table = DataTable.create({source, columns, selectable: "checkbox", view: indexed_subset, width: 300, height: 400})
      const {view} = await display(table, [350, 450])

      const checkbox1 = view.shadow_el.querySelectorAll(".slick-cell.l1.r1.bk-cell-select")[2]
      const checkbox1_el = checkbox1.querySelector('input[type="checkbox"]')
      expect_not_null(checkbox1_el)
      await mouse_click(checkbox1_el)
      expect(view.get_selected_rows()).to.be.equal([2])
      expect(table.source.selected.indices).to.be.equal([2])

      table.view.filter = IndexFilter.create({indices: [0, 1]})

      expect(view.get_selected_rows()).to.be.equal([])
      expect(table.source.selected.indices).to.be.equal([2])

      const checkbox2 = view.shadow_el.querySelectorAll(".slick-cell.l1.r1.bk-cell-select")[0]
      const checkbox2_el = checkbox2.querySelector('input[type="checkbox"]')
      expect_not_null(checkbox2_el)
      await mouse_click(checkbox2_el)
      expect(view.get_selected_rows()).to.be.equal([0])
      expect(table.source.selected.indices).to.be.equal([0, 2])

      table.view.filter = IndexFilter.create({indices: [0, 1, 2]})

      expect(sorted(view.get_selected_rows())).to.be.equal([0, 2])
      expect(sorted(table.source.selected.indices)).to.be.equal([0, 2])
    })
  })

  describe("in issue #13831", () => {
    it("allows addition of new indices to selection by default", async () => {
      const tap_tool = TapTool.create()
      const p = fig([200, 200], {tools: [tap_tool]})
      const cr = p.circle({x: [0, 1, 2, 3], y: [0, 1, 2, 3], radius: [0.5, 0.75, 1.0, 1.25], color: ["red", "green", "blue", "yellow"], alpha: 0.8})
      const ds = cr.data_source

      const {view} = await display(p)
      const pv = actions(view)

      expect(ds.selected.indices).to.be.equal([])

      async function tap_at(x: number, y: number) {
        await pv.tap(xy(x, y))
        await view.ready
      }

      await tap_at(0, 0)     // select red
      expect(ds.selected.indices).to.be.equal([0])

      await tap_at(0, 0)     // deselect red
      expect(ds.selected.indices).to.be.equal([])

      await tap_at(0, 0)     // select red
      expect(ds.selected.indices).to.be.equal([0])

      await tap_at(1, 1)     // select green
      expect(ds.selected.indices).to.be.equal([1])

      await tap_at(2, 2)     // select blue
      expect(ds.selected.indices).to.be.equal([2])

      await tap_at(3, 3)     // select yellow
      expect(ds.selected.indices).to.be.equal([3])

      await tap_at(4, 0)     // deselect
      expect(ds.selected.indices).to.be.equal([])

      await tap_at(2.5, 2.5) // select blue and yellow
      expect(ds.selected.indices).to.be.equal([2, 3])

      await tap_at(2.5, 2.5) // deselect blue and yellow
      expect(ds.selected.indices).to.be.equal([])

      await tap_at(2, 2)     // select blue
      expect(ds.selected.indices).to.be.equal([2])

      await tap_at(2.5, 2.5) // deselect blue and select yellow
      expect(ds.selected.indices).to.be.equal([3])
    })
  })

  describe("in issue #13951", () => {
    it("doesn't allow inheriting image data in Image-like glyphs", async () => {
      const p = fig([400, 400])

      const color_mapper = EqHistColorMapper.create({palette: Spectral11})
      const gr = p.image({image: [scalar_image()], x: 0, y: 0, dw: 10, dh: 10, color_mapper})

      const nonselection_color_mapper = EqHistColorMapper.create({palette: Viridis11})
      gr.nonselection_glyph = Image.create({x: 0, y: 0, dw: 10, dh: 10, color_mapper: nonselection_color_mapper})

      const {view} = await display(p)
      const grv = view.views.get_one(gr)

      expect_instanceof(grv.glyph, ImageView)
      expect_instanceof(grv.selection_glyph, ImageView)
      expect_instanceof(grv.nonselection_glyph, ImageView)
      expect_instanceof(grv.decimated_glyph, ImageView)
      expect_instanceof(grv.hover_glyph, ImageView)
      expect_instanceof(grv.muted_glyph, ImageView)

      expect(grv.glyph.inherited_image_data).to.be.false
      expect(grv.selection_glyph.inherited_image_data).to.be.true
      expect(grv.nonselection_glyph.inherited_image_data).to.be.false
      expect(grv.decimated_glyph.inherited_image_data).to.be.true
      expect(grv.hover_glyph.inherited_image_data).to.be.true
      expect(grv.muted_glyph.inherited_image_data).to.be.true
    })
  })

  describe("in issue #13965 and #14645", () => {
    it("doesn't allow to correctly index categories in CategoricalSlider", async () => {
      const categories = range(0, 20).map((i) => `${i}`)
      const slider = CategoricalSlider.create({categories, value: "0"})
      const {view} = await display(slider, [300, 50])

      const el = view.shadow_el.querySelector(`.${slider_css.handle}`)
      expect_not_null(el)
      expect(slider.value).to.be.equal("0")

      // The expectation is that no errors accumulate during sliding.
      for (const c of categories.slice(1)) {
        el.dispatchEvent(new KeyboardEvent("keydown", {key: "ArrowRight"}))
        await view.ready
        // After an event the tooltip and the slider value should be updated.
        // The displayed string shouldn't be "undefiend".
        expect(el.ariaValueText).to.be.equal(c)
        expect(slider.value).to.be.equal(c)
      }
    })
  })

  describe("in issue #14058", () => {
    it("doesn't allow emitting UI events for all but the first tool", async () => {
      async function test(tools: ToolName[], active_drag: ToolName) {
        const p = fig([200, 200], {tools, active_drag})
        const gr = p.scatter([1, 2, 3], [1, 2, 3], {size: 20})
        gr.data_source.selected.indices = [1]
        const {view} = await display(p)
        view.canvas_view.events_el.focus()
        expect(gr.data_source.selected.indices).to.be.equal([1])
        const ev = new KeyboardEvent("keyup", {key: "Escape"})
        view.canvas_view.events_el.dispatchEvent(ev)
        await view.ready
        expect(gr.data_source.selected.indices).to.be.equal([])
      }

      await test(["box_select", "lasso_select"], "box_select")
      await test(["box_select", "lasso_select"], "lasso_select")
      await test(["lasso_select", "box_select"], "box_select")
      await test(["lasso_select", "box_select"], "lasso_select")
    })
  })

  describe("in issue #14072", () => {
    it("doesn't allow Spinner widget to react to wheel events when focused", async () => {
      const spinner = Spinner.create({value: 0, step: 1, width: 100})
      const {view} = await display(spinner, [150, 100])
      const input_el = view.shadow_el.querySelector("input")!
      expect(spinner.value).to.be.equal(0)

      window.focus() // make sure spinner doesn't have focus
      await scroll_up(input_el)
      await view.ready
      await scroll_up(input_el)
      await view.ready
      expect(spinner.value).to.be.equal(0)
      await scroll_down(input_el)
      await view.ready
      expect(spinner.value).to.be.equal(0)

      input_el.focus()
      await scroll_up(input_el)
      await view.ready
      await scroll_up(input_el)
      await view.ready
      expect(spinner.value).to.be.equal(2)
      await scroll_down(input_el)
      await view.ready
      expect(spinner.value).to.be.equal(1)
    })
  })

  describe("in issue #14107", () => {
    it("doesn't allow for default browser touch actions when no tools are enabled", async () => {
      const p0 = fig([200, 200], {tools: [], toolbar_location: "right"})
      p0.scatter([1, 2, 3], [1, 2, 3], {size: 20})
      const {view: pv0} = await display(p0)
      expect(getComputedStyle(pv0.canvas.events_el).touchAction).to.be.equal("auto")

      const pan1 = PanTool.create()
      const p1 = fig([200, 200], {tools: [pan1], active_drag: pan1, toolbar_location: "right"})
      p1.scatter([1, 2, 3], [1, 2, 3], {size: 20})
      const {view: pv1} = await display(p1)
      expect(getComputedStyle(pv1.canvas.events_el).touchAction).to.be.equal("pinch-zoom")

      const zoom2 = WheelZoomTool.create()
      const p2 = fig([200, 200], {tools: [zoom2], active_scroll: zoom2, toolbar_location: "right"})
      p2.scatter([1, 2, 3], [1, 2, 3], {size: 20})
      const {view: pv2} = await display(p2)
      expect(getComputedStyle(pv2.canvas.events_el).touchAction).to.be.equal("pan-x pan-y")

      const pan3 = PanTool.create()
      const zoom3 = WheelZoomTool.create()
      const p3 = fig([200, 200], {tools: [pan3, zoom3], active_drag: pan3, active_scroll: zoom3, toolbar_location: "right"})
      p3.scatter([1, 2, 3], [1, 2, 3], {size: 20})
      const {view: pv3} = await display(p3)
      expect(getComputedStyle(pv3.canvas.events_el).touchAction).to.be.equal("none")
    })
  })

  describe("in issue #14164", () => {
    it("doesn't allow to use the correct CSS color syntax in SVG output", async () => {
      const canvas = Canvas.create({
        stylesheets: [":host {width: 100px; height: 100px}"],
        output_backend: "svg",
      })
      const {view} = await display(canvas, [100, 100])

      const {ctx} = view.primary
      ctx.fillStyle = "rgb(0 128 255 / 0.5)"
      ctx.fillRect(0, 0, 100, 100)

      const blob = await view.to_blob()
      const svg = await blob.text()

      expect(svg).to.be.equal('\
<svg version="1.1" xmlns="http://www.w3.org/2000/svg" width="100" height="100">\
<defs/>\
<path fill="rgb(0,128,255)" stroke="none" paint-order="stroke" d="M 0 0 L 100 0 L 100 100 L 0 100 L 0 0 Z" fill-opacity="0.5"/>\
</svg>\
')
    })
  })

  describe("in issue #14424", () => {
    it("doesn't allow render a plot with Patches glyph and an empty data source", async () => {
      const data_source = ColumnDataSource.create({data: {}})

      const plot = XYPlot.create()
      const glyph = Patches.create({xs: {field: "xs"}, ys: {field: "ys"}})
      const renderer = GlyphRenderer.create({data_source, glyph})
      plot.renderers.push(renderer)

      await display(plot)
    })
  })

  describe("in issue #14435", () => {
    it("doesn't allow maintain parent layout styles after child re-renders", async () => {
      const s0 = Spacer.create({width: 50, height: 50, stylesheets: [":host { background-color: red; }"]})
      const s1 = Spacer.create({width: 50, height: 50, stylesheets: [":host { background-color: green; }"]})
      const s2 = Spacer.create({width: 50, height: 50, stylesheets: [":host { background-color: blue; }"]})

      const row = Row.create({children: [s0, s1, s2]})
      const {view} = await display(row)

      const sv0 = view.owner.get_one(s0)
      const sv1 = view.owner.get_one(s1)
      const sv2 = view.owner.get_one(s2)

      const css = (view: ViewOf<Spacer>) => `
${view.host_selector} {
  flex: 0 0 50px;
  min-width: 0;
  min-height: 0;
}`
      expect(sv0.parent_style.css).to.be.equal(css(sv0))
      expect(sv1.parent_style.css).to.be.equal(css(sv1))
      expect(sv2.parent_style.css).to.be.equal(css(sv2))

      sv0.rerender()
      sv1.rerender()
      sv2.rerender()

      expect(sv0.parent_style.css).to.be.equal(css(sv0))
      expect(sv1.parent_style.css).to.be.equal(css(sv1))
      expect(sv2.parent_style.css).to.be.equal(css(sv2))
    })
  })

  describe("in issue #14352", () => {
    it("doesn't calculate log ranges below 1", async () => {
      const p = fig([200, 200], {x_axis_type: "log", x_range: [1e-8, 1e-6]})
      await display(p)
    })
  })

  describe("in issue #14334", () => {
    it("doesn't allow update of Range.{start,end} in RangeTool when there are no linked plots with ranges", async () => {
      let n_start = 0
      let n_end = 0
      const x_range = Range1d.create({start: 10, end: 20})
      x_range.on_change(x_range.properties.start, () => n_start += 1)
      x_range.on_change(x_range.properties.end, () => n_end += 1)
      const range_tool = RangeTool.create({x_range, x_interaction: true})
      const p = fig([300, 200], {x_range: [0, 100], y_range: [0, 1], tools: [range_tool]})
      const {view} = await display(p)
      await actions(view).pan(xy(15, 0.5), xy(55, 0.5))
      await view.ready
      expect(x_range.start).to.be.similar(50)
      expect(x_range.end).to.be.similar(60)
      expect(n_start).to.not.be.equal(0)
      expect(n_end).to.not.be.equal(0)
    })
  })

  describe("in issue #11557", () => {
    it("doesn't allow to empty a DataTable with autosize_mode and string columns", async () => {
      const source = ColumnDataSource.create({data: {name: ["a", "b", "c"], salary: [10, 20, 30]}})
      const columns = [
        TableColumn.create({field: "name", title: "Name"}),
        TableColumn.create({field: "salary", title: "Salary"}),
      ]
      const table = DataTable.create({source, columns, width: 400, autosize_mode: "fit_columns"})
      const {view} = await display(table)

      const rendered_rows = () => view.shadow_el.querySelectorAll(".slick-row").length
      expect(rendered_rows()).to.be.equal(3)

      source.data = {name: [], salary: []}
      await view.ready
      expect(rendered_rows()).to.be.equal(0)

      source.data = {name: ["d"], salary: [40]}
      await view.ready
      expect(rendered_rows()).to.be.equal(1)
    })
  })

  describe("in issue #13931", () => {
    it("updates data and prunes stale DataTable selections", async () => {
      const source = ColumnDataSource.create({data: {my_col: ["a", "b", "c"]}})
      const columns = [
        TableColumn.create({field: "my_col", title: "My Column"}),
      ]

      const table = DataTable.create({source, columns})
      const {view} = await display(table)

      source.selected.indices = [1, 2]
      await view.ready
      expect(view.get_selected_rows()).to.be.equal([1, 2])

      source.data = {my_col: ["a", "b"]}
      await view.ready

      expect(source.selected.indices).to.be.equal([1])
      expect(view.get_selected_rows()).to.be.equal([1])
    })
  })

  describe("in issue #14568", () => {
    it("doesn't allow zooming to respect bounds when using FactorRange", async () => {
      const factors = ["A", "B", "C"]
      const x_range = FactorRange.create({factors, start: 0, end: 3, bounds: [0, 3]})
      const y_range = Range1d.create({start: 0, end: 3})

      const wheel_zoom = WheelZoomTool.create({maintain_focus: false})
      const p = fig([200, 200], {x_range, y_range, tools: [wheel_zoom], active_scroll: wheel_zoom})
      p.scatter({x: factors, y: [1, 2, 3], size: 20})

      const {view} = await display(p)

      expect(x_range.interval).to.be.equal([0, 3])

      const actions = new PlotActions(view)
      await actions.scroll_down(xy(2, 2), 1)
      await view.ready

      expect(x_range.interval).to.be.equal([0, 3])
    })
  })

  describe("in issue #14815", () => {
    it("doesn't apply explicit bounds on initial render when using FactorRange", async () => {
      const factors = ["a", "b", "c"]
      const x_range = FactorRange.create({factors, bounds: [1, 3]})
      const p = fig([200, 200], {tools: "reset,pan", x_range})
      p.line(factors, [1, 2, 3])

      await display(p)

      expect(x_range.start).to.be.equal(1)
      expect(x_range.end).to.be.equal(3)

      const a = x_range.synthetic("a")
      const b = x_range.synthetic("b")
      const c = x_range.synthetic("c")

      expect(a).to.be.below(x_range.start)
      expect(b).to.be.within(x_range.start, x_range.end)
      expect(c).to.be.within(x_range.start, x_range.end)
    })
  })

  describe("in issue #14869", () => {
    function get_cursor(plot_view: XYPlotView): string {
      return getComputedStyle(plot_view.canvas_view.events_el).cursor
    }

    async function has_cursor_at(plot_view: XYPlotView, point: XY, cursor: string) {
      const ac = actions(plot_view, {units: "data"})
      await ac.hover(point)
      expect(get_cursor(plot_view)).to.be.equal(cursor)
    }

    it("doesn't hide resize cursors if BoxAnnotation is non editable", async () => {
      const p = fig([200, 200], {x_range: [0, 4], y_range: [0, 4]})
      const box = BoxAnnotation.create({left: 1, right: 3, bottom: 1, top: 3})
      p.add_layout(box)
      const {view} = await display(p)

      await has_cursor_at(view, xy(1, 1), "default")
      await has_cursor_at(view, xy(1, 2), "default")
      await has_cursor_at(view, xy(1, 3), "default")
      await has_cursor_at(view, xy(2, 3), "default")
      await has_cursor_at(view, xy(3, 3), "default")
      await has_cursor_at(view, xy(3, 2), "default")
      await has_cursor_at(view, xy(3, 1), "default")
      await has_cursor_at(view, xy(2, 1), "default")
      await has_cursor_at(view, xy(2, 2), "default")
    })
  })

  describe("in issue #7297", () => {
    it("doesn't support reversed LogColorMapper when low is grater than high", async () => {
      const x = linspace(0.5, 10.5, 21)
      const y = linspace(0.5, 10.5, 21)
      const source = ColumnDataSource.create({data: {x, y}})

      const p = fig([200, 200])
      const cmap = LogColorMapper.create({
        palette: Spectral6, low: 10, high: 1, low_color: "gray", high_color: "black",
      })
      const cbar = ColorBar.create({color_mapper: cmap})
      p.scatter("x", "y", {color: {field: "x", transform: cmap}, size: 15, source})
      p.add_layout(cbar, "right")

      await display(p)
    })
  })

  describe("in issue #15080", () => {
    it("doesn't allow to change frame width, height and align of a Plot", async () => {
      const p = XYPlot.create({frame_width: 100, frame_height: 200})
      const {view} = await display(p, [300, 300])

      expect(view.frame.bbox.width).to.be.equal(100)
      expect(view.frame.bbox.height).to.be.equal(200)

      p.frame_width = 150
      p.frame_height = 275
      await view.ready

      expect(view.frame.bbox.width).to.be.equal(150)
      expect(view.frame.bbox.height).to.be.equal(275)

      p.frame_width = 160
      p.frame_height = 180
      await view.ready

      expect(view.frame.bbox.width).to.be.equal(160)
      expect(view.frame.bbox.height).to.be.equal(180)
    })
  })

  describe("in issue #14040", () => {
    it("doesn't allow clearing the DataTable selection when selected rows are filtered out", async () => {
      const source = ColumnDataSource.create({
        data: {
          index: [0, 1, 2],
          x: [1, 2, 3],
          y: ["a", "b", "c"],
        },
      })

      const columns = [
        TableColumn.create({field: "index", title: "#", width: 50}),
        TableColumn.create({field: "x", title: "x", width: 50}),
        TableColumn.create({field: "y", title: "y", width: 50}),
      ]
      const filter = AllIndices.create()
      const indexed_subset = IndexedSubset.create({filter})

      const table = DataTable.create({source, columns, selectable: "checkbox", view: indexed_subset, width: 300, height: 400})
      const {view} = await display(table, [350, 450])

      const checkbox1 = view.shadow_el.querySelectorAll(".slick-cell.l1.r1.bk-cell-select")[2]
      const checkbox1_el = checkbox1.querySelector('input[type="checkbox"]')
      expect_not_null(checkbox1_el)
      await mouse_click(checkbox1_el)
      expect(view.get_selected_rows()).to.be.equal([2])
      expect(table.source.selected.indices).to.be.equal([2])

      table.view.filter = IndexFilter.create({indices: [0, 1]})

      expect(view.get_selected_rows()).to.be.equal([])
      expect(table.source.selected.indices).to.be.equal([2])

      const checkbox2 = view.shadow_el.querySelectorAll(".slick-cell.l1.r1.bk-cell-select")[0]
      const checkbox2_el = checkbox2.querySelector('input[type="checkbox"]')
      expect_not_null(checkbox2_el)
      await mouse_click(checkbox2_el)
      expect(view.get_selected_rows()).to.be.equal([0])
      expect(table.source.selected.indices).to.be.equal([0, 2])

      table.source.selected.indices = []
      await view.ready

      table.view.filter = IndexFilter.create({indices: [0, 1, 2]})

      expect(sorted(view.get_selected_rows())).to.be.equal([])
      expect(sorted(table.source.selected.indices)).to.be.equal([])
    })
  })

  describe("in issue #14545", () => {
    it("clears a removed RangeTool's overlay and keeps the toolbar in its panel", async () => {
      const pan = PanTool.create()
      const p = fig([400, 200], {
        x_range: [0, 10],
        y_range: [0, 2],
        toolbar_location: "right",
        tools: [pan],
      })
      p.line([0, 10], [0, 2])
      const {view: row_view} = await display(row([p]))
      const view = row_view.owner.get_one(p)
      const toolbar = view.toolbar_panel
      expect_not_null(toolbar)

      function overlay_alpha(): number {
        const {ctx, pixel_ratio} = view.canvas_view.overlays
        const {hcenter, vcenter} = view.frame.bbox
        const {data} = ctx.getImageData(floor(hcenter*pixel_ratio), floor(vcenter*pixel_ratio), 1, 1)
        return data[3]
      }

      expect(view.right_panel.shadow_el.contains(toolbar.el)).to.be.true
      expect(overlay_alpha()).to.be.equal(0)

      for (let i = 0; i < 2; i++) {
        const x_range = Range1d.create({start: 2, end: 8})
        const range = RangeTool.create({x_range, visible: false})
        p.add_tools(range)
        await view.ready
        await row_view.ready
        expect(overlay_alpha()).to.be.above(0)
        expect(view.right_panel.shadow_el.contains(toolbar.el)).to.be.true

        p.remove_tools(range)
        await view.ready
        await row_view.ready
        expect(overlay_alpha()).to.be.equal(0)
        expect(view.right_panel.shadow_el.contains(toolbar.el)).to.be.true
        expect(p.toolbar.tools).to.be.equal([pan])
      }
    })
  })

  describe("in issue #14593", () => {
    it("doesn't allow a plot's context menu to work after a toolbar property changed", async () => {
      const pan = PanTool.create()
      const box_select = BoxSelectTool.create()

      const p = fig([300, 300], {tools: [pan, box_select], toolbar_location: null})
      p.scatter([1, 2, 3], [1, 2, 3], {size: 15})

      const {view} = await display(p)

      const open_menu = () => {
        const menu_view = show_context_menu(view, 50, 50)
        expect_not_null(menu_view)
        expect(menu_view.is_open).to.be.true
        return menu_view
      }
      // items are recomputed into new models, so the submenu views must follow
      const submenus = (menu_view: MenuView) => menu_view.shadow_el.querySelectorAll(".bk-item.bk-menu")

      expect(submenus(open_menu()).length).to.be.equal(2)

      p.toolbar.tools = [pan]
      await view.ready
      expect(submenus(open_menu()).length).to.be.equal(1)

      p.toolbar.tools = [pan, BoxSelectTool.create()]
      await view.ready
      const menu_view = open_menu()
      expect(submenus(menu_view).length).to.be.equal(2)

      // stale views are removed, not accumulated
      const submenu_views = menu_view._children_views().filter((view) => view instanceof MenuView)
      expect(submenu_views.length).to.be.equal(2)

      // icons and tooltips resolve at render time, so a tool's state is
      // reflected without rebuilding the items
      const rendered = () => [...menu_view.shadow_el.querySelectorAll<HTMLElement>(".bk-item")]
        .map((el) => `${el.querySelector(".bk-icon")?.className}|${el.title}`).join()
      const before = rendered()
      menu_view.hide()
      pan.dimensions = "width"
      open_menu()
      expect(rendered()).to.not.be.equal(before)
    })
  })

  describe("in issue #15345", () => {
    const x = range(0, 100)
    const y1 = x.map((xi) => sin(xi/5)*10)
    const y2 = y1.map((yi) => yi + 5)

    function plot(y_range?: DataRange1d) {
      const source = ColumnDataSource.create({data: {x, y1, y2}})
      const p = fig([600, 400], {tools: "xpan,xwheel_zoom,reset", active_scroll: "xwheel_zoom", y_range})
      p.line({field: "x"}, {field: "y1"}, {source, legend_label: "Line 1"})
      const r2 = p.line({field: "x"}, {field: "y2"}, {source, legend_label: "Line 2"})
      p.legend.click_policy = "hide"
      return {p, r2, source}
    }

    async function toggle_line2(view: XYPlotView, legend: Legend): Promise<void> {
      const legend_view = view.views.get_one(legend)
      await tap(legend_view.shadow_el.querySelectorAll(".bk-item")[1])
      await view.ready
    }

    it("doesn't preserve a manually updated y_range when toggling a legend item after x-only zoom", async () => {
      const {p, r2, source} = plot()
      const {x_range, y_range, legend} = p
      const autoscale = CustomJS.create({
        args: {y_range, source},
        code: `
        const i = Math.max(Math.floor(cb_obj.start), 0)
        const j = Math.min(Math.ceil(cb_obj.end), source.data.y1.length)
        if (j > i) {
          const vis_y1 = source.data.y1.slice(i, j)
          const vis_y2 = source.data.y2.slice(i, j)
          y_range.start = Math.min(...vis_y1, ...vis_y2) - 1
          y_range.end = Math.max(...vis_y1, ...vis_y2) + 1
        }
      `,
      })
      x_range._js_property_callbacks = {"change:end": [autoscale]}

      const {view} = await display(p)
      await actions(view).scroll_up(xy(50, 0), 2)
      await view.ready

      const i = floor(x_range.start)
      const j = ceil(x_range.end)
      const visible = [...y1.slice(i, j), ...y2.slice(i, j)]
      const expected: [number, number] = [min(...visible) - 1, max(...visible) + 1]
      expect(y_range.interval).to.be.equal(expected)

      await toggle_line2(view, legend)
      expect(r2.visible).to.be.false
      expect(y_range.interval).to.be.equal(expected)

      await toggle_line2(view, legend)
      expect(r2.visible).to.be.true
      expect(y_range.interval).to.be.equal(expected)
    })

    it("doesn't auto-range y_range with only_visible=true when toggling a legend item after x-only zoom", async () => {
      const {p, r2} = plot(DataRange1d.create({only_visible: true, range_padding: 0}))
      const {y_range, legend} = p

      const {view} = await display(p)
      await actions(view).scroll_up(xy(50, 0), 2)
      await view.ready

      const both: [number, number] = [min(...y1), max(...y2)]
      expect(y_range.interval).to.be.similar(both)

      await toggle_line2(view, legend)
      expect(r2.visible).to.be.false
      expect(y_range.interval).to.be.similar([min(...y1), max(...y1)])

      await toggle_line2(view, legend)
      expect(r2.visible).to.be.true
      expect(y_range.interval).to.be.similar(both)
    })

    it("doesn't resume auto-ranging of y_range after reset when an endpoint was changed manually", async () => {
      const source = ColumnDataSource.create({data: {x: [0, 1, 2], y: [1, 2, 3]}})
      const y_range = DataRange1d.create({range_padding: 0})
      const p = fig([200, 200], {y_range})
      p.line({field: "x"}, {field: "y"}, {source})

      const {view} = await display(p)
      expect(y_range.interval).to.be.equal([1, 3])

      // changing one endpoint freezes both, even when the data changes
      y_range.end = 10
      source.data = {x: [0, 1, 2], y: [0, 2, 4]}
      await view.ready
      expect(y_range.interval).to.be.equal([1, 10])

      view.reset()
      await view.ready
      expect(y_range.interval).to.be.equal([0, 4])

      source.data = {x: [0, 1, 2], y: [-1, 2, 5]}
      await view.ready
      expect(y_range.interval).to.be.equal([-1, 5])
    })
  })

  describe("in issue #15320", () => {
    function plot(width: number, height: number, min_border: number = 10) {
      const p = fig([width, height], {
        output_backend: "webgl", x_range: [0, 1], y_range: [0, 1], x_axis_type: null, y_axis_type: null, min_border,
        background_fill_color: null, border_fill_color: null, outline_line_color: null,
      })
      p.line([0, 1], [0, 1], {line_width: 3})
      p.scatter([0, 0.5, 1], [0, 0.5, 1], {size: 20, fill_alpha: 0.5})
      p.patch([0.1, 0.9, 0.5], [0.1, 0.1, 0.9], {fill_alpha: 0.3, line_width: 2})
      p.multi_line([[0, 1], [0, 1]], [[0.2, 0.8], [0.8, 0.2]], {line_width: 2})
      return p
    }

    async function display_plots(...sizes: [number, number][]) {
      const plots = sizes.map(([width, height]) => plot(width, height))
      const {view} = await display(row(plots), null)
      const views = plots.map((p) => view.owner.get_one(p))
      const {webgl} = views[0].canvas_view
      expect_not_null(webgl)
      expect(views.every((plot_view) => plot_view.canvas_view.webgl === webgl)).to.be.true
      // previous tests may have left the shared canvas larger than these plots
      webgl.canvas.width = 1
      webgl.canvas.height = 1
      return {view, plots, views, canvas: webgl.canvas}
    }

    function paint(plot_view: XYPlotView): void {
      plot_view.invalidate_painters()
      plot_view.paint()
    }

    function pixels(plot_view: XYPlotView): Uint8Array {
      const {ctx, canvas: {width, height}} = plot_view.canvas_view.primary
      return new Uint8Array(ctx.getImageData(0, 0, width, height).data.buffer)
    }

    function expect_pixels(plot_view: XYPlotView, expected: Uint8Array): void {
      const actual = pixels(plot_view)
      const {width, height} = plot_view.canvas_view.primary.canvas
      expect(actual.length).to.be.equal(expected.length)
      const mismatches = pixelmatch(expected, actual, undefined, width, height, {
        threshold: 0.01,
        includeAA: true,
      })
      expect(mismatches).to.be.equal(0)
    }

    for (const dpr of [1, 1.5, 2]) {
      it.dpr(dpr)(`resizes the shared WebGL canvas when painting plots of different sizes with devicePixelRatio == ${dpr}`, async () => {
        const {view, plots, views, canvas} = await display_plots([151, 101], [301, 121], [121, 251])
        const [small, wide, tall] = views.map((plot_view) => plot_view.canvas_view.primary.canvas)

        const sizes = views.map((plot_view) => {
          paint(plot_view)
          return [canvas.width, canvas.height]
        })
        expect(sizes).to.be.equal([
          [small.width, small.height],
          [wide.width, wide.height],
          [wide.width, tall.height],
        ])

        for (const plot_view of [...views, ...views.toReversed(), ...views]) {
          paint(plot_view)
          expect([canvas.width, canvas.height]).to.be.equal([wide.width, tall.height])
        }

        plots[0].width = 351
        await view.ready
        expect([canvas.width, canvas.height]).to.be.equal([small.width, tall.height])

        for (const plot_view of views) {
          paint(plot_view)
          expect([canvas.width, canvas.height]).to.be.equal([small.width, tall.height])
        }
      })

      it.dpr(dpr)(`paints plots as if the shared WebGL canvas matched their size with devicePixelRatio == ${dpr}`, async () => {
        const {views, canvas} = await display_plots([151, 101], [301, 121], [121, 251])

        const expected = views.map((plot_view) => {
          canvas.width = 1
          canvas.height = 1
          paint(plot_view)
          return pixels(plot_view)
        })

        for (const plot_view of [...views, ...views.toReversed()]) {
          paint(plot_view)
        }
        views.forEach((plot_view, i) => expect_pixels(plot_view, expected[i]))
      })
    }

    it("paints plots after plots exceeding the maximum size of drawing buffers", async () => {
      const max_size: number = document.createElement("canvas").getContext("webgl")!.getParameter(WebGLRenderingContext.MAX_TEXTURE_SIZE)
      const {views, canvas} = await display_plots([128, 128], [128, max_size + 1024], [max_size + 1, 128])
      const [small, tall, wide] = views
      const gl = canvas.getContext("webgl")!

      paint(small)
      const expected = pixels(small)

      for (const plot_view of [tall, small, wide, small]) {
        paint(plot_view)
        if (plot_view === small) {
          expect([canvas.width, canvas.height]).to.be.equal([128, 128])
        } else {
          expect([canvas.width, canvas.height]).to.be.equal([gl.drawingBufferWidth, gl.drawingBufferHeight])
        }
        expect(gl.getError()).to.be.equal(gl.NO_ERROR)
        expect(gl.isContextLost()).to.be.false
      }
      expect(canvas.height).to.be.below(tall.canvas_view.primary.canvas.height)
      expect(canvas.width).to.be.below(wide.canvas_view.primary.canvas.width)
      expect_pixels(small, expected)
    })

    it("paints zero-area plots after larger plots", async () => {
      const {views} = await display_plots([301, 251], [0, 101], [151, 0], [0, 0])
      for (const plot_view of [...views, ...views.toReversed()]) {
        paint(plot_view)
      }
    })

    it("shrinks heavily over-retained canvas before painting much smaller plots while preserving mixed-size retention", async () => {
      const {views, canvas} = await display_plots([128, 128], [2048, 2048])
      const [small, huge] = views

      paint(small)
      expect([canvas.width, canvas.height]).to.be.equal([128, 128])

      paint(huge)
      expect([canvas.width, canvas.height]).to.be.equal([2048, 2048])

      paint(small)
      expect([canvas.width, canvas.height]).to.be.equal([128, 128])
    })

    it("shrinks the shared canvas when the same view is resized smaller after a prior shrink", async () => {
      // Establish a large shared canvas, then shrink it by painting a smaller view.
      const large = plot(2048, 2048)
      const {view: v_large} = await display(large, null)
      const large_view = v_large.owner.get_one(large)
      paint(large_view)
      const {webgl} = large_view.canvas_view
      expect_not_null(webgl)
      const {canvas} = webgl
      const gl = canvas.getContext("webgl")!
      expect([canvas.width, canvas.height]).to.be.equal([2048, 2048])

      const small = plot(128, 128, 0)
      const {view: v_small} = await display(small, null)
      const small_view = v_small.owner.get_one(small)
      paint(small_view)
      expect([canvas.width, canvas.height]).to.be.equal([128, 128])

      // Resize the same view below the shrink threshold and repaint immediately.
      small.width = 8
      small.height = 8
      await v_small.ready
      paint(small_view)

      const expected_w = small_view.canvas_view.primary.canvas.width
      const expected_h = small_view.canvas_view.primary.canvas.height
      expect([canvas.width, canvas.height]).to.be.equal([expected_w, expected_h])

      expect(gl.getError()).to.be.equal(gl.NO_ERROR)
      expect(gl.isContextLost()).to.be.false
      const px = pixels(small_view)
      let visible = 0
      for (let i = 3, n = px.length; i < n; i += 4) {
        if (px[i] > 0) {
          visible++
        }
      }
      expect(visible).to.be.above(0)
    })

    it("isolates patch-outline rendering near the clipped edge of oversized plots exceeding drawing buffer limits", async () => {
      const max_size: number = document.createElement("canvas").getContext("webgl")!.getParameter(WebGLRenderingContext.MAX_TEXTURE_SIZE)

      function outline_plot(line_width: number) {
        const p = fig([128, max_size + 1024], {
          output_backend: "webgl", x_range: [0, 1], y_range: [0, 1],
          x_axis_type: null, y_axis_type: null, min_border: 10,
          background_fill_color: null, border_fill_color: null, outline_line_color: null,
        })
        p.patch([0.1, 0.9, 0.5], [0.1, 0.1, 0.9], {fill_alpha: 0, line_width, line_color: "rgb(255,0,0)"})
        return p
      }

      function count_red_dominant(img_data: Uint8ClampedArray): number {
        let count = 0
        for (let i = 0, n = img_data.length; i < n; i += 4) {
          const r = img_data[i], g = img_data[i + 1], b = img_data[i + 2], a = img_data[i + 3]
          if (a > 0 && r > 30 && r > g + 20 && r > b + 20) {
            count++
          }
        }
        return count
      }

      // Positive control: patch outline with line_width=4
      const pos_plot = outline_plot(4)
      const {view: pos_row_view} = await display(row([pos_plot]), null)
      const pos_view = pos_row_view.owner.get_one(pos_plot)
      paint(pos_view)
      const pos_gl = pos_view.canvas_view.webgl!.canvas.getContext("webgl")!
      expect(pos_gl.getError()).to.be.equal(pos_gl.NO_ERROR)
      expect(pos_gl.isContextLost()).to.be.false

      const pos_ctx = pos_view.canvas_view.primary.ctx
      const outline_y = round(10 + 0.9 * (max_size + 1004))
      const pos_img = pos_ctx.getImageData(20, outline_y - 5, 10, 10).data
      expect(count_red_dominant(pos_img)).to.be.above(0)

      // Negative control: patch outline with line_width=0 produces no qualifying pixels
      const neg_plot = outline_plot(0)
      const {view: neg_row_view} = await display(row([neg_plot]), null)
      const neg_view = neg_row_view.owner.get_one(neg_plot)
      paint(neg_view)
      const neg_gl = neg_view.canvas_view.webgl!.canvas.getContext("webgl")!
      expect(neg_gl.getError()).to.be.equal(neg_gl.NO_ERROR)
      expect(neg_gl.isContextLost()).to.be.false

      const neg_ctx = neg_view.canvas_view.primary.ctx
      const neg_img = neg_ctx.getImageData(20, outline_y - 5, 10, 10).data
      expect(count_red_dominant(neg_img)).to.be.equal(0)
    })

    it("applies shrinking dimension before growing during asymmetric transitions", async () => {
      function borderless_plot(width: number, height: number) {
        return fig([width, height], {
          output_backend: "webgl", x_range: [0, 1], y_range: [0, 1],
          x_axis_type: null, y_axis_type: null, min_border: 0,
          background_fill_color: null, border_fill_color: null, outline_line_color: null,
        })
      }
      const p1 = borderless_plot(1, 64)
      const p2 = borderless_plot(64, 1)
      const {view} = await display(row([p1, p2]), null)
      const tall_view = view.owner.get_one(p1)
      const wide_view = view.owner.get_one(p2)
      const {canvas} = tall_view.canvas_view.webgl!

      canvas.width = 1
      canvas.height = 1
      paint(tall_view)
      const tall_w = tall_view.canvas_view.primary.canvas.width
      const tall_h = tall_view.canvas_view.primary.canvas.height
      expect(canvas.width).to.be.equal(tall_w)
      expect(canvas.height).to.be.equal(tall_h)

      const assignments: Array<{prop: string, value: number, other_before: number}> = []
      const original_w_desc = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, "width")!
      const original_h_desc = Object.getOwnPropertyDescriptor(HTMLCanvasElement.prototype, "height")!

      Object.defineProperty(canvas, "width", {
        get() { return original_w_desc.get!.call(this) },
        set(v: number) {
          assignments.push({prop: "width", value: v, other_before: original_h_desc.get!.call(this)})
          original_w_desc.set!.call(this, v)
        },
        configurable: true,
      })
      Object.defineProperty(canvas, "height", {
        get() { return original_h_desc.get!.call(this) },
        set(v: number) {
          assignments.push({prop: "height", value: v, other_before: original_w_desc.get!.call(this)})
          original_h_desc.set!.call(this, v)
        },
        configurable: true,
      })

      try {
        // Transition: tall (1×64) → wide (64×1)
        // Width grows (1→64), height shrinks (64→1) → height must be set first
        assignments.length = 0
        paint(wide_view)
        const wide_w = wide_view.canvas_view.primary.canvas.width
        const wide_h = wide_view.canvas_view.primary.canvas.height

        expect(assignments.length).to.be.equal(2)
        expect(assignments[0].prop).to.be.equal("height")
        expect(assignments[1].prop).to.be.equal("width")

        const max_area = max(tall_w * tall_h, wide_w * wide_h)
        for (const a of assignments) {
          const area = a.prop === "width" ? a.value * a.other_before : a.other_before * a.value
          expect(area <= max_area).to.be.true
        }
        expect(canvas.width).to.be.equal(wide_w)
        expect(canvas.height).to.be.equal(wide_h)

        // Transition back: wide (64×1) → tall (1×64)
        // Width shrinks (64→1), height grows (1→64) → width must be set first
        assignments.length = 0
        paint(tall_view)
        expect(assignments.length).to.be.equal(2)
        expect(assignments[0].prop).to.be.equal("width")
        expect(assignments[1].prop).to.be.equal("height")

        for (const a of assignments) {
          const area = a.prop === "width" ? a.value * a.other_before : a.other_before * a.value
          expect(area <= max_area).to.be.true
        }
        expect(canvas.width).to.be.equal(tall_w)
        expect(canvas.height).to.be.equal(tall_h)

        assignments.length = 0
        paint(tall_view)
        expect(assignments.length).to.be.equal(0)
      } finally {
        delete (canvas as any).width
        delete (canvas as any).height
      }
    })
  })

  describe("in issue #14364", () => {
    function setup(...roots: Model[]) {
      const doc = new Document({roots})
      const events: DocumentChangedEvent[] = []
      doc.on_change((event) => events.push(event))
      return {doc, events}
    }

    it("sends plain values of scalar specs unwrapped in document patches", () => {
      const glyph = Line.create()
      const {doc, events} = setup(glyph)

      glyph.line_color = "#CC79A7"
      glyph.line_width = 3

      expect(doc.create_json_patch(events)).to.be.equal({
        events: [
          {kind: "ModelChanged", model: {id: glyph.id}, attr: "line_color", new: "#CC79A7"},
          {kind: "ModelChanged", model: {id: glyph.id}, attr: "line_width", new: 3},
        ],
      })
    })

    it("sends plain values of scalar specs of new models unwrapped in document patches", () => {
      const {doc, events} = setup()

      const glyph = Line.create({line_color: "#CC79A7"})
      doc.add_root(glyph)

      expect(doc.create_json_patch(events)).to.be.equal({
        events: [{
          kind: "RootAdded",
          model: {$type: "Line", $id: glyph.id, line_color: "#CC79A7"},
        }],
      })
    })

    it("sends plain hatch patterns of area glyphs unwrapped in document patches", () => {
      const glyph = HArea.create()
      const {doc, events} = setup(glyph)

      glyph.hatch_pattern = "horizontal"
      glyph.hatch_pattern = "custom_pattern"

      expect(doc.create_json_patch(events)).to.be.equal({
        events: [
          {kind: "ModelChanged", model: {id: glyph.id}, attr: "hatch_pattern", new: "horizontal"},
          {kind: "ModelChanged", model: {id: glyph.id}, attr: "hatch_pattern", new: "custom_pattern"},
        ],
      })
    })

    it("keeps scalar specs with a transform, units or an expression structured in document patches", () => {
      const glyph = Line.create()
      const {doc, events} = setup(glyph)

      const transform = Dodge.create({value: 1})
      const expr = Maximum.create({field: "y"})
      glyph.line_width = {value: 3, transform}
      glyph.line_dash_offset = {value: 2, units: "screen"} as any
      glyph.line_alpha = {expr} as any

      expect(doc.create_json_patch(events)).to.be.equal({
        events: [
          {
            kind: "ModelChanged", model: {id: glyph.id}, attr: "line_width",
            new: {
              type: "value", value: 3, transform: {$type: "Dodge", $id: transform.id, value: 1},
            },
          },
          {
            kind: "ModelChanged", model: {id: glyph.id}, attr: "line_dash_offset",
            new: {
              type: "value", value: 2, units: "screen",
            },
          },
          {
            kind: "ModelChanged", model: {id: glyph.id}, attr: "line_alpha",
            new: {
              type: "expr", expr: {$type: "Maximum", $id: expr.id, field: "y"},
            },
          },
        ],
      })
    })

    it("doesn't unwrap plain values of vector specs in document patches", () => {
      const glyph = Scatter.create()
      const {doc, events} = setup(glyph)

      glyph.fill_color = "#CC79A7"

      expect(doc.create_json_patch(events)).to.be.equal({
        events: [
          {kind: "ModelChanged", model: {id: glyph.id}, attr: "fill_color", new: {type: "value", value: "#CC79A7"}},
        ],
      })
    })
  })

  describe("in issue #14957", () => {
    // The image is 2x2 with the values [[0, 1], [2, 3]] (the first row at the bottom, the
    // default origin), covering [0, 2] x [0, 2]. The color mapper uses a two color palette,
    // so value 0 gets the first color and value 3 the last one.
    type Point = [number, number]
    type RGBA = [number, number, number, number]

    const bottom_left: Point = [0.5, 0.5]
    const top_right: Point = [1.5, 1.5]

    const black: RGBA = [0, 0, 0, 255]
    const white: RGBA = [255, 255, 255, 255]
    const red: RGBA = [255, 0, 0, 255]
    const blue: RGBA = [0, 0, 255, 255]
    const green: RGBA = [0, 255, 0, 255]
    const magenta: RGBA = [255, 0, 255, 255]

    function make_image(max: number = 3) {
      return ndarray([0, 1, 2, max], {dtype: "float32", shape: [2, 2]})
    }

    function make_plot() {
      const source = ColumnDataSource.create({data: {image: [make_image()]}})
      const color_mapper = LinearColorMapper.create({palette: ["#000000", "#ffffff"]})

      const plot = fig([200, 200], {
        x_range: Range1d.create({start: 0, end: 2}),
        y_range: Range1d.create({start: 0, end: 2}),
        x_axis_type: null, y_axis_type: null,
        background_fill_color: "white", outline_line_color: null,
      })
      const renderer = plot.image({image: {field: "image"}, x: 0, y: 0, dw: 2, dh: 2, source, color_mapper})
      return {plot, renderer, source, color_mapper}
    }

    function expect_colors(view: FigureView, bottom_left_color: RGBA, top_right_color: RGBA): void {
      expect_pixel(view, bottom_left, bottom_left_color)
      expect_pixel(view, top_right, top_right_color)
    }

    it("renders an image with its initial color mapper", async () => {
      const {plot} = make_plot()
      const {view} = await display(plot)
      expect_colors(view, black, white)
    })

    it("repaints an image when the palette of its color mapper changes", async () => {
      const {plot, color_mapper} = make_plot()
      const {view} = await display(plot)
      expect_colors(view, black, white)

      color_mapper.palette = ["#ff0000", "#0000ff"]
      await view.ready
      expect_colors(view, red, blue)
    })

    it("doesn't keep the old colors when the color mapper of an image is replaced", async () => {
      const {plot, renderer} = make_plot()
      const {view} = await display(plot)
      expect_colors(view, black, white)

      renderer.glyph.color_mapper = LinearColorMapper.create({palette: ["#ff0000", "#0000ff"]})
      await view.ready
      expect_colors(view, red, blue)
    })

    it("doesn't ignore changes to a replaced color mapper of an image", async () => {
      const {plot, renderer} = make_plot()
      const {view} = await display(plot)

      const color_mapper = LinearColorMapper.create({palette: ["#ff0000", "#0000ff"]})
      renderer.glyph.color_mapper = color_mapper
      await view.ready
      expect_colors(view, red, blue)

      color_mapper.palette = ["#00ff00", "#ff00ff"]
      await view.ready
      expect_colors(view, green, magenta)
    })

    it("doesn't revert to the old colors when the data changes after the color mapper was replaced", async () => {
      const {plot, renderer, source} = make_plot()
      const {view} = await display(plot)

      renderer.glyph.color_mapper = LinearColorMapper.create({palette: ["#ff0000", "#0000ff"]})
      await view.ready
      expect_colors(view, red, blue)

      // different values, because an update to equal data wouldn't change anything
      source.data = {image: [make_image(4)]}
      await view.ready
      expect_colors(view, red, blue)
    })

    it("supports replacing the color mapper of an image more than once", async () => {
      const {plot, renderer} = make_plot()
      const {view} = await display(plot)

      renderer.glyph.color_mapper = LinearColorMapper.create({palette: ["#ff0000", "#0000ff"]})
      await view.ready
      expect_colors(view, red, blue)

      renderer.glyph.color_mapper = LinearColorMapper.create({palette: ["#00ff00", "#ff00ff"]})
      await view.ready
      expect_colors(view, green, magenta)
    })
  })

  describe("in issue #8023", () => {
    it("doesn't take into account CDSView in CumSum expression", async () => {
      const source = ColumnDataSource.create({
        data: {
          value: [10, 20, 30, 5, 5, 30, 10, 35, 15, 15, 15, 10],
          year: ["2015", "2015", "2015", "2015", "2015", "2015", "2016", "2016", "2016", "2016", "2016", "2016"],
        },
      })
      const view_2015 = IndexedSubset.create({filter: GroupFilter.create({field_name: "year", group: "2015"})})
      const filter_2016 = GroupFilter.create({field_name: "year", group: "2016"})
      const view_2016 = IndexedSubset.create({filter: filter_2016})

      const bottom = CumSum.create({field: "value", include_zero: true})
      const top = CumSum.create({field: "value"})

      const p = fig([300, 300], {x_range: ["2015", "2016"], tools: ""})
      const r0 = p.vbar({x: {field: "year"}, width: 0.5, bottom: {expr: bottom}, top: {expr: top}, source, view: view_2015})
      const r1 = p.vbar({x: {field: "year"}, width: 0.5, bottom: {expr: bottom}, top: {expr: top}, source, view: view_2016})

      const {view} = await display(p)
      const rv0 = view.owner.get_one(r0)
      const rv1 = view.owner.get_one(r1)
      const gv0 = rv0.glyph as VBarView
      const gv1 = rv1.glyph as VBarView

      expect(gv0.bottom).to.be.equal(new Float64Array([0, 10, 30, 60, 65, 70]))
      expect(gv0.top).to.be.equal(new Float64Array([10, 30, 60, 65, 70, 100]))
      expect(gv1.bottom).to.be.equal(new Float64Array([0, 10, 45, 60, 75, 90]))
      expect(gv1.top).to.be.equal(new Float64Array([10, 45, 60, 75, 90, 100]))

      filter_2016.group = "2015"
      await view.ready
      expect(gv1.bottom).to.be.equal(new Float64Array([0, 10, 30, 60, 65, 70]))
      expect(gv1.top).to.be.equal(new Float64Array([10, 30, 60, 65, 70, 100]))
    })
  })

  describe("in issue #15990", () => {
    it("does allow WebGL to paint Rect glyphs with zero width or zero height", async () => {
      const p = fig([200, 200], {
        output_backend: "webgl", x_range: [0, 10], y_range: [0, 10],
        x_axis_type: null, y_axis_type: null, min_border: 0, outline_line_color: null,
      })
      p.rect({
        x: [2, 5, 8], y: [5, 5, 5], width: [2, 0, 2], height: [4, 4, 0],
        fill_color: "red", line_color: "black", line_width: 4,
      })
      const {view} = await display(p)

      expect_pixel(view, [2, 5], [255, 0, 0, 255])
      expect_pixel(view, [5, 5], [255, 255, 255, 255])
      expect_pixel(view, [8, 5], [255, 255, 255, 255])
    })
  })

  describe("in issue #16034", () => {
    it("keeps only the local range pending when a patch supplies two ranges", () => {
      const plot = XYPlot.create()
      const doc = new Document({roots: [plot], recompute_timeout: 0})
      const local = Range1d.create({end: 24})
      plot.extra_x_ranges = {local}
      doc.apply_json_patch({
        events: [
          {kind: "ModelChanged", model: plot.ref(), attr: "x_range", new: {$type: "Range1d", $id: "x"}},
          {kind: "ModelChanged", model: plot.ref(), attr: "y_range", new: {$type: "Range1d", $id: "y"}},
        ],
      })

      const echo = new MessageSentEvent(doc, "ranges", [plot.x_range, plot.y_range, local])
      expect(doc.create_json_patch([echo]).events).to.be.equal([{
        kind: "MessageSent", msg_type: "ranges",
        msg_data: [{id: "x"}, {id: "y"}, {$type: "Range1d", $id: local.id, end: 24}],
      }])
      doc.destroy()
    })

    for (const method of ["apply_json_patch", "replace_with_json"]) {
      it(`reuses received ranges and sends unsent local ranges after ${method}()`, () => {
        const remote = Range1d.create({end: 12})
        const plot = XYPlot.create({x_range: remote})
        const server = new Document({roots: [plot]})
        const client = new Document()
        const local = Range1d.create({end: 24})
        client.on_change((event) => {
          if (event instanceof RootAddedEvent) {
            expect_instanceof(event.model, XYPlot)
            event.model.y_range = local
            const echo = new MessageSentEvent(client, "range", event.model.x_range)
            expect(client.create_json_patch([echo]).events).to.be.equal([
              {kind: "MessageSent", msg_type: "range", msg_data: remote.ref()},
            ])
          }
        })

        if (method == "apply_json_patch") {
          client.apply_json_patch(server.create_json_patch([new RootAddedEvent(server, plot)]))
        } else {
          client.replace_with_json(server.to_json())
        }

        const [copy] = client.roots()
        expect_instanceof(copy, XYPlot)
        client.on_change((event) => {
          if (event.sync) {
            server.apply_json_patch(client.create_json_patch([event]))
          }
        })
        copy.visible = false
        // Reusing the range must not overwrite a newer value on the server.
        remote.end = 42
        copy.setv({x_range: local, y_range: copy.x_range})
        expect(plot.x_range.id).to.be.equal(local.id)
        expect(plot.y_range).to.be.identical(remote)
        expect(remote.end).to.be.equal(42)
        client.destroy()
        server.destroy()
      })
    }

    it("sends both new ranges when one setv is split into separate patches", () => {
      const plot = XYPlot.create()
      const sender = new Document({roots: [plot]})
      const receiver = Document.from_json(sender.to_json())
      sender.on_change((event) => receiver.apply_json_patch(sender.create_json_patch([event])), false)

      const x_range = Range1d.create({end: 11})
      const y_range = Range1d.create({end: 12})
      plot.setv({x_range, y_range})

      const [copy] = receiver.roots()
      expect_instanceof(copy, XYPlot)
      expect(copy.x_range.id).to.be.equal(x_range.id)
      expect(copy.y_range.id).to.be.equal(y_range.id)
      sender.destroy()
      receiver.destroy()
    })

    it("updates the original child in a newly attached InitOnly list before document recomputation", () => {
      class Parent extends Spacer {
        declare readonly ranges: Range1d[]
        static {
          this.define<{ranges: p.InitOnly<Range1d[]>}>(({InitOnly, List, Ref}) => ({
            ranges: [InitOnly(List(Ref(Range1d))), () => [Range1d.create()]],
          }))
        }
      }

      const root = Row.create()
      const doc = new Document({roots: [root], recompute_timeout: Infinity})
      const parent = Parent.create()
      const {ranges} = parent
      const [child] = ranges
      root.children = [parent]
      root.children = []

      using traversal = spy_instance(parent, "syncable_properties")
      const model = {$type: parent.type, $id: parent.id, ranges: [{$type: child.type, $id: child.id, end: 7}]}
      doc.apply_json_patch({events: [{kind: "ModelChanged", model: root.ref(), attr: "children", new: [model]}]})
      expect(traversal.called).to.be.false
      expect(root.children[0]).to.be.identical(parent)
      expect(parent.ranges).to.be.identical(ranges)
      expect(parent.ranges[0]).to.be.identical(child)
      expect(child.end).to.be.equal(7)
      expect(doc.get_model_by_id(child.id)).to.be.identical(child)
      doc.destroy()
    })
  })

  describe("in issue #10023", () => {
    it("doesn't truncate typed array columns longer than rollover when streaming", () => {
      const source = ColumnDataSource.create({
        data: {
          x: new Float64Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]),
          y: new Int32Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]),
        },
      })

      source.stream({x: [100, 200], y: [100, 200]}, 5)

      expect(source.get("x")).to.be.equal(new Float64Array([8, 9, 10, 100, 200]))
      expect(source.get("y")).to.be.equal(new Int32Array([8, 9, 10, 100, 200]))
    })

    it("doesn't truncate typed array columns when streaming more values than rollover", () => {
      const source = ColumnDataSource.create({
        data: {
          x: new Float64Array([1, 2, 3, 4, 5, 6, 7, 8, 9, 10]),
        },
      })

      source.stream({x: [100, 200, 300, 400, 500, 600]}, 5)

      expect(source.get("x")).to.be.equal(new Float64Array([200, 300, 400, 500, 600]))
    })
  })

  describe("in issue #12297", () => {
    it("updates stacked VBar glyphs only once when CustomJS mutates ColumnDataSource in place and emits change", async () => {
      const fruits = ["Apples", "Pears", "Nectarines"]
      const source = ColumnDataSource.create({
        data: {
          fruits,
          2015: [2, 1, 4],
          "2015_org": [2, 1, 4],
          2016: [5, 3, 4],
          2017: [3, 2, 4],
        },
      })

      const p = fig([300, 250], {x_range: fruits, y_range: [0, 16], tools: ""})
      p.xgrid.grid_line_color = null
      p.ygrid.grid_line_color = null
      const r0 = p.vbar({
        x: {field: "fruits"},
        width: 0.9,
        bottom: {expr: Stack.create({fields: []})},
        top: {expr: Stack.create({fields: ["2015"]})},
        fill_color: "#ff0000",
        line_color: null,
        source,
      })
      const r1 = p.vbar({
        x: {field: "fruits"},
        width: 0.9,
        bottom: {expr: Stack.create({fields: ["2015"]})},
        top: {expr: Stack.create({fields: ["2015", "2016"]})},
        fill_color: "#00ff00",
        line_color: null,
        source,
      })
      const r2 = p.vbar({
        x: {field: "fruits"},
        width: 0.9,
        bottom: {expr: Stack.create({fields: ["2015", "2016"]})},
        top: {expr: Stack.create({fields: ["2015", "2016", "2017"]})},
        fill_color: "#0000ff",
        line_color: null,
        source,
      })

      const slider = Slider.create({start: 0, end: 5, value: 0, step: 1})
      const callback = CustomJS.create({
        args: {source, slider},
        code: `
          const y = source.data["2015"]
          const y_org = source.data["2015_org"]
          for (let i = 0; i < y.length; i++) {
            y[i] = y_org[i] + slider.value
          }
          source.change.emit()
        `,
      })
      slider._js_property_callbacks = {"change:value": [callback]}

      const {view} = await display(p)
      const gv0 = view.owner.get_one(r0).glyph
      const gv1 = view.owner.get_one(r1).glyph
      const gv2 = view.owner.get_one(r2).glyph
      expect_instanceof(gv0, VBarView)
      expect_instanceof(gv1, VBarView)
      expect_instanceof(gv2, VBarView)

      const blue = [0, 0, 255, 255]
      const white = [255, 255, 255, 255]

      expect(gv0.top).to.be.equal(new Float64Array([2, 1, 4]))
      expect(gv1.bottom).to.be.equal(new Float64Array([2, 1, 4]))
      expect(gv1.top).to.be.equal(new Float64Array([7, 4, 8]))
      expect(gv2.bottom).to.be.equal(new Float64Array([7, 4, 8]))
      expect(gv2.top).to.be.equal(new Float64Array([10, 6, 12]))
      expect_pixel(view, [0.5, 10.5], white)
      expect_pixel(view, [0.5, 11.5], white)

      slider.value = 1
      await defer()
      await view.ready
      expect(gv0.top).to.be.equal(new Float64Array([3, 2, 5]))
      expect(gv1.bottom).to.be.equal(new Float64Array([3, 2, 5]))
      expect(gv1.top).to.be.equal(new Float64Array([8, 5, 9]))
      expect(gv2.bottom).to.be.equal(new Float64Array([8, 5, 9]))
      expect(gv2.top).to.be.equal(new Float64Array([11, 7, 13]))
      expect_pixel(view, [0.5, 10.5], blue)
      expect_pixel(view, [0.5, 11.5], white)

      slider.value = 2
      await defer()
      await view.ready
      expect(gv0.top).to.be.equal(new Float64Array([4, 3, 6]))
      expect(gv1.bottom).to.be.equal(new Float64Array([4, 3, 6]))
      expect(gv1.top).to.be.equal(new Float64Array([9, 6, 10]))
      expect(gv2.bottom).to.be.equal(new Float64Array([9, 6, 10]))
      expect(gv2.top).to.be.equal(new Float64Array([12, 8, 14]))
      expect_pixel(view, [0.5, 11.5], blue)
      expect_pixel(view, [0.5, 12.5], white)

      slider.value = 3
      await defer()
      await view.ready
      expect(gv0.top).to.be.equal(new Float64Array([5, 4, 7]))
      expect(gv1.bottom).to.be.equal(new Float64Array([5, 4, 7]))
      expect(gv1.top).to.be.equal(new Float64Array([10, 7, 11]))
      expect(gv2.bottom).to.be.equal(new Float64Array([10, 7, 11]))
      expect(gv2.top).to.be.equal(new Float64Array([13, 9, 15]))
      expect_pixel(view, [0.5, 12.5], blue)

      slider.value = 0
      await defer()
      await view.ready
      expect(gv0.top).to.be.equal(new Float64Array([2, 1, 4]))
      expect(gv1.bottom).to.be.equal(new Float64Array([2, 1, 4]))
      expect(gv1.top).to.be.equal(new Float64Array([7, 4, 8]))
      expect(gv2.bottom).to.be.equal(new Float64Array([7, 4, 8]))
      expect(gv2.top).to.be.equal(new Float64Array([10, 6, 12]))
      expect_pixel(view, [0.5, 10.5], white)
      expect_pixel(view, [0.5, 11.5], white)
    })
  })
})
