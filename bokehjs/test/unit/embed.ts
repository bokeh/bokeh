import {expect} from "#framework/assertions"

import {register_models} from "@bokehjs/base"
import {mount} from "@bokehjs/api/io"
import {index} from "@bokehjs/embed/standalone"
import type {EmbedPayload} from "@bokehjs/embed/payload"
import {Document, documents} from "@bokehjs/document"
import {HasProps} from "@bokehjs/core/has_props"
import {DOMView} from "@bokehjs/core/dom_view"
import {ModelResolver} from "@bokehjs/core/resolvers"
import {is_equal} from "@bokehjs/core/util/eq"
import {defer, paint} from "@bokehjs/core/util/defer"
import {Column} from "@bokehjs/models/layouts/column"
import {Div} from "@bokehjs/models/widgets/div"
import {register_standard_models} from "@bokehjs/models/register"
import {version as js_version} from "@bokehjs/version"

class SomeView extends DOMView {
  render(): void {
    this.el.style.width = "100px"
    this.el.style.height = "100px"
    this.el.style.backgroundColor = "red"
    this.finish()
  }
}

class ModelWithoutView extends HasProps {}

class ModelWithView extends HasProps {
  declare __view_type__: SomeView

  static {
    this.prototype.default_view = SomeView
  }
}

let finish_deferred_view: (() => void) | undefined

class DeferredView extends DOMView {
  render(): void {
    finish_deferred_view = () => this.finish()
  }
}

class ModelWithDeferredView extends HasProps {
  declare __view_type__: DeferredView

  static {
    this.prototype.default_view = DeferredView
  }
}

describe("embed", () => {
  describe("mount()", () => {
    it("notifies idle on models without views", async () => {
      const doc = new Document()
      doc.add_root(ModelWithoutView.create())
      doc.add_root(ModelWithView.create())
      const mounted = mount(doc, document.body)
      await mounted.ready
      try {
        expect(doc.is_idle).to.be.true
      } finally {
        await mounted.dispose()
      }
    })

    it("doesn't resolve readiness before root views finish", async () => {
      const model = ModelWithDeferredView.create()
      const mounted = mount(new Document({roots: [model]}), document.body)
      let ready = false
      void mounted.ready.then(() => ready = true)
      await defer()
      try {
        expect(ready).to.be.false
        finish_deferred_view!()
        await mounted.ready
        expect(ready).to.be.true
        expect(model.document!.is_idle).to.be.true
      } finally {
        finish_deferred_view = undefined
        await mounted.dispose()
      }
    })

    it("doesn't trigger ResizeObserver loop errors with notifications or multiple roots", async () => {
      const errors: string[] = []
      const on_error = (event: ErrorEvent) => {
        if (event.message.includes("ResizeObserver")) {
          errors.push(event.message)
        }
      }
      window.addEventListener("error", on_error)
      const target = document.createElement("div")
      document.body.append(target)
      try {
        for (const roots of [
          [Column.create({children: [Div.create({text: "one"}), Div.create({text: "two"})]})],
          [
            Column.create({children: [Div.create({text: "one"}), Div.create({text: "two"})]}),
            Column.create({children: [Div.create({text: "three"}), Div.create({text: "four"})]}),
          ],
        ]) {
          const doc = new Document({roots})
          const mounted = mount(doc, target)
          await mounted.ready
          await paint()
          await paint()
          await mounted.dispose()
        }
        expect(errors).to.be.empty
      } finally {
        window.removeEventListener("error", on_error)
        target.remove()
      }
    })
  })

  it("returns an owning mount from a serialized embed payload", async () => {
    const resolver = new ModelResolver(null)
    register_standard_models(resolver)
    register_models([ModelWithView], resolver)
    const model = ModelWithView.create()
    const original = new Document({roots: [model]})
    const target = document.createElement("div")
    document.body.append(target)
    const documents_before = documents.length

    const payload: EmbedPayload = {
      schema: "bokeh.embed/v1",
      bokeh_version: js_version,
      source: {kind: "standalone", documents: [original.to_static_json()]},
      roots: [{key: "root", document: 0, root: 0}],
      requires: {components: ["bokeh/core"], extensions: []},
      metadata: {},
    }
    const mounted = mount(payload, target, {resolver, resources: "none"})
    try {
      await mounted.ready
      expect(mounted.ownership.document).to.be.equal("mount")
      expect(mounted.document).to.not.be.equal(original)
      expect(mounted.views.length).to.be.equal(1)
      expect(target.childElementCount).to.be.equal(2) // root + notifications
      expect(documents.length).to.be.equal(documents_before + 1)

      await mounted.dispose()
      expect(mounted.disposed).to.be.true
      expect(mounted.document.is_destroyed).to.be.true
      expect(target.childElementCount).to.be.equal(0)
      expect(documents.length).to.be.equal(documents_before)
    } finally {
      await mounted.dispose()
      original.destroy()
      target.remove()
    }
  })

  it("should support view index", async () => {
    const doc = new Document({roots: [ModelWithView.create()]})
    const mounted = mount(doc, document.body)
    await mounted.ready
    try {
      const views = [...mounted.view_lookup]
      expect(views.length).to.be.equal(2) // root + notifications
      const [view] = views

      expect(index[view.model.id]).to.be.equal(view)

      // index is a global registry, so we can't simply compare it with views
      const keys = Object.keys(index)
      expect(keys.includes(view.model.id)).to.be.true

      const values = Object.values(index)
      expect(values.includes(view)).to.be.true

      const entries = Object.entries(index)
      expect(entries.some((entry) => is_equal(entry, [view.model.id, view]))).to.be.true
    } finally {
      await mounted.dispose()
    }
  })
})
