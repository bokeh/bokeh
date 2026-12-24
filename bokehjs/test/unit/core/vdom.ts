import {expect} from "#framework/assertions"

import {cls} from "@bokehjs/core/vdom"
import type {CSSClass} from "@bokehjs/core/vdom"
import type {SignalLike} from "preact"
import {signal, computed} from "@preact/signals"

describe("core/vdom module", () => {

  describe("cls() function", () => {

    it("should return undefined without classes", () => {
      expect(cls()).to.be.undefined
      expect(cls(null, undefined)).to.be.undefined
      expect(cls("", " ", [])).to.be.undefined
      expect(cls([null, ""])).to.be.undefined
    })

    it("should join classes", () => {
      expect(cls("a")).to.be.equal("a")
      expect(cls("a", "b", "c")).to.be.equal("a b c")
    })

    it("should skip null and undefined", () => {
      expect(cls(null, "a", undefined, "b")).to.be.equal("a b")
    })

    it("should split classes on whitespace", () => {
      expect(cls("a b")).to.be.equal("a b")
      expect(cls("  a \t b\nc  ")).to.be.equal("a b c")
    })

    it("should remove duplicates and keep the order of first occurrences", () => {
      expect(cls("b", "a", "b")).to.be.equal("b a")
      expect(cls("a b", "b c", "a")).to.be.equal("a b c")
    })

    it("should flatten arrays", () => {
      expect(cls(["a", "b"], "c", ["d"])).to.be.equal("a b c d")
      expect(cls(["a", null, "b c"], [undefined])).to.be.equal("a b c")
    })

    it("should support signal-like plain objects", () => {
      const like = (value: CSSClass): SignalLike<CSSClass> => {
        return {value, peek: () => value, subscribe: () => () => {}}
      }
      expect(cls(like("a"), like(null), like("b c"))).to.be.equal("a b c")
      expect(cls([like("a"), "b"])).to.be.equal("a b")
    })

    it("should support preact signals", () => {
      const a = signal<string | null>("a")
      const b = computed(() => a.value != null ? `${a.value} b` : null)
      expect(cls(a, "c")).to.be.equal("a c")
      expect(cls([b], "c")).to.be.equal("a b c")
      a.value = null
      expect(cls(a, b, "c")).to.be.equal("c")
    })
  })
})
