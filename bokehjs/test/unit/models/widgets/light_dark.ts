import {expect, expect_not_null} from "#framework/assertions"
import {display} from "#framework/layouts"

import {LightDark} from "@bokehjs/models/widgets"
import type {LightDarkView} from "@bokehjs/models/widgets/light_dark"
import {Row} from "@bokehjs/models/layouts"
import {Document} from "@bokehjs/document"
import type {ColorScheme} from "@bokehjs/core/enums"
import {paint} from "@bokehjs/core/util/defer"
import {color_schemes} from "@bokehjs/core/util/color_scheme"
import * as switch_css from "@bokehjs/styles/widgets/switch.css"
import * as buttons_css from "@bokehjs/styles/buttons.css"
import * as toggle_css from "@bokehjs/styles/ui/toggle.css"
import * as button_group_css from "@bokehjs/styles/ui/button_group.css"
import * as panes_css from "@bokehjs/styles/panes.css"
import * as select_css from "@bokehjs/styles/ui/select.css"

describe("LightDark", () => {
  async function render(attrs: Partial<LightDark.Attrs> = {}, color_scheme: ColorScheme = "system") {
    const obj = LightDark.create(attrs)
    const doc = new Document()
    doc.config.color_scheme = color_scheme
    doc.add_root(obj)
    const {views: [view]} = await display(doc, null)
    return {obj, doc, view: view as LightDarkView}
  }

  it("should apply stylesheets of the current control only", async () => {
    const controls = {
      switch: [switch_css],
      toggle: [buttons_css, toggle_css],
      button_group: [buttons_css, button_group_css],
      dropdown: [buttons_css, panes_css, select_css],
    } as const
    const all = new Set(Object.values(controls).flat().map((css) => css.default))

    function adopted(view: LightDarkView): string {
      return view.shadow_el.adoptedStyleSheets.flatMap((sheet) => [...sheet.cssRules].map((rule) => rule.cssText)).join("\n")
    }

    const {obj, view} = await render({control: "switch"}, "light")
    for (const control of ["toggle", "button_group", "dropdown", "switch"] as const) {
      obj.control = control
      await view.ready
      const expected = controls[control].map((css) => css.default)
      expect(view.static_stylesheets().filter((css) => all.has(css as string))).to.be.equal(expected)
      // a rule specific to each control's stylesheet is applied only with that control
      expect(adopted(view).includes(".bk-body")).to.be.equal(control == "switch")
      expect(adopted(view).includes(".bk-toggle")).to.be.equal(control == "toggle")
      expect(adopted(view).includes(".bk-btn-group > .bk-option")).to.be.equal(control == "button_group")
      expect(adopted(view).includes(".bk-drop-pane")).to.be.equal(control == "dropdown")
    }
  })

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
      for (const color_scheme of color_schemes) {
        const {view} = await render({control: "switch"}, color_scheme)
        expect(view.scheme).to.be.equal(color_scheme)
        expect(state(view)).to.be.equal(color_scheme)
      }
    })

    it("should follow changes of the document's color scheme", async () => {
      const {doc, view} = await render({control: "switch"}, "light")

      doc.config.color_scheme = "dark"
      await view.ready
      expect(state(view)).to.be.equal("dark")

      doc.config.color_scheme = "system"
      await view.ready
      expect(state(view)).to.be.equal("system")
    })

    it("should cycle through color schemes and update the document", async () => {
      const {doc, view} = await render({control: "switch"}, "light")

      const schemes = []
      for (let i = 0; i < 3; i++) {
        body(view).click()
        await view.ready
        schemes.push([doc.config.color_scheme, state(view)])
      }
      expect(schemes).to.be.equal([["dark", "dark"], ["system", "system"], ["light", "light"]])
    })

    it("should not change the color scheme when disabled", async () => {
      const {doc, view} = await render({control: "switch", disabled: true}, "light")
      body(view).click()
      expect(doc.config.color_scheme).to.be.equal("light")
    })

    it("should keep multiple widgets in sync", async () => {
      const ld0 = LightDark.create({control: "switch"})
      const ld1 = LightDark.create({control: "switch"})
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
      const {obj, view} = await render({control: "switch"}, "dark")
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

  describe("with control=button_group", () => {
    function group(view: LightDarkView): HTMLElement {
      const el = view.shadow_el.querySelector<HTMLElement>("[role=radiogroup]")
      expect_not_null(el)
      return el
    }

    function buttons(view: LightDarkView): HTMLButtonElement[] {
      return [...group(view).querySelectorAll("button")]
    }

    function checked(view: LightDarkView): number[] {
      return buttons(view).flatMap((button, i) => button.getAttribute("aria-checked") == "true" ? [i] : [])
    }

    function active(view: LightDarkView): number[] {
      return buttons(view).flatMap((button, i) => button.classList.contains("bk-active") ? [i] : [])
    }

    function tab_stops(view: LightDarkView): number[] {
      return buttons(view).flatMap((button, i) => button.tabIndex == 0 ? [i] : [])
    }

    function key(button: HTMLElement, key: string): void {
      button.dispatchEvent(new KeyboardEvent("keydown", {key, bubbles: true}))
    }

    it("should render a button per color scheme with the current one selected", async () => {
      const {view} = await render({control: "button_group"}, "dark")
      expect(buttons(view).length).to.be.equal(3)
      expect(buttons(view).map((button) => button.getAttribute("role"))).to.be.equal(["radio", "radio", "radio"])
      expect(buttons(view).map((button) => button.title)).to.be.equal(["System", "Light", "Dark"])
      expect(buttons(view).map((button) => button.getAttribute("aria-label"))).to.be.equal(["System", "Light", "Dark"])
      expect(buttons(view).map((button) => button.querySelector(".bk-icon") != null)).to.be.equal([true, true, true])
      expect(view.shadow_el.querySelector(".bk-label")).to.be.null
      expect(checked(view)).to.be.equal([2])
      expect(active(view)).to.be.equal([2])
      expect(tab_stops(view)).to.be.equal([2])
    })

    it("should update the document when clicking a button", async () => {
      const {doc, view} = await render({control: "button_group"}, "light")

      const states = []
      for (const i of [0, 2, 1]) {
        buttons(view)[i].click()
        await view.ready
        states.push([doc.config.color_scheme, checked(view)])
      }
      expect(states).to.be.equal([["system", [0]], ["dark", [2]], ["light", [1]]])
    })

    it("should follow changes of the document's color scheme", async () => {
      const {doc, view} = await render({control: "button_group"}, "light")
      doc.config.color_scheme = "system"
      await view.ready
      expect(checked(view)).to.be.equal([0])
      expect(tab_stops(view)).to.be.equal([0])
    })

    it("should support keyboard navigation", async () => {
      const {doc, view} = await render({control: "button_group"}, "light")

      const states = []
      for (const name of ["ArrowRight", "ArrowDown", "ArrowRight", "ArrowLeft", "ArrowUp", "End", "Home", "Enter"]) {
        const [current] = checked(view)
        key(buttons(view)[current], name)
        await view.ready
        const focused = buttons(view).indexOf(view.shadow_el.activeElement as HTMLButtonElement)
        states.push([doc.config.color_scheme, checked(view)[0], focused])
      }
      expect(states).to.be.equal([
        ["dark", 2, 2],
        ["system", 0, 0],
        ["light", 1, 1],
        ["system", 0, 0],
        ["dark", 2, 2],
        ["dark", 2, 2],
        ["system", 0, 0],
        ["system", 0, 0],
      ])
    })

    it("should support show_icons and show_labels", async () => {
      const {obj, view} = await render({control: "button_group", show_icons: false, show_labels: true}, "light")
      expect(view.shadow_el.querySelector(".bk-icon")).to.be.null
      expect(buttons(view).map((button) => button.textContent)).to.be.equal(["System", "Light", "Dark"])
      expect(buttons(view).map((button) => button.hasAttribute("aria-label"))).to.be.equal([false, false, false])

      obj.setv({show_icons: true, light_label: "Day"})
      await view.ready
      expect(view.shadow_el.querySelectorAll(".bk-icon").length).to.be.equal(3)
      expect(buttons(view).map((button) => button.textContent)).to.be.equal(["System", "Day", "Dark"])
    })

    it("should be disabled when the widget is disabled", async () => {
      const {obj, doc, view} = await render({control: "button_group", disabled: true}, "light")
      expect(buttons(view).map((button) => button.disabled)).to.be.equal([true, true, true])
      buttons(view)[1].click()
      expect(doc.config.color_scheme).to.be.equal("light")

      obj.disabled = false
      await view.ready
      expect(buttons(view).map((button) => button.disabled)).to.be.equal([false, false, false])
    })
  })

  describe("with control=dropdown", () => {
    function button(view: LightDarkView): HTMLButtonElement {
      const el = view.shadow_el.querySelector<HTMLButtonElement>("button[role=combobox]")
      expect_not_null(el)
      return el
    }

    function listbox(view: LightDarkView): HTMLElement {
      const el = view.shadow_el.querySelector<HTMLElement>("[role=listbox]")
      expect_not_null(el)
      return el
    }

    function options(view: LightDarkView): HTMLElement[] {
      return [...listbox(view).querySelectorAll<HTMLElement>("[role=option]")]
    }

    function is_open(view: LightDarkView): boolean {
      const expanded = button(view).getAttribute("aria-expanded") == "true"
      const visible = listbox(view).style.display != "none"
      expect(expanded).to.be.equal(visible)
      return expanded
    }

    function value(view: LightDarkView): string | null {
      return button(view).querySelector(".bk-value")?.textContent ?? null
    }

    function highlighted(view: LightDarkView): number | null {
      const id = button(view).getAttribute("aria-activedescendant")
      if (id == null) {
        return null
      }
      const i = options(view).findIndex((option) => option.id == id)
      expect(options(view)[i].classList.contains("bk-highlighted")).to.be.true
      return i
    }

    async function key(view: LightDarkView, key: string): Promise<void> {
      const el = button(view)
      el.focus()
      el.dispatchEvent(new KeyboardEvent("keydown", {key, bubbles: true, composed: true}))
      await paint()
    }

    async function click(el: HTMLElement): Promise<void> {
      el.click()
      await paint()
    }

    it("should render a closed list with the current color scheme selected", async () => {
      const {view} = await render({control: "dropdown"}, "dark")
      expect(is_open(view)).to.be.false
      expect(value(view)).to.be.equal("Dark")
      expect(button(view).querySelector(".bk-icon")).to.not.be.null
      expect(button(view).getAttribute("aria-haspopup")).to.be.equal("listbox")
      expect(button(view).getAttribute("aria-controls")).to.be.equal(listbox(view).id)
      expect(options(view).map((option) => option.textContent)).to.be.equal(["System", "Light", "Dark"])
      expect(options(view).map((option) => option.getAttribute("aria-selected"))).to.be.equal(["false", "false", "true"])
    })

    it("should open and select a color scheme with the pointer", async () => {
      const {doc, view} = await render({control: "dropdown"}, "light")

      await click(button(view))
      expect(is_open(view)).to.be.true

      await click(options(view)[0])
      expect(is_open(view)).to.be.false
      expect(doc.config.color_scheme).to.be.equal("system")
      expect(value(view)).to.be.equal("System")
    })

    it("should close when clicking the button again or outside", async () => {
      const {view} = await render({control: "dropdown"}, "light")

      await click(button(view))
      expect(is_open(view)).to.be.true
      button(view).dispatchEvent(new MouseEvent("mousedown", {bubbles: true, composed: true}))
      await click(button(view))
      expect(is_open(view)).to.be.false

      await click(button(view))
      expect(is_open(view)).to.be.true
      document.body.dispatchEvent(new MouseEvent("mousedown", {bubbles: true}))
      await paint()
      expect(is_open(view)).to.be.false
    })

    it("should support keyboard navigation", async () => {
      const {doc, view} = await render({control: "dropdown"}, "light")

      await key(view, "ArrowDown")
      expect(is_open(view)).to.be.true
      expect(highlighted(view)).to.be.equal(1)

      await key(view, "ArrowDown")
      expect(highlighted(view)).to.be.equal(2)
      await key(view, "ArrowDown")
      expect(highlighted(view)).to.be.equal(2)
      await key(view, "Home")
      expect(highlighted(view)).to.be.equal(0)
      await key(view, "ArrowUp")
      expect(highlighted(view)).to.be.equal(0)
      await key(view, "End")
      expect(highlighted(view)).to.be.equal(2)

      await key(view, "Enter")
      expect(is_open(view)).to.be.false
      expect(highlighted(view)).to.be.null
      expect(doc.config.color_scheme).to.be.equal("dark")
      expect(view.shadow_el.activeElement).to.be.equal(button(view))

      await key(view, " ")
      expect(is_open(view)).to.be.true
      expect(highlighted(view)).to.be.equal(2)
      await key(view, "ArrowUp")
      await key(view, "Escape")
      expect(is_open(view)).to.be.false
      expect(doc.config.color_scheme).to.be.equal("dark")
    })

    it("should follow changes of the document's color scheme", async () => {
      const {doc, view} = await render({control: "dropdown"}, "light")
      doc.config.color_scheme = "system"
      await view.ready
      expect(value(view)).to.be.equal("System")
      expect(options(view).map((option) => option.getAttribute("aria-selected"))).to.be.equal(["true", "false", "false"])
    })

    it("should support show_icons and show_labels", async () => {
      const {obj, view} = await render({control: "dropdown", show_icons: false}, "light")
      expect(view.shadow_el.querySelector(".bk-icon")).to.be.null
      expect(value(view)).to.be.equal("Light")

      obj.setv({show_icons: true, show_labels: false})
      await view.ready
      expect(value(view)).to.be.equal("")
      expect(button(view).querySelector(".bk-icon")).to.not.be.null
      expect(options(view).map((option) => option.getAttribute("aria-label"))).to.be.equal(["System", "Light", "Dark"])
    })

    it("should be disabled when the widget is disabled", async () => {
      const {obj, doc, view} = await render({control: "dropdown"}, "light")
      await click(button(view))
      expect(is_open(view)).to.be.true

      obj.disabled = true
      await view.ready
      await paint()
      expect(button(view).disabled).to.be.true
      expect(is_open(view)).to.be.false

      await click(button(view))
      expect(is_open(view)).to.be.false
      expect(doc.config.color_scheme).to.be.equal("light")
    })
  })
})
