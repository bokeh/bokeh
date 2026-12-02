import {expect, expect_not_null} from "#framework/assertions"
import {display} from "#framework/layouts"
import {mouse_click} from "#framework/interactive"

import {PasswordInput} from "@bokehjs/models/widgets"

describe("PasswordInput", () => {
  it("should expose the state of its toggle button", async () => {
    const obj = PasswordInput.create({value: "foo"})
    const {view} = await display(obj, null)

    const input_el = view.shadow_el.querySelector("input")
    const button_el = view.shadow_el.querySelector("button")
    expect_not_null(input_el)
    expect_not_null(button_el)
    expect(button_el.getAttribute("aria-label")).to.be.equal("Show password")
    expect(button_el.getAttribute("aria-pressed")).to.be.equal("false")
    expect(input_el.type).to.be.equal("password")

    await mouse_click(button_el)
    await view.ready
    expect(button_el.getAttribute("aria-pressed")).to.be.equal("true")
    expect(input_el.type).to.be.equal("text")
  })
})
