import * as sinon from "sinon"

import {expect, expect_not_null} from "#framework/assertions"
import {display} from "#framework/layouts"
import {restorable} from "#framework/util"

import {Div} from "@bokehjs/models/widgets/div"
import {Column} from "@bokehjs/models/layouts/column"
import type {DivView} from "@bokehjs/models/widgets/div"
import {paint} from "@bokehjs/core/util/defer"

const {abs} = Math

describe("DivView", () => {
  describe("in issue #14178", () => {
    // Following a link changes the test page's URL and scroll position, so restore them.
    let url: string
    before_each(() => {
      url = window.location.href
    })
    after_each(() => {
      window.history.replaceState(null, "", url)
      window.scrollTo(0, 0)
    })

    // Clicking a link changes the test page's URL, so cancel that once the click has reached
    // the window. Returns whether the click's default action was already prevented by then.
    function click(el: HTMLElement, init: MouseEventInit = {}): boolean {
      let prevented = false
      const cancel = (event: Event) => {
        prevented = event.defaultPrevented
        event.preventDefault()
      }
      window.addEventListener("click", cancel, {once: true})
      try {
        el.dispatchEvent(new MouseEvent("click", {bubbles: true, cancelable: true, composed: true, button: 0, ...init}))
      } finally {
        window.removeEventListener("click", cancel)
      }
      return prevented
    }

    function link(view: DivView, selector: string): HTMLAnchorElement {
      const el = view.shadow_el.querySelector<HTMLAnchorElement>(selector)
      expect_not_null(el)
      return el
    }

    it("should scroll to the target of a fragment link in the same Div", async () => {
      const div = Div.create({text: '<a href="#target0">link</a><p>text</p><h1 id="target0">target</h1>'})
      const {view} = await display(div, [200, 200])
      using spy = restorable(sinon.spy(Element.prototype, "scrollIntoView"))

      click(link(view, 'a[href="#target0"]'))

      expect(spy.callCount).to.be.equal(1)
      expect(spy.thisValues[0]).to.be.equal(view.shadow_el.getElementById("target0"))
      expect(window.location.hash).to.be.equal("#target0")
    })

    it("should scroll to the target of a fragment link in another Div", async () => {
      const div0 = Div.create({text: '<a href="#target1">link</a>'})
      const div1 = Div.create({text: '<h1 id="target1">target</h1>'})
      const col = Column.create({children: [div0, div1]})
      const {view} = await display(col, [200, 200])
      const view0 = view.owner.get_one(div0)
      const view1 = view.owner.get_one(div1)
      using spy = restorable(sinon.spy(Element.prototype, "scrollIntoView"))

      click(link(view0, 'a[href="#target1"]'))

      expect(spy.callCount).to.be.equal(1)
      expect(spy.thisValues[0]).to.be.equal(view1.shadow_el.getElementById("target1"))
    })

    it("should support targets given by <a name> and percent-encoded fragments", async () => {
      const div = Div.create({text: '<a href="#t%C3%A4rget">link</a><a name="tärget">target</a>'})
      const {view} = await display(div, [200, 200])
      using spy = restorable(sinon.spy(Element.prototype, "scrollIntoView"))

      click(link(view, 'a[href="#t%C3%A4rget"]'))

      expect(spy.callCount).to.be.equal(1)
      expect(spy.thisValues[0]).to.be.equal(view.shadow_el.querySelector('a[name="tärget"]'))
    })

    it("should leave fragment links to targets in the document to the browser", async () => {
      const target = document.createElement("h1")
      target.id = "target2"
      document.body.append(target)
      try {
        const div = Div.create({text: '<a href="#target2">link</a><h1 id="target2">target</h1>'})
        const {view} = await display(div, [200, 200])
        using spy = restorable(sinon.spy(Element.prototype, "scrollIntoView"))

        click(link(view, 'a[href="#target2"]'))

        expect(spy.callCount).to.be.equal(0)
      } finally {
        target.remove()
      }
    })

    it("should ignore modified clicks, other windows, downloads, missing targets and other links", async () => {
      const div = Div.create({text: '<a href="#target3">link</a><a href="#target3" target="_blank">new tab</a><a href="#target3" download>download</a><a href="#missing">missing</a><a href="https://bokeh.org/">other</a><h1 id="target3">target</h1>'})
      const {view} = await display(div, [200, 200])
      using spy = restorable(sinon.spy(Element.prototype, "scrollIntoView"))

      click(link(view, 'a[href="#target3"]'), {ctrlKey: true})
      click(link(view, 'a[href="#target3"]'), {button: 1})
      click(link(view, 'a[target="_blank"]'))
      click(link(view, "a[download]"))
      click(link(view, 'a[href="#missing"]'))
      click(link(view, 'a[href="https://bokeh.org/"]'))

      expect(spy.callCount).to.be.equal(0)
    })

    it("should scroll to a target named 'top' and update the URL, when navigation isn't cancelled", async () => {
      const div = Div.create({text: '<a href="#top">link</a><div style="height: 200vh"></div><h1 id="top">target</h1><div style="height: 200vh"></div>'})
      const {view} = await display(div, null)
      const target = view.shadow_el.getElementById("top")
      expect_not_null(target)
      const hashchange = new Promise<HashChangeEvent>((resolve) => {
        window.addEventListener("hashchange", resolve, {once: true})
      })

      // Unlike click(), let the browser follow the link.
      link(view, 'a[href="#top"]').click()
      const event = await hashchange
      await paint()

      expect(new URL(event.newURL).hash).to.be.equal("#top")
      expect(window.location.hash).to.be.equal("#top")
      expect(window.scrollY).to.be.above(0)
      expect(abs(target.getBoundingClientRect().top)).to.be.below(1)
    })

    it("should leave links to other windows given by <base target> to the browser", async () => {
      const div = Div.create({text: '<a href="#target4">link</a><a href="#target4" target="_self">this window</a><h1 id="target4">target</h1>'})
      const {view} = await display(div, [200, 200])
      using spy = restorable(sinon.spy(Element.prototype, "scrollIntoView"))

      const base = document.createElement("base")
      base.target = "_blank"
      document.head.append(base)
      try {
        expect(click(link(view, "a:not([target])"))).to.be.false
        expect(spy.callCount).to.be.equal(0)
        expect(window.location.href).to.be.equal(url)

        // An explicit target takes precedence over <base target>.
        expect(click(link(view, 'a[target="_self"]'))).to.be.true
        expect(spy.callCount).to.be.equal(1)
      } finally {
        base.remove()
      }
    })

    it("should leave links to other documents given by <base href> to the browser", async () => {
      const div = Div.create({text: '<a href="#target5">link</a><h1 id="target5">target</h1>'})
      const {view} = await display(div, [200, 200])
      using spy = restorable(sinon.spy(Element.prototype, "scrollIntoView"))

      const base = document.createElement("base")
      base.href = "https://bokeh.org/"
      document.head.append(base)
      try {
        expect(click(link(view, 'a[href="#target5"]'))).to.be.false
        expect(spy.callCount).to.be.equal(0)
        expect(window.location.href).to.be.equal(url)
      } finally {
        base.remove()
      }
    })
  })

  describe("in issue #13981", () => {
    it("should respect font-family presentation attributes on SVG elements", async () => {
      const svg = `
        <svg xmlns="http://www.w3.org/2000/svg" width="200" height="100">
          <text id="courier-text" x="10" y="30" font-family="Courier">hello</text>
        </svg>
        <svg id="parent-font-svg" xmlns="http://www.w3.org/2000/svg" font-family="Courier" width="200" height="50">
          <text id="inherited-text" x="10" y="30">inherited</text>
        </svg>
      `
      const div = Div.create({text: svg, width: 200, height: 180})
      const {view} = await display(div, [220, 200])

      const courier_el = view.shadow_el.getElementById("courier-text")
      const inherited_el = view.shadow_el.getElementById("inherited-text")
      expect_not_null(courier_el)
      expect_not_null(inherited_el)

      const courier_font = getComputedStyle(courier_el).fontFamily
      const inherited_font = getComputedStyle(inherited_el).fontFamily

      expect(courier_font).to.match(/courier/i)
      expect(inherited_font).to.match(/courier/i)
    })

    it("should preserve default fonts on SVG text, pre, and form controls including inside foreignObject", async () => {
      const html = `
        <svg xmlns="http://www.w3.org/2000/svg" width="200" height="120">
          <text id="default-text" x="10" y="30">world</text>
          <foreignObject x="10" y="50" width="120" height="40">
            <button id="foreign-btn" type="button">btn</button>
          </foreignObject>
        </svg>
        <pre id="mono-pre">code</pre>
        <button id="form-btn" type="button">btn</button>
      `
      const div = Div.create({text: html, width: 200, height: 220})
      const {view} = await display(div, [220, 240])

      const default_el = view.shadow_el.getElementById("default-text")
      const foreign_btn_el = view.shadow_el.getElementById("foreign-btn")
      const pre_el = view.shadow_el.getElementById("mono-pre")
      const btn_el = view.shadow_el.getElementById("form-btn")
      expect_not_null(default_el)
      expect_not_null(foreign_btn_el)
      expect_not_null(pre_el)
      expect_not_null(btn_el)

      const host_font = getComputedStyle(view.el).fontFamily
      const default_font = getComputedStyle(default_el).fontFamily
      const foreign_btn_font = getComputedStyle(foreign_btn_el).fontFamily
      const pre_font = getComputedStyle(pre_el).fontFamily
      const btn_font = getComputedStyle(btn_el).fontFamily

      expect(default_font).to.be.equal(host_font)
      expect(btn_font).to.be.equal(host_font)
      expect(foreign_btn_font).to.be.equal(host_font)
      expect(pre_font).to.not.be.equal(host_font)
    })
  })
})
