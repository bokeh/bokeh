import {expect} from "#framework/assertions"

import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import {Stack} from "@bokehjs/models/expressions/stack"

describe("Stack", () => {

  it("should should compute for a source", () => {
    const source = ColumnDataSource.create({data: {foo: [1, 2, 3], bar: [0.1, 0.2, 0.3]}})

    const s0 = Stack.create({fields: ["foo"]})
    const ret0 = s0.v_compute(source)
    expect(ret0).to.be.equal(new Float64Array([1, 2, 3]))

    const s1 = Stack.create({fields: ["foo", "bar"]})
    const ret1 = s1.v_compute(source)
    expect(ret1).to.be.equal(new Float64Array([1.1, 2.2, 3.3]))
  })

  it("should apply one weight per field", () => {
    const source = ColumnDataSource.create({data: {foo: [1, 2], bar: [4, -2]}})
    const s = Stack.create({fields: ["foo", "bar"], weights: [2, -0.5]})
    expect(s.v_compute(source)).to.be.equal(new Float64Array([0, 5]))
  })

  it("should reject a different number of weights and fields", () => {
    const source = ColumnDataSource.create({data: {foo: [1], bar: [2]}})
    const s = Stack.create({fields: ["foo", "bar"], weights: [2]})
    expect(() => s.v_compute(source)).to.throw(Error)
  })

  it("should treat null as zero by default and propagate it when requested", () => {
    const source = ColumnDataSource.create({data: {foo: [1, 2, 3], bar: [null, 0, NaN]}})
    const s = Stack.create({fields: ["foo", "bar"]})
    expect(s.v_compute(source)).to.be.equal(new Float64Array([1, 2, NaN]))

    s.weights = [1, 0]
    expect(s.v_compute(source)).to.be.equal(new Float64Array([1, 2, NaN]))

    s.propagate_missing = true
    expect(s.v_compute(source)).to.be.equal(new Float64Array([NaN, 2, NaN]))
  })

  it("should propagate missing columns only when requested", () => {
    const source = ColumnDataSource.create({data: {foo: [1, 2]}})
    const s = Stack.create({fields: ["foo", "missing"]})
    expect(s.v_compute(source)).to.be.equal(new Float64Array([1, 2]))

    s.propagate_missing = true
    expect(s.v_compute(source)).to.be.equal(new Float64Array([NaN, NaN]))
  })

  it("should should compute for different sources", () => {
    const source1 = ColumnDataSource.create({data: {foo: [1, 2, 3], bar: [0.1, 0.2, 0.3]}})
    const source2 = ColumnDataSource.create({data: {foo: [10, 20, 30], bar: [0.01, 0.02, 0.03]}})

    const s0 = Stack.create({fields: ["foo"]})
    const ret0 = s0.v_compute(source1)
    expect(ret0).to.be.equal(new Float64Array([1, 2, 3]))

    const s1 = Stack.create({fields: ["foo", "bar"]})
    const ret1 = s1.v_compute(source1)
    expect(ret1).to.be.equal(new Float64Array([1.1, 2.2, 3.3]))

    const s2 = Stack.create({fields: ["foo"]})
    const ret2 = s2.v_compute(source2)
    expect(ret2).to.be.equal(new Float64Array([10, 20, 30]))

    const s3 = Stack.create({fields: ["foo", "bar"]})
    const ret3 = s3.v_compute(source2)
    expect(ret3).to.be.equal(new Float64Array([10.01, 20.02, 30.03]))
  })

  it("should should re-compute if a source changes", () => {
    const source = ColumnDataSource.create({data: {foo: [1, 2, 3], bar: [0.1, 0.2, 0.3]}})

    const s = Stack.create({fields: ["foo", "bar"]})
    const ret0 = s.v_compute(source)
    expect(ret0).to.be.equal(new Float64Array([1.1, 2.2, 3.3]))

    source.data = {foo: [10, 20, 30], bar: [0.01, 0.02, 0.03]}
    const ret1 = s.v_compute(source)
    expect(ret1).to.be.equal(new Float64Array([10.01, 20.02, 30.03]))
  })

  it("should should re-compute if a source patches", () => {
    const source = ColumnDataSource.create({data: {foo: [1, 2, 3], bar: [0.1, 0.2, 0.3]}})

    const s = Stack.create({fields: ["foo", "bar"]})
    const ret0 = s.v_compute(source)
    expect(ret0).to.be.equal(new Float64Array([1.1, 2.2, 3.3]))

    source.patch({foo: [[1, 12]]})
    const ret1 = s.v_compute(source)
    expect(ret1).to.be.equal(new Float64Array([1.1, 12.2, 3.3]))

    source.patch({bar: [[0, 1.1]]})
    const ret2 = s.v_compute(source)
    expect(ret2).to.be.equal(new Float64Array([2.1, 12.2, 3.3]))
  })

  it("should should re-compute if a source streams", () => {
    const source = ColumnDataSource.create({data: {foo: [1, 2, 3], bar: [0.1, 0.2, 0.3]}})

    const s = Stack.create({fields: ["foo", "bar"]})
    const ret0 = s.v_compute(source)
    expect(ret0).to.be.equal(new Float64Array([1.1, 2.2, 3.3]))

    source.stream({foo: [4], bar: [0.4]})
    const ret1 = s.v_compute(source)
    expect(ret1).to.be.equal(new Float64Array([1.1, 2.2, 3.3, 4.4]))
  })
})
