import {expect, expect_not_null} from "#framework/assertions"
import {display} from "#framework/layouts"

import {Switch} from "@bokehjs/models/widgets"

describe("SwitchView", () => {
  async function render(attrs: Partial<Switch.Attrs>) {
    const obj = Switch.create(attrs)
    const {view} = await display(obj, null)
    return {obj, view}
  }

  function state(view: Awaited<ReturnType<typeof render>>["view"]) {
    const {classList} = view.el
    return {
      active: classList.contains("bk-active"),
      indeterminate: classList.contains("bk-indeterminate"),
      disabled: classList.contains("bk-disabled"),
      aria_checked: view.el.getAttribute("aria-checked"),
    }
  }

  it("should render state classes and ARIA attributes on the host", async () => {
    const {obj, view} = await render({active: false})
    expect(view.el.getAttribute("role")).to.be.equal("switch")
    expect(state(view)).to.be.equal({active: false, indeterminate: false, disabled: false, aria_checked: "false"})

    obj.active = true
    await view.ready
    expect(state(view)).to.be.equal({active: true, indeterminate: false, disabled: false, aria_checked: "true"})

    obj.active = null
    await view.ready
    expect(state(view)).to.be.equal({active: false, indeterminate: true, disabled: false, aria_checked: "mixed"})

    obj.disabled = true
    await view.ready
    expect(state(view).disabled).to.be.true
  })

  it("should render the icon of the current state", async () => {
    const {obj, view} = await render({active: true, on_icon: "light_theme", off_icon: "dark_theme", indeterminate_icon: null})
    const icon = () => view.shadow_el.querySelector(".bk-icon")
    expect(icon()?.classList.contains("bk-tool-icon-light-theme")).to.be.true

    obj.active = false
    await view.ready
    expect(icon()?.classList.contains("bk-tool-icon-dark-theme")).to.be.true

    obj.active = null
    await view.ready
    expect(icon()).to.be.null
  })

  it("should toggle on click and on Enter/Space", async () => {
    const {obj, view} = await render({active: false})
    const body = view.shadow_el.querySelector<HTMLElement>(".bk-body")
    expect_not_null(body)

    body.click()
    expect(obj.active).to.be.true

    body.dispatchEvent(new KeyboardEvent("keydown", {key: "Enter", bubbles: true}))
    expect(obj.active).to.be.false

    body.dispatchEvent(new KeyboardEvent("keydown", {key: " ", bubbles: true}))
    expect(obj.active).to.be.true

    body.dispatchEvent(new KeyboardEvent("keydown", {key: "a", bubbles: true}))
    expect(obj.active).to.be.true
  })

  it("should cycle through three states when tri_state=true", async () => {
    const {obj, view} = await render({active: true, tri_state: true})
    const body = view.shadow_el.querySelector<HTMLElement>(".bk-body")
    expect_not_null(body)

    const states = []
    for (let i = 0; i < 4; i++) {
      body.click()
      states.push(obj.active)
    }
    expect(states).to.be.equal([null, false, null, true])
  })

  it("should not toggle when disabled", async () => {
    const {obj, view} = await render({active: false, disabled: true})
    const body = view.shadow_el.querySelector<HTMLElement>(".bk-body")
    expect_not_null(body)
    body.click()
    expect(obj.active).to.be.false
  })
})
