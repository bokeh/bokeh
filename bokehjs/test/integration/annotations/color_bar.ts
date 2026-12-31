import {display, fig, column, grid} from "#framework/layouts"
import {expect} from "#framework/assertions"

import type {Plot, Column, ColorMapper} from "@bokehjs/models"
import {
  ColorBar, LinearAxis, LinearColorMapper, LogColorMapper, EqHistColorMapper, CategoricalColorMapper,
  ColumnDataSource, ContourColorBar, GlyphRenderer, MultiLine, MultiPolygons,
} from "@bokehjs/models"

import {Random} from "@bokehjs/core/util/random"
import {range} from "@bokehjs/core/util/array"
import {Location, Orientation, TextAlign} from "@bokehjs/core/enums"
import type {Side} from "@bokehjs/core/enums"
import {np} from "@bokehjs/api/linalg"
import {Spectral11} from "@bokehjs/api/palettes"

const r = String.raw

describe("ContourColorBar annotation", () => {
  it.no_image("should change orientation after the first render", async () => {
    const fill_renderer = GlyphRenderer.create({
      glyph: MultiPolygons.create({fill_color: "red"}),
      data_source: ColumnDataSource.create({data: {xs: [[[[0, 1, 0, 0]]]], ys: [[[[0, 0, 1, 0]]]]}}),
    })
    const line_renderer = GlyphRenderer.create({
      glyph: MultiLine.create(),
      data_source: ColumnDataSource.create({data: {xs: [[], []], ys: [[], []]}}),
    })
    const color_bar = ContourColorBar.create({
      fill_renderer, line_renderer, levels: [0, 1],
      location: "top_right", orientation: "vertical", width: 12, height: 120,
    })
    const plot = fig([300, 250], {x_range: [0, 1], y_range: [0, 1]})
    plot.add_layout(color_bar, "center")

    const {view} = await display(plot)
    const {layout} = view.views.get_one(color_bar)
    expect(layout.bbox.width < layout.bbox.height).to.be.equal(true)

    color_bar.setv({orientation: "horizontal", width: 120, height: 12})
    await view.ready

    expect(layout.bbox.width > layout.bbox.height).to.be.equal(true)
  })
})

describe("ColorBar annotation", () => {
  it("should support various combinations of locations and orientations", async () => {
    const random = new Random(1)

    const p = fig([600, 600], {border_fill_color: "lightgray"})
    p.add_layout(LinearAxis.create(), "above")
    p.add_layout(LinearAxis.create(), "right")

    const x = range(0, 10)
    const y0 = random.floats(10)
    const y1 = random.floats(10)
    const y2 = random.floats(10)

    p.scatter(x, y0, {fill_color: "red"})

    p.scatter(x, y1, {fill_color: "blue"})
    p.line(x, y1, {line_color: "orange"})

    p.scatter(x, y2, {fill_color: "green"})

    const color_bar = (attrs: Partial<ColorBar.Attrs>) => {
      const color_mapper = LinearColorMapper.create({palette: Spectral11, low: -2, high: 5})
      return ColorBar.create({
        color_mapper,
        title: "Unspecified title",
        border_line_color: "black", background_fill_color: "white", background_fill_alpha: 0.9,
        ...attrs,
      })
    }

    p.add_layout(color_bar({orientation: "horizontal"}), "above")
    p.add_layout(color_bar({orientation: "horizontal", width: 150}), "above")

    p.add_layout(color_bar({orientation: "horizontal"}), "below")
    p.add_layout(color_bar({orientation: "horizontal", width: 150}), "below")

    p.add_layout(color_bar({orientation: "vertical"}), "left")
    p.add_layout(color_bar({orientation: "vertical", height: 150}), "left")

    p.add_layout(color_bar({orientation: "vertical"}), "right")
    p.add_layout(color_bar({orientation: "vertical", height: 150}), "right")

    await display(p)
  })

  it("should support title locations and orientations", async () => {
    const color_mapper = LinearColorMapper.create({palette: Spectral11, low: 0, high: 1})
    const plots = []
    for (const orientation of Orientation) {
      for (const title_location of Location) {
        for (const title_orientation of Orientation) {
          const p = fig([360, 330], {border_fill_color: "lightgray"})
          const color_bar = ColorBar.create({
            color_mapper,
            location: "center",
            orientation,
            width: orientation == "horizontal" ? 150 : 25,
            height: orientation == "vertical" ? 140 : 25,
            title: `${title_location} / ${title_orientation}`,
            title_location,
            title_orientation,
            title_text_halign: "center",
            title_text_valign: "middle",
            border_line_color: "black",
          })
          p.add_layout(color_bar, "center")
          plots.push(p)
        }
      }
    }

    await display(grid([
      plots.slice(0, 4),
      plots.slice(4, 8),
      plots.slice(8, 12),
      plots.slice(12, 16),
    ]))
  })

  it("should support title text alignments", async () => {
    const color_mapper = LinearColorMapper.create({palette: Spectral11, low: 0, high: 1})
    const plots = []
    for (const orientation of Orientation) {
      for (const title_text_halign of TextAlign) {
        const horizontal = orientation == "horizontal"
        const p = fig([260, 200], {
          border_fill_color: horizontal ? "aliceblue" : "lightyellow",
        })
        const color_bar = ColorBar.create({
          color_mapper,
          location: "center",
          orientation,
          width: horizontal ? 120 : 25,
          height: horizontal ? 25 : 120,
          title: `${horizontal ? "H" : "V"}: ${title_text_halign}`,
          title_location: horizontal ? "above" : "right",
          title_orientation: orientation,
          title_text_halign,
          title_text_valign: "middle",
          border_line_color: "black",
        })
        p.add_layout(color_bar, "center")
        plots.push(p)
      }
    }

    await display(grid([
      plots.slice(0, 3),
      plots.slice(3, 6),
    ]))
  })

  it("should support asymmetric padding", async () => {
    const color_mapper = LinearColorMapper.create({palette: Spectral11, low: 0, high: 1})
    const plots = []
    for (const orientation of Orientation) {
      const horizontal = orientation == "horizontal"
      const p = fig([340, 320], {
        background_fill_color: "whitesmoke",
        border_fill_color: "whitesmoke",
      })
      const color_bar = ColorBar.create({
        color_mapper,
        location: "center",
        orientation,
        width: horizontal ? 160 : 25,
        height: horizontal ? 25 : 160,
        title: "L10 R70 T20 B80",
        title_location: horizontal ? "above" : "right",
        title_orientation: orientation,
        title_text_halign: "center",
        title_text_valign: "middle",
        padding: {left: 10, right: 70, top: 20, bottom: 80},
        border_line_color: "black",
        border_line_width: 2,
        background_fill_color: "lemonchiffon",
      })
      p.add_layout(color_bar, "center")
      plots.push(p)
    }

    await display(grid([plots]))
  })

  it("should update the title location and orientation", async () => {
    const color_mapper = LinearColorMapper.create({palette: Spectral11, low: 0, high: 1})
    const color_bar = ColorBar.create({
      color_mapper,
      location: "center",
      orientation: "horizontal",
      width: 160,
      title: "Updated title",
      title_location: "above",
      title_orientation: "horizontal",
      border_line_color: "black",
    })
    const p = fig([320, 220], {border_fill_color: "lightgray"})
    p.add_layout(color_bar, "center")

    const {view} = await display(p)
    const color_bar_view = view.views.get_one(color_bar)
    expect(color_bar_view.title_location).to.be.equal("above")
    expect(color_bar_view.title_orientation).to.be.equal("horizontal")

    color_bar.title_location = "right"
    color_bar.title_orientation = "vertical"
    await view.ready
  })

  it("should support horizontal orientation and positioning within the center panel", async () => {
    const random = new Random(1)

    const color_mapper = LinearColorMapper.create({palette: Spectral11})
    function color_bar(attrs: Partial<ColorBar.Attrs>) {
      return ColorBar.create({
        color_mapper,
        orientation: "horizontal",
        width: 120,
        margin: 15,
        padding: 10,
        border_line_color: "gray",
        ...attrs,
      })
    }

    const p = fig([600, 600], {border_fill_color: "lightgray"})

    const N = 100
    const x = range(0, N)
    const y = random.floats(N)

    p.scatter(x, y, {fill_color: {field: "y", transform: color_mapper}, size: 10})

    p.add_layout(color_bar({location: "bottom_left", title: "Bottom left"}), "center")
    p.add_layout(color_bar({location: "bottom_center", title: "Bottom center"}), "center")
    p.add_layout(color_bar({location: "bottom_right", title: "Bottom right"}), "center")
    p.add_layout(color_bar({location: "top_left", title: "Top left"}), "center")
    p.add_layout(color_bar({location: "top_center", title: "Top center"}), "center")
    p.add_layout(color_bar({location: "top_right", title: "Top right"}), "center")
    p.add_layout(color_bar({location: "center_left", title: "Center left"}), "center")
    p.add_layout(color_bar({location: "center", title: "Center center"}), "center")
    p.add_layout(color_bar({location: "center_right", title: "Center right"}), "center")
    p.add_layout(color_bar({location: [75, 125], title: "x=75, y=125"}), "center")
    p.add_layout(color_bar({location: [75, 350], title: "x=75, y=350, width=auto", width: "auto"}), "center")

    await display(p)
  })

  it("should support vertical orientation and positioning within the center panel", async () => {
    const random = new Random(1)

    const color_mapper = LinearColorMapper.create({palette: Spectral11})
    function color_bar(attrs: Partial<ColorBar.Attrs>) {
      return ColorBar.create({
        color_mapper,
        orientation: "vertical",
        height: 120,
        margin: 15,
        padding: 10,
        border_line_color: "gray",
        ...attrs,
      })
    }

    const p = fig([600, 600], {border_fill_color: "lightgray"})

    const N = 100
    const x = range(0, N)
    const y = random.floats(N)

    p.scatter(x, y, {fill_color: {field: "y", transform: color_mapper}, size: 10})

    p.add_layout(color_bar({location: "bottom_left", title: "Bottom left"}), "center")
    p.add_layout(color_bar({location: "bottom_center", title: "Bottom center"}), "center")
    p.add_layout(color_bar({location: "bottom_right", title: "Bottom right"}), "center")
    p.add_layout(color_bar({location: "top_left", title: "Top left"}), "center")
    p.add_layout(color_bar({location: "top_center", title: "Top center"}), "center")
    p.add_layout(color_bar({location: "top_right", title: "Top right"}), "center")
    p.add_layout(color_bar({location: "center_left", title: "Center left"}), "center")
    p.add_layout(color_bar({location: "center", title: "Center center"}), "center")
    p.add_layout(color_bar({location: "center_right", title: "Center right"}), "center")
    p.add_layout(color_bar({location: [125, 75], title: "x=125, y=75"}), "center")
    p.add_layout(color_bar({location: [350, 75], title: "x=350, y=75, height=auto", height: "auto"}), "center")

    await display(p)
  })

  describe("should support various locations within side panels", () => {
    const random = new Random(1)

    const N = 100
    const x = range(0, N)
    const y = random.floats(N)

    function color_bar(attrs: Partial<ColorBar.Attrs>) {
      return ColorBar.create({
        padding: 10,
        border_line_color: "gray",
        ...attrs,
      })
    }

    it("below the frame", async () => {
      const color_mapper = LinearColorMapper.create({palette: Spectral11})
      const p = fig([300, 600], {border_fill_color: "lightgray"})
      p.scatter(x, y, {fill_color: {field: "y", transform: color_mapper}, size: 10})

      p.add_layout(color_bar({color_mapper, width: 100, location: "left", title: "Left"}), "below")
      p.add_layout(color_bar({color_mapper, width: 100, location: "center", title: "Center"}), "below")
      p.add_layout(color_bar({color_mapper, width: 100, location: "right", title: "Right"}), "below")
      p.add_layout(color_bar({color_mapper, width: 100, location: [35, 0], title: "x=35, y=0"}), "below")

      await display(p)
    })

    it("above the frame", async () => {
      const color_mapper = LinearColorMapper.create({palette: Spectral11})
      const p = fig([300, 600], {border_fill_color: "lightgray"})
      p.scatter(x, y, {fill_color: {field: "y", transform: color_mapper}, size: 10})

      p.add_layout(color_bar({color_mapper, width: 100, location: "left", title: "Left"}), "above")
      p.add_layout(color_bar({color_mapper, width: 100, location: "center", title: "Center"}), "above")
      p.add_layout(color_bar({color_mapper, width: 100, location: "right", title: "Right"}), "above")
      p.add_layout(color_bar({color_mapper, width: 100, location: [35, 0], title: "x=35, y=0"}), "above")

      await display(p)
    })

    it("left of the frame", async () => {
      const color_mapper = LinearColorMapper.create({palette: Spectral11})
      const p = fig([600, 300], {border_fill_color: "lightgray"})
      p.scatter(x, y, {fill_color: {field: "y", transform: color_mapper}, size: 10})

      p.add_layout(color_bar({color_mapper, height: 100, location: "top", title: "Top"}), "left")
      p.add_layout(color_bar({color_mapper, height: 100, location: "center", title: "Center"}), "left")
      p.add_layout(color_bar({color_mapper, height: 100, location: "bottom", title: "Bottom"}), "left")
      p.add_layout(color_bar({color_mapper, height: 100, location: [0, 35], title: "x=0, y=35"}), "left")

      await display(p)
    })

    it("right of the frame", async () => {
      const color_mapper = LinearColorMapper.create({palette: Spectral11})
      const p = fig([600, 300], {border_fill_color: "lightgray"})

      p.scatter(x, y, {fill_color: {field: "y", transform: color_mapper}, size: 10})
      p.add_layout(color_bar({color_mapper, height: 100, location: "top", title: "Top"}), "right")
      p.add_layout(color_bar({color_mapper, height: 100, location: "center", title: "Center"}), "right")
      p.add_layout(color_bar({color_mapper, height: 100, location: "bottom", title: "Bottom"}), "right")
      p.add_layout(color_bar({color_mapper, height: 100, location: [0, 35], title: "x=0, y=35"}), "right")

      await display(p)
    })
  })

  function make_plot(color_mapper: ColorMapper, color_bar: ColorBar, side: Side) {
    const random = new Random(1)

    const horizontal = side == "above" || side == "below"
    const n = 30
    const [a, b] = horizontal ? [10, 5] : [5, 10]
    const x = random.floats(n, 0, a)
    const y = random.floats(n, 0, b)
    const r = random.floats(n, 0.1, 0.5)
    const v = random.floats(n, 0, 100)

    const [l, s] = [500, 200]
    const p = (() => {
      if (horizontal) {
        return fig([l, s], {x_axis_location: side, border_fill_color: "lightgray"})
      } else {
        return fig([s, l], {y_axis_location: side, border_fill_color: "lightgray"})
      }
    })()
    p.circle({x, y, radius: r, fill_color: {field: "values", transform: color_mapper}, source: {values: v}})

    color_bar.title ??= "Unspecified title"

    color_bar.border_line_color = "black"

    p.add_layout(color_bar, side)
    return p
  }

  it("should allow to be placed above frame in horizontal (auto) orientation", async () => {
    const color_mapper = LinearColorMapper.create({palette: Spectral11})
    const color_bar = ColorBar.create({color_mapper})
    const p = make_plot(color_mapper, color_bar, "above")
    await display(p)
  })

  it("should allow to be placed above frame in horizontal (auto) orientation with height=50px", async () => {
    const color_mapper = LinearColorMapper.create({palette: Spectral11})
    const color_bar = ColorBar.create({color_mapper, height: 50})
    const p = make_plot(color_mapper, color_bar, "above")
    await display(p)
  })

  it("should allow to be placed above frame in vertical orientation", async () => {
    const color_mapper = LinearColorMapper.create({palette: Spectral11})
    const color_bar = ColorBar.create({color_mapper, orientation: "vertical", width: 200, height: 100})
    const p = make_plot(color_mapper, color_bar, "above")
    await display(p)
  })

  it("should allow to be placed below frame in horizontal (auto) orientation", async () => {
    const color_mapper = LinearColorMapper.create({palette: Spectral11})
    const color_bar = ColorBar.create({color_mapper})
    const p = make_plot(color_mapper, color_bar, "below")
    await display(p)
  })

  it("should allow to be placed below frame in horizontal (auto) orientation with height=50px", async () => {
    const color_mapper = LinearColorMapper.create({palette: Spectral11})
    const color_bar = ColorBar.create({color_mapper, height: 50})
    const p = make_plot(color_mapper, color_bar, "below")
    await display(p)
  })

  it("should allow to be placed below frame in vertical orientation", async () => {
    const color_mapper = LinearColorMapper.create({palette: Spectral11})
    const color_bar = ColorBar.create({color_mapper, orientation: "vertical", width: 200, height: 100})
    const p = make_plot(color_mapper, color_bar, "below")
    await display(p)
  })

  it("should allow to be placed left of frame in vertical (auto) orientation", async () => {
    const color_mapper = LinearColorMapper.create({palette: Spectral11})
    const color_bar = ColorBar.create({color_mapper})
    const p = make_plot(color_mapper, color_bar, "left")
    await display(p)
  })

  it("should allow to be placed left of frame in vertical (auto) orientation with width=50px", async () => {
    const color_mapper = LinearColorMapper.create({palette: Spectral11})
    const color_bar = ColorBar.create({color_mapper, width: 50})
    const p = make_plot(color_mapper, color_bar, "left")
    await display(p)
  })

  it("should allow to be placed left of frame in horizontal orientation", async () => {
    const color_mapper = LinearColorMapper.create({palette: Spectral11})
    const color_bar = ColorBar.create({color_mapper, orientation: "horizontal", width: 100, height: 200})
    const p = make_plot(color_mapper, color_bar, "left")
    await display(p)
  })

  it("should allow to be placed right of frame in vertical (auto) orientation", async () => {
    const color_mapper = LinearColorMapper.create({palette: Spectral11})
    const color_bar = ColorBar.create({color_mapper})
    const p = make_plot(color_mapper, color_bar, "right")
    await display(p)
  })

  it("should allow to be placed right of frame in vertical (auto) orientation with width=50px", async () => {
    const color_mapper = LinearColorMapper.create({palette: Spectral11})
    const color_bar = ColorBar.create({color_mapper, width: 50})
    const p = make_plot(color_mapper, color_bar, "right")
    await display(p)
  })

  it("should allow to be placed right of frame in horizontal orientation", async () => {
    const color_mapper = LinearColorMapper.create({palette: Spectral11})
    const color_bar = ColorBar.create({color_mapper, orientation: "horizontal", width: 100, height: 200})
    const p = make_plot(color_mapper, color_bar, "right")
    await display(p)
  })

  it("should support TeX title", async () => {
    const color_mapper = LinearColorMapper.create({palette: Spectral11})
    const title = r`$$\text{Right: } x = \frac{-b \pm \sqrt{b^2 - 4ac}}{2a}$$`
    const color_bar = ColorBar.create({color_mapper, title, orientation: "horizontal"})
    const p = make_plot(color_mapper, color_bar, "above")
    await display(p)
  })

  it("should support LinearColorMapper", async () => {
    const random = new Random(1)

    const color_mapper = LinearColorMapper.create({palette: Spectral11})
    const color_bar = ColorBar.create({color_mapper, title: "Unspecified title", border_line_color: "black"})

    const n = 30
    const x = random.floats(n, 0, 10)
    const y = random.floats(n, 0, 5)
    const r = random.floats(n, 0.1, 0.5)
    const v = random.floats(n, 0, 100)

    const p = fig([500, 200], {border_fill_color: "lightgray"})
    p.circle({x, y, radius: r, fill_color: {field: "values", transform: color_mapper}, source: {values: v}})
    p.add_layout(color_bar, "below")

    await display(p)
  })

  it("should support LogColorMapper", async () => {
    const random = new Random(1)

    const color_mapper = LogColorMapper.create({palette: Spectral11})
    const color_bar = ColorBar.create({color_mapper, title: "Unspecified title", border_line_color: "black"})

    const n = 30
    const x = random.floats(n, 0, 10)
    const y = random.floats(n, 0, 5)
    const r = random.floats(n, 0.1, 0.5)
    const v = [
      ...random.floats(n/3, 7, 13),
      ...random.floats(n/3, 70, 130),
      ...random.floats(n/3, 700, 1300),
    ]

    const p = fig([500, 200], {border_fill_color: "lightgray"})
    p.circle({x, y, radius: r, fill_color: {field: "values", transform: color_mapper}, source: {values: v}})
    p.add_layout(color_bar, "below")

    await display(p)
  })

  it("should support EqHistColorMapper", async () => {
    const random = new Random(1)

    const color_mapper = EqHistColorMapper.create({palette: Spectral11})
    const color_bar = ColorBar.create({color_mapper, title: "Unspecified title", border_line_color: "black"})

    const n = 30
    const x = random.floats(n, 0, 10)
    const y = random.floats(n, 0, 5)
    const r = random.floats(n, 0.1, 0.5)
    const v = [
      ...random.floats(n/3, 7, 13),
      ...random.floats(n/3, 70, 130),
      ...random.floats(n/3, 700, 1300),
    ]

    const p = fig([500, 200], {border_fill_color: "lightgray"})
    p.circle({x, y, radius: r, fill_color: {field: "values", transform: color_mapper}, source: {values: v}})
    p.add_layout(color_bar, "below")

    await display(p)
  })

  it("should support CategoricalColorMapper", async () => {
    const random = new Random(1)

    const factors = ["foo", "bar", "baz", "qux", "quux", "corge", "grault", "garply", "waldo", "fred", "plugh"]
    const color_mapper = CategoricalColorMapper.create({palette: Spectral11, factors})
    const color_bar = ColorBar.create({color_mapper, title: "Unspecified title", border_line_color: "black"})

    const n = 30
    const x = random.floats(n, 0, 10)
    const y = random.floats(n, 0, 5)
    const r = random.floats(n, 0.1, 0.5)
    const v = random.choices(n, factors)

    const p = fig([500, 200], {border_fill_color: "lightgray"})
    p.circle({x, y, radius: r, fill_color: {field: "values", transform: color_mapper}, source: {values: v}})
    p.add_layout(color_bar, "below")

    await display(p)
  })

  describe("should support display cutoffs", () => {
    function make_plot(color_mapper: ColorMapper, title: string, display_low: number | null, display_high: number | null): Plot {
      const color_bar = ColorBar.create({color_mapper, display_low, display_high, title, bar_line_color: "black"})
      const x = np.arange(11)
      const values = np.linspace(10, 100, 11)

      const p = fig([300, 150])
      p.scatter({x, y: 0, size: 15, fill_color: {field: "values", transform: color_mapper}, source: {values}})
      p.add_layout(color_bar, "below")

      return p
    }

    function make_cutoff_plots(display_low: number | null, display_high: number | null): Column {
      const palette = Spectral11
      const p0 = make_plot(LinearColorMapper.create({palette}), "linear", display_low, display_high)
      const p1 = make_plot(LogColorMapper.create({palette}), "log", display_low, display_high)
      const p2 = make_plot(EqHistColorMapper.create({palette, rescale_discrete_levels: false}), "eq hist", display_low, display_high)
      const p3 = make_plot(EqHistColorMapper.create({palette, rescale_discrete_levels: true}), "eq hist rescaled", display_low, display_high)
      return column([p0, p1, p2, p3])
    }

    it("low only", async () => {
      await display(make_cutoff_plots(42, null))
    })

    it("high only", async () => {
      await display(make_cutoff_plots(null, 80))
    })

    it("low and high", async () => {
      await display(make_cutoff_plots(42, 80))
    })

    it("neither", async () => {
      await display(make_cutoff_plots(null, null))
    })

    it("out of bounds", async () => {
      await display(make_cutoff_plots(200, null))
    })

    it("wrong way round", async () => {
      await display(make_cutoff_plots(80, 42))
    })

    function make_multi_cbar_plot(color_mapper: ColorMapper, vertical: boolean): {plot: Plot, cbars: ColorBar[]} {
      const p = fig([400, 400])
      const x = vertical ? 0 : np.arange(11)
      const y = vertical ? np.arange(11) : 0
      const values = np.linspace(0, 10, 11)
      p.scatter({x, y, size: 15, fill_color: {field: "values", transform: color_mapper}, source: {values}})
      const cbars = [
        ColorBar.create({color_mapper, title: "Update low"}),
        ColorBar.create({color_mapper, title: "Update high"}),
        ColorBar.create({color_mapper, title: "Update both"}),
        ColorBar.create({color_mapper, title: "Reset", display_low: 3, display_high: 7}),
      ]
      const side = vertical ? "right" : "below"
      for (const cbar of cbars) {
        p.add_layout(cbar, side)
      }
      return {plot: p, cbars}
    }

    function update_cbars(cbars: ColorBar[]): void {
      cbars[0].display_low = 3
      cbars[1].display_high = 7
      cbars[2].display_low = 3
      cbars[2].display_high = 7
      cbars[3].display_low = null
      cbars[3].display_high = null
    }

    it("update EqHist", async () => {
      const {plot, cbars} = make_multi_cbar_plot(EqHistColorMapper.create({palette: Spectral11}), false)
      const {view} = await display(plot)
      update_cbars(cbars)
      await view.ready
    })

    it("update Linear", async () => {
      const {plot, cbars} = make_multi_cbar_plot(LinearColorMapper.create({palette: Spectral11}), true)
      const {view} = await display(plot)
      update_cbars(cbars)
      await view.ready
    })
  })
})
