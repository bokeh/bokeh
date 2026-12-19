import {expect, expect_not_null} from "#framework/assertions"

import {DropPane, resolve_position} from "@bokehjs/core/util/panes"
import type {DropPaneProps} from "@bokehjs/core/util/panes"
import {div} from "@bokehjs/core/dom"
import {paint} from "@bokehjs/core/util/defer"

import {h, render} from "preact"

describe("core/util/panes module", () => {
  describe("should support resolve_position()", () => {
    const viewport = {width: 1000, height: 800}
    const pane = {width: 300, height: 200}

    it("with explicit placement and alignment", () => {
      const anchor = {left: 900, top: 700, right: 950, bottom: 730}
      expect(resolve_position(anchor, pane, viewport, "below", "start")).to.be.equal({placement: "below", align: "start"})
      expect(resolve_position(anchor, pane, viewport, "above", "end")).to.be.equal({placement: "above", align: "end"})
    })

    it("placing below when the pane fits there", () => {
      const anchor = {left: 0, top: 500, right: 100, bottom: 530}
      expect(resolve_position(anchor, pane, viewport, "auto", "auto").placement).to.be.equal("below")
    })

    it("placing above when it doesn't fit below and there is more room above", () => {
      const anchor = {left: 0, top: 650, right: 100, bottom: 680}
      expect(resolve_position(anchor, pane, viewport, "auto", "auto").placement).to.be.equal("above")
    })

    it("placing below when it fits neither below nor above, but there is more room below", () => {
      const anchor = {left: 0, top: 150, right: 100, bottom: 180}
      const tall = {width: 300, height: 700}
      expect(resolve_position(anchor, tall, viewport, "auto", "auto").placement).to.be.equal("below")
    })

    it("aligning to the end when the pane would overflow on the right", () => {
      const anchor = {left: 800, top: 0, right: 950, bottom: 30}
      expect(resolve_position(anchor, pane, viewport, "auto", "auto").align).to.be.equal("end")
    })

    it("aligning to the start when the pane fits on the right", () => {
      const anchor = {left: 600, top: 0, right: 750, bottom: 30}
      expect(resolve_position(anchor, pane, viewport, "auto", "auto").align).to.be.equal("start")
    })
  })

  describe("should support DropPane", () => {
    async function mount(anchor_style: Partial<CSSStyleDeclaration>, props: Partial<DropPaneProps>): Promise<{pane: HTMLElement, dispose: () => void}> {
      const anchor = div({style: {position: "fixed", width: "100px", height: "30px"}})
      Object.assign(anchor.style, anchor_style)
      document.body.append(anchor)
      const pane_props: DropPaneProps = {
        open: true,
        on_dismiss: () => {},
        style: {position: "absolute", width: "300px", height: "200px"},
        ...props,
      }
      render(h(DropPane, pane_props), anchor)
      await paint()
      const pane = anchor.firstElementChild
      expect_not_null(pane)
      return {
        pane: pane as HTMLElement,
        dispose() {
          render(null, anchor)
          anchor.remove()
        },
      }
    }

    it("which places the pane below its anchor", async () => {
      const {pane, dispose} = await mount({top: "0px", left: "0px"}, {placement: "auto", align: "auto"})
      try {
        expect(pane.dataset.placement).to.be.equal("below")
        expect(pane.dataset.align).to.be.equal("start")
        expect([pane.style.top, pane.style.bottom]).to.be.equal(["100%", "auto"])
        expect([pane.style.left, pane.style.right]).to.be.equal(["0px", "auto"])
      } finally {
        dispose()
      }
    })

    it("which places the pane above its anchor at the bottom of the viewport", async () => {
      const {pane, dispose} = await mount({bottom: "0px", right: "0px"}, {placement: "auto", align: "auto"})
      try {
        expect(pane.dataset.placement).to.be.equal("above")
        expect(pane.dataset.align).to.be.equal("end")
        expect([pane.style.top, pane.style.bottom]).to.be.equal(["auto", "100%"])
        expect([pane.style.left, pane.style.right]).to.be.equal(["auto", "0px"])
        const pane_rect = pane.getBoundingClientRect()
        const anchor_rect = pane.parentElement!.getBoundingClientRect()
        expect(pane_rect.bottom).to.be.equal(anchor_rect.top)
        expect(pane_rect.right).to.be.equal(anchor_rect.right)
      } finally {
        dispose()
      }
    })

    it("which doesn't position the pane without placement", async () => {
      const {pane, dispose} = await mount({bottom: "0px", left: "0px"}, {})
      try {
        expect(pane.dataset.placement).to.be.undefined
        expect([pane.style.top, pane.style.bottom]).to.be.equal(["", ""])
      } finally {
        dispose()
      }
    })

    it("which doesn't position a closed pane", async () => {
      const {pane, dispose} = await mount({bottom: "0px", left: "0px"}, {open: false, placement: "auto"})
      try {
        expect(pane.style.display).to.be.equal("none")
        expect(pane.dataset.placement).to.be.undefined
      } finally {
        dispose()
      }
    })

    it("which dismisses only the last opened pane with Escape", async () => {
      const dismissed: string[] = []
      const el = div()
      document.body.append(el)
      const panes = (inner_open: boolean) => h(DropPane, {open: true, on_dismiss: () => dismissed.push("outer")},
        h(DropPane, {open: inner_open, on_dismiss: () => dismissed.push("inner")}),
      )
      try {
        // the inner pane is opened after the outer one, e.g. a menu in a pane
        render(panes(false), el)
        await paint()
        render(panes(true), el)
        await paint()
        const escape = () => document.dispatchEvent(new KeyboardEvent("keydown", {key: "Escape"}))
        escape()
        expect(dismissed).to.be.equal(["inner"])
        render(panes(false), el)
        await paint()
        escape()
        expect(dismissed).to.be.equal(["inner", "outer"])
        // Escape that was already handled, e.g. cancelled a gesture in the pane
        render(panes(false), el)
        await paint()
        const handled = new KeyboardEvent("keydown", {key: "Escape", cancelable: true})
        handled.preventDefault()
        document.dispatchEvent(handled)
        expect(dismissed).to.be.equal(["inner", "outer"])
      } finally {
        render(null, el)
        el.remove()
      }
    })
  })
})
