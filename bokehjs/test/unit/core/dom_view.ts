import {expect} from "#framework/assertions"
import {display} from "#framework/layouts"

import {UIElement, UIElementView} from "@bokehjs/models/ui/ui_element"
import {Column} from "@bokehjs/models/layouts/column"
import type * as p from "@bokehjs/core/properties"

class EffectProbeView extends UIElementView {
  declare model: EffectProbe
  declare readonly values: EffectProbe.Attrs

  readonly runs: number[] = []
  readonly cleanups: number[] = []

  override connect_signals(): void {
    super.connect_signals()

    this.effect(() => {
      const {value} = this.values
      this.runs.push(value)
      return () => this.cleanups.push(value)
    })
  }
}

namespace EffectProbe {
  export type Attrs = p.AttrsOf<Props>
  export type Props = UIElement.Props & {
    value: p.Property<number>
  }
}

interface EffectProbe extends EffectProbe.Attrs {}

class EffectProbe extends UIElement {
  declare properties: EffectProbe.Props
  declare __view_type__: EffectProbeView

  static {
    this.prototype.default_view = EffectProbeView

    this.define<EffectProbe.Props>(({Float}) => ({
      value: [ Float, 0 ],
    }))
  }
}

describe("DOMView", () => {
  describe("should support effect()", () => {
    it("which runs immediately and when signals change, and cleans up", async () => {
      const probe = EffectProbe.create({value: 1})
      const {view} = await display(probe, null)
      expect(view.runs).to.be.equal([1])
      expect(view.cleanups).to.be.equal([])

      probe.value = 2
      expect(view.runs).to.be.equal([1, 2])
      expect(view.cleanups).to.be.equal([1])
    })

    it("which is disposed when the view is removed", async () => {
      const probe = EffectProbe.create({value: 1})
      const {view} = await display(probe, null)

      view.remove()
      expect(view.cleanups).to.be.equal([1])

      probe.value = 2
      expect(view.runs).to.be.equal([1])
      expect(view.cleanups).to.be.equal([1])
    })
  })

  describe("should support is_disabled", () => {
    it("which is false by default", async () => {
      const probe = EffectProbe.create()
      const {view} = await display(probe, null)
      expect(view.is_disabled.value).to.be.false
    })

    it("which follows the nearest DOM view ancestor", async () => {
      const probe = EffectProbe.create()
      const column = Column.create({children: [probe], disabled: true})
      const {view} = await display(column, null)
      const probe_view = view.owner.get_one(probe)
      expect(probe_view.is_disabled.value).to.be.true

      column.disabled = false
      expect(probe_view.is_disabled.value).to.be.false
    })
  })
})
