import {expect, expect_not_null} from "#framework/assertions"
import {display, fig} from "#framework/layouts"
import {with_internal, with_none} from "#framework/util"

import type {Side} from "@bokehjs/core/enums"
import {bounding_box} from "@bokehjs/core/dom"
import {BBox} from "@bokehjs/core/util/bbox"
import {ColorBar, LinearColorMapper, Title} from "@bokehjs/models"
import type {TitleView} from "@bokehjs/models/annotations/title"
import type {PlotView} from "@bokehjs/models/plots/plot_canvas"

const {abs, max, min} = Math

const sides: Side[] = ["above", "below", "left", "right"]

describe("Title", () => {
  async function display_title(side: Side, attrs: Partial<Title.Attrs>) {
    const title = Title.create(attrs)
    const p = fig([300, 300], {x_axis_type: null, y_axis_type: null})
    p.add_layout(title, side)
    const {view} = await display(p)
    return {view, title, title_view: view.owner.get_one(title)}
  }

  function text_el(view: TitleView): HTMLElement {
    const el = view.shadow_el.querySelector<HTMLElement>(".bk-text")
    expect_not_null(el)
    return el
  }

  function text_bbox(view: TitleView): BBox {
    return bounding_box(text_el(view)).relative_to(bounding_box(view.canvas.el))
  }

  function layout_bbox(view: TitleView): BBox {
    const {bbox} = view
    expect_not_null(bbox)
    return bbox
  }

  function exported_image(view: PlotView): ImageData {
    const {canvas} = view.export()
    if (!(canvas instanceof HTMLCanvasElement)) {
      throw new Error("expected a canvas")
    }
    const ctx = canvas.getContext("2d")
    expect_not_null(ctx)
    return ctx.getImageData(0, 0, canvas.width, canvas.height)
  }

  /** The number and the extent of exported pixels with red dominating the other channels. */
  function exported_red_pixels(view: PlotView): {count: number, bbox: BBox} {
    const {width, height, data} = exported_image(view)
    let count = 0
    let [left, right, top, bottom] = [Infinity, -Infinity, Infinity, -Infinity]
    for (let y = 0; y < height; y++) {
      for (let x = 0; x < width; x++) {
        const i = 4*(y*width + x)
        if (data[i] > 200 && data[i + 1] < 100 && data[i + 2] < 100) {
          count += 1
          left = min(left, x)
          right = max(right, x + 1)
          top = min(top, y)
          bottom = max(bottom, y + 1)
        }
      }
    }
    return {count, bbox: BBox.from_lrtb({left, right, top, bottom})}
  }

  function exported_red(view: PlotView): BBox {
    return exported_red_pixels(view).bbox
  }

  function expect_similar(actual: BBox, expected: BBox): void {
    for (const edge of ["left", "right", "top", "bottom"] as const) {
      expect(abs(actual[edge] - expected[edge]) <= 1).to.be.true
    }
  }

  it("should swap dimensions of vertical titles", async () => {
    const text = "Some title\nwith two lines"
    const {title_view: above} = await display_title("above", {text})
    const {width, height} = text_bbox(above)
    expect(width > height).to.be.true

    for (const side of ["left", "right"] as const) {
      const {title_view} = await display_title(side, {text})
      const bbox = text_bbox(title_view)
      expect(abs(bbox.width - height) <= 1).to.be.true
      expect(abs(bbox.height - width) <= 1).to.be.true
    }
  })

  it("should swap dimensions of vertical titles with math text", async () => {
    await with_internal(async () => {
      const text = "$$\\frac{x^2}{y} + z$$"
      const {title_view: above} = await display_title("above", {text})
      const {width, height} = text_bbox(above)
      expect(width > height).to.be.true

      for (const side of ["left", "right"] as const) {
        const {title_view} = await display_title(side, {text})
        const bbox = text_bbox(title_view)
        expect(abs(bbox.width - height) <= 1).to.be.true
        expect(abs(bbox.height - width) <= 1).to.be.true
      }
    })
  })

  it("should export math text within its box", async () => {
    await with_internal(async () => {
      for (const side of ["above", "right"] as const) {
        const {view, title_view} = await display_title(side, {
          text: "Select $$x^2$$ or save me",
          text_color: "red",
          text_font_size: "20px",
        })
        const text = text_bbox(title_view)
        const red = exported_red(view)
        const [end, red_end] = side == "above" ? [text.right, red.right] : [text.bottom, red.bottom]
        expect(abs(end - red_end) <= 3).to.be.true
      }
    })
  })

  it("should not export text's outline with border's dash", async () => {
    const counts = []
    for (const border_line_dash of ["solid", "dashed"] as const) {
      const {view} = await display_title("above", {
        text: "Some title",
        text_font_size: "30px",
        text_color: "white",
        text_outline_color: "red",
        text_outline_width: 2,
        border_line_color: "blue",
        border_line_dash,
        padding: 5,
      })
      counts.push(exported_red_pixels(view).count)
    }
    const [solid, dashed] = counts
    expect(solid > 0).to.be.true
    expect(dashed).to.be.equal(solid)
  })

  it("should update background hatch when its properties change", async () => {
    const {view, title, title_view} = await display_title("above", {text: "Some title", background_hatch_pattern: "/"})
    const background = () => getComputedStyle(text_el(title_view)).backgroundImage

    const changes = [
      () => title.background_hatch_pattern = "x",
      () => title.background_hatch_color = "red",
      () => title.background_hatch_alpha = 0.5,
      () => title.background_hatch_weight = 3,
    ]
    let previous = background()
    expect(previous).to.not.be.equal("none")
    for (const change of changes) {
      change()
      await view.ready
      const current = background()
      expect(current).to.not.be.equal("none")
      expect(current).to.not.be.equal(previous)
      previous = current
    }

    title.background_hatch_pattern = null
    await view.ready
    expect(background()).to.be.equal("none")
  })

  it("should apply line height only between lines", async () => {
    const heights = []
    for (const text of ["One line", "Two\nlines"]) {
      for (const text_line_height of [1, 2]) {
        const {title_view} = await display_title("above", {text, text_line_height})
        heights.push(text_bbox(title_view).height)
      }
    }
    const [one, one_spaced, two, two_spaced] = heights
    expect(abs(one_spaced - one) <= 1).to.be.true
    expect(abs(two_spaced - two - one) <= 1).to.be.true
  })

  it("should display raw math text if MathJax isn't available", async () => {
    await with_none(async () => {
      const {title_view} = await display_title("above", {text: "$$x^2$$"})
      expect(text_el(title_view).textContent).to.be.equal("x^2")
    })
  })

  it("should put standoff between the title and the plot", async () => {
    for (const side of sides) {
      const {view, title_view} = await display_title(side, {text: "Title", standoff: 20})
      const text = text_bbox(title_view)
      const {bbox: frame} = view.frame
      const distance = (() => {
        switch (side) {
          case "above": return frame.top - text.bottom
          case "below": return text.top - frame.bottom
          case "left":  return frame.left - text.right
          case "right": return text.left - frame.right
        }
      })()
      expect(abs(distance - 20) <= 1).to.be.true
    }
  })

  it("should support offset, including negative, without affecting the size", async () => {
    // direction of the start of text to its end, in canvas coordinates
    const dims = {above: ["x", 1], below: ["x", 1], left: ["y", -1], right: ["y", 1]} as const
    for (const side of sides) {
      for (const [align, sign] of [["left", 1], ["center", 1], ["right", -1]] as const) {
        const {view, title, title_view} = await display_title(side, {text: "Title", align})
        const initial = text_bbox(title_view)
        const {width, height} = layout_bbox(title_view)
        for (const offset of [15, -15]) {
          title.offset = offset
          await view.ready
          const [dim, direction] = dims[side]
          const bbox = text_bbox(title_view)
          expect(abs(bbox[dim] - initial[dim] - direction*sign*offset) <= 1).to.be.true
          expect(layout_bbox(title_view).width).to.be.equal(width)
          expect(layout_bbox(title_view).height).to.be.equal(height)
        }
      }
    }
  })

  it("should update layout when its properties change", async () => {
    const {view, title, title_view} = await display_title("left", {text: "Title"})
    const {width} = layout_bbox(title_view)
    const {left} = view.frame.bbox

    title.text = "Title\nwith two lines"
    await view.ready
    expect(text_el(title_view).textContent).to.be.equal("Title\nwith two lines")
    expect(layout_bbox(title_view).width > width).to.be.true
    expect(view.frame.bbox.left > left).to.be.true

    title.visible = false
    await view.ready
    expect(layout_bbox(title_view).width).to.be.equal(0)
    expect(view.frame.bbox.left < left).to.be.true

    title.visible = true
    title.text = "Title"
    await view.ready
    expect(layout_bbox(title_view).width).to.be.equal(width)
    expect(view.frame.bbox.left).to.be.equal(left)
  })

  it("should update layout of plot's main title when its properties change", async () => {
    const title = Title.create({text: "Title"})
    const p = fig([300, 300], {title, x_axis_type: null, y_axis_type: null})
    const {view} = await display(p)
    const title_view = view.owner.get_one(title)

    const changes = [
      () => title.text = "Title\nwith two lines",
      () => title.text_font_size = "30px",
      () => title.text_line_height = 2,
      () => title.padding = 10,
      () => title.standoff = 40,
    ]
    let {top} = view.frame.bbox
    for (const change of changes) {
      change()
      await view.ready
      expect(view.frame.bbox.top > top).to.be.true
      expect(abs(view.frame.bbox.top - text_bbox(title_view).bottom - title.standoff) <= 1).to.be.true
      expect(text_bbox(title_view).top >= -1).to.be.true
      top = view.frame.bbox.top
    }

    title.visible = false
    await view.ready
    expect(view.frame.bbox.top < top).to.be.true
  })

  it("should support changing location of plot's main title", async () => {
    const title = Title.create({text: "Some title"})
    const p = fig([300, 300], {title, x_axis_type: null, y_axis_type: null})
    const {view} = await display(p)

    for (const side of ["below", "left", "right", "above"] as const) {
      p.title_location = side
      await view.ready

      const text = text_bbox(view.owner.get_one(title))
      const frame = view.frame.bbox
      expect(text.width > text.height).to.be.equal(side == "above" || side == "below")

      const gap = (() => {
        switch (side) {
          case "above": return frame.top - text.bottom
          case "below": return text.top - frame.bottom
          case "left":  return frame.left - text.right
          case "right": return text.left - frame.right
        }
      })()
      expect(abs(gap - title.standoff) <= 1).to.be.true
    }

    const {top} = view.frame.bbox
    p.title_location = null
    await view.ready
    expect(view.owner.find_one(title)).to.be.null
    expect(view.frame.bbox.top < top).to.be.true

    p.title_location = "above"
    await view.ready
    expect(view.owner.find_one(title)).to.not.be.null
    expect(abs(view.frame.bbox.top - top) <= 1).to.be.true
  })

  it("should export the same box as displayed", async () => {
    for (const side of sides) {
      const {view, title_view} = await display_title(side, {
        text: "Title", align: "center", offset: 5, text_color: "red",
        background_fill_color: "red", border_line_color: "red", padding: {left: 10, right: 2, top: 4, bottom: 0},
      })
      expect_similar(exported_red(view), text_bbox(title_view))
    }
  })

  it("should export text within the displayed box", async () => {
    for (const side of sides) {
      for (const text of ["2024", "Two\nlines"]) {
        const {view, title_view} = await display_title(side, {text, text_color: "red", text_font_size: "30px", text_line_height: 1.5})
        const ink = exported_red(view)
        const bbox = text_bbox(title_view)
        expect(ink.is_valid).to.be.true
        expect(ink.left >= bbox.left - 1 && ink.right <= bbox.right + 1).to.be.true
        expect(ink.top >= bbox.top - 1 && ink.bottom <= bbox.bottom + 1).to.be.true
      }
    }
  })

  it("should be displayed and exported in color bars", async () => {
    for (const title_location of sides) {
      const color_bar = ColorBar.create({
        color_mapper: LinearColorMapper.create({palette: ["blue", "green"], low: 0, high: 1}),
        title: "Title", title_location, title_text_color: "red", title_text_font_size: "30px", title_standoff: 10,
      })
      const p = fig([300, 300], {x_axis_type: null, y_axis_type: null})
      p.add_layout(color_bar, "right")
      const {view} = await display(p)
      const [title_view] = view.owner.get_one(color_bar).children_views().filter((view) => view.model instanceof Title)
      const bbox = text_bbox(title_view as TitleView)
      expect(bbox.width > 0 && bbox.height > 0).to.be.true
      const ink = exported_red(view)
      expect(ink.left >= bbox.left - 1 && ink.right <= bbox.right + 1).to.be.true
      expect(ink.top >= bbox.top - 1 && ink.bottom <= bbox.bottom + 1).to.be.true
    }
  })
})
