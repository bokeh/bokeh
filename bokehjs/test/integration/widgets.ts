import {display, column} from "#framework/layouts"
import {tap, mouse_click, mouse_enter, mouse_down} from "#framework/interactive"
import {expect, expect_not_null} from "#framework/assertions"

import {range} from "@bokehjs/core/util/array"
import {delay, paint} from "@bokehjs/core/util/defer"
import {color_schemes} from "@bokehjs/core/util/color_scheme"
import {ButtonType} from "@bokehjs/core/enums"
import type {ColorScheme} from "@bokehjs/core/enums"
import type {Color} from "@bokehjs/core/types"

import {Document} from "@bokehjs/document"
import {HTML} from "@bokehjs/models/dom"
import {Column, ColumnDataSource, Row} from "@bokehjs/models"
import {Tooltip} from "@bokehjs/models/ui/tooltip"

import {
  Button, Toggle, Dropdown,
  Checkbox, Switch, LightDark,
  CheckboxGroup, RadioGroup,
  CheckboxButtonGroup, RadioButtonGroup,
  PaletteSelect,
  TextInput, PasswordInput, AutocompleteInput, TextAreaInput, FileInput,
  NumericInput, Spinner, ColorPicker,
  MultiChoice, Select, MultiSelect,
  Slider, RangeSlider, DateSlider, DateRangeSlider, CategoricalSlider,
  TimePicker,
  Calendar, DateMarker, DatePicker, DateRangePicker, MultipleDatePicker,
  DatetimePicker, DatetimeRangePicker, MultipleDatetimePicker,
  Paragraph, Div, PreText,
  Progress,
  Markdown,
} from "@bokehjs/models/widgets"

import {
  DataTable,
  TableColumn,
} from "@bokehjs/models/widgets/tables"

import type {PickerBase, PickerBaseView} from "@bokehjs/models/widgets/picker_base"
import type {TextAreaInputView} from "@bokehjs/models/widgets/textarea_input"
import type {InputWidget, InputWidgetView} from "@bokehjs/models/widgets/input_widget"
import * as sliders_css from "@bokehjs/styles/widgets/sliders.css"

import * as palettes from "@bokehjs/api/palettes"

export async function open_picker(view: PickerBaseView): Promise<void> {
  view.open()
  await view.ready
  await paint() // let the pane be positioned
}

describe("Widgets", () => {
  it("should allow Button", async () => {
    const buttons = [...(function* () {
      for (const button_type of ButtonType) {
        yield Button.create({
          label: `Button ${button_type}`,
          button_type,
          width: 300, height: 30, sizing_mode: "fixed",
        })
      }
    })()]
    const obj = column(buttons)
    await display(obj, [350, buttons.length*(30 + 10) + 50])
  })

  it("should allow Toggle", async () => {
    const obj = Toggle.create({label: "Toggle 1", button_type: "primary"})
    await display(obj, [500, 100])
  })

  it("should allow Dropdown", async () => {
    const menu = ["Item 1", "Item 2", null, "Item 3"]
    const obj = Dropdown.create({label: "Dropdown 1", button_type: "primary", menu})
    await display(obj, [500, 100])
  })

  it("should allow Dropdown with menu open", async () => {
    const menu = ["Item 1", "Item 2", null, "Item 3"]
    const obj = Dropdown.create({label: "Dropdown 1", button_type: "primary", menu})
    const {view} = await display(obj, [500, 200])

    const button_el = view.shadow_el.querySelector("button")
    expect_not_null(button_el)

    await mouse_click(button_el)
    await view.ready
  })

  it("should allow split Dropdown", async () => {
    const menu = ["Item 1", "Item 2", null, "Item 3"]
    const obj = Dropdown.create({label: "Dropdown 2", button_type: "primary", menu, split: true})
    await display(obj, [500, 100])
  })

  it("should allow split Dropdown with menu open", async () => {
    const menu = ["Item 1", "Item 2", null, "Item 3"]
    const obj = Dropdown.create({label: "Dropdown 1", button_type: "primary", menu, split: true})
    const {view} = await display(obj, [500, 200])

    const toggle_el = view.shadow_el.querySelector(".bk-dropdown-toggle")
    expect_not_null(toggle_el)

    await mouse_click(toggle_el)
    await view.ready
  })

  describe("should support PaletteSelect", () => {
    const items: [string, Color[]][] = [
      ["RdBu", palettes.RdBu11],
      ["RdGy", palettes.RdGy11],
      ["RdYlBu", palettes.RdYlBu11],
      ["Spectral", palettes.Spectral11],
      ["RdYlGn", palettes.RdYlGn11],
      ["Accent", palettes.Accent8],
      ["Paired", palettes.Paired12],
      ["Magma", palettes.Magma256],
      ["Inferno", palettes.Inferno256],
      ["Plasma", palettes.Plasma256],
      ["Viridis", palettes.Viridis256],
      ["Cividis", palettes.Cividis256],
      ["Turbo", palettes.Turbo256],
    ]

    it("with default settings", async () => {
      const obj = PaletteSelect.create({value: "RdBu", items})
      const {view} = await display(obj, [250, 400])

      await tap(view.input_el)
      await view.ready
    })

    it("with ncols=3", async () => {
      const obj = PaletteSelect.create({value: "Magma", items, ncols: 3})
      const {view} = await display(obj, [500, 200])

      await tap(view.input_el)
      await view.ready
    })

    it("with swatch_width=20px", async () => {
      const obj = PaletteSelect.create({value: "Magma", items, ncols: 3, swatch_width: 20})
      const {view} = await display(obj, [500, 200])

      await tap(view.input_el)
      await view.ready
    })

    it("with swatch_height=50px", async () => {
      const obj = PaletteSelect.create({value: "Magma", items, ncols: 3, swatch_height: 50})
      const {view} = await display(obj, [500, 400])

      await tap(view.input_el)
      await view.ready
    })

    it("with disabled=true", async () => {
      const obj = PaletteSelect.create({value: "Accent", items, disabled: true})
      const {view} = await display(obj, [250, 50])

      await tap(view.input_el)
      await view.ready
    })
  })

  it("should allow Checkbox with active=false", async () => {
    const obj = Checkbox.create({active: false, label: "Inactive checkbox"})
    await display(obj, [500, 50])
  })

  it("should allow Checkbox with active=true", async () => {
    const obj = Checkbox.create({active: true, label: "Active checkbox"})
    await display(obj, [500, 50])
  })

  it("should allow Switch with active=false", async () => {
    const obj = Switch.create({active: false})
    await display(obj, [100, 30])
  })

  it("should allow Switch with active=true", async () => {
    const obj = Switch.create({active: true})
    await display(obj, [100, 30])
  })

  it("should allow Switch with active=null", async () => {
    const obj = Switch.create({active: null})
    await display(obj, [100, 30])
  })

  it("should allow Switch with active=false and off_icon", async () => {
    const obj = Switch.create({active: false, off_icon: "dark_theme"})
    await display(obj, [100, 30])
  })

  it("should allow Switch with active=true and on_icon", async () => {
    const obj = Switch.create({active: true, on_icon: "light_theme"})
    await display(obj, [100, 30])
  })

  it("should allow Switch with active=null and indeterminate_icon", async () => {
    const obj = Switch.create({active: null, indeterminate_icon: "system_theme"})
    await display(obj, [100, 30])
  })

  it("should allow Switch with active=true and label", async () => {
    const obj = Switch.create({active: true, label: "Display:"})
    await display(obj, [100, 30])
  })

  describe("should support Progress indicator widget", () => {
    describe("in determinate mode", () => {
      it("and horizontal orientation", async () => {
        const obj = Progress.create({
          mode: "determinate",
          orientation: "horizontal",
          value: 105,
          min: 0,
          max: 179,
          label: "@{index} of @{total} (@{percent}%)",
          width: 200,
        })
        await display(obj, [300, 100])
      })

      it("and vertical orientation", async () => {
        const obj = Progress.create({
          mode: "determinate",
          orientation: "vertical",
          value: 105,
          min: 0,
          max: 179,
          label: "@{index} of @{total} (@{percent}%)",
          height: 200,
        })
        await display(obj, [100, 300])
      })
    })
  })

  it("should allow CheckboxGroup", async () => {
    const obj = CheckboxGroup.create({labels: ["Option 1", "Option 2", "Option 3"], active: [0, 1]})
    await display(obj, [500, 100])
  })

  it("should allow RadioGroup", async () => {
    const obj = RadioGroup.create({labels: ["Option 1", "Option 2", "Option 3"], active: 0})
    await display(obj, [500, 100])
  })

  it("should allow CheckboxButtonGroup", async () => {
    const obj = CheckboxButtonGroup.create({labels: ["Option 1", "Option 2", "Option 3"], active: [0, 1]})
    await display(obj, [500, 100])
  })

  it("should allow CheckboxButtonGroup in vertical orientation", async () => {
    const obj = CheckboxButtonGroup.create({labels: ["Option 1", "Option 2", "Option 3"], active: [0, 1], orientation: "vertical"})
    await display(obj, [100, 150])
  })

  it("should allow RadioButtonGroup", async () => {
    const obj = RadioButtonGroup.create({labels: ["Option 1", "Option 2", "Option 3"], active: 0})
    await display(obj, [500, 100])
  })

  it("should allow RadioButtonGroup in vertical orientation", async () => {
    const obj = RadioButtonGroup.create({labels: ["Option 1", "Option 2", "Option 3"], active: 0, orientation: "vertical"})
    await display(obj, [100, 150])
  })

  it("should allow TextInput", async () => {
    const obj = TextInput.create({placeholder: "Enter value ..."})
    await display(obj, [500, 100])
  })

  it("should allow TextInput with prefix", async () => {
    const obj = TextInput.create({placeholder: "Enter temperature ...", prefix: "T"})
    await display(obj, [500, 100])
  })

  it("should allow TextInput with suffix", async () => {
    const obj = TextInput.create({placeholder: "Enter temperature ...", suffix: "\u2103"})
    await display(obj, [500, 100])
  })

  it("should allow TextInput with prefix and suffix", async () => {
    const obj = TextInput.create({placeholder: "Enter temperature ...", prefix: "T", suffix: "\u2103"})
    await display(obj, [500, 100])
  })

  it("should allow TextInput with title, prefix and suffix", async () => {
    const obj = TextInput.create({title: "Initial temperature:", placeholder: "Enter temperature ...", prefix: "T", suffix: "\u2103"})
    await display(obj, [500, 100])
  })

  it("should allow PasswordInput", async () => {
    const obj = PasswordInput.create({value: "foo"})
    await display(obj, [500, 100])
  })

  it("should allow PasswordInput with password visible", async () => {
    const obj = PasswordInput.create({value: "foo"})
    const {view} = await display(obj, [500, 100])
    const toggle_el = view.shadow_el.querySelector("button")
    expect_not_null(toggle_el)
    await mouse_click(toggle_el)
    await view.ready
  })

  it("should allow AutocompleteInput", async () => {
    const completions = ["aaa", "aab", "aac", "baa", "caa"]
    const obj = AutocompleteInput.create({placeholder: "Enter value ...", completions})
    await display(obj, [500, 100])
  })

  it("should allow AutocompleteInput with min_characters==0 and completions showed on focusin", async () => {
    const completions = ["aaa", "aab", "aac", "baa", "caa"]
    const obj = AutocompleteInput.create({placeholder: "Enter value ...", completions, min_characters: 0})
    const {view} = await display(obj, [500, 300])
    const input_el = view.shadow_el.querySelector("input")!
    input_el.dispatchEvent(new FocusEvent("focusin"))
    await view.ready
  })

  it("should allow TextAreaInput", async () => {
    const obj = TextAreaInput.create({placeholder: "Enter text ...", cols: 20, rows: 4})
    await display(obj, [500, 100])
  })

  // Allow the native resize handle to differ across Chrome versions.
  it.allowing(18)("should allow TextAreaInput with resizable=true", async () => {
    const obj = TextAreaInput.create({placeholder: "Enter text ...", cols: 20, rows: 4, resizable: true})
    const {view} = await display(obj, [500, 100])
    const {resize, overflow} = getComputedStyle(view.el)
    expect(resize).to.be.equal("both")
    expect(overflow).to.be.equal("auto")
  })

  describe("should support resizable TextAreaInput", () => {
    const value = "Some text\nspanning\nmultiple lines"

    // The browser's resize handle isn't rendered consistently (e.g. it depends on what was
    // rendered before), so hide it. This doesn't affect resizing via the API, used here.
    const stylesheets = [":host::-webkit-resizer { display: none; }"]

    function textarea_of(view: TextAreaInputView): HTMLTextAreaElement {
      const el = view.shadow_el.querySelector("textarea")
      expect_not_null(el)
      return el
    }

    it("when resized to a larger size", async () => {
      const obj = TextAreaInput.create({title: "Widget title", value, resizable: true, stylesheets})
      const {view} = await display(obj, [450, 250])
      view.el.style.width = "400px"
      view.el.style.height = "200px"
      await view.resized

      const {width, height} = view.el.getBoundingClientRect()
      expect([width, height]).to.be.equal([400, 200])
      expect(view.el.scrollHeight).to.be.equal(view.el.clientHeight)
      expect(textarea_of(view).clientHeight).to.be.above(150)
    })

    it("when resized below its minimum size", async () => {
      const obj = TextAreaInput.create({title: "Widget title", value, resizable: true, stylesheets})
      const {view} = await display(obj, [450, 250])
      view.el.style.width = "150px"
      view.el.style.height = "10px"
      await view.resized

      const {width, height} = view.el.getBoundingClientRect()
      expect(width).to.be.equal(150)
      expect(height).to.be.above(10)
      expect(view.el.scrollHeight).to.be.equal(view.el.clientHeight)
      expect(textarea_of(view).clientHeight).to.be.above(0)
    })
  })

  it("should allow FileInput", async () => {
    const obj = FileInput.create({accept: ".csv,.json.,.txt", multiple: false})
    await display(obj, [500, 100])
  })

  const picker_widgets: [string, (attrs: Partial<PickerBase.Attrs>) => PickerBase][] = [
    ["DatePicker", (attrs) => DatePicker.create({value: "2023-01-18", ...attrs})],
    ["DateRangePicker", (attrs) => DateRangePicker.create({value: ["2023-01-18", "2023-01-23"], ...attrs})],
    ["MultipleDatePicker", (attrs) => MultipleDatePicker.create({value: ["2023-01-18", "2023-01-23"], ...attrs})],
    ["DatetimePicker", (attrs) => DatetimePicker.create({value: "2023-01-18T09:37:52", ...attrs})],
    ["DatetimeRangePicker", (attrs) => {
      return DatetimeRangePicker.create({value: ["2023-01-18T09:37:52", "2023-01-23T20:17:25"], ...attrs})
    }],
    ["MultipleDatetimePicker", (attrs) => {
      return MultipleDatetimePicker.create({value: ["2023-01-18T09:37:52", "2023-01-23T20:17:25"], ...attrs})
    }],
    ["TimePicker", (attrs) => TimePicker.create({value: "09:37:52", ...attrs})],
  ]

  describe("should support prefix and suffix", () => {
    type Attrs = {title?: string, prefix?: string, suffix?: string}
    const widgets: [string, (attrs: Attrs) => InputWidget][] = [
      ["PasswordInput", (attrs) => PasswordInput.create({value: "foo", ...attrs})],
      ["AutocompleteInput", (attrs) => AutocompleteInput.create({placeholder: "Enter value ...", completions: ["aaa", "aab"], ...attrs})],
      ["TextAreaInput", (attrs) => TextAreaInput.create({placeholder: "Enter text ...", cols: 20, rows: 3, ...attrs})],
      ["NumericInput", (attrs) => NumericInput.create({value: 10, ...attrs})],
      ["Spinner", (attrs) => Spinner.create({value: 10, ...attrs})],
      ["Select", (attrs) => Select.create({options: ["Option 1", "Option 2"], value: "Option 1", ...attrs})],
      ["MultiSelect", (attrs) => MultiSelect.create({options: ["Option 1", "Option 2", "Option 3"], value: ["Option 2"], size: 3, ...attrs})],
      ["MultiChoice", (attrs) => MultiChoice.create({options: ["Option 1", "Option 2", "Option 3"], value: ["Option 2"], ...attrs})],
      ["ColorPicker", (attrs) => ColorPicker.create({color: "orange", ...attrs})],
      ["FileInput", (attrs) => FileInput.create({accept: ".csv", ...attrs})],
      ["PaletteSelect", (attrs) => {
        return PaletteSelect.create({value: "Accent", items: [["Accent", palettes.Accent8]], ...attrs})
      }],
      ...picker_widgets,
    ]

    // multi-line widgets need more room
    const tall = new Set(["TextAreaInput", "MultiSelect"])

    for (const [name, create] of widgets) {
      const viewport: [number, number] = [400, tall.has(name) ? 150 : 100]
      describe(`in ${name}`, () => {
        it("with prefix", async () => {
          await display(create({prefix: "T"}), viewport)
        })

        it("with suffix", async () => {
          await display(create({suffix: "\u2103"}), viewport)
        })

        it("with prefix and suffix", async () => {
          await display(create({prefix: "T", suffix: "\u2103"}), viewport)
        })

        it("with title, prefix and suffix", async () => {
          await display(create({title: "Widget title", prefix: "T", suffix: "\u2103"}), viewport)
        })
      })
    }
  })

  const input_widgets: [string, (attrs: Partial<InputWidget.Attrs>) => InputWidget][] = [
    ["TextInput", (attrs) => TextInput.create({placeholder: "Enter value ...", ...attrs})],
    ["PasswordInput", (attrs) => PasswordInput.create({value: "foo", ...attrs})],
    ["AutocompleteInput", (attrs) => AutocompleteInput.create({placeholder: "Enter value ...", completions: ["aaa", "aab"], ...attrs})],
    ["TextAreaInput", (attrs) => TextAreaInput.create({placeholder: "Enter text ...", cols: 20, rows: 3, ...attrs})],
    ["NumericInput", (attrs) => NumericInput.create({value: 10, ...attrs})],
    ["Spinner", (attrs) => Spinner.create({value: 10, ...attrs})],
    ["Select", (attrs) => Select.create({options: ["Option 1", "Option 2"], value: "Option 1", ...attrs})],
    ["MultiSelect", (attrs) => MultiSelect.create({options: ["Option 1", "Option 2", "Option 3"], value: ["Option 2"], size: 3, ...attrs})],
    ["MultiChoice", (attrs) => MultiChoice.create({options: ["Option 1", "Option 2", "Option 3"], value: ["Option 2"], ...attrs})],
    ["ColorPicker", (attrs) => ColorPicker.create({color: "orange", ...attrs})],
    ["FileInput", (attrs) => FileInput.create({accept: ".csv", ...attrs})],
  ]

  describe("should support title and description", () => {
    const viewport: [number, number] = [400, 150]
    const title = "Widget title"
    const tooltip = () => Tooltip.create({content: "Widget description.", position: "right"})

    async function help_button_of(view: InputWidgetView): Promise<HTMLElement> {
      const {desc_el} = view
      expect_not_null(desc_el)
      return desc_el
    }

    for (const [name, create] of [...input_widgets, ...picker_widgets]) {
      describe(`in ${name}`, () => {
        it("without title", async () => {
          await display(create({}), viewport)
        })

        it("with title", async () => {
          await display(create({title}), viewport)
        })

        it("with title and help button", async () => {
          await display(create({title, description: "Widget description."}), viewport)
        })

        it("with title and tooltip description shown after hovering over help button", async () => {
          const {view} = await display(create({title, description: tooltip()}), viewport)
          await mouse_enter(await help_button_of(view))
          await view.ready
        })

        it("with title and tooltip description pinned after clicking on help button", async () => {
          const {view} = await display(create({title, description: tooltip()}), viewport)
          const help_el = await help_button_of(view)
          await mouse_enter(help_el)
          await mouse_down(help_el)
          await view.ready
        })
      })
    }
  })

  describe("should support disabled and focused states", () => {
    const viewport: [number, number] = [400, 150]
    const title = "Widget title"

    function input_of(view: InputWidgetView): HTMLElement {
      const el = view.shadow_el.getElementById("input")
      expect_not_null(el)
      return el
    }

    for (const [name, create] of input_widgets) {
      describe(`in ${name}`, () => {
        it("when disabled", async () => {
          await display(create({title, disabled: true}), viewport)
        })

        it("when focused", async () => {
          const {view} = await display(create({title}), viewport)
          input_of(view).focus()
          await view.ready
        })
      })
    }

    for (const [name, create] of picker_widgets) {
      describe(`in ${name}`, () => {
        it("when disabled", async () => {
          await display(create({title, disabled: true}), viewport)
        })

        // Focusing picker's input opens the calendar.
        it("when focused", async () => {
          const {view} = await display(create({title}), [400, 520])
          input_of(view).focus()
          await view.ready
          await paint() // let the pane be positioned
          expect(view.is_open.value).to.be.true
        })
      })
    }
  })

  it("should allow MultiChoice", async () => {
    const obj = MultiChoice.create({options: ["Option 1", "Option 2", "Option 3"], value: ["Option 1", "Option 3"]})
    await display(obj, [500, 100])
  })

  it("should allow MultiChoice with empty value", async () => {
    const obj = MultiChoice.create({options: ["Option 1", "Option 2", "Option 3"]})
    await display(obj, [500, 100])
  })

  describe("should support MultiChoice", () => {
    const options = ["Option 1", "Option 2", "Option 3", "Option 4"]

    it("with solid=false", async () => {
      const obj = MultiChoice.create({options, value: ["Option 1", "Option 3"], solid: false})
      await display(obj, [500, 100])
    })

    it("with delete_button=false", async () => {
      const obj = MultiChoice.create({options, value: ["Option 1", "Option 3"], delete_button: false})
      await display(obj, [500, 100])
    })

    it("with chips wrapping onto multiple lines", async () => {
      const obj = MultiChoice.create({options, value: options, width: 200})
      await display(obj, [250, 100])
    })

    it("with menu open", async () => {
      const obj = MultiChoice.create({options, value: ["Option 2"], width: 300})
      const {view} = await display(obj, [350, 200])
      view.show_menu()
      await view.ready
    })

    it("with menu open and hide_selected=false", async () => {
      const obj = MultiChoice.create({options, value: ["Option 2", "Option 4"], hide_selected: false, width: 300})
      const {view} = await display(obj, [350, 200])
      view.show_menu()
      await view.ready
    })

    it("with menu open and max_items reached", async () => {
      const obj = MultiChoice.create({options, value: ["Option 2", "Option 4"], max_items: 2, width: 300})
      const {view} = await display(obj, [350, 200])
      view.show_menu()
      await view.ready
    })

    it("with menu open and max_items reached and hide_selected=false", async () => {
      const obj = MultiChoice.create({options, value: ["Option 2", "Option 4"], max_items: 2, hide_selected: false, width: 300})
      const {view} = await display(obj, [350, 200])
      view.show_menu()
      await view.ready
    })
  })

  it("should allow Select", async () => {
    const obj = Select.create({options: ["Option 1", "Option 2", "Option 3"], value: "Option 1"})
    await display(obj, [500, 100])
  })

  it("should allow Select with empty value", async () => {
    const obj = Select.create({options: ["Option 1", "Option 2", "Option 3"]})
    await display(obj, [500, 100])
  })

  it("should allow Select with non-string options", async () => {
    const obj = Select.create({options: [[10, "Option 1"], [20, "Option 2"], [30, "Option 3"]], value: 10})
    await display(obj, [500, 100])
  })

  it("should allow MultiSelect", async () => {
    const options = range(16).map((i) => `Option ${i+1}`)
    const obj = MultiSelect.create({options, size: 6})
    await display(obj, [500, 150])
  })

  it("should allow Slider with math text string on title", async () => {
    const obj = Slider.create({title: "$$\\mu$$", value: 10, start: 0, end: 100, step: 0.5})
    await display(obj, [500, 100])
  })

  it("should allow Slider", async () => {
    const obj = Slider.create({value: 10, start: 0, end: 100, step: 0.5})
    await display(obj, [500, 100])
  })

  it("should allow DateSlider", async () => {
    const obj = DateSlider.create({
      value: Date.UTC(2016, 1, 1),
      start: Date.UTC(2015, 1, 1),
      end: Date.UTC(2017, 12, 31),
    })
    await display(obj, [500, 100])
  })

  it("should allow RangeSlider", async () => {
    const obj = RangeSlider.create({value: [10, 90], start: 0, end: 100, step: 0.5})
    await display(obj, [500, 100])
  })

  it("should allow DateRangeSlider", async () => {
    const obj = DateRangeSlider.create({
      value: [Date.UTC(2016, 1, 1), Date.UTC(2016, 12, 31)],
      start: Date.UTC(2015, 1, 1),
      end: Date.UTC(2017, 12, 31),
    })
    await display(obj, [500, 100])
  })

  it("should allow CategoricalSlider", async () => {
    const obj = CategoricalSlider.create({categories: ["a", "b", "c", "d"], value: "b"})
    await display(obj, [500, 100])
  })

  describe("should allow keyboard focused", () => {
    // focus that doesn't originate from pointer interaction is considered keyboard focus
    async function focus(view: {shadow_el: ShadowRoot, ready: Promise<void>}, css_class: string, index: number = 0): Promise<void> {
      const el = view.shadow_el.querySelectorAll<HTMLElement>(`.${css_class}`)[index]
      expect_not_null(el)
      el.focus()
      await view.ready
    }

    it("handle of Slider", async () => {
      const obj = Slider.create({value: 10, start: 0, end: 100, step: 0.5})
      const {view} = await display(obj, [500, 100])
      await focus(view, sliders_css.handle)
    })

    it("handle of RangeSlider", async () => {
      const obj = RangeSlider.create({value: [10, 90], start: 0, end: 100, step: 0.5})
      const {view} = await display(obj, [500, 100])
      await focus(view, sliders_css.handle, 1)
    })

    it("span of RangeSlider", async () => {
      const obj = RangeSlider.create({value: [10, 90], start: 0, end: 100, step: 0.5})
      const {view} = await display(obj, [500, 100])
      await focus(view, sliders_css.span)
    })
  })

  it("should allow DatePicker", async () => {
    const d0 = "2023-01-18"
    const obj = DatePicker.create({value: d0, width: 400})
    const {view} = await display(obj, [500, 400])
    await open_picker(view)
  })

  it("should allow DateRangePicker", async () => {
    const d0 = "2023-01-18"
    const d1 = "2023-01-23"
    const obj = DateRangePicker.create({value: [d0, d1], width: 400})
    const {view} = await display(obj, [500, 400])
    await open_picker(view)
  })

  it("should allow MultipleDatePicker", async () => {
    const d0 = "2023-01-18"
    const d1 = "2023-01-23"
    const d2 = "2023-01-24"
    const d3 = "2023-01-27"
    const obj = MultipleDatePicker.create({value: [d0, d1, d2, d3], width: 400})
    const {view} = await display(obj, [500, 400])
    await open_picker(view)
  })

  it("should allow DatetimePicker", async () => {
    const d0 = "2023-01-18T09:37:52"
    const obj = DatetimePicker.create({value: d0, width: 400})
    const {view} = await display(obj, [500, 400])
    await open_picker(view)
  })

  it("should allow DatetimeRangePicker", async () => {
    const d0 = "2023-01-18T09:37:52"
    const d1 = "2023-01-23T20:17:25"
    const obj = DatetimeRangePicker.create({value: [d0, d1], width: 400})
    const {view} = await display(obj, [500, 500])
    await open_picker(view)
  })

  it("should allow MultipleDatetimePicker", async () => {
    const d0 = "2023-01-18T09:37:52"
    const d1 = "2023-01-23T20:17:25"
    const d2 = "2023-01-24T15:00:00"
    const d3 = "2023-01-27T03:59:59"
    const obj = MultipleDatetimePicker.create({value: [d0, d1, d2, d3], width: 400})
    const {view} = await display(obj, [500, 400])
    await open_picker(view)
  })

  it("should allow TimePicker", async () => {
    const t0 = "09:37:52"
    const obj = TimePicker.create({value: t0})
    const {view} = await display(obj, [500, 150])
    await open_picker(view)
  })

  it("should allow TimePicker with seconds", async () => {
    const t0 = "09:37:52"
    const obj = TimePicker.create({value: t0, time_format: "H:i:S", seconds: true})
    const {view} = await display(obj, [500, 150])
    await open_picker(view)
  })

  it("should allow TimePicker with seconds and 12h clock", async () => {
    const t0 = "09:37:52"
    const obj = TimePicker.create({value: t0, time_format: "H:i:S", seconds: true, clock: "12h"})
    const {view} = await display(obj, [500, 150])
    await open_picker(view)
  })

  describe("should support date and time pickers", () => {
    const title = "Widget title"
    const description = "Widget description."

    for (const [name, create] of picker_widgets) {
      describe(`in ${name}`, () => {
        it("with title and description when opened", async () => {
          const {view} = await display(create({title, description, width: 400}), [500, 520])
          await open_picker(view)
        })
      })
    }

    describe("in DatePicker", () => {
      const value = "2023-01-18"

      it("with inline=true", async () => {
        await display(DatePicker.create({value, inline: true, width: 400}), [500, 400])
      })

      it("with inline=true and disabled=true", async () => {
        await display(DatePicker.create({value, inline: true, disabled: true, width: 400}), [500, 400])
      })

      it("with position=above when opened", async () => {
        const picker = DatePicker.create({value, position: "above", width: 400})
        const spacer = Div.create({width: 400, height: 350})
        const {view} = await display(column([spacer, picker]), [500, 450])
        await open_picker(view.owner.get_one(picker))
      })

      it("with min_date and max_date when opened", async () => {
        const picker = DatePicker.create({value, min_date: "2023-01-10", max_date: "2023-01-25", width: 400})
        const {view} = await display(picker, [500, 400])
        await open_picker(view)
      })

      it("with min_date and max_date and the list of months opened", async () => {
        const picker = DatePicker.create({value, min_date: "2022-11-10", max_date: "2023-03-20", width: 400})
        const {view} = await display(picker, [500, 500])
        await open_picker(view)
        const months_el = view.shadow_el.querySelector<HTMLElement>("[role=combobox]")
        expect_not_null(months_el)
        months_el.click()
        await view.ready
      })

      it("with disabled_dates when opened", async () => {
        const disabled_dates = ["2023-01-02", ["2023-01-09", "2023-01-13"] as [string, string], "2023-01-30"]
        const {view} = await display(DatePicker.create({value, disabled_dates, width: 400}), [500, 400])
        await open_picker(view)
      })

      it("with enabled_dates when opened", async () => {
        const enabled_dates = ["2023-01-02", ["2023-01-16", "2023-01-20"] as [string, string], "2023-01-30"]
        const {view} = await display(DatePicker.create({value, enabled_dates, width: 400}), [500, 400])
        await open_picker(view)
      })

      it("with week_numbers when opened", async () => {
        const {view} = await display(DatePicker.create({value, week_numbers: true, width: 400}), [500, 400])
        await open_picker(view)
      })

      it("with first_day_of_week=sunday and week_numbers when opened", async () => {
        const {view} = await display(DatePicker.create({value, first_day_of_week: "sunday", week_numbers: true, width: 400}), [500, 400])
        await open_picker(view)
      })

      it("with markers when opened", async () => {
        const markers = [
          DateMarker.create({dates: ["2023-01-02", "2023-01-16"], label: "Holiday", color: "red"}),
          DateMarker.create({dates: [["2023-01-16", "2023-01-20"]], label: "Trip", color: "green"}),
          DateMarker.create({dates: ["2023-01-18", "2023-01-30"], label: "Deadline"}),
        ]
        const disabled_dates = ["2023-01-30"]
        const {view} = await display(DatePicker.create({value, markers, disabled_dates, width: 400}), [500, 400])
        await open_picker(view)
      })

      it("with date_format", async () => {
        await display(DatePicker.create({value, date_format: "F j, Y", width: 400}), [500, 100])
      })
    })

    describe("in MultipleDatePicker", () => {
      it("with separator", async () => {
        const value = ["2023-01-18", "2023-01-23", "2023-01-24"]
        await display(MultipleDatePicker.create({value, separator: " | ", width: 400}), [500, 100])
      })
    })

    describe("in DatetimePicker", () => {
      it("with seconds and 12h clock when opened", async () => {
        const picker = DatetimePicker.create({
          value: "2023-01-18T21:37:52",
          seconds: true,
          clock: "12h",
          date_format: "Y-m-d h:i:S K",
          width: 400,
        })
        const {view} = await display(picker, [500, 450])
        await open_picker(view)
      })
    })
  })

  it("should allow Div", async () => {
    const obj = Div.create({text: "some <b>text</b>"})
    await display(obj, [500, 100])
  })

  it("should allow Div with float children", async () => {
    const html = 'Some <b>bold text<b/>.<div style="float: left; width: 40px; height: 40px; background-color: red"></div>'
    const obj = Div.create({text: html, styles: {border: "1px dotted blue", padding: "5px"}})
    await display(obj, [500, 100])
  })

  it("should allow Paragraph", async () => {
    const obj = Paragraph.create({text: "some text"})
    await display(obj, [500, 100])
  })

  it("should allow PreText", async () => {
    const obj = PreText.create({text: "some text"})
    await display(obj, [500, 100])
  })

  it("should allow Markdown", async () => {
    const obj = Markdown.create({text: "**Bold text** with some *italic text* and `inline code`."})
    await display(obj, [500, 100])
  })

  it("should allow DataTable in force_fit mode", async () => {
    const source = ColumnDataSource.create({data: {index: [0, 1, 2, 10], bar: [3.4, 1.2, 0, -10]}})
    const index_col = TableColumn.create({field: "index", title: "Index"})
    const bar_col = TableColumn.create({field: "bar", title: "Bar"})
    const columns = [index_col, bar_col]
    const table = DataTable.create({source, columns, autosize_mode: "force_fit"})
    await display(table, [600, 400])
  })

  it("should allow DataTable in fit_columns mode", async () => {
    const source = ColumnDataSource.create({data: {index: [0, 1, 2, 10], bar: [3.4, 1.2, 0, -10]}})
    const index_col = TableColumn.create({field: "index", title: "Index"})
    const bar_col = TableColumn.create({field: "bar", title: "Bar"})
    const columns = [index_col, bar_col]
    const table = DataTable.create({source, columns, autosize_mode: "fit_columns"})
    await display(table, [600, 400])
  })

  // TODO: fit_viewport needs a redesign
  // TODO: add support for xfail()
  it.skip("should allow DataTable in fit_viewport mode", async () => {
    const source = ColumnDataSource.create({data: {index: [0, 1, 2, 10], bar: [3.4, 1.2, 0, -10]}})
    const index_col = TableColumn.create({field: "index", title: "Index"})
    const bar_col = TableColumn.create({field: "bar", title: "Bar"})
    const columns = [index_col, bar_col]
    const table = DataTable.create({source, columns, autosize_mode: "fit_viewport"})
    await display(table, [600, 400])
  })

  it("should allow DataTable in none mode", async () => {
    const source = ColumnDataSource.create({data: {index: [0, 1, 2, 10], bar: [3.4, 1.2, 0, -10]}})
    const index_col = TableColumn.create({field: "index", title: "Index", width: 200})
    const bar_col = TableColumn.create({field: "bar", title: "Bar", width: 350})
    const columns = [index_col, bar_col]
    const table = DataTable.create({source, columns, autosize_mode: "none"})
    await display(table, [600, 400])
  })

  it("should allow DataTable to toggle column visibility", async () => {
    const source = ColumnDataSource.create({data: {index: [0, 1, 2, 10], foo: [10, 20, 30, 40], bar: [3.4, 1.2, 0, -10]}})
    const index_col = TableColumn.create({field: "index", title: "Index", width: 200})
    const foo_col = TableColumn.create({field: "foo", title: "Foo", width: 350})
    const bar_col = TableColumn.create({field: "bar", title: "Bar", width: 350})
    const columns = [index_col, foo_col, bar_col]
    const table = DataTable.create({source, columns, autosize_mode: "none"})
    const {view} = await display(table, [600, 400])
    foo_col.visible = false
    await view.ready
  })

  it("should allow DataTable with and without HTML column titles", async () => {
    const source = ColumnDataSource.create({data: {c1: [0, 1, 2, 10], c2: [10, 20, 30, 40], c3: [3.4, 1.2, 0, -10]}})
    const columns = [
      TableColumn.create({field: "c1", title: "a<b", width: 200}),
      TableColumn.create({field: "c2", title: HTML.create({html: "a<b"}), width: 200}),
      TableColumn.create({field: "c3", title: HTML.create({html: "<b>a&lt;b</b>"}), width: 200}),
    ]
    const table = DataTable.create({source, columns, autosize_mode: "none"})
    await display(table, [600, 400])
  })

  it("should allow TeX on Divs with mathstrings", async () => {
    const obj = Div.create({
      text: `When \\(a \\ne 0\\), there are two solutions to \\(ax^2 + bx + c = 0\\) and they are
        $$x = {-b \\pm \\sqrt{b^2-4ac} \\over 2a}.$$`,
    })

    await display(obj, [320, 120])
  })

  it("should allow TeX on Paragraph with mathstrings", async () => {
    const obj = Paragraph.create({
      text: `When \\(a \\ne 0\\), there are two solutions to \\(ax^2 + bx + c = 0\\) and they are
        $$x = {-b \\pm \\sqrt{b^2-4ac} \\over 2a}.$$`,
    })

    await display(obj, [320, 120])
  })

  it("should not allow TeX on PreText with mathstrings", async () => {
    const obj = PreText.create({
      text: "When \\(a \\ne 0\\)",
    })

    await display(obj, [525, 75])
  })

  it("should not process TeX on Divs with mathstrings and disable_math=true", async () => {
    const obj = Div.create({
      text: `When \\(a \\ne 0\\), there are two solutions to \\(ax^2 + bx + c = 0\\) and they are
        $$x = {-b \\pm \\sqrt{b^2-4ac} \\over 2a}.$$`,
      disable_math: true,
    })

    await display(obj, [320, 120])
  })

  it("should not process TeX on Divs with mathstrings and render_as_text=true", async () => {
    const obj = Div.create({
      text: `When \\(a \\ne 0\\), there are two solutions to \\(ax^2 + bx + c = 0\\) and they are
        $$x = {-b \\pm \\sqrt{b^2-4ac} \\over 2a}.$$`,
      render_as_text: true,
    })

    await display(obj, [320, 120])
  })

  describe("should support Calendar", () => {
    const month: [number, number] = [2024, 3]

    it("in single mode", async () => {
      await display(Calendar.create({month, selection: ["2024-03-15"]}), [300, 330])
    })

    it("in multiple mode", async () => {
      await display(Calendar.create({mode: "multiple", selection: ["2024-03-11", "2024-03-13", "2024-03-21"]}), [300, 330])
    })

    it("in range mode", async () => {
      await display(Calendar.create({mode: "range", selection: [["2024-03-11", "2024-03-15"]]}), [300, 330])
    })

    it("in ranges mode", async () => {
      const selection: Calendar.Attrs["selection"] = [["2024-03-04", "2024-03-06"], "2024-03-13", ["2024-03-18", "2024-03-22"]]
      await display(Calendar.create({mode: "ranges", selection}), [300, 330])
    })

    it("with constraints, markers and week numbers", async () => {
      const markers = [
        DateMarker.create({dates: ["2024-03-17"], label: "Holiday", color: "green"}),
        DateMarker.create({dates: [["2024-03-11", "2024-03-15"]], label: "Conference", color: "orange"}),
      ]
      const calendar = Calendar.create({
        mode: "ranges",
        selection: [["2024-03-04", "2024-03-06"]],
        min_date: "2024-03-02",
        max_date: "2024-03-29",
        disabled_dates: [["2024-03-23", "2024-03-24"]],
        markers,
        week_numbers: true,
        first_day_of_week: "sunday",
      })
      await display(calendar, [330, 330])
    })

    it("with time in range mode", async () => {
      const selection: Calendar.Attrs["selection"] = [["2024-03-11T09:00:00", "2024-03-15T17:30:00"]]
      await display(Calendar.create({mode: "range", time: true, seconds: true, clock: "12h", selection}), [330, 450])
    })

    it("with a started range previewed up to the hovered day", async () => {
      const selection: Calendar.Attrs["selection"] = [["2024-03-04", "2024-03-06"]]
      const {view} = await display(Calendar.create({mode: "ranges", selection}), [300, 330])
      const pointer = async (type: string, iso: string) => {
        const el = view.shadow_el.querySelector(`[data-date="${iso}"]`)!
        const {left, top, width, height} = el.getBoundingClientRect()
        const clientX = left + width/2
        const clientY = top + height/2
        el.dispatchEvent(new PointerEvent(type, {bubbles: true, composed: true, clientX, clientY, pointerType: "mouse", isPrimary: true, pointerId: 1, buttons: type == "pointerdown" ? 1 : 0}))
        await paint()
      }
      await pointer("pointerdown", "2024-03-13")
      await pointer("pointerup", "2024-03-13")
      await delay(300) // past the double tap threshold
      await pointer("pointermove", "2024-03-20")
    })

    it("with disabled=true", async () => {
      await display(Calendar.create({mode: "range", time: true, selection: [["2024-03-11", "2024-03-15"]], disabled: true}), [300, 450])
    })
  })

  describe("should support LightDark widget", () => {
    async function display_with(layout: Row, color_scheme: ColorScheme) {
      const doc = new Document()
      doc.config.color_scheme = color_scheme
      doc.add_root(layout)
      return display(doc, [540, 360])
    }

    describe("with control=toggle", () => {
      for (const color_scheme of color_schemes) {
        it(`and color_scheme=${color_scheme}`, async () => {
          const toggles = [
            LightDark.create({control: "toggle"}),
            LightDark.create({control: "toggle", show_labels: true}),
            LightDark.create({control: "toggle", show_icons: false, show_labels: true}),
            LightDark.create({control: "toggle", disabled: true}),
          ]
          const doc = new Document()
          doc.config.color_scheme = color_scheme
          doc.add_root(Row.create({children: toggles, stylesheets: [":host { background-color: var(--background-color); }"]}))
          await display(doc, [300, 60])
        })
      }
    })

    describe("with control=button_group", () => {
      for (const color_scheme of color_schemes) {
        it(`and color_scheme=${color_scheme}`, async () => {
          const groups = [
            LightDark.create({control: "button_group"}),
            LightDark.create({control: "button_group", show_labels: true}),
            LightDark.create({control: "button_group", show_icons: false, show_labels: true}),
            LightDark.create({control: "button_group", disabled: true}),
          ]
          const doc = new Document()
          doc.config.color_scheme = color_scheme
          doc.add_root(Column.create({children: groups, stylesheets: [":host { background-color: var(--background-color); }"]}))
          await display(doc, [300, 160])
        })
      }
    })

    describe("with control=dropdown", () => {
      for (const color_scheme of color_schemes) {
        it(`and color_scheme=${color_scheme}`, async () => {
          const dropdowns = [
            LightDark.create({control: "dropdown"}),
            LightDark.create({control: "dropdown", show_labels: false}),
            LightDark.create({control: "dropdown", show_icons: false}),
            LightDark.create({control: "dropdown", disabled: true}),
          ]
          const doc = new Document()
          doc.config.color_scheme = color_scheme
          doc.add_root(Column.create({children: dropdowns, stylesheets: [":host { background-color: var(--background-color); }"]}))
          await display(doc, [200, 160])
        })

        it(`and color_scheme=${color_scheme} when open`, async () => {
          const light_dark = LightDark.create({control: "dropdown"})
          const doc = new Document()
          doc.config.color_scheme = color_scheme
          doc.add_root(Column.create({children: [light_dark], stylesheets: [":host { background-color: var(--background-color); }"]}))
          const {views: [view]} = await display(doc, [200, 160])
          const button = view.owner.get_one(light_dark).shadow_el.querySelector("button")
          expect_not_null(button)
          button.click()
          await paint()
        })
      }
    })

    it("with color_scheme=dark and widgets following a dark color scheme", async () => {
      const light_dark = LightDark.create()
      const w0 = Button.create({label: "Button"})
      const w1 = Toggle.create({label: "Toggle"})
      const w2 = Dropdown.create({label: "Dropdown"})
      const w3 = CheckboxGroup.create({labels: ["Option 1", "Option 2", "Option 3"], active: [0, 1]})
      const w4 = RadioGroup.create({labels: ["Option 1", "Option 2", "Option 3"], active: 0})
      const w5 = CheckboxButtonGroup.create({labels: ["Option 1", "Option 2", "Option 3"], active: [0, 1]})
      const w6 = RadioButtonGroup.create({labels: ["Option 1", "Option 2", "Option 3"], active: 0})
      const w7 = TextInput.create({title: "Initial temperature:", placeholder: "Enter temperature ...", prefix: "T", suffix: "\u2103"})
      const w8 = PasswordInput.create({value: "foo"})
      const w9 = AutocompleteInput.create({
        placeholder: "Enter value ...",
        completions: ["aaa", "aab", "aac", "baa", "caa"],
      })
      const w10 = MultiChoice.create({options: ["Option 1", "Option 2", "Option 3"]})
      const w11 = Select.create({options: ["Option 1", "Option 2", "Option 3"], value: "Option 1"})
      const w12 = Slider.create({value: 10, start: 0, end: 100, step: 0.5})
      const w_columns = [
        column([light_dark, w0, w1, w2, w3, w4, w5, w6]),
        column([w5, w6, w7, w8, w9, w10, w11, w12]),
      ]
      const layout = Row.create({children: w_columns})
      await display_with(layout, "dark")
    })

    it("with color_scheme=dark and widgets following a dark color scheme inside a layout with a stylesheet", async () => {
      const light_dark = LightDark.create()
      const w0 = Button.create({label: "Button"})
      const w1 = Toggle.create({label: "Toggle"})
      const w2 = Dropdown.create({label: "Dropdown"})
      const w3 = CheckboxGroup.create({labels: ["Option 1", "Option 2", "Option 3"], active: [0, 1]})
      const w4 = RadioGroup.create({labels: ["Option 1", "Option 2", "Option 3"], active: 0})
      const w5 = CheckboxButtonGroup.create({labels: ["Option 1", "Option 2", "Option 3"], active: [0, 1]})
      const w6 = RadioButtonGroup.create({labels: ["Option 1", "Option 2", "Option 3"], active: 0})
      const w7 = TextInput.create({title: "Initial temperature:", placeholder: "Enter temperature ...", prefix: "T", suffix: "\u2103"})
      const w8 = PasswordInput.create({value: "foo"})
      const w9 = AutocompleteInput.create({
        placeholder: "Enter value ...",
        completions: ["aaa", "aab", "aac", "baa", "caa"],
      })
      const w10 = MultiChoice.create({options: ["Option 1", "Option 2", "Option 3"]})
      const w11 = Select.create({options: ["Option 1", "Option 2", "Option 3"], value: "Option 1"})
      const w12 = Slider.create({value: 10, start: 0, end: 100, step: 0.5})
      const w_columns = [
        column([light_dark, w0, w1, w2, w3, w4, w5, w6]),
        column([w5, w6, w7, w8, w9, w10, w11, w12]),
      ]
      const layout = Row.create({children: w_columns, stylesheets: [":host { background-color: var(--background-color); }"]})
      await display_with(layout, "dark")
    })

    it("with color_scheme=light and widgets following a light color scheme", async () => {
      const light_dark = LightDark.create()
      const w0 = Button.create({label: "Button"})
      const w1 = Toggle.create({label: "Toggle"})
      const w2 = Dropdown.create({label: "Dropdown"})
      const w3 = CheckboxGroup.create({labels: ["Option 1", "Option 2", "Option 3"], active: [0, 1]})
      const w4 = RadioGroup.create({labels: ["Option 1", "Option 2", "Option 3"], active: 0})
      const w5 = CheckboxButtonGroup.create({labels: ["Option 1", "Option 2", "Option 3"], active: [0, 1]})
      const w6 = RadioButtonGroup.create({labels: ["Option 1", "Option 2", "Option 3"], active: 0})
      const w7 = TextInput.create({title: "Initial temperature:", placeholder: "Enter temperature ...", prefix: "T", suffix: "\u2103"})
      const w8 = PasswordInput.create({value: "foo"})
      const w9 = AutocompleteInput.create({
        placeholder: "Enter value ...",
        completions: ["aaa", "aab", "aac", "baa", "caa"],
      })
      const w10 = MultiChoice.create({options: ["Option 1", "Option 2", "Option 3"]})
      const w11 = Select.create({options: ["Option 1", "Option 2", "Option 3"], value: "Option 1"})
      const w12 = Slider.create({value: 10, start: 0, end: 100, step: 0.5})
      const w_columns = [
        column([light_dark, w0, w1, w2, w3, w4, w5, w6]),
        column([w5, w6, w7, w8, w9, w10, w11, w12]),
      ]
      const layout = Row.create({children: w_columns})
      await display_with(layout, "light")
    })

    it("with color_scheme=system and widgets following the system color scheme", async () => {
      const light_dark = LightDark.create()
      const w0 = Button.create({label: "Button"})
      const w1 = Toggle.create({label: "Toggle"})
      const w2 = Dropdown.create({label: "Dropdown"})
      const w3 = CheckboxGroup.create({labels: ["Option 1", "Option 2", "Option 3"], active: [0, 1]})
      const w4 = RadioGroup.create({labels: ["Option 1", "Option 2", "Option 3"], active: 0})
      const w5 = CheckboxButtonGroup.create({labels: ["Option 1", "Option 2", "Option 3"], active: [0, 1]})
      const w6 = RadioButtonGroup.create({labels: ["Option 1", "Option 2", "Option 3"], active: 0})
      const w7 = TextInput.create({title: "Initial temperature:", placeholder: "Enter temperature ...", prefix: "T", suffix: "\u2103"})
      const w8 = PasswordInput.create({value: "foo"})
      const w9 = AutocompleteInput.create({
        placeholder: "Enter value ...",
        completions: ["aaa", "aab", "aac", "baa", "caa"],
      })
      const w10 = MultiChoice.create({options: ["Option 1", "Option 2", "Option 3"]})
      const w11 = Select.create({options: ["Option 1", "Option 2", "Option 3"], value: "Option 1"})
      const w12 = Slider.create({value: 10, start: 0, end: 100, step: 0.5})
      const w_columns = [
        column([light_dark, w0, w1, w2, w3, w4, w5, w6]),
        column([w5, w6, w7, w8, w9, w10, w11, w12]),
      ]
      const layout = Row.create({children: w_columns})
      await display_with(layout, "system")
    })
  })
})

describe("Rows of widgets", () => {
  it("should allow different content and fixed height", async () => {
    const w0 = TextInput.create({value: "Widget 1"})
    const w1 = TextInput.create({value: "Widget 2", height: 50})
    const row = Row.create({children: [w0, w1]})
    await display(row, [700, 100])
  })

  it("should allow DataTable to fill row", async () => {
    const source = ColumnDataSource.create({data: {index: [0, 1, 2, 10], bar: [3.4, 1.2, 0, -10]}})
    const index_col = TableColumn.create({field: "index", title: "Index"})
    const bar_col = TableColumn.create({field: "bar", title: "Bar"})
    const columns = [index_col, bar_col]
    const table = DataTable.create({source, columns, autosize_mode: "fit_columns", sizing_mode: "stretch_both"})
    const row = Row.create({children: [table], width: 400, height: 100})
    await display(row, [400, 100])
  })
})
