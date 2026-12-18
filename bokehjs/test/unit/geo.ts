import {expect} from "#framework/assertions"

import {sorted} from "@bokehjs/core/util/array"
import {geo} from "@bokehjs/index"
import {CustomJS} from "@bokehjs/models/callbacks/customjs"
import {CustomJSHover} from "@bokehjs/models/tools/inspectors/customjs_hover"

describe("Bokeh.geo", () => {
  it("exposes the projection and distance helpers", () => {
    expect(sorted(Object.keys(geo))).to.be.equal(["from_mercator", "haversine", "mercator_distance", "to_mercator"])
  })

  it("converts longitude and latitude in degrees to and from Web Mercator meters", () => {
    // EPSG:3857 coordinates from PROJ.
    const xy: [number, number] = [1335833.889519, -4028802.026134]
    expect(geo.to_mercator(12, -34)).to.be.similar(xy)
    expect(geo.from_mercator(...xy)).to.be.similar([12, -34], 1e-10)
  })

  it("round-trips coordinates in both hemispheres", () => {
    for (const [lon, lat] of [[0, 0], [-123.5, 49.25], [179, -85]]) {
      expect(geo.from_mercator(...geo.to_mercator(lon, lat))).to.be.similar([lon, lat], 1e-10)
    }
  })

  it("measures the great-circle distance from New York to London in meters", () => {
    const new_york = [-74.006, 40.7128] as const
    const london = [-0.1278, 51.5074] as const
    const distance = 5_570_229.874
    expect(geo.haversine(...new_york, ...london)).to.be.similar(distance, 0.001)
    const start = geo.to_mercator(...new_york)
    const end = geo.to_mercator(...london)
    expect(geo.mercator_distance(...start, ...end)).to.be.similar(distance, 0.001)
  })

  it("handles coincident points, the antimeridian and antipodes", () => {
    expect(geo.haversine(10, 20, 10, 20)).to.be.equal(0)
    expect(geo.mercator_distance(100, 200, 100, 200)).to.be.equal(0)
    expect(geo.haversine(179, 0, -179, 0)).to.be.similar(222390.1605)
    // At 8° the haversine can round just above one in V8.
    expect(geo.haversine(0, 8, 180, -8)).to.be.similar(20_015_114.442, 0.25)
  })

  it("measures ground distance despite Web Mercator scale distortion at 60° north", () => {
    const y = 8399737.889818
    expect(geo.mercator_distance(0, y, 111319.490793, y)).to.be.similar(55597.010865)
  })

  it("propagates non-finite coordinates", () => {
    for (const bad of [NaN, Infinity, -Infinity]) {
      expect(geo.to_mercator(bad, 0)).to.be.equal([NaN, NaN])
      expect(geo.from_mercator(0, bad)).to.be.equal([NaN, NaN])
      expect(geo.haversine(0, 0, bad, 0)).to.be.NaN
      expect(geo.mercator_distance(0, bad, 0, 0)).to.be.NaN
    }
  })

  it("works directly in CustomJS and CustomJSHover", async () => {
    const callback = CustomJS.create({
      code: `
        const start = Bokeh.geo.to_mercator(0, 60)
        const end = Bokeh.geo.to_mercator(1, 60)
        return Bokeh.geo.mercator_distance(...start, ...end)
      `,
    })
    expect(await callback.execute(callback)).to.be.similar(55597.010865)

    const formatter = CustomJSHover.create({
      code: `
        const [lon, lat] = Bokeh.geo.from_mercator(special_vars.x, special_vars.y)
        return Bokeh.geo.haversine(0, 60, lon, lat).toFixed(1)
      `,
    })
    expect(formatter.format(0, "custom", {x: 111319.490793, y: 8399737.889818})).to.be.equal("55597.0")
  })
})
