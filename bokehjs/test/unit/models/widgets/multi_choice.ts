import {expect, expect_not_null} from "#framework/assertions"
import {display} from "#framework/layouts"
import {mouse_click, mouse_down} from "#framework/interactive"

import {MultiChoice} from "@bokehjs/models/widgets/multi_choice"
import type {MultiChoiceView} from "@bokehjs/models/widgets/multi_choice"

describe("MultiChoice", () => {
  const options: [string, string][] = [["a", "Apples"], ["b", "Bananas"], ["c", "Cherries"], ["d", "Dates"]]

  function chips(view: MultiChoiceView): string[] {
    return [...view.shadow_el.querySelectorAll(".bk-chip")].map((el) => el.textContent)
  }

  function menu(view: MultiChoiceView): string[] {
    return view.menu_items.value.map((item) => item.value)
  }

  function search_el(view: MultiChoiceView): HTMLInputElement {
    const el = view.shadow_el.querySelector<HTMLInputElement>("input")
    expect_not_null(el)
    return el
  }

  async function search(view: MultiChoiceView, text: string): Promise<void> {
    const el = search_el(view)
    el.value = text
    el.dispatchEvent(new Event("input"))
    await view.ready
  }

  async function key(view: MultiChoiceView, key: string): Promise<void> {
    search_el(view).dispatchEvent(new KeyboardEvent("keydown", {key, bubbles: true}))
    await view.ready
  }

  function is_open(view: MultiChoiceView): boolean {
    return search_el(view).getAttribute("aria-expanded") == "true"
  }

  it("should render selected values as chips with their labels", async () => {
    const obj = MultiChoice.create({options, value: ["c", "a", "unknown"]})
    const {view} = await display(obj, null)
    expect(chips(view)).to.be.equal(["Cherries", "Apples", "unknown"])

    obj.value = ["b"]
    await view.ready
    expect(chips(view)).to.be.equal(["Bananas"])
  })

  it("should remove a value with chip's delete button", async () => {
    const obj = MultiChoice.create({options, value: ["a", "b"]})
    const {view} = await display(obj, null)

    const button = view.shadow_el.querySelector(".bk-chip-delete")
    expect_not_null(button)
    await mouse_click(button)
    expect(obj.value).to.be.equal(["b"])
  })

  it("should not render delete buttons with delete_button=false", async () => {
    const obj = MultiChoice.create({options, value: ["a", "b"], delete_button: false})
    const {view} = await display(obj, null)
    expect(view.shadow_el.querySelector(".bk-chip-delete")).to.be.null
  })

  it("should show placeholder only when nothing is selected", async () => {
    const obj = MultiChoice.create({options, placeholder: "Choose ..."})
    const {view} = await display(obj, null)
    expect(search_el(view).placeholder).to.be.equal("Choose ...")

    obj.value = ["a"]
    await view.ready
    expect(search_el(view).placeholder).to.be.equal("")
  })

  it("should open the menu when the box is pressed", async () => {
    const obj = MultiChoice.create({options})
    const {view} = await display(obj, null)
    expect(is_open(view)).to.be.false

    const items_el = view.shadow_el.querySelector(".bk-items")
    expect_not_null(items_el)
    await mouse_down(items_el)
    await view.ready
    expect(is_open(view)).to.be.true
  })

  it("should not list selected options with hide_selected=true", async () => {
    const obj = MultiChoice.create({options, value: ["b"]})
    const {view} = await display(obj, null)
    expect(menu(view)).to.be.equal(["a", "c", "d"])
  })

  it("should list and toggle selected options with hide_selected=false", async () => {
    const obj = MultiChoice.create({options, value: ["b"], hide_selected: false})
    const {view} = await display(obj, null)
    view.show_menu()
    await view.ready

    expect(menu(view)).to.be.equal(["a", "b", "c", "d"])
    expect(view.menu_items.value.map((item) => item.selected)).to.be.equal([false, true, false, false])

    const option_b = view.shadow_el.querySelector("[data-value='b']")
    expect_not_null(option_b)
    expect(option_b.getAttribute("aria-selected")).to.be.equal("true")
    await mouse_click(option_b)
    expect(obj.value).to.be.equal([])

    const option_c = view.shadow_el.querySelector("[data-value='c']")
    expect_not_null(option_c)
    await mouse_click(option_c)
    expect(obj.value).to.be.equal(["c"])
  })

  it("should add an option when clicked and keep the menu open", async () => {
    const obj = MultiChoice.create({options})
    const {view} = await display(obj, null)
    view.show_menu()
    await view.ready

    const option = view.shadow_el.querySelector("[data-value='c']")
    expect_not_null(option)
    await mouse_click(option)
    await view.ready
    expect(obj.value).to.be.equal(["c"])
    expect(is_open(view)).to.be.true
    expect(menu(view)).to.be.equal(["a", "b", "d"])
  })

  it("should filter options by their labels, ignoring case", async () => {
    const obj = MultiChoice.create({options})
    const {view} = await display(obj, null)

    await search(view, "AN")
    expect(menu(view)).to.be.equal(["b"])
    expect(is_open(view)).to.be.true

    await search(view, "e")
    expect(menu(view)).to.be.equal(["a", "c", "d"])

    await search(view, "x")
    expect(menu(view)).to.be.equal([])
    expect(view.menu_message.value).to.be.equal("No results found")
  })

  it("should filter options by their values as well", async () => {
    const obj = MultiChoice.create({options: [["id-1", "One"], ["id-2", "Two"]]})
    const {view} = await display(obj, null)

    await search(view, "ID-2")
    expect(menu(view)).to.be.equal(["id-2"])

    await search(view, "o") // matches labels only
    expect(menu(view)).to.be.equal(["id-1", "id-2"])
  })

  it("should treat repeated values in options and value as one", async () => {
    const obj = MultiChoice.create({
      options: [["a", "Apples"], ["b", "Bananas"], ["a", "Avocados"]],
      value: ["a", "b", "a"],
      hide_selected: false,
    })
    const {view} = await display(obj, null)
    expect(chips(view)).to.be.equal(["Apples", "Bananas"])

    view.show_menu()
    await view.ready
    expect(menu(view)).to.be.equal(["a", "b"])
    expect(view.shadow_el.querySelectorAll("[role=option]").length).to.be.equal(2)

    const button = view.shadow_el.querySelector(".bk-chip-delete")
    expect_not_null(button)
    await mouse_click(button)
    expect(obj.value).to.be.equal(["b"])
    expect(chips(view)).to.be.equal(["Bananas"])
  })

  it("should limit options with option_limit and search_option_limit", async () => {
    const obj = MultiChoice.create({options, option_limit: 2, search_option_limit: 1})
    const {view} = await display(obj, null)
    expect(menu(view)).to.be.equal(["a", "b"])

    await search(view, "e")
    expect(menu(view)).to.be.equal(["a"])

    obj.search_option_limit = null
    await view.ready
    expect(menu(view)).to.be.equal(["a", "c", "d"])
  })

  it("should not add more than max_items values", async () => {
    const obj = MultiChoice.create({options, value: ["a"], max_items: 2})
    const {view} = await display(obj, null)
    expect(view.menu_message.value).to.be.null

    view.add_value("b")
    view.add_value("c")
    expect(obj.value).to.be.equal(["a", "b"])
    expect(view.menu_message.value).to.be.equal("Only 2 values can be added")
    expect(menu(view)).to.be.equal([])

    view.remove_value("a")
    expect(view.menu_message.value).to.be.null
    expect(menu(view)).to.be.equal(["a", "c", "d"])
  })

  it("should disable unselected options when max_items was reached with hide_selected=false", async () => {
    const obj = MultiChoice.create({options, value: ["a", "b"], max_items: 2, hide_selected: false})
    const {view} = await display(obj, null)
    expect(view.menu_message.value).to.be.equal("Only 2 values can be added")
    expect(view.menu_items.value.map((item) => item.disabled)).to.be.equal([false, false, true, true])

    view.show_menu()
    await view.ready
    const option_c = view.shadow_el.querySelector("[data-value='c']")
    expect_not_null(option_c)
    await mouse_click(option_c)
    expect(obj.value).to.be.equal(["a", "b"])

    const option_a = view.shadow_el.querySelector("[data-value='a']")
    expect_not_null(option_a)
    await mouse_click(option_a)
    expect(obj.value).to.be.equal(["b"])
  })

  it("should support keyboard navigation", async () => {
    const obj = MultiChoice.create({options})
    const {view} = await display(obj, null)

    await key(view, "ArrowDown") // opens the menu
    expect(is_open(view)).to.be.true

    await key(view, "ArrowDown")
    await key(view, "ArrowDown")
    await key(view, "ArrowUp")
    await key(view, "Enter")
    expect(obj.value).to.be.equal(["b"])

    await search(view, "da")
    await key(view, "Enter")
    expect(obj.value).to.be.equal(["b", "d"])
    expect(search_el(view).value).to.be.equal("")

    await key(view, "Backspace")
    expect(obj.value).to.be.equal(["b"])
  })

  it("should not allow interaction when disabled", async () => {
    const obj = MultiChoice.create({options, value: ["a"]})
    const {view} = await display(obj, null)
    view.show_menu()
    await view.ready
    expect(is_open(view)).to.be.true

    obj.disabled = true
    await view.ready
    expect(is_open(view)).to.be.false
    expect(search_el(view).disabled).to.be.true

    const button = view.shadow_el.querySelector<HTMLButtonElement>(".bk-chip-delete")
    expect_not_null(button)
    expect(button.disabled).to.be.true

    view.show_menu()
    await view.ready
    expect(is_open(view)).to.be.false
  })

  it("should scroll a long menu to keep the active option visible", async () => {
    const options = Array.from({length: 100}, (_, i) => `option ${i}`)
    const obj = MultiChoice.create({options})
    const {view} = await display(obj, null)

    await key(view, "ArrowDown") // opens the menu
    const menu_el = view.shadow_el.querySelector<HTMLElement>(".bk-menu")
    expect_not_null(menu_el)
    expect(menu_el.clientHeight).to.be.below(menu_el.scrollHeight)

    for (let i = 0; i < 50; i++) {
      await key(view, "ArrowDown")
    }
    const active_el = menu_el.querySelector<HTMLElement>(".bk-active")
    expect_not_null(active_el)
    const menu_box = menu_el.getBoundingClientRect()
    const active_box = active_el.getBoundingClientRect()
    expect(active_box.top >= menu_box.top && active_box.bottom <= menu_box.bottom).to.be.true
  })

  it("should keep the focus in the search field when the menu is pressed", async () => {
    const obj = MultiChoice.create({options})
    const {view} = await display(obj, null)
    await key(view, "ArrowDown") // opens the menu

    const menu_el = view.shadow_el.querySelector<HTMLElement>(".bk-menu")
    expect_not_null(menu_el)
    const event = new MouseEvent("mousedown", {bubbles: true, cancelable: true})
    menu_el.dispatchEvent(event)
    expect(event.defaultPrevented).to.be.true
  })

  it("should expose the menu as a listbox controlled by the search field", async () => {
    const obj = MultiChoice.create({options, value: ["a"], max_items: 1, hide_selected: false})
    const {view} = await display(obj, null)
    const el = search_el(view)
    expect(el.getAttribute("aria-expanded")).to.be.equal("false")
    expect(el.getAttribute("aria-activedescendant")).to.be.null

    await key(view, "ArrowDown") // opens the menu
    const menu_el = view.shadow_el.querySelector(`#${el.getAttribute("aria-controls")}`)
    expect_not_null(menu_el)
    expect(menu_el.getAttribute("role")).to.be.equal("listbox")
    expect(menu_el.getAttribute("aria-multiselectable")).to.be.equal("true")

    const option_els = [...menu_el.querySelectorAll("[role=option]")]
    expect(option_els.map((el) => el.getAttribute("aria-selected"))).to.be.equal(["true", "false", "false", "false"])
    expect(option_els.map((el) => el.getAttribute("aria-disabled"))).to.be.equal(["false", "true", "true", "true"])
    expect(el.getAttribute("aria-activedescendant")).to.be.equal(option_els[0].id)

    await key(view, "ArrowDown")
    expect(el.getAttribute("aria-activedescendant")).to.be.equal(option_els[1].id)

    // the message isn't an option, so it describes the search field
    const message_el = menu_el.querySelector(".bk-message")
    expect_not_null(message_el)
    expect(message_el.getAttribute("aria-hidden")).to.be.equal("true")
    expect(el.getAttribute("aria-describedby")).to.be.equal(message_el.id)
  })
})
