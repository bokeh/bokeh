import {expect} from "#framework/assertions"

import {CompletionsList, filter_completions, match_completion} from "@bokehjs/models/widgets/completions"

describe("models/widgets/completions module", () => {
  describe("filter_completions()", () => {
    const completions = ["Apple", "apricot", "banana", "pineapple"]

    it("should match substrings case-sensitively by default", () => {
      expect(filter_completions(completions, "ap")).to.be.equal(["apricot", "pineapple"])
    })

    it("should support case_sensitive=false", () => {
      expect(filter_completions(completions, "ap", {case_sensitive: false})).to.be.equal(["Apple", "apricot", "pineapple"])
    })

    it("should support search_strategy='includes'", () => {
      const options = {case_sensitive: false, search_strategy: "includes"} as const
      expect(filter_completions(completions, "app", options)).to.be.equal(["Apple", "pineapple"])
    })

    it("should support search_strategy='ends_with'", () => {
      expect(filter_completions(completions, "pple", {search_strategy: "ends_with"})).to.be.equal(["Apple", "pineapple"])
      expect(filter_completions(completions, "APPLE", {search_strategy: "ends_with"})).to.be.equal([])
      expect(filter_completions(completions, "APPLE", {search_strategy: "ends_with", case_sensitive: false})).to.be.equal(["Apple", "pineapple"])
    })

    it("should support search_strategy='regex'", () => {
      const options = {search_strategy: "regex"} as const
      expect(filter_completions(completions, "^a|e$", options)).to.be.equal(["Apple", "apricot", "pineapple"])
      expect(filter_completions(completions, "an{2}|ot$", options)).to.be.equal(["apricot"])
      expect(filter_completions(completions, "^a", {...options, case_sensitive: false})).to.be.equal(["Apple", "apricot"])
    })

    it("should match invalid regular expressions literally with search_strategy='regex'", () => {
      const options = {search_strategy: "regex"} as const
      expect(filter_completions(["f(x)", "f(y)", "g(x)"], "f(", options)).to.be.equal(["f(x)", "f(y)"])
      expect(filter_completions(["a[1", "a1"], "a[", options)).to.be.equal(["a[1"])
    })

    it("should support max_completions", () => {
      const options = {search_strategy: "includes", max_completions: 2} as const
      expect(filter_completions(completions, "a", options)).to.be.equal(["apricot", "banana"])
    })

    it("should match everything with an empty term", () => {
      for (const search_strategy of ["includes", "starts_with", "ends_with", "regex"] as const) {
        expect(filter_completions(completions, "", {search_strategy})).to.be.equal(completions)
      }
    })

    describe("with search_strategy='fuzzy'", () => {
      const fuzzy = {search_strategy: "fuzzy", case_sensitive: false} as const
      const cities = ["Seattle", "San Francisco", "Santa Fe", "Salt Lake City", "Atlanta", "Los Angeles"]

      it("should match characters in order, but not necessarily consecutive", () => {
        expect(filter_completions(cities, "sf", fuzzy)).to.be.equal(["Santa Fe", "San Francisco"])
        expect(filter_completions(cities, "ef", fuzzy)).to.be.equal([])
      })

      it("should rank matches at the starts of words first", () => {
        // Other matches are ranked by the lengths of gaps, i.e. characters skipped.
        expect(filter_completions(cities, "an", fuzzy)).to.be.equal(["Los Angeles", "Atlanta", "Santa Fe", "San Francisco"])
        expect(filter_completions(["foobar", "fooBar"], "fb", fuzzy)).to.be.equal(["fooBar", "foobar"])
      })

      it("should rank equal completions first", () => {
        expect(filter_completions(["Paris Hilton", "Paris"], "paris", fuzzy)).to.be.equal(["Paris", "Paris Hilton"])
      })

      it("should keep the order of equally good matches", () => {
        expect(filter_completions(["xa", "ya", "za"], "a", fuzzy)).to.be.equal(["xa", "ya", "za"])
        expect(filter_completions(cities, "", fuzzy)).to.be.equal(cities)
      })

      it("should apply max_completions after ranking", () => {
        expect(filter_completions(cities, "an", {...fuzzy, max_completions: 1})).to.be.equal(["Los Angeles"])
      })

      it("should respect case_sensitive and ignore_diacritics", () => {
        expect(filter_completions(cities, "sf", {search_strategy: "fuzzy"})).to.be.equal([])
        expect(filter_completions(cities, "SF", {search_strategy: "fuzzy"})).to.be.equal(["Santa Fe", "San Francisco"])
        expect(filter_completions(["Łódź", "Lodz"], "ldz", {...fuzzy, ignore_diacritics: false})).to.be.equal(["Lodz"])
        expect(filter_completions(["Łódź", "Lodz"], "ldz", fuzzy)).to.be.equal(["Łódź", "Lodz"])
        expect(filter_completions(["Łódź", "Lodz"], "łdz", fuzzy)).to.be.equal(["Łódź"])
      })
    })

    it("should support characters outside of the BMP with search_strategy='fuzzy'", () => {
      const options = {search_strategy: "fuzzy"} as const
      expect(filter_completions(["😀"], "😀", options)).to.be.equal(["😀"])
      expect(filter_completions(["a😀b", "a😁b"], "a😀", options)).to.be.equal(["a😀b"])
      expect(filter_completions(["😀 abc"], "ac", options)).to.be.equal(["😀 abc"])
      expect(match_completion("a😀b", "😀b", options)).to.be.equal([[1, 4]])
    })

    it("should match the final sigma with other sigmas with case_sensitive=false", () => {
      // "ΟΣ".toLowerCase() is "ος", but "ΟΣΑ".toLowerCase() is "οσα"
      for (const ignore_diacritics of [false, true]) {
        for (const search_strategy of ["includes", "starts_with", "regex", "fuzzy"] as const) {
          const options = {case_sensitive: false, ignore_diacritics, search_strategy}
          for (const term of ["ΟΣ", "οσ", "ος"]) {
            const matched = filter_completions(["ΟΣ", "ΟΣΑ", "ος", "ΟΑ"], term, options)
            expect(new Set(matched)).to.be.equal(new Set(["ΟΣ", "ΟΣΑ", "ος"]))
          }
        }
      }
      expect(filter_completions(["ΟΔΟΣ"], "ος", {case_sensitive: false, search_strategy: "ends_with"})).to.be.equal(["ΟΔΟΣ"])
      expect(filter_completions(["ος", "οσ"], "ος", {case_sensitive: true})).to.be.equal(["ος"])
      expect(match_completion("ΟΣΑ", "ΟΣ", {case_sensitive: false, search_strategy: "fuzzy"})).to.be.equal([[0, 2]])
    })

    describe("with ignore_diacritics=true", () => {
      const completions = ["Łódź", "Lodz", "Pieśń", "Piesn", "Kraków"]

      it("should match letters with diacritics with letters without them", () => {
        const options = {ignore_diacritics: true} as const
        expect(filter_completions(completions, "Lodz", options)).to.be.equal(["Łódź", "Lodz"])
        expect(filter_completions(completions, "Pies", options)).to.be.equal(["Pieśń", "Piesn"])
      })

      it("should match letters with diacritics only with the same letters", () => {
        const options = {ignore_diacritics: true} as const
        expect(filter_completions(completions, "Łodz", options)).to.be.equal(["Łódź"])
        expect(filter_completions(completions, "Pieś", options)).to.be.equal(["Pieśń"])
      })

      it("should match letters with diacritics with letters without them by default", () => {
        expect(filter_completions(completions, "Lodz")).to.be.equal(["Łódź", "Lodz"])
      })

      it("should not match letters with diacritics with letters without them with ignore_diacritics=false", () => {
        expect(filter_completions(completions, "Lodz", {ignore_diacritics: false})).to.be.equal(["Lodz"])
      })

      it("should respect case_sensitive", () => {
        expect(filter_completions(completions, "lodz", {ignore_diacritics: true})).to.be.equal([])
        expect(filter_completions(completions, "lodz", {ignore_diacritics: true, case_sensitive: false})).to.be.equal(["Łódź", "Lodz"])
        expect(filter_completions(completions, "łÓdŹ", {ignore_diacritics: true, case_sensitive: false})).to.be.equal(["Łódź"])
      })

      it("should support all search strategies", () => {
        const options = {ignore_diacritics: true, case_sensitive: false} as const
        expect(filter_completions(completions, "kra", {...options, search_strategy: "starts_with"})).to.be.equal(["Kraków"])
        expect(filter_completions(completions, "kow", {...options, search_strategy: "ends_with"})).to.be.equal(["Kraków"])
        expect(filter_completions(completions, "esn", {...options, search_strategy: "includes"})).to.be.equal(["Pieśń", "Piesn"])
        expect(filter_completions(completions, "^l.dz$", {...options, search_strategy: "regex"})).to.be.equal(["Łódź", "Lodz"])
        expect(filter_completions(completions, "^łódź$", {...options, search_strategy: "regex"})).to.be.equal(["Łódź"])
      })

      it("should match decomposed completions", () => {
        const options = {ignore_diacritics: true} as const
        expect(filter_completions(["Pies\u0301n\u0301"], "Piesn", options)).to.be.equal(["Pies\u0301n\u0301"])
        expect(filter_completions(["Pies\u0301n\u0301"], "Pieśń", options)).to.be.equal(["Pies\u0301n\u0301"])
      })
    })
  })

  describe("match_completion()", () => {
    it("should find the matching prefix with search_strategy='starts_with'", () => {
      const options = {search_strategy: "starts_with"} as const
      expect(match_completion("apricot", "apr", options)).to.be.equal([[0, 3]])
      expect(match_completion("Apricot", "apr", options)).to.be.null
      expect(match_completion("Apricot", "apr", {...options, case_sensitive: false})).to.be.equal([[0, 3]])
    })

    it("should find the first matching substring with search_strategy='includes'", () => {
      const options = {case_sensitive: false, search_strategy: "includes"} as const
      expect(match_completion("Pineapple", "APP", options)).to.be.equal([[4, 7]])
      expect(match_completion("Pineapple", "pear", options)).to.be.null
    })

    it("should find the matching suffix with search_strategy='ends_with'", () => {
      const options = {case_sensitive: false, search_strategy: "ends_with"} as const
      expect(match_completion("Pineapple", "APPLE", options)).to.be.equal([[4, 9]])
      expect(match_completion("Pineapple", "pine", options)).to.be.null
    })

    it("should find the first match of a regular expression with search_strategy='regex'", () => {
      const options = {search_strategy: "regex"} as const
      expect(match_completion("Pineapple", "p+l", options)).to.be.equal([[5, 8]])
      expect(match_completion("Pineapple", "P.N", {...options, case_sensitive: false})).to.be.equal([[0, 3]])
      expect(match_completion("Pineapple", "x", options)).to.be.null
      expect(match_completion("Pineapple", "x*", options)).to.be.equal([])
      expect(match_completion("f(x)", "(x", options)).to.be.equal([[1, 3]])
    })

    it("should find the matching part when changing case changes the length", () => {
      // "İ".toLowerCase() is "i̇", i.e. two code units
      const options = {case_sensitive: false, search_strategy: "includes"} as const
      expect(match_completion("İstanbul", "stan", options)).to.be.equal([[1, 5]])
    })

    it("should find the best matching characters with search_strategy='fuzzy'", () => {
      const options = {search_strategy: "fuzzy", case_sensitive: false} as const
      // Starts of words rather than the first characters matching.
      expect(match_completion("Salt Lake City", "slc", options)).to.be.equal([[0, 1], [5, 6], [10, 11]])
      expect(match_completion("San Jose", "sj", options)).to.be.equal([[0, 1], [4, 5]])
      // Consecutive characters rather than the first characters matching.
      expect(match_completion("Toronto", "on", options)).to.be.equal([[3, 5]])
      expect(match_completion("London", "lndn", options)).to.be.equal([[0, 1], [2, 4], [5, 6]])
      expect(match_completion("London", "x", options)).to.be.null
      expect(match_completion("London", "", options)).to.be.equal([])
    })

    it("should find the matching characters with search_strategy='fuzzy' and ignore_diacritics=true", () => {
      const options = {search_strategy: "fuzzy", case_sensitive: false, ignore_diacritics: true} as const
      expect(match_completion("Łódź", "ldz", options)).to.be.equal([[0, 1], [2, 4]])
      expect(match_completion("Pies\u0301n\u0301", "psn", options)).to.be.equal([[0, 1], [3, 7]])
    })

    it("should find the matching part of the completion with ignore_diacritics=true", () => {
      const options = {ignore_diacritics: true, case_sensitive: false} as const
      expect(match_completion("Łódź", "od", {...options, search_strategy: "includes"})).to.be.equal([[1, 3]])
      expect(match_completion("Pieśń", "sn", {...options, search_strategy: "ends_with"})).to.be.equal([[3, 5]])
      // Combining marks belong to the characters they follow.
      expect(match_completion("Pies\u0301n\u0301", "sn", {...options, search_strategy: "ends_with"})).to.be.equal([[3, 7]])
      expect(match_completion("İstanbul", "stan", {...options, search_strategy: "includes"})).to.be.equal([[1, 5]])
      expect(match_completion("Łódź", "o.z", {...options, search_strategy: "regex"})).to.be.equal([[1, 4]])
    })
  })

  describe("CompletionsList", () => {
    it("should show non-empty completions and hide empty ones", () => {
      const list = new CompletionsList("menu")
      list.update(["a", "b"])
      expect(list.open.value).to.be.true
      expect(list.active.value).to.be.equal("a")
      list.update([])
      expect(list.open.value).to.be.false
      expect(list.active.value).to.be.null
    })

    it("should navigate within bounds and reset the highlight when completions change", () => {
      const list = new CompletionsList("menu")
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
      const list = new CompletionsList("menu")
      expect(list.navigate("ArrowDown")).to.be.false
      expect(list.navigate("Escape")).to.be.false
    })

    it("should expose the ID of the active option", () => {
      const list = new CompletionsList("menu")
      list.update(["a", "b"])
      list.navigate("ArrowDown")
      expect(list.active_id.value).to.be.equal("menu-option-1")
      list.hide()
      expect(list.active_id.value).to.be.null
    })
  })
})
