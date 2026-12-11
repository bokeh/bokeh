import * as sinon from "sinon"

import {expect} from "#framework/assertions"
import {display} from "#framework/layouts"
import {restorable} from "#framework/util"

import {UIElement, UIElementView} from "@bokehjs/models/ui/ui_element"
import {BBox} from "@bokehjs/core/util/bbox"
import {build_view} from "@bokehjs/core/build_views"
import type {StyleSheetLike} from "@bokehjs/core/dom"
import vars_css from "@bokehjs/styles/vars.css"
import core_css from "@bokehjs/styles/core.css"

class UIView extends UIElementView {
  declare model: UI

  override stylesheets(): StyleSheetLike[] {
    return [...super.stylesheets(), ":host { background-color: #000; }"]
  }

  override css_classes(): string[] {
    return [...super.css_classes(), "cls0", "cls1"]
  }

  override render(): void {
    super.render()
    this.el.classList.add("render0")
  }
}

interface UI extends UIElement {}

class UI extends UIElement {
  declare __view_type__: UIView

  static {
    this.prototype.default_view = UIView
  }
}

describe("UIElement", () => {
  it("should allow updating 'css_classes' without re-rendering", async () => {
    const ui = UI.create({css_classes: ["user_cls0", "user_cls1"]})
    const {view} = await display(ui, [100, 100])

    const render_spy = sinon.spy(view, "render")
    try {
      expect([...view.el.classList]).to.be.equal(["bk-UI", view.component_id, "cls0", "cls1", "user_cls0", "user_cls1", "render0"])

      ui.css_classes = [...ui.css_classes, "user_cls2"]
      await view.ready

      // TODO: preserve order
      expect([...view.el.classList]).to.be.equal(["render0", "bk-UI",  view.component_id, "cls0", "cls1", "user_cls0", "user_cls1", "user_cls2"])
      expect(render_spy.callCount).to.be.equal(0)
    } finally {
      render_spy.restore()
    }
  })

  it("should allow updating 'stylesheets' without re-rendering", async () => {
    const ui = UI.create({
      stylesheets: [":host { background-color: #f00; }"],
      css_variables: {"--foo": "violet"},
      visible: false,
    })

    const {view} = await display(ui, [100, 100])
    using render_spy = restorable(sinon.spy(view, "render"))

    const to_css = (stylesheet: CSSStyleSheet) => {
      return [...stylesheet.cssRules].map((rule) => rule.cssText).join("\n")
    }

    const stylesheets = () => {
      return view.shadow_el.adoptedStyleSheets.map(to_css)
    }

    const normalize = (css: string) => {
      const stylesheet = new CSSStyleSheet()
      stylesheet.replaceSync(css)
      return to_css(stylesheet)
    }

    const stylesheets0 = stylesheets()
    expect(stylesheets0.length).to.be.equal(9)
    expect(stylesheets0).to.be.equal([
      vars_css,
      core_css,
      ":host{position:relative;pointer-events:auto;}", // ui.css
      ":host { background-color: #000; }",           // UIView.stylesheets
      `${view.host_selector} {\n--foo: violet;\n}`,    // StyledElement.css_variables
      "",                                              // StyledElement.style
      "",                                              // StyledElement.parent_style
      `${view.host_selector} { display: none; }`,      // UIElementView._display
      ":host { background-color: #f00; }",           // UIElement.stylesheets
    ].map(normalize))

    ui.stylesheets = [...ui.stylesheets, ":host { background-color: #ff0; }"]
    await view.ready

    const stylesheets1 = stylesheets()
    expect(stylesheets1.length).to.be.equal(10)
    expect(stylesheets1).to.be.equal([
      vars_css,
      core_css,
      ":host{position:relative;pointer-events:auto;}", // ui.css
      ":host { background-color: #000; }",           // UIView.stylesheets
      `${view.host_selector} {\n--foo: violet;\n}`,    // StyledElement.css_variables
      "",                                              // StyledElement.style
      "",                                              // StyledElement.parent_style
      `${view.host_selector} { display: none; }`,      // UIElementView._display
      ":host { background-color: #f00; }",           // UIElement.stylesheets
      ":host { background-color: #ff0; }",           // UIElement.stylesheets
    ].map(normalize))
    expect(render_spy.callCount).to.be.equal(0)
  })

  describe("should detect if the host element is displayed", () => {
    const size = {width: "50px", height: "75px"}

    it("under normal conditions", async () => {
      const ui = UI.create({styles: {...size}})
      const {view} = await display(ui, [100, 100])
      expect(view.is_displayed).to.be.true
      expect(view.bbox).to.be.equal(new BBox({x: 0, y: 0, width: 50, height: 75}))
    })

    it("when using 'visibility: hidden'", async () => {
      const ui = UI.create({styles: {...size, visibility: "hidden"}})
      const {view} = await display(ui, [100, 100])
      expect(view.is_displayed).to.be.true
      expect(view.bbox).to.be.equal(new BBox({x: 0, y: 0, width: 50, height: 75}))
    })

    it("when using 'display: none'", async () => {
      const ui = UI.create({styles: {...size, display: "none"}})
      const {view} = await display(ui, [100, 100])
      expect(view.is_displayed).to.be.false
      expect(view.bbox).to.be.equal(new BBox({x: 0, y: 0, width: 0, height: 0}))
    })

    it("when using 'position: fixed'", async () => {
      const ui = UI.create({styles: {...size, position: "fixed"}})
      const {view} = await display(ui, [100, 100])
      expect(view.is_displayed).to.be.true
      expect(view.bbox).to.be.equal(new BBox({x: 0, y: 0, width: 50, height: 75}))
    })

    it("when using 'position: fixed' and 'display: none'", async () => {
      const ui = UI.create({styles: {...size, position: "fixed", display: "none"}})
      const {view} = await display(ui, [100, 100])
      expect(view.is_displayed).to.be.false
      expect(view.bbox).to.be.equal(new BBox({x: 0, y: 0, width: 0, height: 0}))
    })

    it("when not connected to DOM", async () => {
      const ui = UI.create({styles: {...size}})
      const view = await build_view(ui)
      try {
        view.build(document.createElement("div"))
        await view.ready
        expect(view.is_displayed).to.be.false
        expect(view.bbox).to.be.equal(new BBox({x: 0, y: 0, width: 0, height: 0}))
      } finally {
        view.remove()
      }
    })

    it("when switched to 'display: none' after display", async () => {
      const ui = UI.create({styles: {...size}})
      const {view} = await display(ui, [100, 100])

      ui.styles = {...size, display: "none"}
      await view.resized

      expect(view.is_displayed).to.be.false
      expect(view.bbox).to.be.equal(new BBox({x: 0, y: 0, width: 0, height: 0}))
    })

    it("when disconnected from DOM after display", async () => {
      const ui = UI.create({styles: {...size}})
      const {view} = await display(ui, [100, 100])

      expect(view.is_displayed).to.be.true
      expect(view.bbox).to.be.equal(new BBox({x: 0, y: 0, width: 50, height: 75}))

      view.el.remove()
      await view.resized

      expect(view.is_displayed).to.be.false
      expect(view.bbox).to.be.equal(new BBox({x: 0, y: 0, width: 0, height: 0}))
    })
  })

  describe("should support 'resized' promise", () => {
    it("which resolves after the view reacted to a new size", async () => {
      const ui = UI.create()
      const {view} = await display(ui, [200, 200])
      using after_resize_spy = restorable(sinon.spy(view, "after_resize"))

      view.el.style.width = "150px"
      view.el.style.height = "50px"
      await view.resized

      expect(after_resize_spy.called).to.be.true
      expect(view.bbox.size).to.be.equal({width: 150, height: 50})
    })

    it("which resolves when the size didn't change", async () => {
      const ui = UI.create()
      const {view} = await display(ui, [200, 200])
      const {size} = view.bbox

      await view.resized
      expect(view.bbox.size).to.be.equal(size)
    })

    it("which resolves on subsequent size changes", async () => {
      const ui = UI.create()
      const {view} = await display(ui, [200, 200])

      view.el.style.width = "150px"
      view.el.style.height = "50px"
      await view.resized
      expect(view.bbox.size).to.be.equal({width: 150, height: 50})

      view.el.style.width = "100px"
      view.el.style.height = "75px"
      await view.resized
      expect(view.bbox.size).to.be.equal({width: 100, height: 75})
    })

    it("without causing ResizeObserver loop errors when _after_resize changes size", async () => {
      class AutoHeightView extends UIView {
        protected override _after_resize(): void {
          super._after_resize()
          this.el.style.height = `${this.bbox.width + 20}px`
        }
      }
      class AutoHeight extends UI {
        static {
          this.prototype.default_view = AutoHeightView
        }
      }

      const errors: string[] = []
      const on_error = (event: ErrorEvent) => {
        errors.push(event.message)
      }
      window.addEventListener("error", on_error)

      try {
        const ui = AutoHeight.create({styles: {width: "60px", height: "40px"}})
        const {view} = await display(ui, [200, 200])

        view.el.style.width = "120px"
        await view.resized
        await view.resized

        expect(view.bbox.size).to.be.equal({width: 120, height: 140})
        expect(errors).to.be.equal([])
      } finally {
        window.removeEventListener("error", on_error)
      }
    })
  })

  it("should support html_id", async () => {
    const ui = UI.create({html_id: "my_id"})
    const {view} = await display(ui, [100, 100])

    expect(view.el.getAttribute("id")).to.be.equal("my_id")

    ui.html_id = "my_id2"
    await view.ready

    expect(view.el.getAttribute("id")).to.be.equal("my_id2")

    ui.html_id = null
    await view.ready

    expect(view.el.getAttribute("id")).to.be.null

    ui.html_id = "my_id3"
    await view.ready

    expect(view.el.getAttribute("id")).to.be.equal("my_id3")
  })

  it("should support html_attributes", async () => {
    const ui = UI.create({html_attributes: {role: "button"}})
    const {view} = await display(ui, [100, 100])

    expect(view.el.getAttribute("role")).to.be.equal("button")
    expect(view.el.getAttribute("aria-label")).to.be.null

    ui.html_attributes = {...ui.html_attributes, "aria-label": "something"}
    await view.ready

    expect(view.el.getAttribute("role")).to.be.equal("button")
    expect(view.el.getAttribute("aria-label")).to.be.equal("something")

    ui.html_attributes = {}
    await view.ready

    expect(view.el.getAttribute("role")).to.be.null
    expect(view.el.getAttribute("aria-label")).to.be.null
  })

  it("should prefer html_id over html_attributes", async () => {
    const ui = UI.create({html_id: "my_actual_id", html_attributes: {id: "my_id"}})
    const {view} = await display(ui, [100, 100])

    expect(view.el.getAttribute("id")).to.be.equal("my_actual_id")

    ui.html_id = null
    await view.ready

    expect(view.el.getAttribute("id")).to.be.equal("my_id")
  })

  it("should merge css_classes with html_attributes['class']", async () => {
    const ui = UI.create({
      css_classes: ["a", "b"],
      html_attributes: {class: "c d"},
    })
    const {view} = await display(ui, [100, 100])

    expect([...view.el.classList]).to.be.equal(["bk-UI", view.component_id, "cls0", "cls1", "a", "b", "c", "d", "render0"])

    ui.html_attributes = {}
    await view.ready

    // TODO preserve order of "render0"
    expect([...view.el.classList]).to.be.equal(["render0", "bk-UI", view.component_id, "cls0", "cls1", "a", "b"])

    ui.css_classes = []
    await view.ready

    expect([...view.el.classList]).to.be.equal(["render0", "bk-UI", view.component_id, "cls0", "cls1"])

    ui.html_attributes = {class: "e f"}
    await view.ready

    expect([...view.el.classList]).to.be.equal(["render0", "bk-UI", view.component_id, "cls0", "cls1", "e", "f"])
  })
})
