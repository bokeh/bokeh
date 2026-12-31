import {expect} from "#framework/assertions"

import {CompositeScale} from "@bokehjs/models/scales/composite_scale"
import {LinearScale} from "@bokehjs/models/scales/linear_scale"
import {CategoricalScale} from "@bokehjs/models/scales/categorical_scale"
import {LogScale} from "@bokehjs/models/scales/log_scale"
import {Range1d} from "@bokehjs/models/ranges/range1d"
import {FactorRange} from "@bokehjs/models/ranges/factor_range"

describe("composite_scale module", () => {

  it("should compose LinearScale and LinearScale", () => {
    const source_scale = LinearScale.create({
      source_range: Range1d.create({start: 0, end: 10}),
      target_range: Range1d.create({start: 2, end: 4}),
    })
    const target_scale = LinearScale.create({
      source_range: Range1d.create({start: 0, end: 10}),
      target_range: Range1d.create({start: 100, end: 200}),
    })
    const scale = CompositeScale.create({
      source_scale,
      target_scale,
      source_range: source_scale.source_range,
      target_range: target_scale.target_range,
    })

    expect(scale.compute(0)).to.be.equal(120)
    expect(scale.compute(5)).to.be.equal(130)
    expect(scale.compute(10)).to.be.equal(140)

    const mapped = scale.v_compute(new Float64Array([0, 5, 10]))
    expect(mapped).to.be.instanceof(Float32Array)
    expect(mapped).to.be.equal(new Float32Array([120, 130, 140]))

    const inverted = scale.v_invert([120, 130, 140])
    expect(inverted).to.be.instanceof(Float64Array)
    expect(inverted).to.be.equal(new Float64Array([0, 5, 10]))
  })

  it("should compose LinearScale and CategoricalScale", () => {
    const source_scale = LinearScale.create({
      source_range: Range1d.create({start: -10, end: 10}),
      target_range: Range1d.create({start: 1, end: 2}),
    })
    const target_scale = CategoricalScale.create({
      source_range: FactorRange.create({factors: ["a", "b", "c"], range_padding: 0}),
      target_range: Range1d.create({start: 0, end: 300}),
    })
    const scale = CompositeScale.create({
      source_scale,
      target_scale,
      source_range: source_scale.source_range,
      target_range: target_scale.target_range,
    })

    expect(scale.compute(-10)).to.be.equal(100)
    expect(scale.compute(0)).to.be.equal(150)
    expect(scale.compute(10)).to.be.equal(200)

    const mapped = scale.v_compute(new Float64Array([-10, 0, 10]))
    expect(mapped).to.be.instanceof(Float32Array)
    expect(mapped).to.be.equal(new Float32Array([100, 150, 200]))

    const inverted = scale.v_invert(new Float32Array([100, 150, 200]))
    expect(inverted).to.be.instanceof(Float64Array)
    expect(inverted).to.be.equal(new Float64Array([-10, 0, 10]))
  })

  it("should fall back for non-linear inner scales", () => {
    const source_scale = LogScale.create({
      source_range: Range1d.create({start: 1, end: 100}),
      target_range: Range1d.create({start: 0, end: 2}),
    })
    const target_scale = LinearScale.create({
      source_range: Range1d.create({start: 0, end: 2}),
      target_range: Range1d.create({start: 0, end: 200}),
    })
    const scale = CompositeScale.create({
      source_scale,
      target_scale,
      source_range: source_scale.source_range,
      target_range: target_scale.target_range,
    })

    const mapped = scale.v_compute(new Float64Array([1, 10, 100]))
    expect(mapped).to.be.instanceof(Float32Array)
    expect(mapped).to.be.equal(new Float32Array([0, 100, 200]))
  })
})
