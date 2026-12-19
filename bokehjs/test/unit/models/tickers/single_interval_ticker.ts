import {expect} from "#framework/assertions"

import {SingleIntervalTicker} from "@bokehjs/models/tickers/single_interval_ticker"
import {Range1d} from "@bokehjs/models/ranges/range1d"

describe("SingleIntervalTicker Model", () => {

  describe("SingleIntervalTicker get_interval method", () => {

    it("should return interval property if set", () => {
      const ticker = SingleIntervalTicker.create({interval: 10})
      const interval = ticker.get_interval(0, 10, 11)
      expect(interval).to.be.equal(10)
    })

    it("should throw if interval property is not set", () => {
      const ticker = SingleIntervalTicker.create()
      expect(() => ticker.get_interval(0, 10, 11)).to.throw()
    })
  })

  describe("SingleIntervalTicker get_ticks method", () => {

    const range = Range1d.create({start: 0, end: 1})

    it("should include a tick on a decimal range end", () => {
      const ticker = SingleIntervalTicker.create({interval: 0.05, num_minor_ticks: 0})
      const {major} = ticker.get_ticks(0, 0.3, range, NaN)
      expect(major.length).to.be.equal(7)
      expect(major[6]).to.be.equal(0.3)
    })

    it("should include a tick on a decimal range start", () => {
      const ticker = SingleIntervalTicker.create({interval: 0.1, num_minor_ticks: 0})
      const {major} = ticker.get_ticks(0.7, 1.2, range, NaN)
      expect(major.length).to.be.equal(6)
      expect(major[0]).to.be.equal(0.7)
      expect(major[5]).to.be.equal(1.2)
    })

    it("should include both ends of ranges that are whole multiples of the interval", () => {
      const missing: string[] = []
      for (const [interval, decimals] of [[0.5, 1], [0.2, 1], [0.1, 1], [0.05, 2], [0.02, 2], [0.01, 2], [0.001, 3]]) {
        const ticker = SingleIntervalTicker.create({interval, num_minor_ticks: 0})
        for (let k = 1; k <= 100; k++) {
          const end = Number((k*interval).toFixed(decimals))
          const {major} = ticker.get_ticks(0, end, range, NaN)
          if (major.length != k + 1 || major[0] != 0 || major[k] != end) {
            missing.push(`0..${end}`)
          }
          const {major: negative} = ticker.get_ticks(-end, 0, range, NaN)
          if (negative.length != k + 1 || negative[0] != -end) {
            missing.push(`${-end}..0`)
          }
        }
      }
      expect(missing).to.be.equal([])
    })

    it("should include minor ticks up to a decimal range end", () => {
      const ticker = SingleIntervalTicker.create({interval: 0.1, num_minor_ticks: 2})
      const {minor} = ticker.get_ticks(0, 0.7, range, NaN)
      expect(minor.length).to.be.equal(15)
      expect(minor[14]).to.be.equal(0.7)
    })

    it("should keep distinct ticks at large offsets", () => {
      const ticker = SingleIntervalTicker.create({interval: 0.25, num_minor_ticks: 0})
      const {major} = ticker.get_ticks(1e15, 1e15 + 1, range, NaN)
      expect(major.map((tick) => tick - 1e15)).to.be.equal([0, 0.25, 0.5, 0.75, 1])
    })

    it("should not snap ticks across zero when the bound is a near-zero float artifact", () => {
      // `start + width` arithmetic can place a bound a few ulps away from zero (e.g. -2.8e-17).
      // The 0 tick is outside such a range, so it is dropped rather than snapped to a -0 or
      // 2.8e-17 tick.
      const ticker = SingleIntervalTicker.create({interval: 0.1, num_minor_ticks: 0})
      const {major: below} = ticker.get_ticks(-0.7, -2.8e-17, range, NaN)
      expect(below.length).to.be.equal(7)
      expect(below[6]).to.be.equal(-0.1)
      const {major: above} = ticker.get_ticks(2.8e-17, 0.7, range, NaN)
      expect(above.length).to.be.equal(7)
      expect(above[0]).to.be.equal(0.1)
      expect(above[6]).to.be.equal(0.7)
    })

    it("should keep a tick on a zero bound", () => {
      const ticker = SingleIntervalTicker.create({interval: 0.1, num_minor_ticks: 0})
      const {major} = ticker.get_ticks(-0.3, 0, range, NaN)
      expect(major.length).to.be.equal(4)
      expect(Object.is(major[3], 0)).to.be.true
    })

    it("should not add ticks outside of the range", () => {
      const ticker = SingleIntervalTicker.create({interval: 0.1, num_minor_ticks: 0})
      const {major} = ticker.get_ticks(0.05, 0.29, range, NaN)
      expect(major.length).to.be.equal(2)
    })
  })
})
