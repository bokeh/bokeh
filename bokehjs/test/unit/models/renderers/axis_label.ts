import {expect} from "#framework/assertions"
import {display, fig} from "#framework/layouts"

import {GlyphAxisLabel, ColumnDataSource, CrosshairAxisLabel, CrosshairTool, MultiLine, GlyphRenderer, Range1d, FactorRange,
        LinearAxis, DatetimeAxis, CategoricalAxis,
        PrintfTickFormatter, IndexFilter, IndexedSubset} from "@bokehjs/models"
import {AxisLabelController} from "@bokehjs/models/renderers/axis_label"
import {ScatterMarking} from "@bokehjs/models/graphics/scatter_marking"
import {MenuItem} from "@bokehjs/models/ui/menus"

const {abs, PI, round} = Math

function labels(plot: HTMLElement): HTMLDivElement[] {
  return [...plot.querySelectorAll<HTMLDivElement>("[data-axis-label-anchor]")]
    .filter((el) => el.style.display != "none")
}

describe("Axis labels", () => {
  it("validates renderer and crosshair authoring before attachment", () => {
    const source = ColumnDataSource.create({data: {xs: [[0, 1]], ys: [[0, 1]]}})
    const paths = GlyphRenderer.create({glyph: MultiLine.create(), data_source: source})
    const label = paths.add_axis_labels({at: "end", side: "right", template: "@name"})
    expect(paths.attachments).to.be.equal([label])
    expect(() => paths.add_axis_labels({at: "end", side: "right", axis: null})).to.not.throw()
    const crosshair = CrosshairTool.create()
    const readout = crosshair.add_axis_labels({template: "$value{0.0}"})
    expect(crosshair.axis_labels).to.be.equal([readout])
    expect(readout.background_fill_color).to.be.equal("#263746")
    expect(readout.text_color).to.be.equal("white")
    expect(CrosshairTool.create().menu).to.be.null
    const [item] = crosshair.menu ?? []
    expect(item).to.be.instanceof(MenuItem)
    const toggle = (item as MenuItem).action as () => void
    toggle()
    expect(crosshair.show_axis_labels).to.be.false
    expect(readout.visible).to.be.true
    toggle()
    expect(crosshair.show_axis_labels).to.be.true
    expect(() => crosshair.add_axis_labels({template: "@name"})).to.throw()
    expect(() => GlyphAxisLabel.create({axis: LinearAxis.create(), side: "right"})).to.throw()
    expect(() => CrosshairAxisLabel.create({axis: LinearAxis.create(), side: "right"})).to.throw()
    // @ts-expect-error A crosshair supplies its own coordinate.
    expect(() => crosshair.add_axis_labels({at: "end"})).to.throw()
    // @ts-expect-error A crosshair has no source rows.
    expect(() => crosshair.add_axis_labels({rows: [0]})).to.throw()
    // @ts-expect-error A crosshair has no source-backed color.
    expect(() => crosshair.add_axis_labels({color: {field: "color"}})).to.throw()
    expect(crosshair.axis_labels).to.be.equal([readout])
  })

  it("resolves source-backed colors for each attached label", async () => {
    const source = ColumnDataSource.create({
      data: {
        xs: [[0, 3], [0, 3]], ys: [[1, 1], [3, 3]], name: ["A", "B"],
        color: ["#3573a3", "#c45f53"],
      },
    })
    const plot = fig([360, 260], {
      x_range: Range1d.create({start: 0, end: 4}),
      y_range: Range1d.create({start: 0, end: 4}),
    })
    const paths = plot.multi_line({field: "xs"}, {field: "ys"}, {source, line_color: {field: "color"}})
    paths.add_axis_labels({at: "end", side: "right", template: "@name", color: {field: "color"}})
    const {view} = await display(plot)
    await view.ready
    await Promise.resolve()
    expect(labels(view.canvas_view.overlays_el).map((el) => el.style.color)).to.be.equal([
      "rgb(53, 115, 163)", "rgb(196, 95, 83)",
    ])
    source.patch({color: [[0, "#2b8a65"]]})
    await view.ready
    await Promise.resolve()
    expect(labels(view.canvas_view.overlays_el)[0].style.color).to.be.equal("rgb(43, 138, 101)")
  })

  it("falls back to text_color when color is absent or a field value is null", async () => {
    const source = ColumnDataSource.create({
      data: {
        xs: [[0, 3], [0, 3]], ys: [[1, 1], [3, 3]], color: [null, "#3573a3"],
      },
    })
    const plot = fig([360, 260], {
      x_range: Range1d.create({start: 0, end: 4}),
      y_range: Range1d.create({start: 0, end: 4}),
    })
    const paths = plot.multi_line({field: "xs"}, {field: "ys"}, {source})
    const label = paths.add_axis_labels({at: "end", side: "right", template: "constant", text_color: "#c45f53"})
    const {view} = await display(plot)
    await view.ready
    await Promise.resolve()
    expect(labels(view.canvas_view.overlays_el).map((el) => el.style.color)).to.be.equal([
      "rgb(196, 95, 83)", "rgb(196, 95, 83)",
    ])

    label.color = {field: "color"}
    await view.ready
    await Promise.resolve()
    expect(labels(view.canvas_view.overlays_el).map((el) => el.style.color)).to.be.equal([
      "rgb(196, 95, 83)", "rgb(53, 115, 163)",
    ])
  })

  it("renders field and formatted values at projected path ends and updates with data", async () => {
    const source = ColumnDataSource.create({
      data: {
        xs: [[0, 3], [0, 3]], ys: [[1, 2], [1, 2.1]], series: ["North", "South"],
        "series name": ["Northern", "Southern"],
      },
    })
    const plot = fig([360, 260], {
      x_range: Range1d.create({start: 0, end: 4}), y_range: Range1d.create({start: 0, end: 4}),
    })
    const paths = plot.multi_line({field: "xs"}, {field: "ys"}, {source})
    const label = paths.add_axis_labels({
      at: "end", side: "right", template: "@series: $value{0.0}",
      formatters: {$value: "numeral"}, avoid_overlap: true,
    })
    const {view} = await display(plot)
    await view.ready
    await Promise.resolve()
    const initial = labels(view.canvas_view.overlays_el)
    expect(initial.map((el) => el.textContent)).to.be.equal(["North: 2.0", "South: 2.1"])
    expect(initial[0].dataset.axisLabelProjected).to.not.be.equal(initial[1].dataset.axisLabelProjected)
    expect(initial[0].style.top).to.not.be.equal(initial[1].style.top)
    const [first, second] = initial.map((el) => el.getBoundingClientRect())
    expect(first.bottom <= second.top || second.bottom <= first.top).to.be.true
    expect(initial[0].dataset.axisLabelAnchor).to.not.be.equal(initial[0].dataset.axisLabelPlaced)
    source.patch({ys: [[0, [1, 3]]]})
    await view.ready
    await Promise.resolve()
    expect(labels(view.canvas_view.overlays_el).map((el) => el.textContent)).to.be.equal(["North: 3.0", "South: 2.1"])
    source.patch({series: [[0, "<b>North</b>"]]})
    await view.ready
    await Promise.resolve()
    expect(labels(view.canvas_view.overlays_el)[0].textContent).to.be.equal("<b>North</b>: 3.0")
    expect(labels(view.canvas_view.overlays_el)[0].querySelector("b")).to.be.null
    label.template = "@{series name}"
    label.text_font_style = "bold italic"
    label.text_line_height = 1.5
    await view.ready
    await Promise.resolve()
    expect(labels(view.canvas_view.overlays_el)[0].textContent).to.be.equal("Northern")
    expect(labels(view.canvas_view.overlays_el)[0].style.fontWeight).to.be.equal("bold")
    expect(labels(view.canvas_view.overlays_el)[0].style.fontStyle).to.be.equal("italic")
    expect(labels(view.canvas_view.overlays_el)[0].style.lineHeight).to.be.equal("1.5")
    label.template = "literal \\@series \\$value"
    await view.ready
    await Promise.resolve()
    expect(labels(view.canvas_view.overlays_el)[0].textContent).to.be.equal("literal @series $value")
    paths.attachments = []
    await view.ready
    expect(labels(view.canvas_view.overlays_el)).to.be.empty
  })

  it("uses vectorized path fractions and live row subsets", async () => {
    const source = ColumnDataSource.create({
      data: {
        xs: [[0, 4], [0, 4]], ys: [[1, 3], [2, 2]],
        fractions: [[0.25, 0.75], [0.5]], name: ["A", "B"],
      },
    })
    const plot = fig([360, 260], {
      x_range: Range1d.create({start: 0, end: 4}),
      y_range: Range1d.create({start: 0, end: 4}),
    })
    const paths = plot.multi_line({field: "xs"}, {field: "ys"}, {source})
    const label = paths.add_axis_labels({at: {field: "fractions"}, rows: [1], side: "right", template: "@name"})
    const {view} = await display(plot)
    await view.ready
    await Promise.resolve()
    expect(labels(view.canvas_view.overlays_el).map((el) => el.textContent)).to.be.equal(["B"])
    label.rows = [0]
    await view.ready
    await Promise.resolve()
    expect(labels(view.canvas_view.overlays_el).map((el) => el.textContent)).to.be.equal(["A", "A"])
    const before = parseFloat(labels(view.canvas_view.overlays_el)[0].style.left)
    plot.width = 390
    await view.ready
    await Promise.resolve()
    expect(parseFloat(labels(view.canvas_view.overlays_el)[0].style.left) > before).to.be.true
    label.visible = false
    await view.ready
    await Promise.resolve()
    expect(labels(view.canvas_view.overlays_el)).to.be.empty
  })

  for (const kind of ["wedge", "annular_wedge"] as const) {
    it(`projects ${kind} axis labels from fractions on the outer arc`, async () => {
      const plot = fig([300, 300], {
        x_range: Range1d.create({start: -2, end: 2}),
        y_range: Range1d.create({start: -2, end: 2}),
      })
      const common = {x: 0, y: 0, start_angle: 0, end_angle: PI/2, direction: "anticlock" as const}
      const renderer = kind == "wedge"
        ? plot.wedge({...common, radius: 1})
        : plot.annular_wedge({...common, inner_radius: 0.5, outer_radius: 1})
      renderer.add_axis_labels({at: [0.25, 0.75], side: "right", template: "outer"})

      const {view} = await display(plot)
      await view.ready
      await Promise.resolve()
      expect(labels(view.canvas_view.overlays_el).map((el) => el.textContent)).to.be.equal(["outer", "outer"])
    })
  }

  it("uses a target axis scale for crosshair values and cleans up transient DOM", async () => {
    const plot = fig([360, 260], {
      x_range: Range1d.create({start: 0, end: 4}), y_range: Range1d.create({start: 0, end: 4}),
    })
    const crosshair = CrosshairTool.create()
    const label = crosshair.add_axis_labels({
      side: "right", template: "X=$value{0.0}",
      formatters: {$value: "numeral"},
    })
    plot.add_tools(crosshair)
    const {view} = await display(plot)
    const controller = new AxisLabelController(label, view, null)
    const {frame} = view
    const anchor = {x: frame.x_scale.compute(2), y: frame.y_scale.compute(3)}
    controller.render([{anchor, row: null, source: null}], true)
    expect(labels(view.canvas_view.overlays_el).map((el) => el.textContent)).to.be.equal(["X=3.0"])
    const [outside] = labels(view.canvas_view.overlays_el)
    expect(parseFloat(outside.style.left) >= 0).to.be.true
    expect(parseFloat(outside.style.left) + outside.offsetWidth <= view.canvas_view.bbox.width).to.be.true
    label.inside = true
    controller.render([{anchor, row: null, source: null}], true)
    expect(parseFloat(labels(view.canvas_view.overlays_el)[0].style.left) < frame.bbox.right).to.be.true
    controller.render([], true)
    expect(labels(view.canvas_view.overlays_el)).to.be.empty
    controller.remove()
    expect(labels(view.canvas_view.overlays_el)).to.be.empty
  })

  it("keeps a default crosshair readout visible on the left axis area", async () => {
    const plot = fig([360, 260], {
      x_range: Range1d.create({start: 0, end: 4}),
      y_range: Range1d.create({start: 0, end: 4}),
    })
    const label = CrosshairTool.create().add_axis_labels()
    const {view} = await display(plot)
    const controller = new AxisLabelController(label, view, null)
    controller.render([{
      anchor: {x: view.frame.x_scale.compute(2), y: view.frame.y_scale.compute(3)},
      row: null, source: null,
    }], true)
    const [el] = labels(view.canvas_view.overlays_el)
    expect(el.textContent).to.be.equal("3")
    expect(parseFloat(el.style.left) >= 0).to.be.true
    expect(parseFloat(el.style.left) < view.frame.bbox.left).to.be.true
    controller.remove()
  })

  it("uses the explicit axis range and formatter for the projected value", async () => {
    const plot = fig([360, 260], {
      y_range: Range1d.create({start: 0, end: 4}),
      extra_y_ranges: new Map([["other", Range1d.create({start: 100, end: 200})]]),
    })
    const axis = LinearAxis.create({y_range_name: "other", formatter: PrintfTickFormatter.create({format: "%.1f"})})
    plot.add_layout(axis, "right")
    const label = CrosshairTool.create().add_axis_labels({axis})
    const {view} = await display(plot)
    const controller = new AxisLabelController(label, view, null)
    controller.render([{
      anchor: {x: view.frame.x_scale.compute(1), y: view.frame.y_scale.compute(2)},
      row: null, source: null,
    }], true)
    expect(labels(view.canvas_view.overlays_el).map((el) => el.textContent)).to.be.equal(["150.0"])
    controller.remove()
  })

  it("keeps renderer side and explicit fixed-axis values in the extra range", async () => {
    const source = ColumnDataSource.create({data: {xs: [[0, 1]], ys: [[120, 150]]}})
    const plot = fig([360, 260], {
      x_range: Range1d.create({start: 0, end: 2}),
      y_range: Range1d.create({start: 0, end: 4}),
      extra_y_ranges: new Map([["other", Range1d.create({start: 100, end: 200})]]),
    })
    const formatter = PrintfTickFormatter.create({format: "%.0f u"})
    const edge = LinearAxis.create({y_range_name: "other", formatter})
    const fixed = LinearAxis.create({y_range_name: "other", formatter, fixed_location: 1.5})
    plot.add_layout(edge, "right")
    plot.add_layout(fixed, "right")
    const paths = plot.multi_line({field: "xs"}, {field: "ys"}, {source, y_range_name: "other"})
    paths.add_axis_labels({at: "end", side: "right"})
    paths.add_axis_labels({at: "end", axis: fixed})
    const {view} = await display(plot)
    await view.ready
    await Promise.resolve()
    const [side, on_axis] = labels(view.canvas_view.overlays_el)
    expect([side.textContent, on_axis.textContent]).to.be.equal(["150 u", "150 u"])
    const projected = on_axis.dataset.axisLabelProjected!.split(",").map(Number)
    expect(abs(projected[1] - view.frame.x_scale.compute(1.5)) < 1).to.be.true
    source.patch({xs: [[0, [3, 4]]]})
    await view.ready
    await Promise.resolve()
    expect(labels(view.canvas_view.overlays_el)).to.be.empty
  })

  it("formats a datetime cursor value as plain text", async () => {
    const day = 24*60*60*1000
    const start = Date.UTC(2026, 0, 1)
    const plot = fig([360, 260], {
      x_range: Range1d.create({start, end: start + 6*day}),
      y_range: Range1d.create({start: 0, end: 4}),
    })
    const axis = DatetimeAxis.create()
    plot.add_layout(axis, "below")
    const label = CrosshairTool.create().add_axis_labels({
      axis, template: "$value{%F}",
      formatters: {$value: "datetime"},
    })
    const {view} = await display(plot)
    const controller = new AxisLabelController(label, view, null)
    controller.render([{
      anchor: {x: view.frame.x_scale.compute(start + 2*day), y: view.frame.y_scale.compute(2)},
      row: null, source: null,
    }], true)
    expect(labels(view.canvas_view.overlays_el).map((el) => el.textContent)).to.be.equal(["2026-01-03"])
    controller.remove()
    const automatic = CrosshairTool.create().add_axis_labels({axis})
    const automatic_controller = new AxisLabelController(automatic, view, null)
    automatic_controller.render([{
      anchor: {
        x: view.frame.x_scale.compute(start + 2*day),
        y: view.frame.y_scale.compute(2),
      },
      row: null, source: null,
    }], true)
    expect(labels(view.canvas_view.overlays_el).map((el) => el.textContent)).to.be.equal(["01/03"])
    automatic_controller.remove()
  })

  it("shows the factor at a categorical cursor position", async () => {
    const range = FactorRange.create({factors: ["A", "B", "C"]})
    const plot = fig([360, 260], {y_range: range})
    const axis = CategoricalAxis.create()
    plot.add_layout(axis, "left")
    const label = CrosshairTool.create().add_axis_labels({axis})
    const {view} = await display(plot)
    const controller = new AxisLabelController(label, view, null)
    controller.render([{
      anchor: {x: view.frame.x_scale.compute(1), y: view.frame.y_scale.compute(range.synthetic("B"))},
      row: null, source: null,
    }], true)
    expect(labels(view.canvas_view.overlays_el).map((el) => el.textContent)).to.be.equal(["B"])
    controller.remove()

    const nested_range = FactorRange.create({factors: [["Group", "X"], ["Group", "Y"]]})
    const nested_plot = fig([360, 260], {y_range: nested_range})
    const nested_axis = CategoricalAxis.create()
    nested_plot.add_layout(nested_axis, "left")
    const nested_label = CrosshairTool.create().add_axis_labels({axis: nested_axis, template: "$value{0.0}"})
    const {view: nested_view} = await display(nested_plot)
    const nested_controller = new AxisLabelController(nested_label, nested_view, null)
    nested_controller.render([{
      anchor: {
        x: nested_view.frame.x_scale.compute(1),
        y: nested_view.frame.y_scale.compute(nested_range.synthetic(["Group", "Y"])),
      },
      row: null, source: null,
    }], true)
    expect(labels(nested_view.canvas_view.overlays_el).map((el) => el.textContent)).to.be.equal(["Group / Y"])
    nested_controller.remove()
  })

  it("renders distinct crosshair defaults at the axis and removes them on exit", async () => {
    const plot = fig([360, 260], {
      x_range: Range1d.create({start: 0, end: 4}),
      y_range: Range1d.create({start: 0, end: 4}),
    })
    const formatter = PrintfTickFormatter.create({format: "%.0f u"})
    const axis = LinearAxis.create({formatter})
    plot.add_layout(axis, "below")
    const crosshair = CrosshairTool.create()
    const readout = crosshair.add_axis_labels({axis, template: "cursor=$value"})
    plot.add_tools(crosshair)
    const {view} = await display(plot)
    const tool_view = view.owner.get_one(crosshair)
    const event = {
      type: "move" as const, sx: view.frame.x_scale.compute(2), sy: view.frame.y_scale.compute(1),
      modifiers: {shift: false, ctrl: false, alt: false}, native: new PointerEvent("pointermove"),
    }
    tool_view._move(event)
    const [el] = labels(view.canvas_view.overlays_el)
    expect(el.textContent).to.be.equal("cursor=2 u")
    const svg = view.export("svg").canvas
    expect([...svg.querySelectorAll("text")].some((node) => node.textContent == "cursor=2 u")).to.be.true
    const [placed_x, placed_y] = el.dataset.axisLabelPlaced!.split(",").map(Number)
    const png = view.export("png")
    const ratio = png.pixel_ratio
    const pixel = [...png.ctx.getImageData(round((placed_x + 2)*ratio), round((placed_y + 2)*ratio), 1, 1).data]
    expect(pixel).to.be.equal([38, 55, 70, 255])
    expect(el.style.background).to.be.equal("rgb(38, 55, 70)")
    expect(parseFloat(el.style.top) > view.frame.bbox.bottom).to.be.true
    crosshair.axis_labels[0].visible = false
    expect(labels(view.canvas_view.overlays_el)).to.be.empty
    crosshair.axis_labels[0].visible = true
    expect(labels(view.canvas_view.overlays_el).map((label) => label.textContent)).to.be.equal(["cursor=2 u"])
    crosshair.show_axis_labels = false
    expect(labels(view.canvas_view.overlays_el)).to.be.empty
    crosshair.show_axis_labels = true
    expect(labels(view.canvas_view.overlays_el).map((label) => label.textContent)).to.be.equal(["cursor=2 u"])
    formatter.format = "%.1f x"
    await view.ready
    expect(el.textContent).to.be.equal("cursor=2.0 x")
    tool_view._move_exit(event)
    expect(labels(view.canvas_view.overlays_el)).to.be.empty
    tool_view._move(event)
    crosshair.axis_labels = []
    expect(labels(view.canvas_view.overlays_el)).to.be.empty
    await view.ready
    expect(view.views.find_one(readout) == null).to.be.true

    crosshair.add_axis_labels({axis, template: "new=$value"})
    await view.ready
    tool_view._move(event)
    expect(labels(view.canvas_view.overlays_el).map((label) => label.textContent)).to.be.equal(["new=2.0 x"])
  })

  it("tracks the same midpoint as a marking and attached label on a single Line", async () => {
    const source = ColumnDataSource.create({data: {x: [0, 1, 2], y: [0, 2, 0], name: ["A", "B", "C"]}})
    const plot = fig([360, 260], {
      x_range: Range1d.create({start: 0, end: 2}),
      y_range: Range1d.create({start: 0, end: 4}),
    })
    const line = plot.line({field: "x"}, {field: "y"}, {source})
    line.add_path_marking(ScatterMarking.create({marker: "circle", size: 8}), {at: 0.5})
    line.add_labels({field: "name"}, {at: 0.5})
    line.add_axis_labels({
      at: [0.5], side: "right", rows: [1], template: "@name: $value{0.0}",
      formatters: {$value: "numeral"}, background_fill_color: "red", text_color: "white",
    })
    const {view} = await display(plot)
    await view.ready
    await Promise.resolve()
    expect(labels(view.canvas_view.overlays_el).map((el) => el.textContent)).to.be.equal(["B: 2.0"])
    const svg = view.export("svg").canvas
    expect([...svg.querySelectorAll("text")].some((node) => node.textContent == "B")).to.be.true
    expect([...svg.querySelectorAll("text")].some((node) => node.textContent == "B: 2.0")).to.be.true
    const [placed_x, placed_y] = labels(view.canvas_view.overlays_el)[0].dataset.axisLabelPlaced!.split(",").map(Number)
    const png = view.export("png")
    const ratio = png.pixel_ratio
    const pixel = [...png.ctx.getImageData(round((placed_x + 2)*ratio), round((placed_y + 2)*ratio), 1, 1).data]
    expect(pixel).to.be.equal([255, 0, 0, 255])
    source.patch({y: [[1, 3]]})
    await view.ready
    await Promise.resolve()
    expect(labels(view.canvas_view.overlays_el).map((el) => el.textContent)).to.be.equal(["B: 3.0"])
  })

  it("uses source rows for filtered single-Line path labels and paints them once with a selection", async () => {
    const source = ColumnDataSource.create({
      data: {
        x: [0, 1, 2, 3], y: [0, 1, 2, 3], name: ["A", "B", "C", "D"],
      },
    })
    const plot = fig([360, 260], {
      x_range: Range1d.create({start: 0, end: 4}),
      y_range: Range1d.create({start: 0, end: 4}),
    })
    const filter = IndexFilter.create({indices: [1, 2, 3]})
    const line = plot.line({field: "x"}, {field: "y"}, {source, view: IndexedSubset.create({filter})})
    line.add_labels({field: "name"}, {at: 0.5, rows: [2]})
    line.add_axis_labels({at: 0.5, side: "right", rows: [2], template: "Axis @name"})
    const {view} = await display(plot)
    await view.ready
    await Promise.resolve()
    expect(labels(view.canvas_view.overlays_el).map((el) => el.textContent)).to.be.equal(["Axis C"])
    const before_selection = view.export("svg").canvas
    const drawn_c = (svg: Element) => [...svg.querySelectorAll("text")]
      .filter((node) => node.textContent == "C" && node.getAttribute("fill") != "none")
    expect(drawn_c(before_selection).length).to.be.equal(1)
    source.selected.indices = [2]
    await view.ready
    await Promise.resolve()
    const svg = view.export("svg").canvas
    expect(drawn_c(svg).length).to.be.equal(1)
    expect([...svg.querySelectorAll("text")].filter((node) => node.textContent == "Axis C" &&
      node.getAttribute("fill") != "none").length).to.be.equal(1)
  })

  it("clears stale labels when the source becomes empty", async () => {
    const source = ColumnDataSource.create({data: {xs: [[0, 1]], ys: [[1, 2]], name: ["A"]}})
    const plot = fig([360, 260], {
      x_range: Range1d.create({start: 0, end: 2}),
      y_range: Range1d.create({start: 0, end: 3}),
    })
    plot.multi_line({field: "xs"}, {field: "ys"}, {source})
      .add_axis_labels({at: "end", side: "right", template: "@name"})
    const {view} = await display(plot)
    await view.ready
    await Promise.resolve()
    expect(labels(view.canvas_view.overlays_el).map((el) => el.textContent)).to.be.equal(["A"])

    source.data = {xs: [], ys: [], name: []}
    await view.ready
    await Promise.resolve()
    expect(labels(view.canvas_view.overlays_el)).to.be.empty
  })

  it("shrinks reserved space after shortening a label", async () => {
    const source = ColumnDataSource.create({data: {xs: [[0, 1]], ys: [[1, 2]]}})
    const plot = fig([360, 260], {
      x_range: Range1d.create({start: 0, end: 2}),
      y_range: Range1d.create({start: 0, end: 3}),
    })
    const label = plot.multi_line({field: "xs"}, {field: "ys"}, {source})
      .add_axis_labels({at: "end", side: "right", template: "A very long label"})
    const {view} = await display(plot)
    await view.ready
    await Promise.resolve()
    await view.ready
    const wide = view.frame.bbox.right

    label.template = "A"
    await view.ready
    await Promise.resolve()
    await view.ready
    expect(view.frame.bbox.right > wide).to.be.true
  })

  it("keeps a right-side toolbar clear of persistent labels", async () => {
    const source = ColumnDataSource.create({data: {xs: [[0, 1]], ys: [[1, 2]]}})
    const plot = fig([400, 260], {
      toolbar_location: "right",
      x_range: Range1d.create({start: 0, end: 2}),
      y_range: Range1d.create({start: 0, end: 3}),
    })
    plot.multi_line({field: "xs"}, {field: "ys"}, {source})
      .add_axis_labels({at: "end", side: "right", template: "A long right-side label"})
    const {view} = await display(plot)
    await view.ready
    await Promise.resolve()
    await view.ready
    const [label] = labels(view.canvas_view.overlays_el)
    const toolbar = view.toolbar_panel
    expect(toolbar).to.not.be.null
    const [left, , width] = label.dataset.axisLabelPlaced!.split(",").map(Number)
    expect(left + width <= toolbar!.bbox!.left).to.be.true
  })
})
