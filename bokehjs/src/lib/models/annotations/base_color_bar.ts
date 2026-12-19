import type {RendererView} from "../renderers/renderer"
import {CartesianMapping} from "../coordinates/cartesian_mapping"
import {Annotation, AnnotationView} from "./annotation"
import {Title} from "./title"
import {CartesianFrame} from "../canvas/cartesian_frame"
import type {CartesianFrameView} from "../canvas/cartesian_frame"
import type {Axis} from "../axes/axis"
import {LabelOverrides} from "../axes/axis"
import {LinearAxis} from "../axes/linear_axis"
import {Ticker} from "../tickers/ticker"
import {BasicTicker} from "../tickers"
import {TickFormatter} from "../formatters/tick_formatter"
import {BasicTickFormatter} from "../formatters"
import {LabelingPolicy, NoOverlap} from "../policies/labeling"
import type {Scale} from "../scales"
import {LinearScale} from "../scales"
import type {Range} from "../ranges"
import {Range1d} from "../ranges"
import {BaseText} from "../text/base_text"
import {Anchor, Location, Orientation, TextAlign, VerticalAlign} from "core/enums"
import type {Side} from "core/enums"
import type * as visuals from "core/visuals"
import * as mixins from "core/property_mixins"
import type * as p from "core/properties"
import type {Context2d} from "core/util/canvas"
import type {Layoutable, SizingPolicy, Percent} from "core/layout"
import {Grid} from "core/layout"
import {HStack, VStack, NodeLayout} from "core/layout/alignments"
import {BorderLayout} from "core/layout/border"
import {SidePanel} from "core/layout/side_panel"
import type {ChildView} from "core/build_views"
import {build_view} from "core/build_views"
import type {View} from "core/view"
import type {PlotView} from "../plots/plot"
import {BBox} from "core/util/bbox"
import {isString} from "core/util/types"
import {Padding} from "../common/kinds"
import * as resolve from "../common/resolve"

const {round} = Math

const MINOR_DIM = 25
const MAJOR_DIM_MIN_SCALAR = 0.3
const MAJOR_DIM_MAX_SCALAR = 0.8

export abstract class BaseColorBarView extends AnnotationView {
  declare model: BaseColorBar
  declare visuals: BaseColorBar.Visuals
  declare layout: Layoutable

  // Nested rendering uses the same range-free mapping contract as a plot.
  protected readonly _coordinate_system = CartesianMapping.create()

  protected _frame: CartesianFrame
  protected _frame_view: CartesianFrameView

  protected _axis: Axis
  protected _axis_view: Axis["__view_type__"]

  protected _title: Title
  protected _title_view: Title["__view_type__"]

  protected _ticker: Ticker
  protected _formatter: TickFormatter

  protected _inner_layout: BorderLayout | null = null
  protected _outer_layout: Grid | null = null

  protected _major_range: Range
  protected _major_scale: Scale
  protected _minor_range: Range
  protected _minor_scale: Scale

  private _orientation: Orientation
  get orientation(): Orientation {
    return this._orientation
  }

  override _children_views(): ChildView[] {
    return [...super._children_views(), this._axis_view, this._title_view]
  }

  private _title_location: Location
  get title_location(): Location {
    return this._title_location
  }

  private _title_orientation: Orientation
  get title_orientation(): Orientation {
    return this._title_orientation
  }

  override initialize(): void {
    super.initialize()

    const {ticker, formatter} = this.model

    this._ticker = ticker != "auto" ? ticker : this._create_ticker()
    this._formatter = formatter != "auto" ? formatter : this._create_formatter()

    this._major_range = this._create_major_range()
    this._major_scale = this._create_major_scale()

    this._minor_range = Range1d.create({start: 0, end: 1})
    this._minor_scale = LinearScale.create()

    // configure some frame, update when the layout is known
    this._frame = CartesianFrame.create({
      x_scale: this._major_scale,
      y_scale: this._minor_scale,
      x_range: this._major_range,
      y_range: this._minor_range,
    })

    this._axis = this._create_axis()
    this._apply_axis_properties()

    this._title = Title.create()
    this._apply_title_properties()
  }

  override async lazy_initialize(): Promise<void> {
    await super.lazy_initialize()

    const self = this
    this._plot_context = {
      get coordinate_system() {
        return self._coordinate_system
      },
      get_coordinates(renderer: RendererView) {
        const {x_range_name, y_range_name} = renderer.model
        return self._coordinate_system.get_transform(self._frame_view, x_range_name, y_range_name)
      },
      get frame() {
        return self._frame_view
      },
      get frame_view() {
        return self._frame_view
      },
      get is_forcing_paint() {
        return self.plot_view.is_forcing_paint
      },
      get canvas_view() {
        return self.plot_view.canvas_view
      },
      request_layout() {
        // force re-layout; not ideal but ColorBar's layout doesn't fully
        // participate in has_size_changed to detect if layout is needed
        self.layout.dirty = true
        self.plot_view.request_layout()
      },
      request_paint() {
        self.plot_view.request_paint(self)
      },
      notify_finished_after_paint() {
        self.plot_view.notify_finished_after_paint()
      },
    } as any

    this._frame_view = await build_view(this._frame, {parent: this})
    this._axis_view = await build_view(this._axis, {parent: this})
    this._title_view = await build_view(this._title, {parent: this})
  }

  /**
   * The frame, the axis and the title of a color bar are laid out and painted
   * by the color bar itself, so they get a plot-like context of the color bar.
   */
  protected _plot_context: PlotView

  override plot_view_for(view: View): PlotView {
    const {model} = view
    if (model == this._frame || model == this._axis || model == this._title) {
      return this._plot_context
    } else {
      return super.plot_view_for(view)
    }
  }

  protected _apply_axis_properties(): void {
    const attrs: Partial<Axis.Attrs> = {
      ticker: this._ticker,
      formatter: this._formatter,
      major_label_standoff: this.model.label_standoff,
      axis_line_color: null,
      major_tick_in: this.model.major_tick_in,
      major_tick_out: this.model.major_tick_out,
      minor_tick_in: this.model.minor_tick_in,
      minor_tick_out: this.model.minor_tick_out,
      major_label_overrides: this.model.major_label_overrides,
      major_label_policy: this.model.major_label_policy,
      // TODO: this needs strict typing
      ...mixins.attrs_of(this.model, "major_label_", mixins.Text, true),
      ...mixins.attrs_of(this.model, "major_tick_", mixins.Line, true),
      ...mixins.attrs_of(this.model, "minor_tick_", mixins.Line, true),
    }
    this._axis.setv(attrs)
  }

  protected _apply_title_properties(): void {
    const attrs: Partial<Title.Attrs> = {
      text: this.model.title ?? "",
      standoff: this.model.title_standoff,
      align: this.model.title_text_halign,
      vertical_align: this.model.title_text_valign,
      // TODO: this needs strict typing
      ...mixins.attrs_of(this.model, "title_", mixins.Text, false),
    }
    this._title.setv(attrs)
  }

  override connect_signals(): void {
    super.connect_signals()
    this.connect(this.model.change, () => {
      this._apply_title_properties()
      this._apply_axis_properties()
      this.update_layout()
      this.plot_view.request_layout(true)
    })
    this.connect(this._ticker.change, () => this.request_paint())
    this.connect(this._formatter.change, () => this.request_paint())
  }

  protected _update_frame(): void {
    const [x_scale, y_scale, x_range, y_range] = (() => {
      if (this.orientation == "horizontal") {
        return [this._major_scale, this._minor_scale, this._major_range, this._minor_range] as const
      } else {
        return [this._minor_scale, this._major_scale, this._minor_range, this._major_range] as const
      }
    })()
    this._frame.setv({x_scale, y_scale, x_range, y_range})
  }

  override update_layout(): void {
    const {location, width: w, height: h, padding, margin} = this.model

    const [valign, halign] = (() => {
      if (isString(location)) {
        switch (location) {
          case "top_left":
            return ["start", "start"] as const
          case "top":
          case "top_center":
            return ["start", "center"] as const
          case "top_right":
            return ["start", "end"] as const
          case "bottom_left":
            return ["end", "start"] as const
          case "bottom":
          case "bottom_center":
            return ["end", "center"] as const
          case "bottom_right":
            return ["end", "end"] as const
          case "left":
          case "center_left":
            return ["center", "start"] as const
          case "center":
          case "center_center":
            return ["center", "center"] as const
          case "right":
          case "center_right":
            return ["center", "end"] as const
        }
      } else {
        return ["end", "start"] as const
      } // "bottom_left"
    })()

    const orientation = this._orientation = (() => {
      const {orientation} = this.model
      if (orientation == "auto") {
        if (this.panel != null) {
          return this.panel.is_horizontal ? "horizontal" : "vertical"
        } else {
          if (halign == "start" || halign == "end" || (/*halign == "center" &&*/ valign == "center")) {
            return "vertical"
          } else {
            return "horizontal"
          }
        }
      } else {
        return orientation
      }
    })()

    const title_location = this._title_location = (() => {
      const {title_location} = this.model
      if (title_location == "auto") {
        return orientation == "horizontal" ? "above" : "left"
      } else {
        return title_location
      }
    })()

    const title_orientation = this._title_orientation = (() => {
      const {title_orientation} = this.model
      if (title_orientation == "auto") {
        if (orientation == "horizontal" || title_location == "above" || title_location == "below") {
          return "horizontal"
        } else {
          return "vertical"
        }
      } else {
        return title_orientation
      }
    })()

    this._update_frame()

    const center_panel = new NodeLayout()
    const top_panel    = new VStack()
    const bottom_panel = new VStack()
    const left_panel   = new HStack()
    const right_panel  = new HStack()

    center_panel.absolute = true
    top_panel.absolute = true
    bottom_panel.absolute = true
    left_panel.absolute = true
    right_panel.absolute = true

    center_panel.on_resize((bbox) => this._frame_view.set_geometry(bbox))

    const layout = this._inner_layout ?? new BorderLayout()
    this._inner_layout = layout
    layout.absolute = true

    layout.center_panel = center_panel
    layout.top_panel    = top_panel
    layout.bottom_panel = bottom_panel
    layout.left_panel   = left_panel
    layout.right_panel  = right_panel

    const margin_box = (() => {
      if (this.panel == null) {
        if (isString(location)) {
          return {left: margin, right: margin, top: margin, bottom: margin}
        } else {
          const [left, bottom] = location
          return {left, right: margin, top: margin, bottom}
        }
      } else {
        /**
         * XXX: alignment is broken in Grid, which is used to govern positioning of a ColorBar
         * in side panels. Earlier attempts at fixing this failed and resulted in a multitude
         * or regressions in various places in the layout. So instead of this, let's assume that
         * the positioning is always at "start" regardless of configuration, and fix this here
         * by manually computing "center" and "end" alignment.
         */
        if (isString(location)) {
          layout.fixup_geometry = (outer, inner) => {
            const origin = outer

            if (orientation == "horizontal") {
              const {top, width, height} = outer
              if (halign == "end") {
                const {right} = this.layout.bbox
                outer = new BBox({right, top, width, height})
              } else if (halign == "center") {
                const {hcenter} = this.layout.bbox
                outer = new BBox({hcenter: round(hcenter), top, width, height})
              }
            } else {
              const {left, width, height} = outer
              if (valign == "end") {
                const {bottom} = this.layout.bbox
                outer = new BBox({left, bottom, width, height})
              } else if (valign == "center") {
                const {vcenter} = this.layout.bbox
                outer = new BBox({left, vcenter: round(vcenter), width, height})
              }
            }

            if (inner != null) {
              const dh = outer.left - origin.left
              const dv = outer.top - origin.top
              const {left, top, width, height} = inner
              inner = new BBox({left: left + dh, top: top + dv, width, height})
            }

            return [outer, inner]
          }
          return undefined
        } else {
          const [left, bottom] = location
          layout.fixup_geometry = (outer, inner) => {
            const origin = outer

            const grid = this.layout.bbox
            const {width, height} = outer
            outer = new BBox({left: grid.left + left, bottom: grid.bottom - bottom, width, height})

            if (inner != null) {
              const dh = outer.left - origin.left
              const dv = outer.top - origin.top
              const {left, top, width, height} = inner
              inner = new BBox({left: left + dh, top: top + dv, width, height})
            }

            return [outer, inner]
          }

          return {left, right: 0, top: 0, bottom}
        }
      }
    })()

    layout.padding = resolve.padding(padding)

    let major_policy: SizingPolicy
    let major_size: number | undefined
    let min_major_size: number | Percent | undefined
    let max_major_size: number | Percent | undefined
    if (this.panel != null) {
      major_policy = "max"
      major_size = undefined
      min_major_size = undefined
      max_major_size = undefined
    } else {
      if ((orientation == "horizontal" ? w : h) == "auto") {
        major_policy = "fixed"
        const major_size_factor = this._get_major_size_factor()
        if (major_size_factor != null) {
          major_size = major_size_factor*MINOR_DIM
        }
        min_major_size = {percent: MAJOR_DIM_MIN_SCALAR}
        max_major_size = {percent: MAJOR_DIM_MAX_SCALAR}
      } else {
        major_policy = "fit"
        major_size = undefined
      }
    }

    if (orientation == "horizontal") {
      const width = w == "auto" ? undefined : w
      const height = h == "auto" ? MINOR_DIM : h

      layout.set_sizing({
        width_policy: major_policy, height_policy: "min",
        width: major_size, min_width: min_major_size, max_width: max_major_size,
        halign, valign, margin: margin_box,
      })
      layout.center_panel.set_sizing({width_policy: w == "auto" ? "fit" : "fixed", height_policy: "fixed", width, height})
    } else {
      const width = w == "auto" ? MINOR_DIM : w
      const height = h == "auto" ? undefined : h

      layout.set_sizing({
        width_policy: "min", height_policy: major_policy,
        height: major_size, min_height: min_major_size, max_height: max_major_size,
        halign, valign, margin: margin_box,
      })
      layout.center_panel.set_sizing({width_policy: "fixed", height_policy: h == "auto" ? "fit" : "fixed", width, height})
    }

    top_panel.set_sizing({width_policy: "fit", height_policy: "min"})
    bottom_panel.set_sizing({width_policy: "fit", height_policy: "min"})
    left_panel.set_sizing({width_policy: "min", height_policy: "fit"})
    right_panel.set_sizing({width_policy: "min", height_policy: "fit"})

    const {panel} = this
    const side = (() => {
      if (panel != null && orientation == panel.orientation) {
        return panel.side
      } else {
        return orientation == "horizontal" ? "below" : "right"
      }
    })()

    const title_direction: Side = (() => {
      if (title_orientation == "horizontal") {
        return "above"
      } else if (title_location == "above" || title_location == "left") {
        return "left"
      } else {
        return "right"
      }
    })()

    const {_title_view} = this
    _title_view.location = title_location
    // TODO The title is hosted in this color bar's element, so that it can be
    // measured. Remove this when ColorBar is redesigned using an internal plot.
    if (_title_view.el.parentNode !== this.shadow_el) {
      _title_view.host_view = this
      _title_view.render_to(this.shadow_el)
    }
    _title_view.panel = new SidePanel(title_direction)
    _title_view.update_layout()

    if (title_location == "above") {
      top_panel.children.push(_title_view.layout)
    } else if (title_location == "below") {
      bottom_panel.children.push(_title_view.layout)
    } else if (title_location == "left") {
      left_panel.children.push(_title_view.layout)
    } else {
      right_panel.children.push(_title_view.layout)
    }

    const stack = (() => {
      switch (side) {
        case "above":
          return top_panel
        case "below":
          return bottom_panel
        case "left":
          return left_panel
        case "right":
          return right_panel
      }
    })()

    const {_axis_view} = this
    _axis_view.panel = new SidePanel(side)
    _axis_view.update_layout()
    if (_axis_view.layout != null) {
      if (title_location == side && (side == "right" || side == "below")) {
        stack.children.unshift(_axis_view.layout)
      } else {
        stack.children.push(_axis_view.layout)
      }
    }

    if (this.panel != null) {
      const outer = this._outer_layout ??= new Grid()
      outer.items = [{layout, row: 0, col: 0}]
      outer.absolute = true

      if (orientation == "horizontal") {
        outer.set_sizing({width_policy: "max", height_policy: "min"})
      } else {
        outer.set_sizing({width_policy: "min", height_policy: "max"})
      }

      this.layout = outer
    } else {
      this.layout = layout
    }

    const {visible} = this.model
    this.layout.sizing.visible = visible
  }

  protected _create_axis(): Axis {
    return LinearAxis.create()
  }

  protected _create_formatter(): TickFormatter {
    return BasicTickFormatter.create()
  }

  protected _create_major_range(): Range {
    return Range1d.create({start: 0, end: 1})
  }

  protected _create_major_scale(): Scale {
    return LinearScale.create()
  }

  protected _create_ticker(): Ticker {
    return BasicTicker.create()
  }

  protected _get_major_size_factor(): number | null {
    return null
  }

  protected abstract _paint_colors(ctx: Context2d, bbox: BBox): void

  protected _paint(ctx: Context2d): void {
    ctx.save()
    const layout = this._inner_layout!
    this._paint_bbox(ctx, layout.bbox)
    this._paint_colors(ctx, layout.center_panel.bbox)
    this._title_view.paint(ctx)
    this._axis_view.paint(ctx)
    ctx.restore()
  }

  protected _paint_bbox(ctx: Context2d, bbox: BBox): void {
    const {x, y} = bbox
    let {width, height} = bbox

    // XXX: shrink outline region by 1px to make right and bottom lines visible
    // if they are on the edge of the canvas.
    if (x + width >= this.plot_view.canvas_view.bbox.width) {
      width -= 1
    }
    if (y + height >= this.plot_view.canvas_view.bbox.height) {
      height -= 1
    }

    ctx.save()
    ctx.beginPath()
    ctx.rect(x, y, width, height)
    this.visuals.background_fill.apply(ctx)
    this.visuals.background_hatch.apply(ctx)
    this.visuals.border_line.apply(ctx)
    ctx.restore()
  }
}

export namespace BaseColorBar {
  export type Attrs = p.AttrsOf<Props>

  export type Props = Annotation.Props & {
    location: p.Property<Anchor | [number, number]>
    orientation: p.Property<Orientation | "auto">
    title: p.Property<string | BaseText | null>
    title_standoff: p.Property<number>
    title_location: p.Property<Location | "auto">
    title_orientation: p.Property<Orientation | "auto">
    title_text_halign: p.Property<TextAlign>
    title_text_valign: p.Property<VerticalAlign>
    width: p.Property<number | "auto">
    height: p.Property<number | "auto">
    ticker: p.Property<Ticker | "auto">
    formatter: p.Property<TickFormatter | "auto">
    major_label_overrides: p.Property<LabelOverrides>
    major_label_policy: p.Property<LabelingPolicy>
    label_standoff: p.Property<number>
    margin: p.Property<number>
    padding: p.Property<Padding>
    major_tick_in: p.Property<number>
    major_tick_out: p.Property<number>
    minor_tick_in: p.Property<number>
    minor_tick_out: p.Property<number>
  } & Mixins

  export type Mixins =
    mixins.MajorLabelText &
    mixins.TitleText      &
    mixins.MajorTickLine  &
    mixins.MinorTickLine  &
    mixins.BorderLine     &
    mixins.BarLine        &
    mixins.BackgroundFill &
    mixins.BackgroundHatch

  export type Visuals = Annotation.Visuals & {
    major_label_text: visuals.Text
    title_text: visuals.Text
    major_tick_line: visuals.Line
    minor_tick_line: visuals.Line
    border_line: visuals.Line
    bar_line: visuals.Line
    background_fill: visuals.Fill
    background_hatch: visuals.Hatch
  }
}

export interface BaseColorBar extends BaseColorBar.Attrs {}

export abstract class BaseColorBar extends Annotation {
  declare properties: BaseColorBar.Props
  declare __view_type__: BaseColorBarView

  static {
    this.mixins<BaseColorBar.Mixins>([
      ["major_label_", mixins.Text],
      ["title_",       mixins.Text],
      ["major_tick_",  mixins.Line],
      ["minor_tick_",  mixins.Line],
      ["border_",      mixins.Line],
      ["bar_",         mixins.Line],
      ["background_",  mixins.Fill],
      ["background_",  mixins.Hatch],
    ])

    this.define<BaseColorBar.Props>(({Auto, Nullable, Num, Or, Ref, Str, Tuple}) => ({
      location:              [ Or(Anchor, Tuple(Num, Num)), "top_right" ],
      orientation:           [ Or(Orientation, Auto), "auto" ],
      title:                 [ Nullable(Or(Str, Ref(BaseText))), null ],
      title_standoff:        [ Num, 2 ],
      title_location:        [ Or(Location, Auto), "auto" ],
      title_orientation:     [ Or(Orientation, Auto), "auto" ],
      title_text_halign:     [ TextAlign, "left" ],
      title_text_valign:     [ VerticalAlign, "bottom" ],
      width:                 [ Or(Num, Auto), "auto" ],
      height:                [ Or(Num, Auto), "auto" ],
      ticker:                [ Or(Ref(Ticker), Auto), "auto" ],
      formatter:             [ Or(Ref(TickFormatter), Auto), "auto" ],
      major_label_overrides: [ LabelOverrides, new Map() ],
      major_label_policy:    [ Ref(LabelingPolicy), () => NoOverlap.create() ],
      label_standoff:        [ Num, 5 ],
      margin:                [ Num, 30 ],
      padding:               [ Padding, 10 ],
      major_tick_in:         [ Num, 5 ],
      major_tick_out:        [ Num, 0 ],
      minor_tick_in:         [ Num, 0 ],
      minor_tick_out:        [ Num, 0 ],
    }))

    this.override<BaseColorBar.Props>({
      background_fill_color: "#ffffff",
      background_fill_alpha: 0.95,
      bar_line_color: null,
      border_line_color: null,
      major_label_text_font_size: "11px",
      major_tick_line_color: "#ffffff",
      minor_tick_line_color: null,
      title_text_font_size: "13px",
      title_text_font_style: "italic",
    })
  }
}
