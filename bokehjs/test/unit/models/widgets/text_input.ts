import {expect} from "#framework/assertions"
import {display} from "#framework/layouts"

import {TextInput} from "@bokehjs/models/widgets"
import {ValueSubmit} from "@bokehjs/core/bokeh_events"
import {paint} from "@bokehjs/core/util/defer"

describe("TextInput", () => {
  it("should support ValueSubmit event", async () => {
    const input = TextInput.create({value: ""})
    const values: string[] = []
    input.on_event(ValueSubmit, (event) => {
      values.push(event.value)
    })
    const {view} = await display(input, [250, 50])
    const input_el = view.shadow_el.querySelector("input")!

    function enter() {
      const event = new KeyboardEvent("keyup", {key: "Enter", shiftKey: false, ctrlKey: false, altKey: false})
      input_el.dispatchEvent(event)
    }

    expect(values).to.be.equal([])
    enter()
    expect(values).to.be.equal([""])
    enter()
    expect(values).to.be.equal(["", ""])
    enter()
    expect(values).to.be.equal(["", "", ""])
    input_el.value = "abc"
    expect(values).to.be.equal(["", "", ""])
    input_el.dispatchEvent(new Event("change")) // pressing Enter commits the value first
    enter()
    expect(values).to.be.equal(["", "", "", "abc"])
    enter()
    expect(values).to.be.equal(["", "", "", "abc", "abc"])
  })

  it("should update value_input when typing and value when committing", async () => {
    const input = TextInput.create({value: "committed"})
    const {view} = await display(input, [250, 50])
    const input_el = view.shadow_el.querySelector("input")!
    expect(input_el.value).to.be.equal("committed")

    input_el.value = "draft"
    input_el.dispatchEvent(new Event("input"))
    expect(input.value_input).to.be.equal("draft")
    expect(input.value).to.be.equal("committed")

    input_el.dispatchEvent(new Event("change"))
    expect(input.value).to.be.equal("draft")

    // preact applies signal-bound props in the next animation frame
    input.value = "final"
    await paint()
    expect(input_el.value).to.be.equal("final")
  })
})
