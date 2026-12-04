import {expect, expect_not_null} from "#framework/assertions"
import {display} from "#framework/layouts"
import {mouse_enter, mouse_leave, mouse_down} from "#framework/interactive"

import {
  TextInput, PasswordInput, AutocompleteInput, TextAreaInput, NumericInput, Spinner,
  Select, MultiSelect, MultiChoice, ColorPicker, FileInput,
} from "@bokehjs/models/widgets"
import type {InputWidget} from "@bokehjs/models/widgets/input_widget"
import {HTML} from "@bokehjs/models/dom/html"
import {Column} from "@bokehjs/models/layouts/column"
import {Tooltip} from "@bokehjs/models/ui/tooltip"
import type {TooltipView} from "@bokehjs/models/ui/tooltip"
import type {HasProps} from "@bokehjs/core/has_props"
import type {View} from "@bokehjs/core/view"

describe("InputWidgetView", () => {
  function child_view_of(view: View, model: HasProps): View | null {
    return view.children_views().find((child) => child.model == model) ?? null
  }

  it("should remove the previous title view when 'title' changes", async () => {
    const title = HTML.create({html: "title"})
    const input = TextInput.create({title})
    const {view} = await display(input, [400, 200])

    const title_view = child_view_of(view, title)
    expect_not_null(title_view)

    input.title = HTML.create({html: "other title"})
    await view.ready

    expect(title_view.is_destroyed).to.be.true
  })

  it("should remove the previous description view when 'description' changes", async () => {
    const description = Tooltip.create({content: "description", position: "bottom_center"})
    const input = TextInput.create({description})
    const {view} = await display(input, [400, 200])

    const description_view = child_view_of(view, description)
    expect_not_null(description_view)

    input.description = Tooltip.create({content: "other description", position: "bottom_center"})
    await view.ready

    expect(description_view.is_destroyed).to.be.true
  })

  function label_of(view: View & {shadow_el: ShadowRoot}): HTMLLabelElement | null {
    return view.shadow_el.querySelector("label")
  }

  it("should leave the title background transparent while styling the input surface", async () => {
    const input = TextInput.create({title: "Some title"})
    const {view} = await display(input, null)
    view.el.style.colorScheme = "dark"
    view.el.style.setProperty("--bk-theme-surface", "#29232c")

    const label = label_of(view)
    const field = view.shadow_el.querySelector(".bk-outer")
    expect_not_null(label)
    expect_not_null(field)
    expect(getComputedStyle(view.el).backgroundColor).to.be.equal("rgba(0, 0, 0, 0)")
    expect(getComputedStyle(label).backgroundColor).to.be.equal("rgba(0, 0, 0, 0)")
    expect(getComputedStyle(field).backgroundColor).to.be.equal("rgb(41, 35, 44)")
  })

  const widgets: [string, (attrs: Partial<InputWidget.Attrs>) => InputWidget][] = [
    ["TextInput", (attrs) => TextInput.create(attrs)],
    ["PasswordInput", (attrs) => PasswordInput.create(attrs)],
    ["AutocompleteInput", (attrs) => AutocompleteInput.create(attrs)],
    ["TextAreaInput", (attrs) => TextAreaInput.create(attrs)],
    ["NumericInput", (attrs) => NumericInput.create(attrs)],
    ["Spinner", (attrs) => Spinner.create(attrs)],
    ["Select", (attrs) => Select.create({options: ["a", "b"], value: "a", ...attrs})],
    ["MultiSelect", (attrs) => MultiSelect.create({options: ["a", "b"], ...attrs})],
    ["MultiChoice", (attrs) => MultiChoice.create({options: ["a", "b"], value: ["a"], ...attrs})],
    ["ColorPicker", (attrs) => ColorPicker.create(attrs)],
    ["FileInput", (attrs) => FileInput.create(attrs)],
  ]

  for (const [name, create] of widgets) {
    describe(`for ${name}`, () => {
      it("should not render a label without title and description", async () => {
        const {view} = await display(create({}), [400, 200])
        expect(label_of(view)).to.be.null
      })

      it("should render a label associated with the input element", async () => {
        const {view} = await display(create({title: "Some title"}), [400, 200])
        const label = label_of(view)
        expect_not_null(label)
        expect(label.textContent).to.be.equal("Some title")
        const input = view.shadow_el.getElementById(label.htmlFor)
        expect_not_null(input)
        expect(["INPUT", "SELECT", "TEXTAREA"].includes(input.tagName)).to.be.true
      })

      it("should describe the input element with a string description", async () => {
        const {view} = await display(create({title: "Some title", description: "Some description"}), [400, 200])
        const input = view.shadow_el.getElementById("input")
        expect_not_null(input)
        const ids = input.getAttribute("aria-describedby")?.split(" ") ?? []
        expect(ids.map((id) => view.shadow_el.getElementById(id)?.textContent)).to.be.equal(["Some description"])
      })

      it("should be disabled when any of its ancestors is disabled", async () => {
        const widget = create({})
        const inner = Column.create({children: [widget]})
        const outer = Column.create({children: [inner], disabled: true})
        const {view} = await display(outer, [400, 200])
        const widget_view = view.owner.get_one(widget)
        const input_el = () => widget_view.shadow_el.getElementById("input") as HTMLInputElement | null

        expect(widget_view.is_disabled.value).to.be.true
        expect(input_el()?.disabled).to.be.true

        outer.disabled = false
        await view.ready
        expect(widget_view.is_disabled.value).to.be.false
        expect(input_el()?.disabled).to.be.false

        inner.disabled = true
        await view.ready
        expect(input_el()?.disabled).to.be.true

        widget.disabled = true
        inner.disabled = false
        await view.ready
        expect(input_el()?.disabled).to.be.true
      })

      it("should render prefix and suffix and update them", async () => {
        const widget = create({prefix: "pre", suffix: "suf"})
        const {view} = await display(widget, [400, 200])
        const text_of = (cls: string) => view.shadow_el.querySelector(`.${cls}`)?.textContent ?? null
        expect(text_of("bk-prefix")).to.be.equal("pre")
        expect(text_of("bk-suffix")).to.be.equal("suf")

        widget.setv({prefix: null, suffix: "other"})
        await view.ready
        expect(text_of("bk-prefix")).to.be.null
        expect(text_of("bk-suffix")).to.be.equal("other")
      })
    })
  }

  it("should render a string title and update it", async () => {
    const input = TextInput.create({title: "title"})
    const {view} = await display(input, [400, 200])
    expect(label_of(view)?.textContent).to.be.equal("title")

    input.title = "other title"
    await view.ready
    expect(label_of(view)?.textContent).to.be.equal("other title")

    input.title = ""
    await view.ready
    expect(label_of(view)).to.be.null
  })

  it("should render an HTML title inside the label", async () => {
    const title = HTML.create({html: "<b>bold</b> title"})
    const input = TextInput.create({title})
    const {view} = await display(input, [400, 200])

    const label = label_of(view)
    expect_not_null(label)
    expect(label.querySelector("b")?.textContent).to.be.equal("bold")

    const title_view = child_view_of(view, title)
    expect_not_null(title_view)
    expect(title_view.is_destroyed).to.be.false
  })

  it("should render a string description as icon's tooltip", async () => {
    const input = TextInput.create({title: "title", description: "some description"})
    const {view} = await display(input, [400, 200])

    const {desc_el} = view
    expect_not_null(desc_el)
    expect(desc_el.title).to.be.equal("some description")
    expect(label_of(view)?.contains(desc_el)).to.be.true
  })

  it("should render description's icon without a title", async () => {
    const input = TextInput.create({description: "some description"})
    const {view} = await display(input, [400, 200])
    expect_not_null(label_of(view))
    expect_not_null(view.desc_el)
  })

  it("should show, pin and hide a Tooltip description", async () => {
    const description = Tooltip.create({content: "description", position: "right"})
    const input = TextInput.create({title: "title", description})
    const {view} = await display(input, [400, 200])

    const {desc_el} = view
    expect_not_null(desc_el)
    expect(description.visible).to.be.false

    await mouse_enter(desc_el)
    await view.ready
    expect(description.visible).to.be.true
    expect(description.closable).to.be.false

    await mouse_leave(desc_el)
    await view.ready
    expect(description.visible).to.be.false

    await mouse_enter(desc_el)
    await mouse_down(desc_el)
    await mouse_leave(desc_el)
    await view.ready
    expect(description.visible).to.be.true
    expect(description.closable).to.be.true

    await mouse_down(document.body)
    await view.ready
    expect(description.visible).to.be.false
    expect(description.closable).to.be.false
  })

  it("should target description's icon with a Tooltip description", async () => {
    const description = Tooltip.create({content: "description", position: "right"})
    const input = TextInput.create({title: "title", description})
    const {view} = await display(input, [400, 200])

    const description_view = child_view_of(view, description)
    expect_not_null(description_view)
    const {desc_el} = view
    expect_not_null(desc_el)
    expect((description_view as TooltipView).target.value).to.be.identical(desc_el)

    const other = Tooltip.create({content: "other description", position: "right"})
    input.description = other
    await view.ready

    const other_view = child_view_of(view, other)
    expect_not_null(other_view)
    const {desc_el: other_desc_el} = view
    expect_not_null(other_desc_el)
    expect((other_view as TooltipView).target.value).to.be.identical(other_desc_el)
  })

  it("should respect an explicit target of a Tooltip description", async () => {
    const description = Tooltip.create({content: "description", position: "right"})
    const input = TextInput.create({title: "title", description})
    const {view} = await display(input, [400, 200])

    const description_view = child_view_of(view, description) as TooltipView | null
    expect_not_null(description_view)
    const {desc_el} = view
    expect_not_null(desc_el)
    expect(description_view.target.value).to.be.identical(desc_el)

    const target = document.createElement("div")
    document.body.append(target)
    try {
      description.target = target
      await view.ready
      expect(description_view.target.value).to.be.identical(target)

      description.target = "auto"
      await view.ready
      expect(description_view.target.value).to.be.identical(desc_el)
    } finally {
      target.remove()
    }
  })
})
