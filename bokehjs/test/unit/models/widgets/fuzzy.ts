import {expect} from "#framework/assertions"

import type {FuzzyProblem} from "@bokehjs/models/widgets/fuzzy"
import {fuzzy_match, bonus_of, SCORE_MAX, SCORE_MIN} from "@bokehjs/models/widgets/fuzzy"

function problem(term: string, text: string): FuzzyProblem {
  return {
    n: term.length,
    m: text.length,
    matches: (i, j) => term[i] == text[j],
    bonus: (j) => bonus_of(j == 0 ? null : text[j - 1], text[j]),
  }
}

describe("models/widgets/fuzzy module", () => {
  describe("bonus_of()", () => {
    it("should prefer the start of a text, then starts of words, then capitals", () => {
      const start = bonus_of(null, "a")
      const word = bonus_of(" ", "a")
      const capital = bonus_of("a", "B")
      const dot = bonus_of(".", "a")
      const other = bonus_of("a", "b")
      expect(start > word && word > capital && capital > dot && dot > other).to.be.true
      expect(bonus_of("-", "a")).to.be.equal(word)
      expect(bonus_of("(", "a")).to.be.equal(word)
      expect(other).to.be.equal(0)
    })
  })

  describe("fuzzy_match()", () => {
    it("should return null if the term doesn't match", () => {
      expect(fuzzy_match(problem("ba", "abc"))).to.be.null
      expect(fuzzy_match(problem("abcd", "abc"))).to.be.null
    })

    it("should score an empty term as 0", () => {
      expect(fuzzy_match(problem("", "abc"))).to.be.equal({score: 0, positions: []})
    })

    it("should score a text equal to the term best", () => {
      expect(fuzzy_match(problem("abc", "abc"))).to.be.equal({score: SCORE_MAX, positions: [0, 1, 2]})
    })

    it("should not score texts that are too long, but still match them", () => {
      const text = `a${"x".repeat(2000)}b`
      expect(fuzzy_match(problem("ab", text))).to.be.equal({score: SCORE_MIN, positions: [0, 2001]})
    })

    it("should score consecutive matches better than gaps", () => {
      const consecutive = fuzzy_match(problem("ab", "xabx"))!.score
      const gap = fuzzy_match(problem("ab", "xaxb"))!.score
      expect(consecutive > gap).to.be.true
    })

    it("should score shorter gaps better", () => {
      const short = fuzzy_match(problem("ab", "axb"))!.score
      const long = fuzzy_match(problem("ab", "axxxb"))!.score
      expect(short > long).to.be.true
    })

    it("should only compute the score when positions aren't needed", () => {
      const {score} = fuzzy_match(problem("ab", "xaxb"))!
      expect(fuzzy_match(problem("ab", "xaxb"), false)).to.be.equal({score, positions: []})
    })
  })
})
