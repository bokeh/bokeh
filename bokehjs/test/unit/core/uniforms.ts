import {expect} from "#framework/assertions"

import {UniformScalar, UniformVector, min, max, max_nullable, some, every} from "@bokehjs/core/uniforms"

describe("core/uniforms", () => {

  it("should support min() function", () => {
    const u0 = new UniformScalar(1.1, 100)
    const u1 = new UniformVector([0, 1.1, -10.2, 10.1, 20.2, 20.1, 2])

    expect(min(u0)).to.be.equal(1.1)
    expect(min(u1)).to.be.equal(-10.2)
  })

  it("should support max() function", () => {
    const u0 = new UniformScalar(1.1, 100)
    const u1 = new UniformVector([0, 1.1, -10.2, 10.1, 20.2, 20.1, 2])

    expect(max(u0)).to.be.equal(1.1)
    expect(max(u1)).to.be.equal(20.2)
  })

  it("should return the scalar value or NaN for a null scalar", () => {
    expect(max_nullable(new UniformScalar(0, 1))).to.be.equal(0)
    expect(Number.isNaN(max_nullable(new UniformScalar(null, 1)))).to.be.true
  })

  it("should ignore nulls and NaN when finding the maximum of a vector", () => {
    expect(max_nullable(new UniformVector([null, -2, -3]))).to.be.equal(-2)
    expect(max_nullable(new UniformVector([null, 0]))).to.be.equal(0)
    expect(max_nullable(new UniformVector(new Float64Array([1, NaN, 3])))).to.be.equal(3)
    expect(max_nullable(new UniformVector([]))).to.be.equal(-Infinity)
    expect(max_nullable(new UniformVector([null, null]))).to.be.equal(-Infinity)
    expect(max_nullable(new UniformVector([NaN, null]))).to.be.equal(-Infinity)
  })

  it("should support some() function", () => {
    const u0 = new UniformScalar(1.1, 100)
    const u1 = new UniformVector([0, 1.1, -10.2, 10.1, 20.2, 20.1, 2])

    expect(some(u0, (v) => v >= 0)).to.be.true
    expect(some(u0, (v) => v <= 0)).to.be.false

    expect(some(u1, (v) => v >= 0)).to.be.true
    expect(some(u1, (v) => v >= 100)).to.be.false
  })

  it("should support every() function", () => {
    const u0 = new UniformScalar(1.1, 100)
    const u1 = new UniformVector([0, 1.1, -10.2, 10.1, 20.2, 20.1, 2])

    expect(every(u0, (v) => v >= 0)).to.be.true
    expect(every(u0, (v) => v <= 0)).to.be.false

    expect(every(u1, (v) => v >= 0)).to.be.false
    expect(every(u1, (v) => v <= 100)).to.be.true
  })
})
