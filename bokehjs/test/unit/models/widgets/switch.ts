import {expect, expect_not_null} from "#framework/assertions"
import {display} from "#framework/layouts"

import {Switch} from "@bokehjs/models/widgets/switch"
import * as switch_css from "@bokehjs/styles/widgets/switch.css"
import * as toggle_css from "@bokehjs/styles/widgets/toggle_input.css"

describe("Switch", () => {
  it("should distinguish disabled switches while preserving enabled styling", async () => {
    const sw = Switch.create({active: false, label: "switch"})
    const {view} = await display(sw, null)

    const knob = view.shadow_el.querySelector<HTMLElement>(`.${switch_css.knob}`)
    const body = view.shadow_el.querySelector<HTMLElement>(`.${switch_css.body}`)
    const bar = view.shadow_el.querySelector<HTMLElement>(`.${switch_css.bar}`)
    const label = view.shadow_el.querySelector<HTMLElement>(`.${toggle_css.label}`)
    expect_not_null(knob)
    expect_not_null(body)
    expect_not_null(bar)
    expect_not_null(label)

    const off_position = getComputedStyle(knob).left
    const off_knob_color = getComputedStyle(knob).backgroundColor
    const off_bar_color = getComputedStyle(bar).backgroundColor
    const enabled_label_color = getComputedStyle(label).color

    expect(getComputedStyle(view.el).opacity).to.be.equal("1")
    expect(getComputedStyle(body).opacity).to.be.equal("1")

    sw.active = true
    await view.ready

    const on_position = getComputedStyle(knob).left
    const on_knob_color = getComputedStyle(knob).backgroundColor

    expect(on_position).to.not.be.equal(off_position)
    expect(on_knob_color).to.not.be.equal(off_knob_color)
    expect(getComputedStyle(bar).backgroundColor).to.not.be.equal(off_bar_color)
    expect(getComputedStyle(label).color).to.be.equal(enabled_label_color)

    sw.disabled = true
    await view.ready

    const expected_colors = document.createElement("div")
    expected_colors.style.color = "var(--disabled-color)"
    expected_colors.style.backgroundColor = "var(--inverted-color)"
    view.shadow_el.append(expected_colors)
    const disabled_color = getComputedStyle(expected_colors).color
    const marker_color = getComputedStyle(expected_colors).backgroundColor
    expected_colors.remove()
    expect(getComputedStyle(view.el).opacity).to.be.equal("1")
    expect(getComputedStyle(body).opacity).to.be.equal("1")
    expect(getComputedStyle(view.el).cursor).to.be.equal("not-allowed")
    expect(getComputedStyle(body).cursor).to.be.equal("not-allowed")
    expect(getComputedStyle(label).color).to.be.equal(disabled_color)
    expect(getComputedStyle(knob).backgroundColor).to.be.equal(disabled_color)
    expect(getComputedStyle(knob).left).to.be.equal(on_position)

    const marker = getComputedStyle(knob, "::before")
    expect(marker.content).to.be.equal('""')
    expect(marker.width).to.be.equal("10px")
    expect(marker.height).to.be.equal("2px")
    expect(marker.backgroundColor).to.be.equal(marker_color)

    sw.active = false
    await view.ready

    expect(getComputedStyle(knob).left).to.be.equal(off_position)
    expect(getComputedStyle(knob).backgroundColor).to.be.equal(disabled_color)
  })
})
