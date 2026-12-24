import {expect} from "#framework/assertions"
import {display} from "#framework/layouts"

import {mount} from "@bokehjs/api/io"
import {Document} from "@bokehjs/document"
import {DocumentTheme} from "@bokehjs/document/theme"
import {Button, Toggle} from "@bokehjs/models/widgets"
import {HTML, HTMLView} from "@bokehjs/models/dom/html"

describe("ButtonView", () => {
  it("uses shared, scheme, and higher-contrast theme tokens", async () => {
    const button = Button.create({label: "Preview"})
    const primary = Button.create({label: "Apply", button_type: "primary"})
    const warning = Button.create({label: "Review", button_type: "warning"})
    const toggle = Toggle.create({label: "Forecast", active: true})
    const theme = new DocumentTheme({
      tokens: {text: "#442238", warning: "#fff1cc", "warning-text": "#633500"},
      variants: {
        light: {tokens: {surface: "#fff4fc", accent: "#71365f", "accent-text": "#fff7fc"}},
        dark: {
          tokens: {
            surface: "#2c1528", text: "#f4e2ee", accent: "#e699ce", "accent-text": "#291720",
            "active-surface": "#463b66", "active-text": "#f1e5ff", focus: "#cbafff",
          },
        },
        "dark-high": {extends: "dark", tokens: {surface: "#160812", text: "#fff0fa"}},
      },
    })
    const doc = new Document({roots: [button, primary, warning, toggle], theme})
    doc.set_appearance({color_scheme: "light", contrast: "normal"})
    const host = document.createElement("div")
    document.body.append(host)
    const mounted = mount(doc, host)
    try {
      await mounted.ready
      const view = mounted.view_lookup.get_one(button)
      const primary_view = mounted.view_lookup.get_one(primary)
      const warning_view = mounted.view_lookup.get_one(warning)
      const toggle_view = mounted.view_lookup.get_one(toggle)
      const colors = (el: HTMLElement): string[] => {
        const {color, backgroundColor} = getComputedStyle(el)
        return [color, backgroundColor]
      }
      expect(colors(view.button_el)).to.be.equal(["rgb(68, 34, 56)", "rgb(255, 244, 252)"])
      expect(colors(primary_view.button_el)).to.be.equal(["rgb(255, 247, 252)", "rgb(113, 54, 95)"])
      expect(colors(warning_view.button_el)).to.be.equal(["rgb(99, 53, 0)", "rgb(255, 241, 204)"])

      doc.set_appearance({color_scheme: "dark", contrast: "normal"})
      expect(colors(view.button_el)).to.be.equal(["rgb(244, 226, 238)", "rgb(44, 21, 40)"])
      expect(colors(primary_view.button_el)).to.be.equal(["rgb(41, 23, 32)", "rgb(230, 153, 206)"])
      expect(colors(toggle_view.button_el)).to.be.equal(["rgb(241, 229, 255)", "rgb(70, 59, 102)"])
      toggle_view.button_el.focus()
      expect(getComputedStyle(toggle_view.button_el).outlineColor).to.be.equal("rgb(203, 175, 255)")
      expect(colors(toggle_view.button_el)).to.be.equal(["rgb(241, 229, 255)", "rgb(70, 59, 102)"])

      doc.set_appearance({color_scheme: "dark", contrast: "high"})
      expect(colors(view.button_el)).to.be.equal(["rgb(255, 240, 250)", "rgb(22, 8, 18)"])
      expect(colors(primary_view.button_el)).to.be.equal(["rgb(0, 0, 0)", "rgb(255, 207, 51)"])
      expect(colors(warning_view.button_el)).to.be.equal(["rgb(0, 0, 0)", "rgb(255, 207, 102)"])
      expect(colors(toggle_view.button_el)).to.be.equal(["rgb(0, 0, 0)", "rgb(255, 207, 51)"])

      doc.set_appearance({color_scheme: "dark", contrast: "normal"})
      expect(colors(view.button_el)).to.be.equal(["rgb(244, 226, 238)", "rgb(44, 21, 40)"])
      doc.theme = new DocumentTheme()
      expect(view.el.style.getPropertyValue("--bk-theme-surface")).to.be.equal("")
      expect(primary_view.el.style.getPropertyValue("--bk-theme-accent")).to.be.equal("")
    } finally {
      await mounted.dispose()
      host.remove()
      doc.destroy()
    }
  })

  it("should render a string label as plain text", async () => {
    const button = Button.create({label: "<b>label</b>"})
    const {view} = await display(button, [200, 100])

    expect(view.button_el.textContent).to.be.equal("<b>label</b>")
    expect(view.children_views().some((child) => child instanceof HTMLView)).to.be.false
  })

  it("should update when 'label' changes", async () => {
    const button = Button.create({label: "label0"})
    const {view} = await display(button, [200, 100])

    button.label = "label1"
    await view.ready
    expect(view.button_el.textContent).to.be.equal("label1")

    button.label = HTML.create({html: "<b>label2</b>"})
    await view.ready
    expect(view.button_el.querySelector("b")?.textContent).to.be.equal("label2")

    const html_view = view.children_views().find((child) => child instanceof HTMLView)
    expect(html_view).to.not.be.undefined

    button.label = "label3"
    await view.ready
    expect(view.button_el.textContent).to.be.equal("label3")
    expect(html_view?.is_destroyed).to.be.true
  })
})
