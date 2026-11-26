import {expect} from "#framework/assertions"

import {ValuePrinter, abbreviate_id} from "@bokehjs/models/ui/printers"
import {Document} from "@bokehjs/document"
import {Range1d} from "@bokehjs/models/ranges/range1d"

import {render} from "preact"

describe("models/ui/printers module", () => {
  describe("ValuePrinter", () => {
    function to_text(obj: unknown): string {
      const el = document.createElement("div")
      render(new ValuePrinter().to_html(obj), el)
      return el.textContent
    }

    it("should support models", () => {
      const range = Range1d.create()
      expect(to_text(range)).to.be.equal(`Range1d("${range.id}")`)
    })

    it("should abbreviate long model IDs", () => {
      expect(abbreviate_id("p1006")).to.be.equal("p1006")
      expect(abbreviate_id("17C0661BC33341E59A559C6B0E6AFDB7")).to.be.equal("17C0\u2026FDB7")
      expect(abbreviate_id("6b0d0c2e-5c7a-4b4f-9a35-0d9e8f6c1a2b")).to.be.equal("6b0d\u20261a2b")

      const range = Range1d.create()
      const uuid = "17C0661BC33341E59A559C6B0E6AFDB7"
      const el = document.createElement("div")
      render(new ValuePrinter().model_id(uuid), el)
      expect(el.textContent).to.be.equal('"17C0\u2026FDB7"')
      expect(el.querySelector("[title]")?.getAttribute("title")).to.be.equal(uuid)
      expect(to_text(range)).to.be.equal(`Range1d("${range.id}")`) // short IDs in tests
    })

    it("should support documents", () => {
      expect(to_text(new Document())).to.be.equal("Document")
    })

    it("should print repeated objects as many times as they appear", () => {
      const range = Range1d.create()
      const ref = `Range1d("${range.id}")`

      // use the same printer for all values
      const printer = new ValuePrinter()
      function print(obj: unknown): string {
        const el = document.createElement("div")
        render(printer.to_html(obj), el)
        return el.textContent
      }

      expect(print([range, range])).to.be.equal(`[${ref}, ${ref}]`)
      expect(print(range)).to.be.equal(ref)
    })

    it("should print circular references as circular", () => {
      const obj: {[key: string]: unknown} = {}
      obj.self = obj
      expect(to_text(obj)).to.be.equal("{$self: circular}")
    })
  })
})
