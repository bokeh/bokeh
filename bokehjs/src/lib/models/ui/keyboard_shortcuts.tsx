import {UIElement, UIElementView} from "./ui_element"
import type {StyleSheetLike} from "core/dom"
import type * as p from "core/properties"
import type {InternalKeyBinding} from "core/keyboard"
import type {Command, GivenArgs} from "core/commands"
import {entries} from "core/util/object"
import {format_keys, platform} from "core/keyboard"
import {ValuePrinter} from "./printers"

import * as key_css from "styles/keyboard_shortcuts.css"
import * as icons_css from "styles/icons.css"
import * as pretty_css from "styles/pretty.css"

import {render, Component} from "preact"
import type {VNode} from "preact"
//import {signal, computed} from "@preact/signals"

type KeyboardShortcutsProps = {
  bindings: InternalKeyBinding[]
  commands: Command[]
  editable: boolean
  platform_specific: boolean
}

function format_command(command: string, args: GivenArgs | null | undefined): string {
  const formatted_args = entries(args ?? {}).map(([name, value]) => `${name}=${value}`)
  return [command, ...formatted_args].join(" ")
}
class KeyboardShortcutsPanel extends Component<KeyboardShortcutsProps> {
  constructor(props: KeyboardShortcutsProps) {
    super(props)
  }

  override render(): VNode<HTMLElement> {
    const {bindings, commands, platform_specific} = this.props

    const describe = (binding: InternalKeyBinding): string => {
      const {description, command} = binding
      if (description != null) {
        return description
      }
      if (command != null) {
        return commands.find((cmd) => cmd.name == command)?.description ?? ""
      }
      return ""
    }

    const printer = new ValuePrinter()
    const elements = bindings.map((binding) => {
      const {keys, command, args, origin} = binding
      const description = describe(binding)
      const seq = keys.map((key_combination) => {
        const names = format_keys(key_combination, {platform_specific})
        const modifiers = names.slice(0, -1)
        const key = names[names.length - 1]
        // macOS symbols are shown without separators, e.g. ⌥⇧⌘S
        const separator = platform_specific && platform.mac ? null : <span>+</span>
        const Key = (key: string) => <span class={key_css.key}>{key}</span>
        return (
          <div class={key_css.key_combination}>
            {modifiers.map((modifier) => <>{Key(modifier)}{separator}</>)}
            {Key(key)}
          </div>
        )
      })

      return (
        <tr class={key_css.key_binding}>
          <td class={key_css.description}>{description}</td>
          <td class={key_css.key_sequence}>{seq}</td>
          <td class={key_css.command}>{command != null ? format_command(command, args) : ""}</td>
          <td class={key_css.origin}>{printer.to_html(origin)}</td>
        </tr>
      )
    })

    return (
      <table class={key_css.key_bindings}>
        <tr class={key_css.key_binding}>
          <th>Description</th>
          <th>Key binding</th>
          <th>Command</th>
          <th>Origin</th>
        </tr>
        {elements}
      </table>
    )
  }
}

export class KeyboardShortcutsView extends UIElementView {
  declare model: KeyboardShortcuts

  override stylesheets(): StyleSheetLike[] {
    return [...super.stylesheets(), key_css.default, icons_css.default, pretty_css.default]
  }

  override connect_signals(): void {
    super.connect_signals()
    const {editable, platform_specific} = this.model.properties
    this.on_change([editable, platform_specific], () => this.rerender())
  }

  override remove(): void {
    render(null, this.shadow_el)
    super.remove()
  }

  override render(): void {
    // `super.render()` empties `shadow_el`, so the previous tree must be
    // unmounted first, otherwise preact would only diff it against the new one
    render(null, this.shadow_el)
    super.render()

    const {source, editable, platform_specific} = this.model
    const {document} = source
    const source_view = this.owner.find_one(source)

    const bindings = [
      ...document?.computed_key_bindings ?? [],
      ...source_view?.computed_key_bindings ?? [],
    ]

    const commands = source_view?.computed_commands ?? []

    const panel = (
      <KeyboardShortcutsPanel
        bindings={bindings}
        commands={commands}
        editable={editable}
        platform_specific={platform_specific}
      />
    )
    render(panel, this.shadow_el)
  }
}

export namespace KeyboardShortcuts {
  export type Attrs = p.AttrsOf<Props>
  export type Props = UIElement.Props & {
    source: p.Property<UIElement>
    editable: p.Property<boolean>
    platform_specific: p.Property<boolean>
  }
}

export interface KeyboardShortcuts extends KeyboardShortcuts.Attrs {}

export class KeyboardShortcuts extends UIElement {
  declare properties: KeyboardShortcuts.Props
  declare __view_type__: KeyboardShortcutsView

  constructor(attrs?: Partial<KeyboardShortcuts.Attrs>) {
    super(attrs)
  }

  static {
    this.prototype.default_view = KeyboardShortcutsView

    this.define<KeyboardShortcuts.Props>(({Bool, Ref}) => ({
      source: [ Ref(UIElement) ],
      editable: [ Bool, false ],
      platform_specific: [ Bool, false ],
    }))
  }
}
