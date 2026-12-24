import {expect} from "#framework/assertions"

import {LogTicker} from "@bokehjs/models/tickers/log_ticker"

describe("LogTicker Model", () => {

  describe("LogTicker get_ticks_no_defaults method", () => {

    // not finite range

    it("should return empty ticks when start/end is not finite", () => {
      const ticker = LogTicker.create()
      const ticks = ticker.get_ticks_no_defaults(NaN, NaN, NaN, 3)
      expect(ticks.major).to.be.equal([])
      expect(ticks.minor).to.be.equal([])
    })

    it("should return empty ticks when log(start) or log(end) not finite", () => {
      const ticker = LogTicker.create()
      const ticks = ticker.get_ticks_no_defaults(0, 100, NaN, 3)
      expect(ticks.major).to.be.equal([])
      expect(ticks.minor).to.be.equal([])
    })

    // short range (<2 base orders)

    it("should have three major ticks and zero minor ticks for short range", () => {
      const ticker = LogTicker.create({desired_num_ticks: 3, num_minor_ticks: 0})
      const ticks = ticker.get_ticks_no_defaults(1, 999, NaN, 3)
      expect(ticks.major).to.be.equal([1, 10, 100])
      expect(ticks.minor).to.be.equal([])
    })

    it("should include a tick on a decimal range end for short range", () => {
      const ticker = LogTicker.create({desired_num_ticks: 6, num_minor_ticks: 0})
      const ticks = ticker.get_ticks_no_defaults(0.1, 0.3, NaN, 6)
      expect(ticks.major[0]).to.be.equal(0.1)
      expect(ticks.major[ticks.major.length - 1]).to.be.equal(0.3)
    })

    it("should have three major ticks and three minor ticks for short range", () => {
      const ticker = LogTicker.create({desired_num_ticks: 3, num_minor_ticks: 1})
      const ticks = ticker.get_ticks_no_defaults(1, 999, NaN, 3)
      expect(ticks.major).to.be.equal([1, 10, 100])
      expect(ticks.minor).to.be.equal([1, 10, 100])
    })

    it("should have three major ticks and six minor ticks for short range", () => {
      const ticker = LogTicker.create({desired_num_ticks: 3, num_minor_ticks: 2})
      const ticks = ticker.get_ticks_no_defaults(1, 999, NaN, 3)
      expect(ticks.major).to.be.equal([1, 10, 100])
      expect(ticks.minor).to.be.equal([1, 5, 10, 50, 100, 500])
    })

    // long range (>=2 base orders)

    it("should have four major ticks and zero minor ticks for long range", () => {
      const ticker = LogTicker.create({num_minor_ticks: 0})
      const ticks = ticker.get_ticks_no_defaults(1, 1000, NaN, 4)
      expect(ticks.major).to.be.equal([1e0, 1e1, 1e2, 1e3])
      expect(ticks.minor).to.be.equal([])
    })

    it("should have four major ticks and four minor ticks for long range", () => {
      const ticker = LogTicker.create({num_minor_ticks: 1})
      const ticks = ticker.get_ticks_no_defaults(1, 1000, NaN, 4)
      expect(ticks.major).to.be.equal([1e0, 1e1, 1e2, 1e3])
      expect(ticks.minor).to.be.equal([1e0, 1e1, 1e2, 1e3])
    })

    it("should have four major ticks and seven minor ticks for long range", () => {
      const ticker = LogTicker.create({num_minor_ticks: 2})
      const ticks = ticker.get_ticks_no_defaults(1, 1000, NaN, 4)
      expect(ticks.major).to.be.equal([1e0, 1e1, 1e2, 1e3])
      expect(ticks.minor).to.be.equal([1e0, 5e0, 1e1, 5e1, 1e2, 5e2, 1e3])
    })

    it("should have correct default ticks for (1.0001, 1e3) range", () => {
      const ticker = LogTicker.create()
      const ticks = ticker.get_ticks_no_defaults(1.0001, 1e3, NaN, 4)
      expect(ticks.major).to.be.equal([1e1, 1e2, 1e3])
      expect(ticks.minor).to.be.equal([2, 4, 6, 8, 10, 20, 40, 60, 80, 100, 200, 400, 600, 800, 1000])
    })

    it("should use log ticks for exact two-decade ranges", () => {
      const ticker = LogTicker.create({num_minor_ticks: 0})
      const ranges: [number, number, number[]][] = [
        [10, 1000, [10, 100, 1000]],
        [0.01, 1, [0.01, 0.1, 1]],
        [0.1, 10, [0.1, 1, 10]],
      ]
      for (const [low, high, expected] of ranges) {
        const ticks = ticker.get_ticks_no_defaults(low, high, NaN, 4)
        expect(ticks.major).to.be.equal(expected)
      }
    })

    it("should use linear ticks for a range just below two decades", () => {
      const ticker = LogTicker.create({num_minor_ticks: 0})
      const ticks = ticker.get_ticks_no_defaults(20, 1800, NaN, 4)
      expect(ticks.major).to.be.equal([500, 1000, 1500])
    })

    it("should use log ticks for exact two-decade ranges with base 2", () => {
      const ticker = LogTicker.create({base: 2, num_minor_ticks: 0})
      const ticks = ticker.get_ticks_no_defaults(2**4, 2**6, NaN, 4)
      expect(ticks.major).to.be.equal([2**4, 2**5, 2**6])
    })

    // range below 1

    it("should have correct default ticks for (1e-8, 1e-6) range", () => {
      const ticker = LogTicker.create()
      const ticks = ticker.get_ticks_no_defaults(1e-8, 1e-6, NaN, 4)
      expect(ticks.major).to.be.equal([1e-8, 1e-7, 1e-6])
    })

    it("should have correct default ticks for (9e-3, 1e2) range", () => {
      const ticker = LogTicker.create()
      const ticks = ticker.get_ticks_no_defaults(9e-3, 1e2, NaN, 4)
      expect(ticks.major).to.be.equal([1e-2, 1e-1, 1e0, 1e1, 1e2])
    })
  })
})
