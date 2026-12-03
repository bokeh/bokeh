import {display, fig, row} from "#framework/layouts"
import {with_internal} from "#framework/util"

import type {Axis} from "@bokehjs/models"
import {
  AllLabels,
  CategoricalAxis,
  CategoricalScale,
  FactorRange,
  LinearAxis,
  LinearScale,
  LogAxis,
  LogScale,
  NoOverlap,
  PanTool,
  Range1d,
  TeX,
  Toolbar,
  ToolbarPanel,
  WheelZoomTool,
  XYPlot,
} from "@bokehjs/models"

import type {Factor} from "@bokehjs/models/ranges/factor_range"
import type {OutputBackend, Side} from "@bokehjs/core/enums"
import {radians} from "@bokehjs/core/util/math"

(() => {
  type PlotFn = (attrs: Partial<Axis.Attrs>, options?: {minor_size?: number, num_ticks?: number}) => Promise<void>

  function hplot(side: Side, axis_type: "linear" | "log"): PlotFn {
    return async (attrs, options) => {
      const p = XYPlot.create({
        width: 300,
        height: options?.minor_size ?? 50,
        x_scale: axis_type == "linear" ? LinearScale.create() : LogScale.create(),
        y_scale: LinearScale.create(),
        x_range: axis_type == "linear" ? Range1d.create({start: 100, end: 200}) : Range1d.create({start: 10**-2, end: 10**11}),
        y_range: Range1d.create({start: 0, end: 1}),
        min_border_top: 0,
        min_border_bottom: 0,
        min_border_left: 20,
        min_border_right: 20,
        title: null,
        toolbar_location: null,
      })

      const axis = axis_type == "linear" ? LinearAxis.create(attrs) : LogAxis.create(attrs)
      if (options?.num_ticks != null) {
        axis.ticker.desired_num_ticks = options.num_ticks
      }
      p.add_layout(axis, side)

      await display(p)
    }
  }

  function vplot(side: Side, axis_type: "linear" | "log"): PlotFn {
    return async (attrs, options) => {
      const p = XYPlot.create({
        width: options?.minor_size ?? 50,
        height: 300,
        x_scale: LinearScale.create(),
        y_scale: axis_type == "linear" ? LinearScale.create() : LogScale.create(),
        x_range: Range1d.create({start: 0, end: 1}),
        y_range: axis_type == "linear" ? Range1d.create({start: 100, end: 200}) : Range1d.create({start: 10**-2, end: 10**11}),
        min_border_top: 20,
        min_border_bottom: 20,
        min_border_left: 0,
        min_border_right: 0,
        title: null,
        toolbar_location: null,
      })

      const axis = axis_type == "linear" ? LinearAxis.create(attrs) : LogAxis.create(attrs)
      if (options?.num_ticks != null) {
        axis.ticker.desired_num_ticks = options.num_ticks
      }
      p.add_layout(axis, side)

      await display(p)
    }
  }

  function test(plot: PlotFn) {
    it("should support major_label_orientation=horizontal", async () => {
      await plot({major_label_orientation: "horizontal"})
    })

    it("should support major_label_orientation=vertical", async () => {
      await plot({major_label_orientation: "vertical"})
    })

    it("should support major_label_orientation=parallel", async () => {
      await plot({major_label_orientation: "parallel"})
    })

    it("should support major_label_orientation=normal", async () => {
      await plot({major_label_orientation: "normal"})
    })

    it("should support major_label_orientation=0deg", async () => {
      await plot({major_label_orientation: radians(0)})
    })

    it("should support major_label_orientation=30deg", async () => {
      await plot({major_label_orientation: radians(30)})
    })

    it("should support major_label_orientation=45deg", async () => {
      await plot({major_label_orientation: radians(45)})
    })

    it("should support major_label_orientation=60deg", async () => {
      await plot({major_label_orientation: radians(60)})
    })

    it("should support major_label_orientation=90deg", async () => {
      await plot({major_label_orientation: radians(90)})
    })

    it("should support major_label_orientation=135deg", async () => {
      await plot({major_label_orientation: radians(135)})
    })

    it("should support major_label_orientation=180deg", async () => {
      await plot({major_label_orientation: radians(180)})
    })

    it("should support major_label_standoff=20", async () => {
      await plot({major_label_standoff: 20})
    })

    it("should support major_tick_in=10", async () => {
      await plot({major_tick_in: 10})
    })

    it("should support major_tick_out=10", async () => {
      await plot({major_tick_out: 10})
    })

    it("should support minor_tick_in=10", async () => {
      await plot({minor_tick_in: 10})
    })

    it("should support minor_tick_out=10", async () => {
      await plot({minor_tick_out: 10})
    })

    it("should support single line axis_label", async () => {
      await plot({axis_label: "This is an axis label"}, {minor_size: 100})
    })

    it("should support single line axis_label and axis_label_standoff=20", async () => {
      await plot({axis_label: "This is an axis label", axis_label_standoff: 20}, {minor_size: 100})
    })

    it("should support axis_label_correction_policy='auto'", async () => {
      await plot({axis_label_correction_policy: "auto"})
    })

    it("should support axis_label_correction_policy='always'", async () => {
      await plot({axis_label_correction_policy: "always"})
    })

    it("should support axis_label_correction_policy='never'", async () => {
      await plot({axis_label_correction_policy: "never"})
    })

    const multiline_axis_label = "This is an axis label\nthat spans\nexactly three lines"

    it("should support multiple line axis_label with axis_label_text_align=left", async () => {
      await plot({axis_label: multiline_axis_label, axis_label_text_align: "left"}, {minor_size: 100})
    })

    it("should support multiple line axis_label with axis_label_text_align=center", async () => {
      await plot({axis_label: multiline_axis_label, axis_label_text_align: "center"}, {minor_size: 100})
    })

    it("should support multiple line axis_label with axis_label_text_align=right", async () => {
      await plot({axis_label: multiline_axis_label, axis_label_text_align: "right"}, {minor_size: 100})
    })

    it("should support single line axis_label and axis_label_orientation=normal", async () => {
      await plot({axis_label: multiline_axis_label, axis_label_orientation: "normal"}, {minor_size: 200})
    })

    it("should support major_label_policy=AllLables with major_label_orientation=parallel", async () => {
      await plot({major_label_policy: AllLabels.create(), major_label_orientation: "parallel"}, {num_ticks: 20})
    })

    it("should support major_label_policy=NoOverlap(min_distance=10) with major_label_orientation=parallel", async () => {
      await plot({major_label_policy: NoOverlap.create({min_distance: 10}), major_label_orientation: "parallel"}, {num_ticks: 20})
    })

    it("should support major_label_policy=NoOverlap(min_distance=50) with major_label_orientation=parallel", async () => {
      await plot({major_label_policy: NoOverlap.create({min_distance: 50}), major_label_orientation: "parallel"}, {num_ticks: 20})
    })

    it("should support major_label_policy=AllLables with major_label_orientation=normal", async () => {
      await plot({major_label_policy: AllLabels.create(), major_label_orientation: "normal"}, {num_ticks: 20})
    })

    it("should support major_label_policy=NoOverlap(min_distance=10) with major_label_orientation=normal", async () => {
      await plot({major_label_policy: NoOverlap.create({min_distance: 10}), major_label_orientation: "normal"}, {num_ticks: 20})
    })

    it("should support major_label_policy=NoOverlap(min_distance=50) with major_label_orientation=normal", async () => {
      await plot({major_label_policy: NoOverlap.create({min_distance: 50}), major_label_orientation: "normal"}, {num_ticks: 20})
    })

    it("should support single line axis_label and axis_label_standoff=70 and axis_label_standoff_mode=axis", async () => {
      await plot({axis_label: "This is an axis label", axis_label_standoff: 70, axis_label_standoff_mode: "axis"}, {minor_size: 100})
    })

    it("should support single line axis_label and axis_label_standoff=20 and axis_label_standoff_mode=tick_labels", async () => {
      await plot({axis_label: "This is an axis label", axis_label_standoff: 20, axis_label_standoff_mode: "tick_labels"}, {minor_size: 100})
    })

    const label_boxes: Partial<Axis.Attrs> = {
      major_label_background_fill_color: "lightyellow",
      major_label_border_line_color: "orange",
      major_label_padding: [2, 4],
      major_label_border_radius: 3,
      axis_label: "This is an axis label",
      axis_label_background_fill_color: "lightblue",
      axis_label_background_hatch_pattern: "/",
      axis_label_background_hatch_alpha: 0.3,
      axis_label_border_line_color: "blue",
      axis_label_padding: 4,
      axis_label_border_radius: 6,
    }

    it("should support label boxes", async () => {
      await plot(label_boxes, {minor_size: 120})
    })

    it("should support label boxes with major_label_orientation=45deg", async () => {
      await plot({...label_boxes, major_label_orientation: radians(45)}, {minor_size: 140})
    })
  }

  describe("LinearAxis", () => {
    describe("in horizontal orientation", () => {
      describe("above a plot", () => test(hplot("above", "linear")))
      describe("below a plot", () => test(hplot("below", "linear")))
    })

    describe("in vertical orientation", () => {
      describe("left of a plot", () => test(vplot("left", "linear")))
      describe("right of a plot", () => test(vplot("right", "linear")))
    })

    describe("in both orientations", () => {
      async function hvplot(attrs: Partial<LogAxis.Attrs>): Promise<void> {
        function make_plot(output_backend: OutputBackend) {
          const p = XYPlot.create({
            output_backend,
            title: output_backend,
            width: 600,
            height: 400,
            x_scale: LogScale.create(),
            y_scale: LogScale.create(),
            x_range: Range1d.create({start: 10**-2, end: 10**11}),
            y_range: Range1d.create({start: 10**-2, end: 10**11}),
            min_border_top: 20,
            min_border_bottom: 20,
            min_border_left: 0,
            min_border_right: 0,
            toolbar_location: null,
          })

          p.add_layout(LogAxis.create(attrs), "left")
          p.add_layout(LogAxis.create(attrs), "right")
          p.add_layout(LogAxis.create(attrs), "above")
          p.add_layout(LogAxis.create(attrs), "below")

          return p
        }

        const p0 = make_plot("canvas")
        const p1 = make_plot("svg")

        await display(row([p0, p1]))
      }

      it("should support LaTeX notation on axis labels", async () => {
        await with_internal(async () => {
          const text = "x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}"
          await hvplot({axis_label: TeX.create({text})})
        })
      })

      it("should support LaTeX notation on tick labels when using overrides", async () => {
        await with_internal(async () => {
          await hvplot({
            major_label_overrides: new Map<number, string | TeX>([
              [1, "one"],
              [0.01, TeX.create({text: "\\frac{0.133}{\\mu+2\\sigma^2}"})],
              [10000, TeX.create({text: "10 \\ast 1000"})],
              [1000000, TeX.create({text: "\\sigma^2"})],
            ]),
          })
        })
      })
    })

    describe("with fixed location", () => {
      it("should be added without effecting the position of the toolbar", async () => {
        const tools = [PanTool.create(), WheelZoomTool.create()]
        const p = fig([300, 300], {toolbar_location: "right"})
        p.scatter([1, 2, 3], [1, 2, 3])
        p.extra_x_ranges = {["x"]: Range1d.create({start: 0.9, end: 3.1})}
        p.extra_y_ranges = {["y"]: Range1d.create({start: 0.9, end: 3.1})}
        p.add_layout(LinearAxis.create({x_range_name: "x", fixed_location: 1.5}), "below")
        p.add_layout(LinearAxis.create({y_range_name: "y", fixed_location: 2.5}), "right")
        p.add_layout(ToolbarPanel.create({toolbar: Toolbar.create({tools, location: "above"})}), "above")
        p.add_layout(ToolbarPanel.create({toolbar: Toolbar.create({tools, location: "left"})}), "left")
        p.add_layout(ToolbarPanel.create({toolbar: Toolbar.create({tools, location: "below"})}), "below")
        await display(p)
      })
    })
  })

  describe("LogAxis", () => {
    describe("in horizontal orientation", () => {
      describe("above a plot", () => test(hplot("above", "log")))
      describe("below a plot", () => test(hplot("below", "log")))
    })

    describe("in vertical orientation", () => {
      describe("left of a plot", () => test(vplot("left", "log")))
      describe("right of a plot", () => test(vplot("right", "log")))
    })
  })
})()

describe("CategoricalAxis", () => {
  type PlotFn = (factors: Factor[], attrs: Partial<CategoricalAxis.Attrs>, options?: {minor_size?: number}) => Promise<void>

  function hplot(side: Side): PlotFn {
    return async (factors, attrs, options) => {
      const p = XYPlot.create({
        width: 300,
        height: options?.minor_size ?? 50,
        x_scale: CategoricalScale.create(),
        y_scale: LinearScale.create(),
        x_range: FactorRange.create({factors}),
        y_range: Range1d.create({start: 0, end: 1}),
        min_border_top: 0,
        min_border_bottom: 0,
        min_border_left: 20,
        min_border_right: 20,
        title: null,
        toolbar_location: null,
      })
      const axis = CategoricalAxis.create(attrs)
      p.add_layout(axis, side)
      await display(p)
    }
  }

  function vplot(side: Side): PlotFn {
    return async (factors, attrs, options) => {
      const p = XYPlot.create({
        width: options?.minor_size ?? 50,
        height: 300,
        x_scale: LinearScale.create(),
        y_scale: CategoricalScale.create(),
        x_range: Range1d.create({start: 0, end: 1}),
        y_range: FactorRange.create({factors}),
        min_border_top: 20,
        min_border_bottom: 20,
        min_border_left: 0,
        min_border_right: 0,
        title: null,
        toolbar_location: null,
      })
      const axis = CategoricalAxis.create(attrs)
      p.add_layout(axis, side)
      await display(p)
    }
  }

  function inner_test(factors: Factor[], plot: PlotFn, minor_size: number) {
    it("with major_label_orientation=horizontal", async () => {
      await plot(factors, {major_label_orientation: "horizontal"}, {minor_size})
    })

    it("with major_label_orientation=vertical", async () => {
      await plot(factors, {major_label_orientation: "vertical"}, {minor_size})
    })

    it("with major_label_orientation=parallel", async () => {
      await plot(factors, {major_label_orientation: "parallel"}, {minor_size})
    })

    it("with major_label_orientation=normal", async () => {
      await plot(factors, {major_label_orientation: "normal"}, {minor_size})
    })

    it("with major_label_orientation=0deg", async () => {
      await plot(factors, {major_label_orientation: radians(0)}, {minor_size})
    })

    it("with major_label_orientation=30deg", async () => {
      await plot(factors, {major_label_orientation: radians(30)}, {minor_size})
    })

    it("with major_label_orientation=45deg", async () => {
      await plot(factors, {major_label_orientation: radians(45)}, {minor_size})
    })

    it("with major_label_orientation=60deg", async () => {
      await plot(factors, {major_label_orientation: radians(60)}, {minor_size})
    })

    it("with major_label_orientation=90deg", async () => {
      await plot(factors, {major_label_orientation: radians(90)}, {minor_size})
    })
  }

  function test(plot: PlotFn) {
    describe("should support single line factors", () => {
      const factors = ["foo", "bar", "baz", "qux", "quux", "corge"]
      inner_test(factors, plot, 50)
    })

    describe("should support multiple line factors", () => {
      const factors = ["foo bar\nbaz qux", "foo", "foo\nbar\nbaz\nqux", "foo bar baz\nqux", "quux", "foo bar\nbaz\nqux\nquux corge"]
      inner_test(factors, plot, 100)
    })
  }

  describe("in horizontal orientation", () => {
    describe("above a plot", () => test(hplot("above")))
    describe("below a plot", () => test(hplot("below")))
  })

  describe("in vertical orientation", () => {
    describe("left of a plot", () => test(vplot("left")))
    describe("right of a plot", () => test(vplot("right")))
  })

  it("should support label boxes with nested factors", async () => {
    const factors: Factor[] = [
      ["A", "x", "1"], ["A", "x", "2"], ["A", "y", "1"],
      ["B", "x", "1"], ["B", "y", "1"], ["B", "y", "2"],
    ]
    const attrs: Partial<CategoricalAxis.Attrs> = {
      major_label_background_fill_color: "lightyellow",
      major_label_border_line_color: "orange",
      major_label_padding: [2, 4],
      major_label_border_radius: 3,
      group_text_font_style: "bold",
    }
    await hplot("below")(factors, attrs, {minor_size: 100})
  })
})
