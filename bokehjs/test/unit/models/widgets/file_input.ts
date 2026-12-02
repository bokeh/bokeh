import {expect, expect_not_null} from "#framework/assertions"
import {mouse_click} from "#framework/interactive"
import {display} from "#framework/layouts"

import * as sinon from "sinon"
import {FileInput, FileInputChange} from "@bokehjs/models/widgets"
import {ClearInput} from "@bokehjs/models/widgets/input_widget"
import {accepts} from "@bokehjs/models/widgets/file_input"
import type {FileInputView} from "@bokehjs/models/widgets/file_input"
import type {MessageSent, Patch} from "@bokehjs/document"
import {zip} from "@bokehjs/core/util/array"

// FileList doesn't have a constructor (https://www.w3.org/TR/FileAPI/#filelist-section)
class _FileList extends Array<File> implements FileList {
  item(i: number): File {
    return this[i]
  }
}

describe("FileInputView", () => {
  it("should allow reading files from a FileList", async () => {
    const model = FileInput.create({accept: ".csv,.json.,.txt", multiple: false})
    const {view} = await display(model, null)

    const file = new File(["foo bar"], "foo.txt", {type: "text/plain"})
    const files = new _FileList(file)

    await view.load_files(files)

    expect(model.value).to.be.equal(btoa("foo bar"))
    expect(model.filename).to.be.equal("foo.txt")
    expect(model.mime_type).to.be.equal("text/plain")
  })

  it("should allow reading empty files from a FileList", async (ctx) => {
    const model = FileInput.create({accept: ".csv,.json.,.txt", multiple: false})
    const {view} = await display(model, null)

    const file = new File([], "foo.txt", {type: "text/plain"})
    const files = new _FileList(file)

    await view.load_files(files)

    expect(model.value).to.be.equal("")
    expect(model.filename).to.be.equal("foo.txt")
    if (ctx.chromium_version >= 115) {
      expect(model.mime_type).to.be.equal("text/plain")
    } else {
      expect(model.mime_type).to.be.equal("") // bug in chromium
    }
  })

  it("should allow reading multiple files from a FileList", async () => {
    const model = FileInput.create({accept: ".csv,.json.,.txt", multiple: true})
    const {view} = await display(model, null)

    const getFileList = () => {
      const dt = new DataTransfer()
      dt.items.add(new File(["foo"], "foo.txt", {type: "text/plain"}))
      dt.items.add(new File(["bar"], "bar.txt", {type: "text/plain"}))
      dt.items.add(new File(["baz"], "baz.txt", {type: "text/plain"}))
      return dt.files
    }

    const files = getFileList()

    await view.load_files(files)

    expect(model.value).to.be.equal([btoa("foo"), btoa("bar"), btoa("baz")])
    expect(model.filename).to.be.equal(["foo.txt", "bar.txt", "baz.txt"])
    expect(model.mime_type).to.be.equal(["text/plain", "text/plain", "text/plain"])
  })

  it("should support ClearInput server-sent event", async () => {
    const file_input = FileInput.create({accept: ".csv,.json.,.txt", multiple: false})
    const {view, doc} = await display(file_input, null)

    const file = new File(["foo bar"], "foo.txt", {type: "text/plain"})
    const files = new _FileList(file)

    await view.load_files(files)
    expect(file_input.filename).to.be.equal("foo.txt")

    const input_el = view.shadow_el.querySelector<HTMLInputElement>("input[type=file]")!
    const dt = new DataTransfer()
    dt.items.add(file)
    input_el.files = dt.files
    expect(input_el.files.length).to.be.equal(1)

    const msg: MessageSent = {
      kind: "MessageSent",
      msg_type: "bokeh_event",
      msg_data: {
        type: "event",
        name: "clear_input",
        values: {
          type: "map",
          entries: [
            ["model", file_input.ref()],
          ],
        },
      },
    }

    const patch: Patch = {events: [msg]}
    doc.apply_json_patch(patch)
    await view.ready

    expect(file_input.filename).to.be.equal("") // TODO should be `unset`
    expect(input_el.files.length).to.be.equal(0)
  })

  it("should upload a directory", async () => {
    const model = FileInput.create({directory: true})
    const {view} = await display(model, null)

    const getFileList = () => {
      const dt = new DataTransfer()
      const filenames = ["foo", "bar", "baz"]
      for (const filename of filenames) {
        const file = new File([filename], `${filename}.txt`, {type: "text/plain"})
        // To set the `webkitRelativePath` property as it is a read-only
        Object.defineProperty(file, "webkitRelativePath", {value: `subdir/${filename}.txt`})
        dt.items.add(file)
      }
      return dt.files
    }

    const files = getFileList()
    await view.load_files(files)

    expect(model.value).to.be.equal([btoa("foo"), btoa("bar"), btoa("baz")])
    expect(model.filename).to.be.equal(["subdir/foo.txt", "subdir/bar.txt", "subdir/baz.txt"])
    expect(model.mime_type).to.be.equal(["text/plain", "text/plain", "text/plain"])
  })

  it("should upload a directory with accept", async () => {
    const model = FileInput.create({directory: true, accept: ".txt"})
    const {view} = await display(model, null)

    const getFileList = () => {
      const dt = new DataTransfer()
      const filenames = ["foo", "bar", "baz"]
      const exts = ["txt", "csv", "json"]
      for (const [ filename, ext ] of zip(filenames, exts)) {
        const file = new File([filename], `${filename}.${ext}`, {type: "text/plain"})
        // To set the `webkitRelativePath` property as it is a read-only
        Object.defineProperty(file, "webkitRelativePath", {value: `subdir/${filename}.${ext}`})
        dt.items.add(file)
      }
      return dt.files
    }

    const files = getFileList()
    await view.load_files(files)

    expect(model.value).to.be.equal([btoa("foo")])
    expect(model.filename).to.be.equal(["subdir/foo.txt"])
    expect(model.mime_type).to.be.equal(["text/plain"])
  })

  it("should emit FileInputChange when files are loaded", async () => {
    const widget = FileInput.create({accept: ".txt", multiple: false})

    const collected_events: FileInputChange[] = []
    widget.on_event(FileInputChange, (event) => {
      collected_events.push(event)
    })

    const {view} = await display(widget, null)

    const file = new File(["foo bar"], "foo.txt", {type: "text/plain"})
    const files = new _FileList(file)

    await view.load_files(files)

    expect(collected_events.length).to.be.equal(1)

    const event = collected_events[0]

    expect(event.value).to.be.equal(btoa("foo bar"))
    expect(event.filename).to.be.equal("foo.txt")
    expect(event.mime_type).to.be.equal("text/plain")
  })

  function text_of(view: FileInputView): {text: string, title: string | null, empty: boolean} {
    const value_el = view.shadow_el.querySelector<HTMLInputElement>(".bk-value")
    expect_not_null(value_el)
    const file_el = view.shadow_el.querySelector(".bk-file")
    expect_not_null(file_el)
    const empty = value_el.value == ""
    return {text: empty ? value_el.placeholder : value_el.value, title: file_el.getAttribute("title"), empty}
  }

  function file_list(...files: File[]): FileList {
    const dt = new DataTransfer()
    for (const file of files) {
      dt.items.add(file)
    }
    return dt.files
  }

  it("should show a placeholder depending on multiple and directory", async () => {
    const model = FileInput.create()
    const {view} = await display(model, null)
    expect(text_of(view)).to.be.equal({text: "Choose a file\u2026", title: null, empty: true})

    model.multiple = true
    await view.ready
    expect(text_of(view).text).to.be.equal("Choose files\u2026")

    model.directory = true
    await view.ready
    expect(text_of(view).text).to.be.equal("Choose a directory\u2026")
  })

  it("should show names of loaded files", async () => {
    const model = FileInput.create({multiple: true})
    const {view} = await display(model, null)

    await view.load_files(file_list(new File(["foo"], "foo.txt")))
    await view.ready
    expect(text_of(view)).to.be.equal({text: "foo.txt", title: "foo.txt", empty: false})

    await view.load_files(file_list(new File(["foo"], "foo.txt"), new File(["bar"], "bar.txt")))
    await view.ready
    expect(text_of(view)).to.be.equal({text: "2 files", title: "foo.txt\nbar.txt", empty: false})
  })

  it("should show the name of a loaded directory", async () => {
    const model = FileInput.create({directory: true})
    const {view} = await display(model, null)

    const file = new File(["foo"], "foo.txt")
    Object.defineProperty(file, "webkitRelativePath", {value: "subdir/foo.txt"})
    await view.load_files(file_list(file))
    await view.ready
    expect(text_of(view)).to.be.equal({text: "subdir (1 file)", title: "subdir/foo.txt", empty: false})
  })

  it("should clear loaded files with the clear button", async () => {
    const model = FileInput.create()
    const {view} = await display(model, null)
    expect(view.shadow_el.querySelector(".bk-clear")).to.be.null

    await view.load_files(file_list(new File(["foo"], "foo.txt")))
    await view.ready
    const clear_el = view.shadow_el.querySelector(".bk-clear")
    expect_not_null(clear_el)

    const input_el = view.shadow_el.querySelector<HTMLInputElement>("input[type=file]")!
    const open = sinon.stub(input_el, "click")
    try {
      await mouse_click(clear_el)
    } finally {
      open.restore()
    }
    await view.ready
    expect(open.called).to.be.false
    expect(model.filename).to.be.equal("")
    expect(text_of(view).empty).to.be.true
  })

  it("should open the file picker when the box is clicked", async () => {
    const model = FileInput.create()
    const {view} = await display(model, null)

    const input_el = view.shadow_el.querySelector<HTMLInputElement>("input[type=file]")!
    const open = sinon.stub(input_el, "click")
    try {
      const value_el = view.shadow_el.querySelector(".bk-value")
      expect_not_null(value_el)
      await mouse_click(value_el)
      expect(open.calledOnce).to.be.true

      model.disabled = true
      await view.ready
      await mouse_click(value_el)
      expect(open.calledOnce).to.be.true
    } finally {
      open.restore()
    }
  })

  it("should support accept specifiers", () => {
    const csv = new File([""], "data.CSV", {type: "text/csv"})
    const png = new File([""], "image.png", {type: "image/png"})
    expect(accepts(csv, "")).to.be.true
    expect(accepts(csv, ".csv")).to.be.true
    expect(accepts(csv, ".json, .csv")).to.be.true
    expect(accepts(csv, ".json")).to.be.false
    expect(accepts(png, "image/*")).to.be.true
    expect(accepts(csv, "image/*")).to.be.false
    expect(accepts(png, "image/png")).to.be.true
    expect(accepts(png, "image/jpeg")).to.be.false
  })

  it("should load dropped files matching accept", async () => {
    const model = FileInput.create({accept: ".txt", multiple: true})
    const {view} = await display(model, null)

    await view.drop_files(file_list(new File(["foo"], "foo.txt"), new File(["bar"], "bar.csv"), new File(["baz"], "baz.txt")))
    expect(model.filename).to.be.equal(["foo.txt", "baz.txt"])
    expect(view.shadow_el.querySelector<HTMLInputElement>("input[type=file]")!.files?.length).to.be.equal(2)
  })

  it("should load only the first dropped file when multiple=false", async () => {
    const model = FileInput.create()
    const {view} = await display(model, null)

    await view.drop_files(file_list(new File(["foo"], "foo.txt"), new File(["bar"], "bar.txt")))
    expect(model.filename).to.be.equal("foo.txt")
  })

  it("should ignore dropped files not matching accept", async () => {
    const model = FileInput.create({accept: ".txt"})
    const {view} = await display(model, null)

    await view.drop_files(file_list(new File(["bar"], "bar.csv")))
    expect(model.properties.filename.is_unset).to.be.true
  })

  it("should highlight the box while files are dragged over it", async () => {
    const model = FileInput.create()
    const {view} = await display(model, null)
    const file_el = view.shadow_el.querySelector(".bk-file")
    expect_not_null(file_el)

    const dataTransfer = new DataTransfer()
    dataTransfer.items.add(new File(["foo"], "foo.txt"))
    file_el.dispatchEvent(new DragEvent("dragenter", {dataTransfer, bubbles: true, cancelable: true}))
    await view.ready
    expect(file_el.classList.contains("bk-dragging")).to.be.true

    file_el.dispatchEvent(new DragEvent("dragleave", {dataTransfer, bubbles: true}))
    await view.ready
    expect(file_el.classList.contains("bk-dragging")).to.be.false
  })

  it("should stop handling ClearInput when its view is removed", async () => {
    const model = FileInput.create()
    const {view} = await display(model, null)
    const clear = sinon.spy(view, "clear")
    view.remove()

    model.trigger_event(new ClearInput(model))
    expect(clear.called).to.be.false
  })

  it("should skip files that can't be read", async () => {
    const model = FileInput.create({multiple: true})
    const {view} = await display(model, null)

    const stub = sinon.stub(FileReader.prototype, "readAsDataURL").callsFake(function(this: FileReader, file: Blob) {
      if (file instanceof File && file.name == "dir") {
        this.dispatchEvent(new ProgressEvent("error"))
      } else {
        stub.wrappedMethod.call(this, file)
      }
    })
    try {
      await view.load_files(file_list(new File(["foo"], "foo.txt"), new File([], "dir"), new File(["bar"], "bar.txt")))
    } finally {
      stub.restore()
    }
    expect(model.filename).to.be.equal(["foo.txt", "bar.txt"])
    expect(model.value).to.be.equal([btoa("foo"), btoa("bar")])
  })

  it("should match directory's files against accept by extension, ignoring case", async () => {
    const model = FileInput.create({directory: true, accept: ".json, image/*"})
    const {view} = await display(model, null)

    const files = ["a.js", "b.json", "C.JSON", "d.png"].map((name) => {
      const file = new File([name], name, {type: name.endsWith(".png") ? "image/png" : ""})
      Object.defineProperty(file, "webkitRelativePath", {value: `subdir/${name}`})
      return file
    })
    await view.load_files(file_list(...files))
    expect(model.filename).to.be.equal(["subdir/b.json", "subdir/C.JSON", "subdir/d.png"])
  })

  it("should prevent dropping files when it can't load them", async () => {
    const model = FileInput.create({directory: true})
    const {view} = await display(model, null)
    const file_el = view.shadow_el.querySelector(".bk-file")
    expect_not_null(file_el)

    const dataTransfer = new DataTransfer()
    dataTransfer.items.add(new File(["foo"], "foo.txt"))
    const event = new DragEvent("dragover", {dataTransfer, bubbles: true, cancelable: true})
    file_el.dispatchEvent(event)
    await view.ready
    expect(event.defaultPrevented).to.be.true // so that the browser doesn't open the file
    expect(dataTransfer.dropEffect).to.be.equal("none")
    expect(file_el.classList.contains("bk-dragging")).to.be.false
  })

  it("should abandon loading files when cleared or loaded again", async () => {
    const model = FileInput.create()
    const {view} = await display(model, null)

    const loading = view.load_files(file_list(new File(["foo"], "foo.txt")))
    view.clear()
    await loading
    expect(model.filename).to.be.equal("")

    const first = view.load_files(file_list(new File(["foo"], "foo.txt")))
    const second = view.load_files(file_list(new File(["bar"], "bar.txt")))
    await Promise.all([first, second])
    expect(model.filename).to.be.equal("bar.txt")
  })
})
