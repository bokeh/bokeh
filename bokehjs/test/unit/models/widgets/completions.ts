import {expect} from "#framework/assertions"

import {CompletionList, filter_completions} from "@bokehjs/models/widgets/completions"

describe("models/widgets/completions module", () => {
  describe("filter_completions()", () => {
    const completions = ["Apple", "apricot", "banana", "pineapple"]

    it("should match prefixes case-sensitively by default", () => {
      expect(filter_completions(completions, "ap")).to.be.equal(["apricot"])
    })

    it("should support case_sensitive=false", () => {
      expect(filter_completions(completions, "ap", {case_sensitive: false})).to.be.equal(["Apple", "apricot"])
    })

    it("should support search_strategy='includes'", () => {
      const options = {case_sensitive: false, search_strategy: "includes"} as const
      expect(filter_completions(completions, "app", options)).to.be.equal(["Apple", "pineapple"])
    })

    it("should support max_completions", () => {
      const options = {search_strategy: "includes", max_completions: 2} as const
      expect(filter_completions(completions, "a", options)).to.be.equal(["apricot", "banana"])
    })

    it("should match everything with an empty term", () => {
      expect(filter_completions(completions, "")).to.be.equal(completions)
    })
  })

  describe("CompletionList", () => {
    it("should show non-empty completions and hide empty ones", () => {
      const list = new CompletionList("menu")
      list.update(["a", "b"])
      expect(list.open.value).to.be.true
      expect(list.active.value).to.be.equal("a")
      list.update([])
      expect(list.open.value).to.be.false
      expect(list.active.value).to.be.null
    })

    it("should navigate within bounds and reset the highlight when completions change", () => {
      const list = new CompletionList("menu")
      list.update(["a", "b", "c"])
      expect(list.navigate("ArrowUp")).to.be.true
      expect(list.active.value).to.be.equal("a")
      list.navigate("ArrowDown")
      list.navigate("ArrowDown")
      list.navigate("ArrowDown")
      expect(list.active.value).to.be.equal("c")
      list.update(["a", "b"])
      expect(list.active.value).to.be.equal("a")
      expect(list.navigate("Escape")).to.be.true
      expect(list.open.value).to.be.false
    })

    it("should not consume keys when hidden", () => {
      const list = new CompletionList("menu")
      expect(list.navigate("ArrowDown")).to.be.false
      expect(list.navigate("Escape")).to.be.false
    })

    it("should expose the ID of the active option", () => {
      const list = new CompletionList("menu")
      list.update(["a", "b"])
      list.navigate("ArrowDown")
      expect(list.active_id.value).to.be.equal("menu-option-1")
      list.hide()
      expect(list.active_id.value).to.be.null
    })
  })
})
