import {expect, expect_not_null} from "#framework/assertions"
import {display} from "#framework/layouts"

import {LightDark} from "@bokehjs/models/widgets"
import type {LightDarkView} from "@bokehjs/models/widgets/light_dark"
import {Row} from "@bokehjs/models/layouts"
import {Document} from "@bokehjs/document"
import type {ColorScheme} from "@bokehjs/core/enums"

describe("LightDark", () => {
  async function render(attrs: Partial<LightDark.Attrs> = {}, color_scheme: ColorScheme = "system") {
    const obj = LightDark.create(attrs)
    const doc = new Document()
    doc.config.color_scheme = color_scheme
    doc.add_root(obj)
    const {views: [view]} = await display(doc, null)
    return {obj, doc, view: view as LightDarkView}
  }

  describe("with control=switch", () => {
    function state(view: LightDarkView) {
      const {classList} = view.el
      return classList.contains("bk-active") ? "light" : classList.contains("bk-indeterminate") ? "system" : "dark"
    }

    function body(view: LightDarkView): HTMLElement {
      const el = view.shadow_el.querySelector<HTMLElement>(".bk-body")
      expect_not_null(el)
      return el
    }

    it("should display the document's color scheme", async () => {
      for (const color_scheme of ["light", "dark", "system"] as const) {
        const {view} = await render({}, color_scheme)
        expect(view.scheme).to.be.equal(color_scheme)
        expect(state(view)).to.be.equal(color_scheme)
      }
    })

    it("should follow changes of the document's color scheme", async () => {
      const {doc, view} = await render({}, "light")

      doc.config.color_scheme = "dark"
      await view.ready
      expect(state(view)).to.be.equal("dark")

      doc.config.color_scheme = "system"
      await view.ready
      expect(state(view)).to.be.equal("system")
    })

    it("should cycle through color schemes and update the document", async () => {
      const {doc, view} = await render({}, "light")

      const schemes = []
      for (let i = 0; i < 3; i++) {
        body(view).click()
        await view.ready
        schemes.push([doc.config.color_scheme, state(view)])
      }
      expect(schemes).to.be.equal([["dark", "dark"], ["system", "system"], ["light", "light"]])
    })

    it("should not change the color scheme when disabled", async () => {
      const {doc, view} = await render({disabled: true}, "light")
      body(view).click()
      expect(doc.config.color_scheme).to.be.equal("light")
    })

    it("should keep multiple widgets in sync", async () => {
      const ld0 = LightDark.create()
      const ld1 = LightDark.create()
      const doc = new Document()
      doc.config.color_scheme = "light"
      doc.add_root(Row.create({children: [ld0, ld1]}))
      const {views: [row_view]} = await display(doc, null)
      const view0 = row_view.owner.get_one(ld0)
      const view1 = row_view.owner.get_one(ld1)

      body(view0).click()
      await row_view.ready
      expect(doc.config.color_scheme as ColorScheme).to.be.equal("dark")
      expect(state(view0)).to.be.equal("dark")
      expect(state(view1)).to.be.equal("dark")
    })

    it("should support show_icons and show_labels", async () => {
      const {obj, view} = await render({}, "dark")
      const icon = () => view.shadow_el.querySelector(".bk-icon")
      const label = () => view.shadow_el.querySelector(".bk-label")

      expect(icon()?.classList.contains("bk-tool-icon-dark-theme")).to.be.true
      expect(label()).to.be.null
      expect(view.el.getAttribute("aria-label")).to.be.equal("Dark")

      obj.setv({show_icons: false, show_labels: true, dark_label: "Night"})
      await view.ready
      expect(icon()).to.be.null
      expect(label()?.textContent).to.be.equal("Night")
      expect(view.el.getAttribute("aria-label")).to.be.equal("Night")
    })
  })

  describe("with control=toggle", () => {
    function button(view: LightDarkView): HTMLButtonElement {
      const el = view.shadow_el.querySelector("button")
      expect_not_null(el)
      return el
    }

    function icon(view: LightDarkView): string | null {
      const el = button(view).querySelector(".bk-icon")
      return el == null ? null : [...el.classList].find((cls) => cls.startsWith("bk-tool-icon-")) ?? null
    }

    function label(view: LightDarkView): string | null {
      return button(view).querySelector(".bk-label")?.textContent ?? null
    }

    it("should render one button with the icon of the document's color scheme", async () => {
      const {view} = await render({control: "toggle"}, "dark")
      expect(view.shadow_el.querySelectorAll("button").length).to.be.equal(1)
      expect(icon(view)).to.be.equal("bk-tool-icon-dark-theme")
      expect(label(view)).to.be.null
      expect(button(view).title).to.be.equal("Dark")
      expect(button(view).getAttribute("aria-label")).to.be.equal("Dark")
    })

    it("should cycle through color schemes and update the document", async () => {
      const {doc, view} = await render({control: "toggle"}, "light")

      const states = []
      for (let i = 0; i < 3; i++) {
        button(view).click()
        await view.ready
        states.push([doc.config.color_scheme, icon(view)])
      }
      expect(states).to.be.equal([
        ["dark", "bk-tool-icon-dark-theme"],
        ["system", "bk-tool-icon-system-theme"],
        ["light", "bk-tool-icon-light-theme"],
      ])
    })

    it("should follow changes of the document's color scheme", async () => {
      const {doc, view} = await render({control: "toggle"}, "light")
      doc.config.color_scheme = "system"
      await view.ready
      expect(icon(view)).to.be.equal("bk-tool-icon-system-theme")
    })

    it("should support show_icons and show_labels", async () => {
      const {obj, view} = await render({control: "toggle", show_labels: true}, "system")
      expect(icon(view)).to.be.equal("bk-tool-icon-system-theme")
      expect(label(view)).to.be.equal("System")
      expect(button(view).hasAttribute("aria-label")).to.be.false

      obj.setv({show_icons: false, system_label: "Auto"})
      await view.ready
      expect(icon(view)).to.be.null
      expect(label(view)).to.be.equal("Auto")
      expect(button(view).title).to.be.equal("Auto")
    })

    it("should be disabled when the widget is disabled", async () => {
      const {obj, doc, view} = await render({control: "toggle", disabled: true}, "light")
      expect(button(view).disabled).to.be.true
      button(view).click()
      expect(doc.config.color_scheme).to.be.equal("light")

      obj.disabled = false
      await view.ready
      expect(button(view).disabled).to.be.false
    })

    it("should support changing control at runtime", async () => {
      const {obj, view} = await render({control: "switch"}, "dark")
      expect(view.shadow_el.querySelector("button")).to.be.null
      expect(view.shadow_el.querySelector(".bk-body")).to.not.be.null

      obj.control = "toggle"
      await view.ready
      expect(view.shadow_el.querySelector(".bk-body")).to.be.null
      expect(icon(view)).to.be.equal("bk-tool-icon-dark-theme")
    })
  })
})
