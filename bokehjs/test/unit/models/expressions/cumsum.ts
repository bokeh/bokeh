import {expect} from "#framework/assertions"

import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import {CumSum} from "@bokehjs/models/expressions/cumsum"
import {Indices} from "@bokehjs/core/types"

describe("CumSum", () => {

  it("should should compute for a source", () => {
    const source = ColumnDataSource.create({data: {foo: [1, 2, 3, 4]}})

    const s0 = CumSum.create({field: "foo"})
    const ret0 = s0.v_compute(source)
    expect(ret0).to.be.equal(new Float64Array([1, 3, 6, 10]))

    const s1 = CumSum.create({field: "foo", include_zero: true})
    const ret1 = s1.v_compute(source)
    expect(ret1).to.be.equal(new Float64Array([0, 1, 3, 6]))
  })

  it("should should compute for different sources", () => {
    const source1 = ColumnDataSource.create({data: {foo: [1, 2, 3, 4]}})
    const source2 = ColumnDataSource.create({data: {foo: [10, 20, 30, 40]}})

    const s0 = CumSum.create({field: "foo"})
    const ret0 = s0.v_compute(source1)
    expect(ret0).to.be.equal(new Float64Array([1, 3, 6, 10]))

    const s1 = CumSum.create({field: "foo", include_zero: true})
    const ret1 = s1.v_compute(source1)
    expect(ret1).to.be.equal(new Float64Array([0, 1, 3, 6]))

    const s2 = CumSum.create({field: "foo"})
    const ret2 = s2.v_compute(source2)
    expect(ret2).to.be.equal(new Float64Array([10, 30, 60, 100]))

    const s3 = CumSum.create({field: "foo", include_zero: true})
    const ret3 = s3.v_compute(source2)
    expect(ret3).to.be.equal(new Float64Array([0, 10, 30, 60]))
  })

  it("should should re-compute if a source changes", () => {
    const source = ColumnDataSource.create({data: {foo: [1, 2, 3, 4]}})

    const s = CumSum.create({field: "foo"})
    const ret0 = s.v_compute(source)
    expect(ret0).to.be.equal(new Float64Array([1, 3, 6, 10]))

    source.data = {foo: [10, 20, 30, 40]}
    const ret1 = s.v_compute(source)
    expect(ret1).to.be.equal(new Float64Array([10, 30, 60, 100]))
  })

  it("should should re-compute if a source patches", () => {
    const source = ColumnDataSource.create({data: {foo: [1, 2, 3, 4]}})

    const s = CumSum.create({field: "foo"})
    const ret0 = s.v_compute(source)
    expect(ret0).to.be.equal(new Float64Array([1, 3, 6, 10]))

    source.patch({foo: [[1, 12]]})
    const ret1 = s.v_compute(source)
    expect(ret1).to.be.equal(new Float64Array([1, 13, 16, 20]))

    source.patch({foo: [[0, 1.1]]})
    const ret2 = s.v_compute(source)
    expect(ret2).to.be.equal(new Float64Array([1.1, 13.1, 16.1, 20.1]))
  })

  it("should should re-compute if a source streams", () => {
    const source = ColumnDataSource.create({data: {foo: [1, 2, 3, 4]}})

    const s = CumSum.create({field: "foo"})
    const ret0 = s.v_compute(source)
    expect(ret0).to.be.equal(new Float64Array([1, 3, 6, 10]))

    source.stream({foo: [5]})
    const ret1 = s.v_compute(source)
    expect(ret1).to.be.equal(new Float64Array([1, 3, 6, 10, 15]))
  })

  it("should re-compute every time its own properties change", () => {
    const source = ColumnDataSource.create({data: {foo: [1, 2, 3], bar: [10, 20, 30]}})

    const s = CumSum.create({field: "foo"})
    expect(s.v_compute(source)).to.be.equal(new Float64Array([1, 3, 6]))

    s.field = "bar"
    expect(s.v_compute(source)).to.be.equal(new Float64Array([10, 30, 60]))

    s.field = "foo"
    expect(s.v_compute(source)).to.be.equal(new Float64Array([1, 3, 6]))

    s.include_zero = true
    expect(s.v_compute(source)).to.be.equal(new Float64Array([0, 1, 3]))
  })

  it("should compute only over selected subset indices", () => {
    const source = ColumnDataSource.create({data: {foo: [10, 20, 30, 5, 10, 35, 15, 15]}})
    const idx0 = Indices.from_indices(8, [0, 1, 2, 3])
    const idx1 = Indices.from_indices(8, [4, 5, 6, 7])
    const empty = Indices.all_unset(8)

    const s0 = CumSum.create({field: "foo"})
    expect(idx0.select(s0.v_compute(source, idx0))).to.be.equal(new Float64Array([10, 30, 60, 65]))
    expect(idx1.select(s0.v_compute(source, idx1))).to.be.equal(new Float64Array([10, 45, 60, 75]))
    expect(empty.select(s0.v_compute(source, empty))).to.be.equal(new Float64Array([]))

    const s1 = CumSum.create({field: "foo", include_zero: true})
    expect(idx0.select(s1.v_compute(source, idx0))).to.be.equal(new Float64Array([0, 10, 30, 60]))
    expect(idx1.select(s1.v_compute(source, idx1))).to.be.equal(new Float64Array([0, 10, 45, 60]))
  })
})
