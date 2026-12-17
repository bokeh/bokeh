import type {XYPlotView} from "../../plots/xy_plot_canvas"
import {InspectTool, InspectToolView} from "./inspect_tool"
import type {Renderer} from "../../renderers/renderer"
import {Span} from "../../annotations/span"
import {CrosshairAxisLabel} from "../../renderers/axis_label"
import {MenuItem} from "../../ui/menus"
import type {MenuItemLike} from "../../ui/menus/menu"
import type {Dimension} from "core/enums"
import {Dimensions} from "core/enums"
import type {MoveEvent} from "core/ui_events"
import type * as p from "core/properties"
import type {Color} from "core/types"
import {isArray} from "core/util/types"
import {tool_icon_crosshair} from "styles/icons.css"

type CrosshairAxisLabelOptions = Partial<Omit<CrosshairAxisLabel.Attrs, keyof Renderer.Attrs>> & {
  visible?: boolean
  at?: never
  rows?: never
  color?: never
}

export class CrosshairToolView extends InspectToolView<XYPlotView> {
  declare model: CrosshairTool

  protected _spans: Span[]
  private _cursor = {x: NaN, y: NaN}
  private _shown_labels: CrosshairAxisLabel[] = []

  override get overlays(): Renderer[] {
    return [...super.overlays, ...this._spans, ...this.model.axis_labels]
  }

  override initialize(): void {
    super.initialize()
    this._update_overlays()
    this._shown_labels = [...this.model.axis_labels]
  }

  override connect_signals(): void {
    super.connect_signals()

    const {overlay, dimensions, line_color, line_width, line_alpha} = this.model.properties
    this.on_change([overlay, dimensions, line_color, line_width, line_alpha], () => {
      this._update_overlays()
      // TODO: notify change
    })
    // Tool views can also be built without a plot to inspect their overlays.
    const plot_view = this.parent as XYPlotView | null
    if (plot_view != null) {
      this.on_change(this.model.properties.axis_labels, async () => {
        for (const label of this._shown_labels) {
          if (!this.model.axis_labels.includes(label)) {
            plot_view.views.find_one(label)?.set_cursor({x: NaN, y: NaN})
          }
        }
        this._shown_labels = [...this.model.axis_labels]
        await plot_view.refresh_tool_overlays()
        this._render_axis_labels()
      })
      this.on_change(this.model.properties.active, () => this._render_axis_labels())
      this.on_change(this.model.properties.show_axis_labels, () => this._render_axis_labels())
    }
  }

  private _render_axis_labels(): void {
    const {x, y} = this._cursor
    const cursor = this.model.active && this.model.show_axis_labels ? {x, y} : {x: NaN, y: NaN}
    for (const label of this.model.axis_labels) {
      const view = this.plot_view.views.find_one(label)
      view?.set_cursor(cursor)
    }
  }

  protected _update_overlays(): void {
    const {overlay} = this.model
    if (overlay == "auto") {
      const {dimensions, line_color, line_alpha, line_width} = this.model

      function span(dimension: Dimension) {
        return Span.create({
          dimension,
          location_units: "canvas",
          level: "overlay",
          line_color,
          line_width,
          line_alpha,
        })
      }

      switch (dimensions) {
        case "width": {
          this._spans = [span("width")]
          break
        }
        case "height": {
          this._spans = [span("height")]
          break
        }
        case "both": {
          this._spans = [span("width"), span("height")]
          break
        }
      }
    } else if (isArray(overlay)) {
      this._spans = [...overlay]
    } else {
      this._spans = [overlay]
    }
  }

  override _move(ev: MoveEvent): void {
    if (!this.model.active) {
      return
    }

    const {sx, sy} = (() => {
      const {sx, sy} = ev
      if (this.plot_view.frame.bbox.contains(sx, sy)) {
        return {sx, sy}
      }

      const axis_view = this.plot_view.axis_views.find((view) => view.bbox.contains(sx, sy))
      if (axis_view != null) {
        switch (axis_view.dimension) {
          case 0: return {sx, sy: NaN}
          case 1: return {sx: NaN, sy}
        }
      }

      return {sx: NaN, sy: NaN}
    })()

    this._update_spans(sx, sy)
    this._cursor = {x: sx, y: sy}
    this._render_axis_labels()
  }

  override _move_exit(_e: MoveEvent): void {
    this._update_spans(NaN, NaN)
    this._cursor = {x: NaN, y: NaN}
    this._render_axis_labels()
  }

  _update_spans(sx: number, sy: number): void {
    const {frame} = this.plot_view

    function invert(span: Span, sx: number, sy: number) {
      const {dimension} = span
      switch (span.location_units) {
        case "canvas": {
          return dimension == "width" ? sy : sx
        }
        case "screen": {
          const {xview, yview} = frame.bbox
          return dimension == "width" ? yview.invert(sy) : xview.invert(sx)
        }
        case "data": {
          const {x_scale, y_scale} = frame
          return dimension == "width" ? y_scale.invert(sy) : x_scale.invert(sx)
        }
      }
    }

    for (const span of this._spans) {
      span.location = invert(span, sx, sy)
    }
  }
}

export namespace CrosshairTool {
  export type Attrs = p.AttrsOf<Props>

  export type Props = InspectTool.Props & {
    overlay: p.Property<"auto" | Span | [Span, Span] >
    dimensions: p.Property<Dimensions>
    line_color: p.Property<Color>
    line_width: p.Property<number>
    line_alpha: p.Property<number>
    axis_labels: p.Property<CrosshairAxisLabel[]>
    show_axis_labels: p.Property<boolean>
  }
}

export interface CrosshairTool extends CrosshairTool.Attrs {}

export class CrosshairTool extends InspectTool {
  declare properties: CrosshairTool.Props
  declare __view_type__: CrosshairToolView
  private _axis_label_menu_item?: MenuItem

  static {
    this.prototype.default_view = CrosshairToolView

    this.define<CrosshairTool.Props>(({Alpha, Auto, Bool, Color, List, Number, Or, Ref, Tuple}) => ({
      overlay: [ Or(Auto, Ref(Span), Tuple(Ref(Span), Ref(Span))), "auto" ],
      dimensions: [ Dimensions, "both" ],
      line_color: [ Color, "black" ],
      line_width: [ Number, 1 ],
      line_alpha: [ Alpha, 1 ],
      axis_labels: [ List(Ref(CrosshairAxisLabel)), [] ],
      show_axis_labels: [ Bool, true ],
    }))

  }

  override tool_name = "Crosshair"
  override tool_icon = tool_icon_crosshair

  override get tooltip(): string {
    return this._get_dim_tooltip(this.dimensions)
  }

  override get menu(): MenuItemLike[] | null {
    if (this.axis_labels.length == 0) {
      return null
    }
    this._axis_label_menu_item ??= MenuItem.create({
      icon: `.${tool_icon_crosshair}`,
      label: "Show axis readouts",
      tooltip: "Show axis readouts",
      checked: () => this.show_axis_labels,
      action: () => this.show_axis_labels = !this.show_axis_labels,
    })
    return [this._axis_label_menu_item]
  }

  add_axis_labels(attrs: CrosshairAxisLabelOptions = {}): CrosshairAxisLabel {
    if ("at" in attrs || "rows" in attrs || "color" in attrs) {
      throw new Error("crosshair axis labels do not accept at, rows, or color")
    }
    const label = CrosshairAxisLabel.create({background_fill_color: "#263746", text_color: "white", padding: 4, ...attrs})
    this.axis_labels = [...this.axis_labels, label]
    return label
  }
}
