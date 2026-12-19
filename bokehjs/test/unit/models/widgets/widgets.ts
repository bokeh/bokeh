import {display} from "#framework/layouts"
import {expect} from "#framework/assertions"

import {
  Button,
  ColorPicker,
  DatePicker,
  DateRangePicker,
  DatetimePicker,
  DatetimeRangePicker,
  FileInput,
  MultiChoice,
  MultipleDatetimePicker,
  MultiSelect,
  PaletteSelect,
  Select,
  Spinner,
  TextAreaInput,
  TextInput,
  TimePicker,
} from "@bokehjs/models/widgets"

describe("Input widgets", () => {
  describe("should support <label for>", () => {
    it("in ColorPicker", async () => {
      const input = ColorPicker.create({title: "Title"})
      const {view} = await display(input, null)
      expect(view.shadow_el.querySelector("label")?.getAttribute("for")).to.be.equal("input")
    })
    it("in DatePicker", async () => {
      const input = DatePicker.create({title: "Title"})
      const {view} = await display(input, null)
      expect(view.shadow_el.querySelector("label")?.getAttribute("for")).to.be.equal("input")
    })
    it("in DateRangePicker", async () => {
      const input = DateRangePicker.create({title: "Title"})
      const {view} = await display(input, null)
      expect(view.shadow_el.querySelector("label")?.getAttribute("for")).to.be.equal("input")
    })
    it("in DatetimePicker", async () => {
      const input = DatetimePicker.create({title: "Title"})
      const {view} = await display(input, null)
      expect(view.shadow_el.querySelector("label")?.getAttribute("for")).to.be.equal("input")
    })
    it("in DatetimeRangePicker", async () => {
      const input = DatetimeRangePicker.create({title: "Title"})
      const {view} = await display(input, null)
      expect(view.shadow_el.querySelector("label")?.getAttribute("for")).to.be.equal("input")
    })
    it("in FileInput", async () => {
      const input = FileInput.create({title: "Title"})
      const {view} = await display(input, null)
      expect(view.shadow_el.querySelector("label")?.getAttribute("for")).to.be.equal("input")
    })
    it("in MultiChoice", async () => {
      const input = MultiChoice.create({title: "Title"})
      const {view} = await display(input, null)
      expect(view.shadow_el.querySelector("label")?.getAttribute("for")).to.be.equal("input")
    })
    it("in MultiSelect", async () => {
      const input = MultiSelect.create({title: "Title"})
      const {view} = await display(input, null)
      expect(view.shadow_el.querySelector("label")?.getAttribute("for")).to.be.equal("input")
    })
    it("in PaletteSelect", async () => {
      const input = PaletteSelect.create({title: "Title", value: "RGB", items: [["RGB", ["red", "green", "blue"]]]})
      const {view} = await display(input, null)
      expect(view.shadow_el.querySelector("label")?.getAttribute("for")).to.be.equal("input")
    })
    it("in Select", async () => {
      const input = Select.create({title: "Title"})
      const {view} = await display(input, null)
      expect(view.shadow_el.querySelector("label")?.getAttribute("for")).to.be.equal("input")
    })
    it("in Spinner", async () => {
      const input = Spinner.create({title: "Title"})
      const {view} = await display(input, null)
      expect(view.shadow_el.querySelector("label")?.getAttribute("for")).to.be.equal("input")
    })
    it("in TextAreaInput", async () => {
      const input = TextAreaInput.create({title: "Title"})
      const {view} = await display(input, null)
      expect(view.shadow_el.querySelector("label")?.getAttribute("for")).to.be.equal("input")
    })
    it("in TextInput", async () => {
      const input = TextInput.create({title: "Title"})
      const {view} = await display(input, null)
      expect(view.shadow_el.querySelector("label")?.getAttribute("for")).to.be.equal("input")
    })
    it("in TimePicker", async () => {
      const input = TimePicker.create({title: "Title"})
      const {view} = await display(input, null)
      expect(view.shadow_el.querySelector("label")?.getAttribute("for")).to.be.equal("input")
    })
  })
})

describe("Button", () => {
  it("should update runtime resizable styling", async () => {
    const button = Button.create({label: "Button", resizable: "both"})
    const {view} = await display(button, [200, 100])

    expect(view.self_style.css.includes("resize: both;")).to.be.true
    expect(view.self_style.css.includes("overflow: auto;")).to.be.true

    button.resizable = false
    await view.ready

    expect(view.self_style.css.includes("resize:")).to.be.false
    expect(view.self_style.css.includes("overflow: auto;")).to.be.false
  })
})

describe("DatePicker", () => {
  it("should update the displayed date when its value changes", async () => {
    const picker = DatePicker.create({value: "2019-09-20", date_format: "d M Y"})
    const {view} = await display(picker, null)
    const displayed_date = () => view.shadow_el.querySelector<HTMLInputElement>("input[type=text]")?.value

    expect(displayed_date()).to.be.equal("20 Sep 2019")
    picker.value = "2019-09-21"
    await view.ready
    expect(displayed_date()).to.be.equal("21 Sep 2019")
  })
})

// Python serializes naive datetimes, dates and times as timestamps of their
// wall-clock time in UTC, so pickers must show it in any time zone (see #15781).
describe("Pickers with timestamps", () => {
  const value = Date.UTC(2024, 2, 11, 23, 30) // close to midnight, to catch shifted days
  const text = (root: ParentNode) => root.querySelector<HTMLInputElement>("input[type=text]")?.value

  it("should show wall-clock time in UTC in DatePicker", async () => {
    const {view} = await display(DatePicker.create({value: Date.UTC(2024, 2, 11)}), null)
    expect(text(view.shadow_el)).to.be.equal("2024-03-11")
  })

  it("should show wall-clock time in UTC in DatetimePicker", async () => {
    const {view} = await display(DatetimePicker.create({value, date_format: "Y-m-d H:i"}), null)
    expect(text(view.shadow_el)).to.be.equal("2024-03-11 23:30")
  })

  it("should show wall-clock time in UTC in DatetimeRangePicker", async () => {
    const picker = DatetimeRangePicker.create({value: [value, value + 3600*1000], date_format: "Y-m-d H:i"})
    const {view} = await display(picker, null)
    expect(text(view.shadow_el)).to.be.equal("2024-03-11 23:30 to 2024-03-12 00:30")
  })

  it("should show wall-clock time in UTC in MultipleDatetimePicker", async () => {
    const {view} = await display(MultipleDatetimePicker.create({value: [value], date_format: "Y-m-d H:i"}), null)
    expect(text(view.shadow_el)).to.be.equal("2024-03-11 23:30")
  })

  it("should show wall-clock time in UTC in TimePicker", async () => {
    const {view} = await display(TimePicker.create({value: (9*3600 + 30*60)*1000}), null)
    expect(text(view.shadow_el)).to.be.equal("09:30")
  })

  it("should write back the same wall-clock time", async () => {
    const picker = DatetimePicker.create({value, inline: true})
    const {view} = await display(picker, [500, 600])
    const [, minute_el] = view.shadow_el.querySelectorAll<HTMLInputElement>(".bk-time-row input")
    expect(minute_el.value).to.be.equal("30")
    minute_el.value = "45"
    minute_el.dispatchEvent(new Event("change", {bubbles: true}))
    await view.ready
    expect(picker.value).to.be.equal("2024-03-11T23:45:00")
  })
})

describe("DateRangePicker", () => {
  it("should cancel a started range with Escape and when closed", async () => {
    const picker = DateRangePicker.create({value: ["2024-03-04", "2024-03-06"]})
    const {view} = await display(picker, [500, 600])
    const day = (iso: string) => view.shadow_el.querySelector<HTMLButtonElement>(`.bk-day[data-date="${iso}"]`)!
    const escape = (iso: string) => day(iso).dispatchEvent(new KeyboardEvent("keydown", {key: "Escape", bubbles: true, composed: true, cancelable: true}))

    view.open()
    await view.ready
    day("2024-03-13").click()
    await view.ready
    // the first Escape cancels the started range, the second one closes the pane
    escape("2024-03-13")
    await view.ready
    expect(view.is_open.value).to.be.true
    expect(day("2024-03-04").classList.contains("bk-selected")).to.be.true
    escape("2024-03-13")
    await view.ready
    expect(view.is_open.value).to.be.false
    expect(picker.value).to.be.equal(["2024-03-04", "2024-03-06"])

    // closing cancels a started range as well, i.e. the value is kept
    view.open()
    await view.ready
    day("2024-03-13").click()
    view.close()
    await view.ready
    expect(picker.value).to.be.equal(["2024-03-04", "2024-03-06"])
  })
})
