import * as sinon from "sinon"

import {expect} from "#framework/assertions"
import {create_glyph_renderer_view} from "../models/glyphs/_util"

import type {Context2d} from "@bokehjs/core/util/canvas"
import {CanvasLayer} from "@bokehjs/core/util/canvas"
import {IndexedSubset} from "@bokehjs/models/sources/indexed_subset"
import {IndexFilter} from "@bokehjs/models/filters/index_filter"
import type {ScatterView} from "@bokehjs/models/glyphs/scatter"
import {Scatter} from "@bokehjs/models/glyphs/scatter"
import type {TextView} from "@bokehjs/models/glyphs/text"
import {Text as TextGlyph} from "@bokehjs/models/glyphs/text"
import {defer} from "@bokehjs/core/util/defer"

import {Model} from "@bokehjs/model"
import {DOMComponentView} from "@bokehjs/core/dom_view"
import {build_view} from "@bokehjs/core/build_views"
import * as visuals from "@bokehjs/core/visuals"
import * as mixins from "@bokehjs/core/property_mixins"
import type * as p from "@bokehjs/core/properties"

class SomeModelView extends DOMComponentView implements visuals.Paintable {
  declare model: SomeModel
  declare visuals: SomeModel.Visuals

  override initialize(): void {
    super.initialize()
    this.visuals = new visuals.Visuals(this) as any
  }

  request_paint(): void {}

  get canvas() {
    return {
      create_layer(): CanvasLayer {
        return new CanvasLayer("canvas")
      },
      create_layer_svg(): CanvasLayer {
        return new CanvasLayer("svg")
      },
    }
  }
}

export namespace SomeModel {
  export type Attrs = p.AttrsOf<Props>
  export type Props = Model.Props & Mixins
  export type Mixins = mixins.Text & mixins.Line & mixins.Fill & mixins.Hatch
  export type Visuals = {text: visuals.Text, line: visuals.Line, fill: visuals.Fill, hatch: visuals.Hatch}
}

export interface SomeModel extends SomeModel.Attrs {}

export class SomeModel extends Model {
  declare properties: SomeModel.Props
  declare __view_type__: SomeModelView

  constructor(attrs?: Partial<SomeModel.Attrs>) {
    super(attrs)
  }

  static {
    this.prototype.default_view = SomeModelView
    this.mixins<SomeModel.Mixins>([mixins.Text, mixins.Line, mixins.Fill, mixins.Hatch])
  }
}

describe("core/visuals", () => {

  describe("CSS caching", () => {

    it("should cache CSS property lookups only within the current task", async () => {
      const view = await build_view(SomeModel.create({text_font: "helvetica"}))
      const {text} = view.visuals
      const get_computed_style = sinon.spy(window, "getComputedStyle")

      try {
        expect(text.get_text_font()).to.be.equal("helvetica")
        expect(text.get_text_font()).to.be.equal("helvetica")
        expect(get_computed_style.callCount).to.be.equal(1)

        await defer()
        expect(text.get_text_font()).to.be.equal("helvetica")
        expect(get_computed_style.callCount).to.be.equal(2)

        await defer()
        expect(text.get_text_font()).to.be.equal("helvetica")
        expect(get_computed_style.callCount).to.be.equal(3)
      } finally {
        get_computed_style.restore()
      }
    })

    it("should schedule a single cache reset per synchronous render pass", async () => {
      const view = await build_view(SomeModel.create({text_font: "helvetica", text_font_size: "13px"}))
      const {text} = view.visuals
      const queue_microtask = sinon.spy(globalThis, "queueMicrotask")

      try {
        expect(text.get_text_font()).to.be.equal("helvetica")
        expect(text.get_text_font_size()).to.be.equal("13px")
        expect(queue_microtask.callCount).to.be.equal(1)

        await Promise.resolve()
        queue_microtask.resetHistory()

        expect(text.get_text_font()).to.be.equal("helvetica")
        expect(queue_microtask.callCount).to.be.equal(1)
      } finally {
        queue_microtask.restore()
      }
    })

    it("should clear cached CSS property lookups when visuals update", async () => {
      const view = await build_view(SomeModel.create())
      const {text} = view.visuals
      view.render_to(document.body)

      view.el.style.setProperty("--bk-text-font", "serif")
      expect(text.get_text_font()).to.be.equal("serif")

      view.el.style.setProperty("--bk-text-font", "monospace")
      expect(text.get_text_font()).to.be.equal("serif")

      text.update()
      expect(text.get_text_font()).to.be.equal("monospace")
    })

    it("should observe CSS changes made between tasks without a visual update", async () => {
      const view = await build_view(SomeModel.create())
      const {text} = view.visuals
      view.render_to(document.body)

      view.el.style.setProperty("--bk-text-font", "serif")
      expect(text.get_text_font()).to.be.equal("serif")

      view.el.style.setProperty("--bk-text-font", "monospace")
      expect(text.get_text_font()).to.be.equal("serif")

      await defer()
      expect(text.get_text_font()).to.be.equal("monospace")
    })
  })

  describe("Fill", () => {

    describe("set_value", () => {
      it("should set canvas context attributes", async () => {
        const attrs = {
          fill_color: "red",
          fill_alpha: 0.6,
        }
        const model = SomeModel.create(attrs)
        const view = await build_view(model)

        const canvas = document.createElement("canvas")
        const ctx = canvas.getContext("2d")! as Context2d
        view.visuals.fill.set_value(ctx)

        expect(ctx.fillStyle).to.be.equal("rgba(255, 0, 0, 0.6)") // #ff000099
      })
    })

    describe("doit", () => {
      it("should be false if fill_color is null", async () => {
        const attrs = {fill_alpha: 1, fill_color: null}
        const model = SomeModel.create(attrs)
        const view = await build_view(model)
        const {fill} = view.visuals
        expect(fill.doit).to.be.false
      })

      it("should be false if fill_alpha is 0", async () => {
        const attrs = {fill_alpha: 0, fill_color: "red"}
        const model = SomeModel.create(attrs)
        const view = await build_view(model)
        const {fill} = view.visuals
        expect(fill.doit).to.be.false
      })

      it("should be true otherwise", async () => {
        const attrs = {fill_alpha: 1, fill_color: "red"}
        const model = SomeModel.create(attrs)
        const view = await build_view(model)
        const {fill} = view.visuals
        expect(fill.doit).to.be.true
      })
    })
  })

  describe("Line", () => {

    describe("set_value", () => {
      it("should set canvas context attributes", async () =>{
        const attrs = {
          line_color: "red",
          line_alpha: 0.6,
          line_width: 2,
          line_join: "miter" as "miter",
          line_cap: "butt" as "butt",
          line_dash: [1, 2],
          line_dash_offset: 2,
        }
        const model = SomeModel.create(attrs)
        const view = await build_view(model)
        const {line} = view.visuals

        const canvas = document.createElement("canvas")
        const ctx = canvas.getContext("2d")! as Context2d
        line.set_value(ctx)

        expect(ctx.strokeStyle).to.be.equal("rgba(255, 0, 0, 0.6)") // #ff000099
        expect(ctx.lineWidth).to.be.equal(2)
        expect(ctx.lineJoin).to.be.equal("miter")
        expect(ctx.lineCap).to.be.equal("butt")
        expect(ctx.getLineDash()).to.be.equal([1, 2])
        expect(ctx.lineDashOffset).to.be.equal(2)
      })
    })

    describe("doit", () => {
      it("should be false if line_color is null", async () => {
        const attrs = {line_alpha: 1, line_color: null, line_width: 1}
        const model = SomeModel.create(attrs)
        const view = await build_view(model)
        const {line} = view.visuals
        expect(line.doit).to.be.false
      })

      it("should be false if line_width is 0", async () => {
        const attrs = {line_alpha: 1, line_color: "red", line_width: 0}
        const model = SomeModel.create(attrs)
        const view = await build_view(model)
        const {line} = view.visuals
        expect(line.doit).to.be.false
      })

      it("should be false if line_alpha is 0", async () => {
        const attrs = {line_alpha: 0, line_color: "red", line_width: 1}
        const model = SomeModel.create(attrs)
        const view = await build_view(model)
        const {line} = view.visuals
        expect(line.doit).to.be.false
      })

      it("should be true otherwise", async () => {
        const attrs = {line_alpha: 1, line_color: "red", line_width: 1}
        const model = SomeModel.create(attrs)
        const view = await build_view(model)
        const {line} = view.visuals
        expect(line.doit).to.be.true
      })
    })
  })

  describe("Text", () => {

    describe("set_value", () => {
      it("should set canvas context attributes", async () => {
        const attrs = {
          text_font: "times",
          text_font_size: "16px",
          text_font_style: "bold" as "bold",
          text_color: "red",
          text_alpha: 0.6,
          text_align: "center" as "center",
          text_baseline: "bottom" as "bottom",
        }
        const model = SomeModel.create(attrs)
        const view = await build_view(model)
        const {text} = view.visuals

        const canvas = document.createElement("canvas")
        const ctx = canvas.getContext("2d")! as Context2d
        text.set_value(ctx)

        expect(ctx.fillStyle).to.be.equal("rgba(255, 0, 0, 0.6)") // #ff000099
        expect(ctx.textAlign).to.be.equal("center")
        expect(ctx.textBaseline).to.be.equal("bottom")
        expect(ctx.font).to.be.equal("bold 16px times")
      })
    })

    describe("doit", () => {
      it("should be false if text_color is null", async () => {
        const attrs = {text_alpha: 1, text_color: null}
        const model = SomeModel.create(attrs)
        const view = await build_view(model)
        const {text} = view.visuals
        expect(text.doit).to.be.false
      })

      it("should be false if text_alpha is 0", async () => {
        const attrs = {text_alpha: 0, text_color: "red"}
        const model = SomeModel.create(attrs)
        const view = await build_view(model)
        const {text} = view.visuals
        expect(text.doit).to.be.false
      })

      it("should be true otherwise", async () => {
        const attrs = {text_alpha: 1, text_color: "red"}
        const model = SomeModel.create(attrs)
        const view = await build_view(model)
        const {text} = view.visuals
        expect(text.doit).to.be.true
      })

      it("should be true if text_color is transparent but text_outline_color is visible", async () => {
        for (const text_color of [null, "#00000000", "rgba(0,0,0,0)"]) {
          const model = SomeModel.create({text_color, text_outline_color: "black", text_outline_width: 1, text_alpha: 1})
          const view = await build_view(model)
          expect(view.visuals.text.doit).to.be.true
        }
      })

      it("should be false if text_outline_color is set with text_outline_width=0 or text_alpha=0", async () => {
        const zero_width = SomeModel.create({text_color: null, text_outline_color: "black", text_outline_width: 0})
        const zero_alpha = SomeModel.create({text_color: null, text_outline_color: "black", text_outline_width: 1, text_alpha: 0})
        expect((await build_view(zero_width)).visuals.text.doit).to.be.false
        expect((await build_view(zero_alpha)).visuals.text.doit).to.be.false
      })

      it("should preserve doit=true for non-null transparent colors without an outline", async () => {
        for (const text_color of ["transparent", "#00000000", "rgba(0,0,0,0)"]) {
          const model = SomeModel.create({text_color, text_outline_color: null})
          const view = await build_view(model)
          expect(view.visuals.text.doit).to.be.true
        }
      })

      it("should handle oklch() and color-mix() CSS color variables in doit", async () => {
        for (const css_color of ["oklch(0.7 0.1 180)", "color-mix(in srgb, black 50%, white)"]) {
          const model = SomeModel.create({text_color: null, text_outline_color: null})
          const view = await build_view(model)
          document.body.appendChild(view.el)
          try {
            view.el.style.setProperty("--bk-text-color", css_color)
            expect(view.visuals.text.doit).to.be.true

            view.el.style.removeProperty("--bk-text-color")
            view.el.style.setProperty("--bk-text-outline-color", css_color)
            view.visuals.text.update()
            expect(view.visuals.text.doit).to.be.true
          } finally {
            view.remove()
          }
        }
      })
    })
  })

  describe("TextVector", () => {
    it("should respect text_outline_color and text_alpha in doit and v_doit", async () => {
      const text_glyph = TextGlyph.create({
        text: {field: "text"},
        text_color: {field: "text_color"},
        text_outline_color: "black",
        text_alpha: 0.5,
      })
      const data = {
        text: ["a", "b", "c", "d"],
        text_color: [null, "#00000000", "rgba(0,0,0,0)", "white"],
      }
      const renderer_view = await create_glyph_renderer_view(text_glyph, data)
      const glyph_view = renderer_view.glyph as TextView
      expect(glyph_view.visuals.text.doit).to.be.true
      for (let i = 0; i < 4; i++) {
        expect(glyph_view.visuals.text.v_doit(i)).to.be.true
      }

      const no_outline = TextGlyph.create({
        text: {field: "text"},
        text_color: {field: "text_color"},
        text_outline_color: null,
        text_alpha: 0.5,
      })
      const no_outline_rv = await create_glyph_renderer_view(no_outline, data)
      const no_outline_gv = no_outline_rv.glyph as TextView
      expect(no_outline_gv.visuals.text.v_doit(0)).to.be.false
      expect(no_outline_gv.visuals.text.v_doit(1)).to.be.false
      expect(no_outline_gv.visuals.text.v_doit(2)).to.be.false
      expect(no_outline_gv.visuals.text.v_doit(3)).to.be.true
    })

    it("should handle scalar and vector combinations in doit", async () => {
      const data = {
        text: ["a", "b"],
        text_color: [null, "white"],
        text_outline_color: [null, "black"],
      }
      const cases: [Partial<TextGlyph.Attrs>, boolean][] = [
        [{text_color: null, text_outline_color: null}, false],
        [{text_color: null, text_outline_color: "black", text_outline_width: 0}, false],
        [{text_color: {field: "text_color"}, text_outline_color: null, text_outline_width: 0}, true],
        [{text_color: null, text_outline_color: {field: "text_outline_color"}, text_outline_width: 1}, true],
        [{text_color: null, text_outline_color: {field: "text_outline_color"}, text_outline_width: 0}, false],
        [{text_color: null, text_outline_color: "black", text_outline_width: 1, text_alpha: 0}, false],
      ]
      for (const [attrs, expected] of cases) {
        const text_glyph = TextGlyph.create({text: {field: "text"}, ...attrs})
        const renderer_view = await create_glyph_renderer_view(text_glyph, data)
        const glyph_view = renderer_view.glyph as TextView
        expect(glyph_view.visuals.text.doit).to.be.equal(expected)
      }
    })
  })

  describe("Visuals", () => {

    describe("interacting with GlyphViews", () => {

      it("should get initialized with appropriate indices", async () => {
        const scatter = Scatter.create({fill_color: {field: "fill_color"}, fill_alpha: {field: "fill_alpha"}})
        const data = {fill_color: ["red", "green", "blue"], fill_alpha: [0, 0.6, 0.8]}
        const renderer_view = await create_glyph_renderer_view(scatter, data)

        const filter = IndexFilter.create({indices: [1, 2]})
        renderer_view.model.view = IndexedSubset.create({filter})
        // Renderer signals are not connected by the create_glyph_view utility.
        renderer_view.update_data()
        await renderer_view.ready

        const canvas = document.createElement("canvas")
        const ctx = canvas.getContext("2d")! as Context2d

        const glyph_view = renderer_view.glyph as ScatterView
        glyph_view.visuals.fill.set_vectorize(ctx, 1)

        expect(ctx.fillStyle).to.be.equal("rgba(0, 0, 255, 0.8)")
      })
    })
  })
})
