import {expect} from "#framework/assertions"

import {clip_mercator, in_bounds, project_xy, project_xsys, wgs84_mercator} from "@bokehjs/core/util/projections"

describe("core/util/projections module", () => {

  describe("wgs84_mercator", () => {
    const {compute, invert} = wgs84_mercator

    it("preserves the sign of the antimeridian across repeated worlds", () => {
      for (const sign of [-1, 1]) {
        const edge = sign*20_037_508.342789244
        const lon = sign*180
        const lat = sign*85.0511287798066
        for (const multiple of [1, 3, 5, 11, 351]) {
          expect(compute(multiple*lon, lat)).to.be.similar([edge, edge], 1e-7)
          expect(invert(multiple*edge, edge)).to.be.similar([lon, lat], 1e-10)
        }
      }
    })

    it("wraps longitudes across the antimeridian in either direction", () => {
      for (const sign of [-1, 1]) {
        for (const worlds of [0, 1, 4]) {
          const lon = 181 + worlds*360
          const x = 20_148_827.833583 + worlds*40_075_016.68557849
          expect(compute(sign*lon, 0)).to.be.similar([-sign*19_926_188.851996, 0], 1e-6)
          expect(invert(sign*x, 0)).to.be.similar([-sign*179, 0], 1e-10)
        }
      }
    })

    it("projects beyond the tile extent and rejects latitudes at or beyond the poles", () => {
      expect(compute(0, 86)).to.be.similar([0, 21_396_567.252405], 1e-6)
      for (const lat of [-405, -91, -90, 90, 91, 405]) {
        expect(compute(12, lat)).to.be.equal([NaN, NaN])
      }
    })
  })

  describe("mercator_bounds() function", () => {

    it("should not clip valid longitudes", () => {
      expect(clip_mercator(-10018754, 10018754, "lon")).to.be.equal([-10018754, 10018754])
    })

    it("should clip invalid longitudes", () => {
      expect(clip_mercator(-20036376, 20036376, "lon")).to.be.equal([-20026376.39, 20026376.39])
    })

    it("should clip invalid longitude lower bound", () => {
      expect(clip_mercator(-20036376, 10018754, "lon")).to.be.equal([-20026376.39, 10018754])
    })

    it("should clip invalid longitude upper bound", () => {
      expect(clip_mercator(-10018754, 20036376, "lon")).to.be.equal([-10018754, 20026376.39])
    })

    it("should not clip valid latitudes", () => {
      expect(clip_mercator(-5621521, 5621521, "lat")).to.be.equal([-5621521, 5621521])
    })

    it("should clip invalid latitudes", () => {
      expect(clip_mercator(-20058966, 20058966, "lat")).to.be.equal([-20048966.10, 20048966.10])
    })

    it("should clip invalid latitude lower bound", () => {
      expect(clip_mercator(-20058966, 5621521, "lat")).to.be.equal([-20048966.10, 5621521])
    })

    it("should clip invalid latitude upper bound", () => {
      expect(clip_mercator(-5621521, 20058966, "lat")).to.be.equal([-5621521, 20048966.10])
    })
  })

  describe("in_bounds() function", () => {

    it("should reject value below lon lower bound", () => {
      expect(in_bounds(-181, "lon")).to.be.false
    })

    it("should reject value above lon upper bound", () => {
      expect(in_bounds(181, "lon")).to.be.false
    })

    it("should handle value within lon bound", () => {
      expect(in_bounds(0, "lon")).to.be.true
    })

    it("should reject value below lat lower bound", () => {
      expect(in_bounds(-91, "lat")).to.be.false
    })

    it("should reject value above lat upper bound", () => {
      expect(in_bounds(91, "lat")).to.be.false
    })

    it("should handle value within lat bound", () => {
      expect(in_bounds(0, "lat")).to.be.true
    })
  })

  describe("project_xy() function", () => {
    it("should handle NaNs and infinities", () => {
      expect(project_xy([NaN], [1])).to.be.equal([new Float64Array([NaN]), new Float64Array([NaN])])
      expect(project_xy([1], [NaN])).to.be.equal([new Float64Array([NaN]), new Float64Array([NaN])])
      expect(project_xy([NaN], [NaN])).to.be.equal([new Float64Array([NaN]), new Float64Array([NaN])])

      expect(project_xy([Infinity], [1])).to.be.equal([new Float64Array([NaN]), new Float64Array([NaN])])
      expect(project_xy([1], [Infinity])).to.be.equal([new Float64Array([NaN]), new Float64Array([NaN])])
      expect(project_xy([Infinity], [Infinity])).to.be.equal([new Float64Array([NaN]), new Float64Array([NaN])])

      expect(project_xy([-Infinity], [1])).to.be.equal([new Float64Array([NaN]), new Float64Array([NaN])])
      expect(project_xy([1], [-Infinity])).to.be.equal([new Float64Array([NaN]), new Float64Array([NaN])])
      expect(project_xy([-Infinity], [-Infinity])).to.be.equal([new Float64Array([NaN]), new Float64Array([NaN])])
    })
  })

  describe("project_xsys() function", () => {
    it("should handle NaNs and infinities", () => {
      expect(project_xsys([[NaN]], [[1]])).to.be.equal([[new Float64Array([NaN])], [new Float64Array([NaN])]])
      expect(project_xsys([[1]], [[NaN]])).to.be.equal([[new Float64Array([NaN])], [new Float64Array([NaN])]])
      expect(project_xsys([[NaN]], [[NaN]])).to.be.equal([[new Float64Array([NaN])], [new Float64Array([NaN])]])

      expect(project_xsys([[Infinity]], [[1]])).to.be.equal([[new Float64Array([NaN])], [new Float64Array([NaN])]])
      expect(project_xsys([[1]], [[Infinity]])).to.be.equal([[new Float64Array([NaN])], [new Float64Array([NaN])]])
      expect(project_xsys([[Infinity]], [[Infinity]])).to.be.equal([[new Float64Array([NaN])], [new Float64Array([NaN])]])

      expect(project_xsys([[-Infinity]], [[1]])).to.be.equal([[new Float64Array([NaN])], [new Float64Array([NaN])]])
      expect(project_xsys([[1]], [[-Infinity]])).to.be.equal([[new Float64Array([NaN])], [new Float64Array([NaN])]])
      expect(project_xsys([[-Infinity]], [[-Infinity]])).to.be.equal([[new Float64Array([NaN])], [new Float64Array([NaN])]])
    })
  })
})
