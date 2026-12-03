// The "core/properties" module has all the property types
import * as p from "core/properties"

// HTML construction and manipulation functions
import {input, empty, StyleSheetLike, ImportedStyleSheet} from "core/dom"

// Virtual DOM (preact) types provided by BokehJS
import type {VNode} from "core/vdom"

// CSS classes of input widgets, e.g. `inputs_css.input == "bk-input"`
import * as inputs_css from "styles/widgets/inputs.css"

// BokehJS shares its instance of preact with extensions. This file is plain
// TypeScript (not TSX), so we use `h()` instead of JSX syntax.
import {h} from "preact"
import {untracked} from "@preact/signals"

// We will subclass in JavaScript from the same class that was subclassed
// from in Python
import {InputWidget, InputWidgetView} from "models/widgets/input_widget"

declare function jQuery(...args: any[]): any

export type SliderData = {from: number, to: number}

// This model will actually need to render things, so we must provide a view.
// InputWidgetView already renders the title and the description, so we only
// have to provide the rest of the widget.
export class IonRangeSliderView extends InputWidgetView {
  declare readonly model: IonRangeSlider
  declare readonly values: IonRangeSlider.Attrs

  override stylesheets(): StyleSheetLike[] {
    return [
      ...super.stylesheets(),
      new ImportedStyleSheet("https://cdnjs.cloudflare.com/ajax/libs/ion-rangeslider/2.1.4/css/ion.rangeSlider.css"),
      new ImportedStyleSheet("https://cdnjs.cloudflare.com/ajax/libs/ion-rangeslider/2.1.4/css/ion.rangeSlider.skinFlat.min.css"),
    ]
  }

  /**
   * The element hosting ion.rangeSlider. The slider manages its own DOM, so
   * this element has no virtual DOM children.
   */
  protected _slider_host: HTMLElement | null = null

  override connect_signals(): void {
    super.connect_signals()
    // Rebuild the slider when its configuration changes. `range` isn't included,
    // because it's updated by the slider itself while sliding.
    const {start, end, step, grid} = this.model.properties
    this.on_change([start, end, step, grid], () => this._build_slider())

    // Also rebuild it when the widget is disabled or enabled. `is_disabled` is a
    // signal that accounts for `disabled` of this widget and of its ancestors (e.g.
    // a `GroupBox`), and `effect()` re-runs the function whenever it changes.
    this.effect(() => {
      this.is_disabled.value // track it
      untracked(() => this._build_slider()) // but nothing else
    })
  }

  override remove(): void {
    this._destroy_slider()
    super.remove()
  }

  // Called by preact when the host element is mounted (`el`) or unmounted (`null`).
  protected _slider_host_ref = (el: HTMLElement | null): void => {
    if (el !== this._slider_host) {
      this._destroy_slider()
      this._slider_host = el
      this._build_slider()
    }
  }

  // Describes the contents of the widget, which BokehJS (re-)renders whenever any
  // of the properties used here (e.g. `range`) change. `_input_layout` renders
  // the title and a box around the input, like in other input widgets, followed
  // by `after` (here the slider).
  override component(): VNode {
    const InputLayout = this._input_layout
    const {range} = this.values
    const disabled = this.is_disabled.value
    const value = range != null ? `${range[0]} - ${range[1]}` : ""
    const slider = h("div", {ref: this._slider_host_ref, style: {width: "100%", marginTop: "5px"}})
    return h(InputLayout, {after: slider},
      h("input", {type: "text", class: inputs_css.input, readonly: true, disabled, value}),
    )
  }

  protected _destroy_slider(): void {
    const host = this._slider_host
    if (host != null) {
      jQuery(host).find("input").data("ionRangeSlider")?.destroy()
      empty(host)
    }
  }

  protected _build_slider(): void {
    const host = this._slider_host
    if (host == null) {
      return
    }

    this._destroy_slider()

    const input_el = input({type: "text"})
    host.append(input_el)

    // Set up parameters
    const max = this.model.end
    const min = this.model.start
    const [from, to] = this.model.range ?? [max, min]
    const opts = {
      type: "double",
      grid: this.model.grid,
      min,
      max,
      from,
      to,
      step: this.model.step ?? (max - min)/50,
      disable: this.is_disabled.peek(), // `peek()` reads a signal without tracking it
      onChange: (data: SliderData) => this.slide(data),
      onFinish: (data: SliderData) => this.slidestop(data),
    }

    jQuery(input_el).ionRangeSlider(opts)
  }

  slidestop(_data: SliderData): void {
  }

  slide({from, to}: SliderData): void {
    this.model.range = [from, to]
  }
}

export namespace IonRangeSlider {
  export type Attrs = p.AttrsOf<Props>

  export type Props = InputWidget.Props & {
    range: p.Property<[number, number] | null>
    start: p.Property<number>
    end: p.Property<number>
    step: p.Property<number | null>
    grid: p.Property<boolean>
  }
}

export interface IonRangeSlider extends IonRangeSlider.Attrs {}

export class IonRangeSlider extends InputWidget {
  declare properties: IonRangeSlider.Props
  declare __view_type__: IonRangeSliderView

  constructor(attrs?: Partial<IonRangeSlider.Attrs>) {
    super(attrs)
  }

  static {
    // If there is an associated view, this is boilerplate.
    this.prototype.default_view = IonRangeSliderView

    // The this.define block adds corresponding "properties" to the JS model. These
    // should basically line up 1-1 with the Python model class. Most property
    // types have counterparts, e.g. bokeh.core.properties.String will be
    // String in the JS implementation. Where the JS type system is not yet
    // as rich, you can use p.Any as a "wildcard" property type.
    this.define<IonRangeSlider.Props>(({Bool, Float, Tuple, Nullable}) => ({
      range: [ Nullable(Tuple(Float, Float)), null ],
      start: [ Float, 0 ],
      end:   [ Float, 1 ],
      step:  [ Nullable(Float), 0.1 ],
      grid:  [ Bool, true ],
    }))
  }
}
