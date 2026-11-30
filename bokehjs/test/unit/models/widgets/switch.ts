import {expect, expect_not_null} from "#framework/assertions"
import {display} from "#framework/layouts"

import {Switch} from "@bokehjs/models/widgets/switch"
import * as switch_css from "@bokehjs/styles/widgets/switch.css"

describe("Switch", () => {
  it("should visually indicate disabled state without fading the label", async () => {
    const sw = Switch.create({active: false})
    const {view} = await display(sw, null)

    const knob = view.shadow_el.querySelector<HTMLElement>(`.${switch_css.knob}`)
    const body = view.shadow_el.querySelector<HTMLElement>(`.${switch_css.body}`)
    expect_not_null(knob)
    expect_not_null(body)

    const off_position = getComputedStyle(knob).left

    expect(getComputedStyle(view.el).opacity).to.be.equal("1")
    expect(getComputedStyle(body).opacity).to.be.equal("1")

    sw.active = true
    await view.ready

    const on_position = getComputedStyle(knob).left
    expect(on_position).to.not.be.equal(off_position)

    sw.disabled = true
    await view.ready

    expect(getComputedStyle(view.el).opacity).to.be.equal("1")
    expect(getComputedStyle(body).opacity).to.be.equal("0.65")
    expect(getComputedStyle(body).cursor).to.be.equal("not-allowed")
    expect(getComputedStyle(knob).left).to.be.equal(on_position)

    sw.active = false
    await view.ready

    expect(getComputedStyle(knob).left).to.be.equal(off_position)
  })
})
