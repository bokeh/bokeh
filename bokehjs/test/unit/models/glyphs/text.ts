import {expect} from "#framework/assertions"
import {display, fig} from "#framework/layouts"

import * as sinon from "sinon"
import {TextView} from "@bokehjs/models/glyphs/text"
import {LabelSet} from "@bokehjs/models/annotations/label_set"
import {Title} from "@bokehjs/models/annotations/title"
import type {Context2d} from "@bokehjs/core/util/canvas"
import type {GlyphRenderer} from "@bokehjs/models/renderers/glyph_renderer"
import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import type {Text} from "@bokehjs/models/glyphs/text"
import type {GlyphRendererView} from "@bokehjs/models/renderers/glyph_renderer"
import type {XYPlotView} from "@bokehjs/models/plots/xy_plot_canvas"
import {Selection} from "@bokehjs/models/selections/selection"
import {bounding_box} from "@bokehjs/core/dom"
import {BBox} from "@bokehjs/core/util/bbox"
import {PI} from "@bokehjs/core/util/math"

const {min, max} = Math

describe("Text glyph", () => {
  function text_view(renderer_view: GlyphRendererView): TextView {
    const {glyph} = renderer_view
    if (!(glyph instanceof TextView)) {
      throw new Error("expected TextView")
    }
    return glyph
  }

  describe("should mirror canvas labels with DOM text nodes", () => {
    async function setup(attrs: {angle?: number} = {}): Promise<{view: XYPlotView, renderer: GlyphRenderer<Text, Text, Text, Text, Text, ColumnDataSource>, renderer_view: GlyphRendererView}> {
      const p = fig([300, 300], {x_range: [0, 10], y_range: [0, 10]})
      const renderer = p.text({
        x: [1, 5, 9], y: [1, 5, 9], text: ["first", "second\nline", "third"],
        text_font_size: "20px", padding: 5, ...attrs,
      })
      const {view} = await display(p)
      const renderer_view = view.owner.get_one(renderer)
      return {view, renderer, renderer_view}
    }

    function label_els(renderer_view: GlyphRendererView): HTMLElement[] {
      const glyph_view = text_view(renderer_view)
      if (!glyph_view.el.isConnected) {
        return []
      }
      return [...glyph_view.shadow_el.children].filter((el) => el instanceof HTMLDivElement)
    }

    function texts(renderer_view: GlyphRendererView): string[] {
      return label_els(renderer_view).map((el) => el.textContent)
    }

    it("keeps DOM label pools independent between renderers", async () => {
      const p = fig([300, 300])
      const first = p.text([1], [1], ["first"])
      const second = p.text([2], [2], ["second"])
      const {view} = await display(p)
      expect(texts(view.owner.get_one(first))).to.be.equal(["first"])
      expect(texts(view.owner.get_one(second))).to.be.equal(["second"])
    })

    it("with one node per label, in index order", async () => {
      const {renderer_view} = await setup()
      expect(texts(renderer_view)).to.be.equal(["first", "second\nline", "third"])
    })

    it("with transparent and non-interactive text", async () => {
      const {renderer_view} = await setup()
      const [el] = label_els(renderer_view)
      const style = getComputedStyle(el)
      expect(style.color).to.be.equal("rgba(0, 0, 0, 0)")
      expect(style.pointerEvents).to.be.equal("none")
      expect(style.visibility).to.be.equal("visible")
    })

    for (const angle of [0, PI/6]) {
      it(`with nodes covering canvas label boxes when angle=${angle}`, async () => {
        const {view, renderer_view} = await setup({angle})
        const glyph_view = text_view(renderer_view)
        const canvas_bbox = bounding_box(view.canvas_view.el)

        for (const [el, i] of label_els(renderer_view).map((el, i) => [el, i] as const)) {
          const {p0, p1, p2, p3} = glyph_view.rect_i(i)
          const xs = [p0.x, p1.x, p2.x, p3.x]
          const ys = [p0.y, p1.y, p2.y, p3.y]
          const expected = BBox.from_lrtb({
            left: min(...xs), right: max(...xs),
            top: min(...ys), bottom: max(...ys),
          })
          const actual = bounding_box(el).relative_to(canvas_bbox)
          expect(actual.left).to.be.similar(expected.left, 0.5)
          expect(actual.top).to.be.similar(expected.top, 0.5)
          expect(actual.width).to.be.similar(expected.width, 0.5)
          expect(actual.height).to.be.similar(expected.height, 0.5)
        }
      })
    }

    function expect_close(actual: BBox, expected: BBox): void {
      expect(actual.left).to.be.similar(expected.left, 0.5)
      expect(actual.top).to.be.similar(expected.top, 0.5)
      expect(actual.width).to.be.similar(expected.width, 0.5)
      expect(actual.height).to.be.similar(expected.height, 0.5)
    }

    for (const angle of [0, PI/6]) {
      it(`with a bbox covering all label boxes when angle=${angle}`, async () => {
        const {renderer_view} = await setup({angle})
        const glyph_view = text_view(renderer_view)

        const xs: number[] = []
        const ys: number[] = []
        for (let i = 0; i < 3; i++) {
          const {p0, p1, p2, p3} = glyph_view.rect_i(i)
          xs.push(p0.x, p1.x, p2.x, p3.x)
          ys.push(p0.y, p1.y, p2.y, p3.y)
        }
        const expected = BBox.from_lrtb({left: min(...xs), right: max(...xs), top: min(...ys), bottom: max(...ys)})
        expect_close(renderer_view.bbox, expected)
      })
    }

    it("with a non-empty bbox when labels are in a single row", async () => {
      const p = fig([300, 300], {x_range: [0, 10], y_range: [0, 10]})
      const renderer = p.text({x: [1, 5, 9], y: 5, text: ["a", "b", "c"], text_font_size: "20px"})
      const {view} = await display(p)
      const renderer_view = view.owner.get_one(renderer)
      expect(renderer_view.bbox.height).to.be.above(0)
    })

    it("with renderer's and glyph's elements covering the bbox", async () => {
      const {view, renderer_view} = await setup()
      const canvas_bbox = bounding_box(view.canvas_view.el)
      const {bbox} = renderer_view
      expect_close(bounding_box(renderer_view.el).relative_to(canvas_bbox), bbox)
      expect_close(bounding_box(text_view(renderer_view).el).relative_to(canvas_bbox), bbox)
    })

    it("that follow panning", async () => {
      const {view, renderer_view} = await setup()
      view.model.x_range.setv({start: 1, end: 11})
      await view.ready
      const glyph_view = text_view(renderer_view)
      const canvas_bbox = bounding_box(view.canvas_view.el)
      const [el] = label_els(renderer_view)
      const {p0} = glyph_view.rect_i(0)
      const actual = bounding_box(el).relative_to(canvas_bbox)
      expect(actual.left).to.be.similar(p0.x, 0.5)
      expect(actual.top).to.be.similar(p0.y, 0.5)
    })

    it("without duplicating nodes when a selection is present", async () => {
      const {view, renderer, renderer_view} = await setup()
      renderer.data_source.selected = Selection.create({indices: [1]})
      await view.ready
      expect(texts(renderer_view)).to.be.equal(["first", "second\nline", "third"])
    })

    it("that follow data updates and skip null text", async () => {
      const {view, renderer, renderer_view} = await setup()
      renderer.data_source.data = {x: [2, 3], y: [2, 3], text: ["a", null]}
      await view.ready
      expect(texts(renderer_view)).to.be.equal(["a"])
    })

    it("that exclude labels outside the frame", async () => {
      const {view, renderer_view} = await setup()
      view.model.x_range.setv({start: 3, end: 7})
      view.model.y_range.setv({start: 3, end: 7})
      await view.ready
      expect(texts(renderer_view)).to.be.equal(["second\nline"])
    })

    it("that are removed when the renderer is hidden and restored when shown", async () => {
      const {view, renderer, renderer_view} = await setup()
      renderer.visible = false
      await view.ready
      expect(texts(renderer_view)).to.be.equal([])

      renderer.visible = true
      await view.ready
      expect(texts(renderer_view)).to.be.equal(["first", "second\nline", "third"])
    })

    it("in the glyph's element, attached to the renderer's element", async () => {
      const {renderer_view} = await setup()
      const glyph_view = text_view(renderer_view)
      expect(glyph_view.el.parentNode).to.be.equal(renderer_view.shadow_el)
      expect(glyph_view.el.classList.contains("bk-Text")).to.be.true
    })

    it("that are removed when the renderer is removed", async () => {
      const {view, renderer, renderer_view} = await setup()
      const glyph_view = text_view(renderer_view)
      view.model.renderers = view.model.renderers.filter((r) => r != renderer)
      await view.ready
      expect(glyph_view.el.isConnected).to.be.false
    })
  })

  describe("transparent text, outlines, and background visibility", () => {
    it("should paint background and outline for transparent text_color when text_outline_color is set", async () => {
      for (const text_color of [null, "#00000000", "rgba(0,0,0,0)"]) {
        const p = fig([200, 200], {x_range: [0, 4], y_range: [0, 4]})
        const renderer = p.text({
          x: [2],
          y: [2],
          text: ["outlined"],
          text_color,
          text_outline_color: "black",
          text_alpha: 0.5,
          background_fill_color: "#bbbbbb",
        })
        const {view} = await display(p)
        const glyph_view = text_view(view.owner.get_one(renderer))
        const ctx = document.createElement("canvas").getContext("2d")! as Context2d
        const paint_shape = sinon.spy(glyph_view as any, "_paint_shape")
        const label = glyph_view.labels[0]!
        const paint_label = sinon.spy(label, "paint")
        const stroke_text = sinon.spy(ctx, "strokeText")
        try {
          glyph_view.paint(ctx, new Int32Array([0]))
          expect(paint_shape.calledOnce).to.be.true
          expect(paint_label.calledOnce).to.be.true
          expect(stroke_text.calledOnce).to.be.true
        } finally {
          stroke_text.restore()
          paint_shape.restore()
          paint_label.restore()
        }
      }
    })

    it("should paint background independently of text visibility in Text glyph", async () => {
      const cases = [
        {text: ["hidden"], text_color: null, text_outline_color: null, expect_stroke: false},
        {text: ["hidden"], text_color: "#00000000", text_outline_color: null, expect_stroke: false},
        {text: ["hidden"], text_color: "#ff000000", text_outline_color: null, expect_stroke: true},
        {text: ["hidden"], text_color: "white", text_outline_color: "black", text_alpha: 0, expect_stroke: false},
      ]
      for (const {expect_stroke, ...attrs} of cases) {
        const p = fig([200, 200], {x_range: [0, 4], y_range: [0, 4]})
        const renderer = p.text({
          x: [2],
          y: [2],
          background_fill_color: "#bbbbbb",
          ...attrs,
        })
        const {view} = await display(p)
        const glyph_view = text_view(view.owner.get_one(renderer))
        const ctx = document.createElement("canvas").getContext("2d")! as Context2d
        const paint_shape = sinon.spy(glyph_view as any, "_paint_shape")
        const stroke_text = sinon.spy(ctx, "strokeText")
        try {
          glyph_view.paint(ctx, new Int32Array([0]))
          expect(paint_shape.calledOnce).to.be.true
          expect(stroke_text.called).to.be.equal(expect_stroke)
        } finally {
          stroke_text.restore()
          paint_shape.restore()
        }
      }
    })

    it("should paint LabelSet backgrounds independently and render transparent outlined text", async () => {
      for (const [text_color, expect_paint] of [["#00000000", false], ["#ff000000", true]] as const) {
        const source = ColumnDataSource.create({data: {x: [2], y: [2], text: ["a"]}})
        const labels = LabelSet.create({
          x: {field: "x"},
          y: {field: "y"},
          text: {field: "text"},
          source,
          text_color,
          text_outline_color: null,
          background_fill_color: "#bbbbbb",
        })
        const p = fig([200, 200], {x_range: [0, 4], y_range: [0, 4]})
        p.add_layout(labels)
        const {view} = await display(p)
        const label_set_view = view.owner.get_one(labels)
        const ctx = document.createElement("canvas").getContext("2d")! as Context2d
        const fill = sinon.spy(ctx, "fill")
        const stroke_text = sinon.spy(ctx, "strokeText")
        try {
          ;(label_set_view as any)._paint_text(ctx, 0, "a", 10, 10, 0)
          expect(fill.calledOnce).to.be.true
          expect(stroke_text.called).to.be.equal(expect_paint)
        } finally {
          stroke_text.restore()
          fill.restore()
        }
      }

      const source = ColumnDataSource.create({data: {x: [2], y: [2], text: ["a"]}})
      const outlined = LabelSet.create({
        x: {field: "x"},
        y: {field: "y"},
        text: {field: "text"},
        source,
        text_color: null,
        text_outline_color: "black",
        background_fill_color: "#bbbbbb",
      })
      const p = fig([200, 200], {x_range: [0, 4], y_range: [0, 4]})
      p.add_layout(outlined)
      const {view} = await display(p)
      const label_set_view = view.owner.get_one(outlined)
      const ctx = document.createElement("canvas").getContext("2d")! as Context2d
      const fill = sinon.spy(ctx, "fill")
      const stroke_text = sinon.spy(ctx, "strokeText")
      try {
        ;(label_set_view as any)._paint_text(ctx, 0, "a", 10, 10, 0)
        expect(fill.calledOnce).to.be.true
        expect(stroke_text.calledOnce).to.be.true
      } finally {
        stroke_text.restore()
        fill.restore()
      }
    })

    it("should display Title when text_color is null and text_outline_color is set", async () => {
      const title_with_outline = Title.create({
        text: "Title",
        text_color: null,
        text_outline_color: "black",
        background_fill_color: "#bbbbbb",
      })
      const p1 = fig([200, 200], {title: title_with_outline})
      const {view: v1} = await display(p1)
      expect(v1.owner.get_one(title_with_outline).displayed).to.be.true

      const title_no_outline = Title.create({
        text: "Title",
        text_color: null,
        text_outline_color: null,
        background_fill_color: "#bbbbbb",
      })
      const p2 = fig([200, 200], {title: title_no_outline})
      const {view: v2} = await display(p2)
      expect(v2.owner.get_one(title_no_outline).displayed).to.be.false
    })
  })
})
