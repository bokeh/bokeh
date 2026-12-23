import {expect} from "#framework/assertions"

import {range} from "@bokehjs/core/util/array"
import {AdaptiveTicker} from "@bokehjs/models/tickers/adaptive_ticker"
import {CompositeTicker} from "@bokehjs/models/tickers/composite_ticker"
import {MonthsTicker} from "@bokehjs/models/tickers/months_ticker"

describe("CompositeTicker Model", () => {

  describe("CompositeTicker get_best_ticker method", () => {

    const composite_ticker = () => {
      return CompositeTicker.create({
        tickers: [
          AdaptiveTicker.create({base: 10, min_interval: 0, max_interval: 5e2}),
          AdaptiveTicker.create({base: 60, min_interval: 1e3, max_interval: 3e4}),
          AdaptiveTicker.create({base: 24, min_interval: 3.6e6, max_interval: 4.32e7}),
        ],
      })
    }

    it("should return the first ticker", () => {
      const ticker = composite_ticker()
      const best_ticker = ticker.get_best_ticker(0, 1e2, 5) // 100ms range
      expect(best_ticker).to.be.instanceof(AdaptiveTicker)
      expect((best_ticker as AdaptiveTicker).base).to.be.equal(10)
    })

    it("should return the second ticker", () => {
      const ticker = composite_ticker()
      const best_ticker = ticker.get_best_ticker(1, 1e4, 5) // ten second range
      expect(best_ticker).to.be.instanceof(AdaptiveTicker)
      expect((best_ticker as AdaptiveTicker).base).to.be.equal(60)
    })

    it("should return the third ticker", () => {
      const ticker = composite_ticker()
      const best_ticker = ticker.get_best_ticker(1, 6e5, 5) // ten minute range
      expect(best_ticker).to.be.instanceof(AdaptiveTicker)
      expect((best_ticker as AdaptiveTicker).base).to.be.equal(24)
    })

    it("should raise a clear error if no configured ticker covers the range", () => {
      const ticker = CompositeTicker.create({
        tickers: [MonthsTicker.create({months: range(0, 12)})],
      })
      // one day is well below the interval of the only configured ticker
      const one_day = 24 * 60 * 60 * 1000
      expect(() => ticker.get_ticks_no_defaults(0, one_day, 0, 5, 0)).to.throw(Error, /none of the configured tickers is suitable/)
    })

    it("should return the first ticker if start/end are NaNs", () => {
      const ticker = composite_ticker()
      const best_ticker = ticker.get_best_ticker(NaN, NaN, 5)
      expect(best_ticker).to.be.instanceof(AdaptiveTicker)
      expect((best_ticker as AdaptiveTicker).base).to.be.equal(10)
    })
  })
})
