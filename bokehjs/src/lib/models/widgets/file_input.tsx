import {InputWidget, InputWidgetView, ClearInput} from "./input_widget"
import type {StyleSheetLike} from "core/dom"
import type {VNode} from "core/vdom"
import {cls} from "core/vdom"
import {bind} from "core/class"
import {isString} from "core/util/types"
import {logger} from "core/logging"
import * as p from "core/properties"
import {PropertyBundleEvent} from "core/bokeh_events"
import {event} from "core/bokeh_events"

import * as inputs_css from "styles/widgets/inputs.css"
import * as file_input_css from "styles/widgets/file_input.css"

import type {TargetedEvent, TargetedDragEvent, TargetedMouseEvent} from "preact"
import {createRef} from "preact"
import {signal, computed} from "@preact/signals"

declare module "preact" {
  namespace JSX {
    interface InputHTMLAttributes<T> {
      webkitdirectory?: preact.Signalish<boolean>
    }
  }
}

/**
 * Whether a file matches the given `accept` specifiers, i.e. file extensions
 * (e.g. `.csv`), wildcard media types (e.g. `image/*`) or media types.
 */
export function accepts(file: File, accept: string): boolean {
  const specifiers = accept.split(",").map((s) => s.trim().toLowerCase()).filter((s) => s != "")
  if (specifiers.length == 0) {
    return true
  }
  const name = file.name.toLowerCase()
  const type = file.type.toLowerCase()
  return specifiers.some((specifier) => {
    if (specifier.startsWith(".")) {
      return name.endsWith(specifier)
    } else if (specifier.endsWith("/*")) {
      return type.startsWith(specifier.slice(0, -1))
    } else {
      return type == specifier
    }
  })
}

@event("file_input_change")
export class FileInputChange extends PropertyBundleEvent<FileInput, "value" | "filename" | "mime_type"> {
  get value() {
    return this.values.value
  }
  get filename() {
    return this.values.filename
  }
  get mime_type() {
    return this.values.mime_type
  }
}

export class FileInputView extends InputWidgetView {
  declare readonly model: FileInput
  declare readonly signals: p.SignalsOf<FileInput.Props>
  declare readonly values: FileInput.Attrs

  protected readonly input_ref = createRef<HTMLInputElement>()

  /**
   * Names of the loaded files, shown in the box. `filename` property is
   * read-only and initially unset, so it's tracked here.
   */
  protected readonly _filenames = signal<string[]>([])

  /**
   * Whether files are being dragged over the box.
   */
  protected readonly _dragging = signal<boolean>(false)

  /**
   * Identifies the latest load (or clear), so that a load that finishes
   * after a later load or clear doesn't overwrite its results.
   */
  protected _load_id: number = 0

  override connect_signals(): void {
    super.connect_signals()
    this.model.on_event(ClearInput, this._clear_input)
  }

  override disconnect_signals(): void {
    this.model.remove_on_event(ClearInput, this._clear_input)
    super.disconnect_signals()
  }

  @bind
  protected _clear_input(): void {
    this.clear()
  }

  override stylesheets(): StyleSheetLike[] {
    return [...super.stylesheets(), file_input_css.default]
  }

  /**
   * Clears the loaded files.
   */
  clear(): void {
    this._load_id += 1 // cancel pending loads
    this.model.setv({
      value:     "", // p.unset,
      mime_type: "", // p.unset,
      filename:  "", // p.unset,
    })
    this.model.trigger_event(new FileInputChange({value: "", filename: "", mime_type: ""}))
    this._filenames.value = []
    const input_el = this.input_ref.current
    if (input_el != null) {
      input_el.value = ""
    }
  }

  readonly computed_accept = computed(() => {
    const {accept} = this.values
    return isString(accept) ? accept : accept.join(",")
  })

  /**
   * The text shown in the box, i.e. the chosen file(s) or a placeholder.
   */
  readonly computed_text = computed<{text: string, title?: string, empty: boolean}>(() => {
    const filenames = this._filenames.value
    const {multiple, directory} = this.values
    if (filenames.length == 0) {
      const text = directory ? this.tr("Choose a directory\u2026") : multiple ? this.tr("Choose files\u2026") : this.tr("Choose a file\u2026")
      return {text, empty: true}
    } else if (filenames.length == 1 && !directory) {
      return {text: filenames[0], title: filenames[0], empty: false}
    } else {
      const count = filenames.length
      const n = count == 1 ? this.tr("1 file") : this.tr("{count} files", {args: {count}})
      const dir = directory ? filenames[0].split("/")[0] : ""
      const text = dir != "" ? `${dir} (${n})` : n
      return {text, title: filenames.join("\n"), empty: false}
    }
  })

  override component(): VNode {
    const {name} = this.values
    const {multiple, directory} = this.signals
    const disabled = this.is_disabled.value
    const accept = this.computed_accept
    const {text, title, empty} = this.computed_text.value

    const InputLayout = this._input_layout
    return (
      <InputLayout>
        <div
          class={cls(file_input_css.file, this._dragging.value ? file_input_css.dragging : null)}
          title={title}
          onClick={this._click}
          onDragEnter={this._drag_over}
          onDragOver={this._drag_over}
          onDragLeave={this._drag_leave}
          onDrop={this._drop}
        >
          <input
            ref={this.input_ref}
            type="file"
            id={this.input_id}
            aria-describedby={this.described_by}
            class={cls(inputs_css.input, file_input_css.native)}
            name={name ?? undefined}
            disabled={disabled}
            multiple={multiple}
            accept={accept}
            webkitdirectory={directory}
            onChange={this._on_change}/>
          {/* a read-only text input, to look exactly like other text inputs */}
          <input
            type="text"
            class={file_input_css.value}
            readonly={true}
            tabIndex={-1}
            aria-hidden="true"
            value={empty ? "" : text}
            placeholder={empty ? text : undefined}
          />
          {!empty ? <button type="button" class={file_input_css.clear} aria-label={this.tr("Clear")} tabIndex={-1} disabled={disabled}/> : null}
          <span class={file_input_css.icon}/>
        </div>
      </InputLayout>
    )
  }

  /**
   * Clicking anywhere in the box opens the file picker, except for the clear button.
   */
  @bind
  protected _click(event: TargetedMouseEvent<HTMLDivElement>): void {
    const input_el = this.input_ref.current
    if (input_el == null || this.is_disabled.peek() || event.target === input_el) {
      return
    }
    if (event.target instanceof Element && event.target.closest(`.${file_input_css.clear}`) != null) {
      this.clear()
    } else {
      input_el.click()
    }
  }

  /**
   * Whether dropping files is supported. Dropped directories can't be read
   * like picked ones, so directories can only be picked.
   */
  protected get _can_drop(): boolean {
    return !this.is_disabled.peek() && !this.model.directory
  }

  @bind
  protected _drag_over(event: TargetedDragEvent<HTMLDivElement>): void {
    const {dataTransfer} = event
    if (dataTransfer == null || !dataTransfer.types.includes("Files")) {
      return
    }
    // Always handle dragged files, otherwise dropping them would make the
    // browser open them in place of the page.
    event.preventDefault()
    if (this._can_drop) {
      dataTransfer.dropEffect = "copy"
      this._dragging.value = true
    } else {
      dataTransfer.dropEffect = "none"
    }
  }

  @bind
  protected _drag_leave(event: TargetedDragEvent<HTMLDivElement>): void {
    // ignore moving between the box's children
    if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) {
      this._dragging.value = false
    }
  }

  @bind
  protected _drop(event: TargetedDragEvent<HTMLDivElement>): void {
    this._dragging.value = false
    const {dataTransfer} = event
    if (dataTransfer == null || !dataTransfer.types.includes("Files")) {
      return
    }
    event.preventDefault()
    if (!this._can_drop) {
      return
    }
    // Dropped directories are listed among files, but can't be read.
    const files = [...dataTransfer.items]
      .filter((item) => item.kind == "file" && !(item.webkitGetAsEntry()?.isDirectory ?? false))
      .map((item) => item.getAsFile())
      .filter((file) => file != null)
    void this.drop_files(files)
  }

  /**
   * Loads dropped files, like the file picker would, i.e. only files matching
   * `accept`, and only the first one unless `multiple` is set.
   */
  async drop_files(files: Iterable<File>): Promise<void> {
    const accept = this.computed_accept.peek()
    const accepted = [...files].filter((file) => accepts(file, accept))
    const chosen = this.model.multiple ? accepted : accepted.slice(0, 1)
    if (chosen.length == 0) {
      return
    }
    const transfer = new DataTransfer()
    for (const file of chosen) {
      transfer.items.add(file)
    }
    const input_el = this.input_ref.current
    if (input_el != null) {
      input_el.files = transfer.files // keep the native input in sync, e.g. for forms
    }
    await this.load_files(transfer.files)
  }

  @bind
  protected _on_change(event: TargetedEvent<HTMLInputElement>): void {
    const {files} = event.currentTarget
    if (files != null) {
      void this.load_files(files)
    }
  }

  /**
   * Loads files into the model. In `directory` mode, only files matching `accept`
   * are loaded, because the file picker doesn't filter a directory's files. Files
   * that can't be read are skipped. If files are loaded again or cleared before
   * this finishes, then this load is abandoned.
   */
  async load_files(files: FileList): Promise<void> {
    const load_id = ++this._load_id

    const values: string[] = []
    const filenames: string[] = []
    const mime_types: string[] = []
    const {directory, multiple} = this.model
    const accept = this.computed_accept.peek()

    for (const file of files) {
      if (directory && !accepts(file, accept)) {
        continue
      }

      let data_url: string
      try {
        data_url = await this._read_file(file)
      } catch (error) {
        logger.warn(`unable to read '${file.name}': ${error}`)
        continue
      }
      if (load_id != this._load_id) {
        return
      }

      const [, mime_type="",, value=""] = data_url.split(/[:;,]/, 4)
      filenames.push(directory ? file.webkitRelativePath : file.name)
      values.push(value)
      mime_types.push(mime_type)
    }

    if (load_id != this._load_id) {
      return
    }

    const [value, filename, mime_type] = (() =>{
      if (directory || multiple) {
        return [values, filenames, mime_types]
      } else if (values.length != 0) {
        return [values[0], filenames[0], mime_types[0]]
      } else {
        return ["", "", ""]
      }
    })()

    this.model.setv({value, filename, mime_type})
    this.model.trigger_event(new FileInputChange({value, filename, mime_type}))
    this._filenames.value = filenames
  }

  protected _read_file(file: File): Promise<string> {
    return new Promise<string>((resolve, reject) => {
      const reader = new FileReader()
      reader.onload = () => {
        const {result} = reader
        if (result != null) {
          resolve(result as string)
        } else {
          reject(reader.error ?? new Error(`unable to read '${file.name}'`))
        }
      }
      reader.onerror = () => {
        reject(reader.error ?? new Error(`unable to read '${file.name}'`))
      }
      reader.readAsDataURL(file)
    })
  }
}

export namespace FileInput {
  export type Attrs = p.AttrsOf<Props>
  export type Props = InputWidget.Props & {
    value: p.Property<string | string[]>
    mime_type: p.Property<string | string[]>
    filename: p.Property<string | string[]>
    accept: p.Property<string | string[]>
    multiple: p.Property<boolean>
    directory: p.Property<boolean>
  }
}

export interface FileInput extends FileInput.Attrs {}

export class FileInput extends InputWidget {
  declare properties: FileInput.Props
  declare __view_type__: FileInputView

  static {
    this.prototype.default_view = FileInputView

    this.define<FileInput.Props>(({Bool, List, Or, Str}) => ({
      value:     [ Or(Str, List(Str)), p.unset, {readonly: true} ],
      mime_type: [ Or(Str, List(Str)), p.unset, {readonly: true} ],
      filename:  [ Or(Str, List(Str)), p.unset, {readonly: true} ],
      accept:    [ Or(Str, List(Str)), "" ],
      multiple:  [ Bool, false ],
      directory: [ Bool, false ],
    }))
  }
}
