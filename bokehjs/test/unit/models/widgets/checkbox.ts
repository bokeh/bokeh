import {expect, expect_not_null} from "#framework/assertions"
import {display} from "#framework/layouts"

import {Checkbox} from "@bokehjs/models/widgets/checkbox"

describe("Checkbox", () => {

  describe("label click", () => {

    it("should toggle active when the label text is clicked", async () => {
      const checkbox = new Checkbox({active: false, label: "Check me"})
      const {view} = await display(checkbox, null)
      let changes = 0
      checkbox.on_change("active", () => changes++)

      const label = view.shadow_el.querySelector<HTMLElement>(".bk-label")
      expect_not_null(label)

      label.click()
      expect(checkbox.active).to.be.equal(true)

      label.click()
      expect(checkbox.active).to.be.equal(false)
      expect(changes).to.be.equal(2)

      checkbox.disabled = true
      label.click()
      expect(changes).to.be.equal(2)
    })
  })
})
