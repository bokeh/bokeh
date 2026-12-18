import {expect} from "#framework/assertions"

import {sorted} from "@bokehjs/core/util/array"
import {geo} from "@bokehjs/index"
import {CustomJS} from "@bokehjs/models/callbacks/customjs"
import {CustomJSHover} from "@bokehjs/models/tools/inspectors/customjs_hover"

describe("Bokeh.geo", () => {
  it("exposes the geographic helpers", () => {
    expect(sorted(Object.keys(geo))).to.be.equal([
      "bearing", "destination", "from_mercator", "haversine", "mercator_distance", "mercator_distances", "to_mercator",
    ])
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
    expect(geo.haversine(-180, 20, 180, 20)).to.be.equal(0)
    expect(geo.haversine(0, 90, 135, 90)).to.be.equal(0)
    expect(geo.mercator_distance(100, 200, 100, 200)).to.be.equal(0)
    expect(geo.haversine(179, 0, -179, 0)).to.be.similar(222390.1605)
    // At 8° the haversine can round just above one.
    expect(geo.haversine(0, 8, 180, -8)).to.be.similar(20_015_114.442, 0.25)
  })

  it("measures ground distance despite Web Mercator scale distortion at 60° north", () => {
    const y = 8399737.889818
    expect(geo.mercator_distance(0, y, 111319.490793, y)).to.be.similar(55597.010865)
  })

  it("accumulates path distances at each paired vertex, including repeated points", () => {
    const xs = new Float64Array([0, 111319.490793, 111319.490793, 0])
    const ys = [8399737.889818, 8399737.889818, 8399737.889818, 8399737.889818]
    expect(geo.mercator_distances(xs, ys)).to.be.similar([0, 55597.010865, 55597.010865, 111194.021730])
    expect(geo.mercator_distances([], [])).to.be.equal([])
    expect(geo.mercator_distances([1, 2], [3])).to.be.equal([0])
  })

  it("computes initial bearings clockwise from true north", () => {
    expect(geo.bearing(0, 0, 0, 1)).to.be.equal(0)
    expect(geo.bearing(179, 0, -179, 0)).to.be.equal(90)
    expect(geo.bearing(0, 0, 0, -1)).to.be.equal(180)
    expect(geo.bearing(-179, 0, 179, 0)).to.be.equal(270)
    // Spherical PROJ reference values for New York to London and back.
    expect(geo.bearing(-74.006, 40.7128, -0.1278, 51.5074)).to.be.similar(51.212616824, 1e-8)
    expect(geo.bearing(-0.1278, 51.5074, -74.006, 40.7128)).to.be.similar(288.329701594, 1e-8)
  })

  it("has no unique bearing between coincident or antipodal points", () => {
    expect(geo.bearing(10, 20, 10, 20)).to.be.NaN
    expect(geo.bearing(180, 20, -180, 20)).to.be.NaN
    expect(geo.bearing(12, 8, 192, -8)).to.be.NaN
    expect(geo.bearing(0, 90, 45, -90)).to.be.NaN
    expect(geo.bearing(0, 90, 45, 90)).to.be.NaN
  })

  it("recognizes the same point in different copies of the map", () => {
    const start = geo.from_mercator(100_000, 1_000_000)
    const copy = geo.from_mercator(100_000 + 3*40_075_016.68557849, 1_000_000)
    expect(geo.bearing(...start, ...copy)).to.be.NaN
  })

  it("finds destinations in degrees given a bearing and distance in meters", () => {
    const start = [-74.006, 40.7128] as const
    const end = geo.destination(...start, 65, 1_500_000)
    expect(end).to.be.similar([-56.560855310, 45.153534021], 1e-8)
    expect(geo.bearing(...start, ...end)).to.be.similar(65, 1e-10)
    expect(geo.haversine(...start, ...end)).to.be.similar(1_500_000)
    expect(geo.destination(179, 0, 90, 222390.160467)).to.be.similar([-179, 0], 1e-10)
    expect(geo.destination(720, 25, 90, 0)).to.be.similar([0, 25])
  })

  it("uses the given meridian at a pole and can cross a pole", () => {
    expect(geo.bearing(10, 90, 100, 89)).to.be.similar(90)
    expect(geo.bearing(100, 89, 10, 90)).to.be.equal(0)
    expect(geo.destination(10, 90, 90, 111195.080234)).to.be.similar([100, 89], 1e-9)
    expect(geo.destination(12, 89, 0, 222390.160467)).to.be.similar([-168, 89], 1e-9)
  })

  it("rejects latitudes outside the geographic range", () => {
    for (const lat of [-405, -91, 91, 405]) {
      expect(geo.to_mercator(10, lat)).to.be.equal([NaN, NaN])
      expect(geo.haversine(0, lat, 1, 0)).to.be.NaN
      expect(geo.bearing(0, 0, 1, lat)).to.be.NaN
      expect(geo.destination(10, lat, 30, 100)).to.be.equal([NaN, NaN])
    }
  })

  it("propagates non-finite coordinates", () => {
    for (const bad of [NaN, Infinity, -Infinity]) {
      expect(geo.to_mercator(bad, 0)).to.be.equal([NaN, NaN])
      expect(geo.from_mercator(0, bad)).to.be.equal([NaN, NaN])
      expect(geo.haversine(0, 0, bad, 0)).to.be.NaN
      expect(geo.mercator_distance(0, bad, 0, 0)).to.be.NaN
      expect(geo.mercator_distances([0, bad, 2], [0, 1, 2])).to.be.equal([0, NaN, NaN])
      expect(geo.mercator_distances([0], [bad])).to.be.equal([NaN])
      expect(geo.bearing(bad, 0, 1, 1)).to.be.NaN
      expect(geo.destination(0, 0, bad, 100)).to.be.equal([NaN, NaN])
      expect(geo.destination(0, 0, 90, bad)).to.be.equal([NaN, NaN])
    }
  })

  it("works directly in CustomJS and CustomJSHover", async () => {
    const callback = CustomJS.create({
      code: `
        const start = Bokeh.geo.to_mercator(0, 60)
        const end = Bokeh.geo.to_mercator(1, 60)
        const distance = Bokeh.geo.mercator_distance(...start, ...end)
        const bearing = Bokeh.geo.bearing(0, 60, 1, 60)
        const path = Bokeh.geo.mercator_distances([start[0], end[0]], [start[1], end[1]])
        return [distance, path, Bokeh.geo.destination(0, 60, bearing, distance)]
      `,
    })
    expect(await callback.execute(callback)).to.be.similar([55597.010865, [0, 55597.010865], [1, 60]])

    const formatter = CustomJSHover.create({
      code: `
        const [lon, lat] = Bokeh.geo.from_mercator(special_vars.x, special_vars.y)
        return Bokeh.geo.haversine(0, 60, lon, lat).toFixed(1)
      `,
    })
    expect(formatter.format(0, "custom", {x: 111319.490793, y: 8399737.889818})).to.be.equal("55597.0")
  })
})
