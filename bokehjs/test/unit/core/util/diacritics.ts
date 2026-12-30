import {expect} from "#framework/assertions"
import {strip_diacritics} from "@bokehjs/core/util/diacritics"

describe("core/util/diacritics module", () => {
  describe("strip_diacritics()", () => {
    it("should remove combining marks", () => {
      expect(strip_diacritics("Pieśń")).to.be.equal("Piesn")
      expect(strip_diacritics("Kraków")).to.be.equal("Krakow")
      expect(strip_diacritics("Crème brûlée")).to.be.equal("Creme brulee")
      expect(strip_diacritics("İstanbul")).to.be.equal("Istanbul")
    })

    it("should remove combining marks of decomposed text", () => {
      expect(strip_diacritics("Pieśń")).to.be.equal("Piesn")
    })

    it("should map letters with diacritics that don't decompose to their base letters", () => {
      expect(strip_diacritics("Łódź")).to.be.equal("Lodz")
      expect(strip_diacritics("Đakovo")).to.be.equal("Dakovo")
      expect(strip_diacritics("Ørsted")).to.be.equal("Orsted")
      expect(strip_diacritics("Ħamrun")).to.be.equal("Hamrun")
    })

    it("should keep ligatures and other characters", () => {
      expect(strip_diacritics("Ærø")).to.be.equal("Æro")
      expect(strip_diacritics("Straße")).to.be.equal("Straße")
      expect(strip_diacritics("東京 2024!")).to.be.equal("東京 2024!")
    })
  })
})
