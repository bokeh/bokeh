import {expect, expect_not_null} from "#framework/assertions"
import {trap} from "#framework/util"
import {display} from "#framework/layouts"

import {NumericInput} from "@bokehjs/models/widgets/numeric_input"
import {ValueSubmit} from "@bokehjs/core/bokeh_events"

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

  it("should warn about invalid bounds and leave value unchanged", () => {
    const obj = NumericInput.create({value: 5, low: 0, high: 10})

    const out0 = trap(() => obj.low = 20)
    expect(out0.warn).to.match(`${obj}: invalid bounds, low (20) must not be greater than high (10)`)
    expect(obj.value).to.be.equal(5)

    obj.low = 0
    const out1 = trap(() => obj.high = -10)
    expect(out1.warn).to.match(`${obj}: invalid bounds, low (0) must not be greater than high (-10)`)
    expect(obj.value).to.be.equal(5)

    const out2 = trap(() => obj.setv({low: 6, high: 8}))
    expect(out2.warn).to.be.equal("")
    expect(obj.value).to.be.equal(6)
  })

  it("should emit ValueSubmit with the committed value on Enter", async () => {
    const obj = NumericInput.create({value: 1, high: 10})
    const events: ValueSubmit[] = []
    obj.on_event(ValueSubmit, (event) => events.push(event))
    const {view} = await display(obj, null)

    const input_el = view.shadow_el.querySelector("input")
    expect_not_null(input_el)
    input_el.value = "25" // clamped to 10
    input_el.dispatchEvent(new Event("change"))
    input_el.dispatchEvent(new KeyboardEvent("keyup", {key: "Enter", bubbles: true}))
    expect(events.map((event) => event.value)).to.be.equal(["10"])

    obj.value = null
    input_el.dispatchEvent(new KeyboardEvent("keyup", {key: "Enter", bubbles: true}))
    expect(events.map((event) => event.value)).to.be.equal(["10", ""])
  })
})
