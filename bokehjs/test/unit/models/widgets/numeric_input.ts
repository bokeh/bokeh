import {expect} from "#framework/assertions"

import {NumericInput} from "@bokehjs/models/widgets/numeric_input"

describe("NumericInput", () => {

  it("should keep value within bounds when they change, without a view", () => {
    const obj = NumericInput.create({value: 5})

    obj.low = 7
    expect(obj.value).to.be.equal(7)

    obj.high = 10
    expect(obj.value).to.be.equal(7)

    obj.value = 9
    obj.high = 8
    expect(obj.value).to.be.equal(8)

    obj.low = null
    obj.high = null
    expect(obj.value).to.be.equal(8)
  })

  it("should leave unset value alone when bounds change", () => {
    const obj = NumericInput.create({value: null})
    obj.low = 1
    obj.high = 2
    expect(obj.value).to.be.null
  })
})
