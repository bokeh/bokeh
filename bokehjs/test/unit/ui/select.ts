import {expect, expect_not_null} from "#framework/assertions"

import {SelectControl} from "@bokehjs/ui/select"
import type {SelectControlProps} from "@bokehjs/ui/select"
import {div, style} from "@bokehjs/core/dom"
import {paint} from "@bokehjs/core/util/defer"
import select_css from "@bokehjs/styles/ui/select.css"

import {h, render} from "preact"

async function mount(props: Partial<SelectControlProps> = {}) {
  const el = div()
  const styles = style({}, select_css)
  document.body.append(styles, el)
  const changes: number[] = []
  let current: SelectControlProps = {
    options: [{label: "a"}, {label: "b"}, {label: "c"}],
    active: null,
    on_change: () => {},
  }
  const update = async (overrides: Partial<SelectControlProps> = {}) => {
    current = {
      ...current,
      on_change: (i) => {
        changes.push(i)
        void update({active: i})
      },
      ...overrides,
    }
    render(h(SelectControl, current), el)
    await paint()
  }
  await update(props)
  const button = el.querySelector<HTMLButtonElement>("[role=combobox]")
  expect_not_null(button)
  return {el, button, changes, update, dispose: () => { render(null, el); el.remove(); styles.remove() }}
}

function wheel(target: HTMLElement, deltaY: number): void {
  target.dispatchEvent(new WheelEvent("wheel", {deltaY, bubbles: true, cancelable: true}))
}

describe("ui/select module", () => {
  describe("should support SelectControl", () => {
    it("which is as wide as its widest option", async () => {
      const options = [{label: "May"}, {label: "September"}]
      const {button, update, dispose} = await mount({options, active: 0})
      try {
        const {width} = button.getBoundingClientRect()
        await update({active: 1})
        expect(button.getBoundingClientRect().width).to.be.equal(width)
        expect(button.querySelector(".bk-value")?.textContent).to.be.equal("September")
        const sizers = [...button.querySelectorAll(".bk-sizer")]
        expect(sizers.map((sizer) => sizer.getAttribute("aria-hidden"))).to.be.equal(["true", "true"])
      } finally {
        dispose()
      }
    })

    it("which changes the selection with the mouse wheel when focused", async () => {
      const {button, changes, dispose} = await mount()
      try {
        wheel(button, 100) // not focused
        button.focus()
        wheel(button, 100)
        await paint()
        wheel(button, 100)
        await paint()
        wheel(button, 100) // stays at the last option
        await paint()
        wheel(button, -100)
        expect(changes).to.be.equal([0, 1, 2, 1])
      } finally {
        dispose()
      }
    })

    it("which changes the selection with the mouse wheel when hovered over", async () => {
      const {button, changes, update, dispose} = await mount({active: 1, wheel: "hover"})
      try {
        wheel(button, -100)
        await paint()
        expect(changes).to.be.equal([0])

        await update({wheel: "none"})
        wheel(button, 100)
        await update({wheel: "hover", disabled: true})
        wheel(button, 100)
        await update({disabled: false})
        button.click() // the open list scrolls instead
        await paint()
        wheel(button, 100)
        expect(changes).to.be.equal([0])
      } finally {
        dispose()
      }
    })

    it("which doesn't allow selecting disabled options", async () => {
      const options = [{label: "a", disabled: true}, {label: "b"}, {label: "c", disabled: true}, {label: "d"}, {label: "e", disabled: true}]
      const {el, button, changes, dispose} = await mount({options, active: 1, wheel: "hover"})
      const key = async (key: string) => {
        button.dispatchEvent(new KeyboardEvent("keydown", {key, bubbles: true, cancelable: true}))
        await paint()
      }
      const highlighted = () => el.querySelector(".bk-highlighted")?.textContent
      try {
        wheel(button, -100)
        await paint()
        expect(changes).to.be.equal([])
        wheel(button, 100)
        await paint()
        expect(changes).to.be.equal([3])

        await key("Home")
        expect(highlighted()).to.be.equal("b")
        await key("ArrowUp")
        expect(highlighted()).to.be.equal("b")
        await key("ArrowDown")
        expect(highlighted()).to.be.equal("d")
        await key("Home")
        await key("End")
        expect(highlighted()).to.be.equal("d")

        const [a, b] = el.querySelectorAll<HTMLElement>("[role=option]")
        expect(a.getAttribute("aria-disabled")).to.be.equal("true")
        a.click()
        await paint()
        expect(changes).to.be.equal([3])
        expect(button.getAttribute("aria-expanded")).to.be.equal("true")
        b.click()
        await paint()
        expect(changes).to.be.equal([3, 1])
      } finally {
        dispose()
      }
    })
  })
})
