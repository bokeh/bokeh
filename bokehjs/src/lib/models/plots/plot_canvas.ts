import type {FrameView} from "../canvas/frame"
import {Frame} from "../canvas/frame"
import type {PlotMapping} from "../coordinates/plot_mapping"
import type {CoordinateTransform} from "../coordinates/coordinate_transform"
import type {PolarCoordinateTransform, PolarViewport} from "../coordinates/polar_mapping"
import {CanvasPanel} from "../canvas/canvas_panel"
import type {CanvasView} from "../canvas/canvas"
import {Canvas} from "../canvas/canvas"
import {RendererView} from "../renderers/renderer"
import type {Renderer} from "../renderers/renderer"
import {CompositeRendererView} from "../renderers/composite_renderer"
import type {DataRenderer} from "../renderers/data_renderer"
import type {Range} from "../ranges/range"
import type {Tool} from "../tools/tool"
import {ToolProxy} from "../tools/tool_proxy"
import {ToolMenu} from "../tools/tool_menu"
import type {Selection} from "../selections/selection"
import {LayoutDOMView} from "../layouts/layout_dom"
import type {LayoutDOM, DOMBoxSizing} from "../layouts/layout_dom"
import type {Plot} from "./plot"
import {Annotation, AnnotationView} from "../annotations/annotation"
import {Title} from "../annotations/title"
import {AxisView, Axis} from "../axes/axis"
import {ToolbarPanel} from "../annotations/toolbar_panel"
import type {ToolbarPanelView} from "../annotations/toolbar_panel"
import {is_auto_ranged} from "../ranges/data_range1d"
import type {AutoRanged} from "../ranges/data_range1d"
import type {Menu} from "../ui/menus/menu"
import type {ElementLike} from "../ui/pane"
import {Panel} from "../ui/panel"
import {Div} from "../dom/elements"

import type {Property} from "core/properties"
import {Reset} from "core/bokeh_events"
import type {RangesUpdate} from "core/bokeh_events"
import type {ViewStorage, ChildView, View, ViewOf, BuildResult} from "core/build_views"
import {build_views} from "core/build_views"
import type {Paintable} from "core/visuals"
import {Visuals} from "core/visuals"
import {logger} from "core/logging"
import type {Side, RenderLevel} from "core/enums"
import {Signal0} from "core/signaling"
import {throttle} from "core/util/throttle"
import {isBoolean, isArray, isString} from "core/util/types"
import {copy, reversed} from "core/util/array"
import {flat_map} from "core/util/iterator"
import type {Context2d} from "core/util/canvas"
import {CanvasLayer, is_Exportable} from "core/util/canvas"
import type {Layoutable} from "core/layout"
import type {Margin} from "core/layout/types"
import {ElementLayout} from "core/layout"
import {HStack, VStack, NodeLayout} from "core/layout/alignments"
import {BorderLayout} from "core/layout/border"
import {Row, Column} from "core/layout/grid"
import {SidePanel} from "core/layout/side_panel"
import {BBox} from "core/util/bbox"
import type {XY} from "core/util/bbox"
import {parse_css_font_size} from "core/util/text"
import type {RangeInfo, RangeOptions} from "./range_manager"
import {RangeManager} from "./range_manager"
import type {StateInfo} from "./state_manager"
import {StateManager} from "./state_manager"
import {settings} from "core/settings"
import {InlineStyleSheet, px, div} from "core/dom"
import type {StyleSheetLike} from "core/dom"
import type {XY as XY_} from "../coordinates/xy"
import type {Indexed} from "../coordinates/indexed"
import {Node} from "../coordinates/node"
import type {StyledElement} from "../ui/styled_element"
import type {Scale} from "../scales/scale"
import type {InternalKeyBinding} from "core/keyboard"
import {key_dispatcher} from "core/key_dispatcher"
import type {Command} from "core/commands"

import * as plots_css from "styles/plots.css"
import * as canvas_css from "styles/canvas.css"
import * as attribution_css from "styles/attribution.css"

const {max, round} = Math

type Panels = (Axis | Annotation | Annotation[] | StyledElement)[]
type LayoutPanels = {
  outer_above: Panels
  outer_below: Panels
  outer_left: Panels
  outer_right: Panels
  inner_above: Panels
  inner_below: Panels
  inner_left: Panels
  inner_right: Panels
}

export abstract class PlotView extends LayoutDOMView implements Paintable {
  declare model: Plot

  abstract get_coordinates(renderer?: RendererView): CoordinateTransform

  abstract get coordinate_source_properties(): readonly Property[]

  abstract get source_scales(): Scale[]

  update_range(range_info: RangeInfo, options?: Partial<RangeOptions>): void {
    this.pause()
    RangeManager.update(range_info, this.source_scales, options)
    this.unpause()
  }

  abstract reset_range(): void

  abstract trigger_ranges_update_event(extra_ranges?: Range[]): void

  abstract ranges_update_event(): RangesUpdate

  protected _emit_linked_ranges_update(ranges: Range[]): void {
    const linked = new Set(ranges.flatMap((range) => [...range.linked_plots]))
    for (const view of linked) {
      view.model.trigger_event(view.ranges_update_event())
    }
  }

  readonly polar_viewport: PolarViewport = {x: 0, y: 0, scale: 1}

  set_polar_viewport(viewport: PolarViewport): void {
    const current = this.polar_viewport
    if (current.x != viewport.x || current.y != viewport.y || current.scale != viewport.scale) {
      Object.assign(current, viewport)
      this.request_repaint()
    }
  }

  get coordinate_system(): PlotMapping {
    return this.model.coordinate_system
  }

  get polar_transform(): PolarCoordinateTransform | null {
    return null
  }

  visuals: Plot.Visuals

  declare layout: BorderLayout

  private _top_panel: CanvasPanel
  private _bottom_panel: CanvasPanel
  private _left_panel: CanvasPanel
  private _right_panel: CanvasPanel

  top_panel: ViewOf<CanvasPanel>
  bottom_panel: ViewOf<CanvasPanel>
  left_panel: ViewOf<CanvasPanel>
  right_panel: ViewOf<CanvasPanel>

  private _inner_top_panel: CanvasPanel
  private _inner_bottom_panel: CanvasPanel
  private _inner_left_panel: CanvasPanel
  private _inner_right_panel: CanvasPanel

  inner_top_panel: ViewOf<CanvasPanel>
  inner_bottom_panel: ViewOf<CanvasPanel>
  inner_left_panel: ViewOf<CanvasPanel>
  inner_right_panel: ViewOf<CanvasPanel>

  protected _frame: Frame
  frame_view: FrameView
  get frame(): FrameView {
    return this.frame_view
  }

  private _canvas: Canvas
  canvas_view: CanvasView
  get canvas(): CanvasView {
    return this.canvas_view
  }

  private _render_count: number = 0

  // Overlay-only updates, such as crosshair movement, leave the primary layer intact.
  readonly primary_repainted = new Signal0(this, "primary_repainted")
  readonly repainted = new Signal0(this, "repainted")

  protected readonly _computed_style = new InlineStyleSheet("", "computed")

  override stylesheets(): StyleSheetLike[] {
    return [...super.stylesheets(), plots_css.default, this._computed_style]
  }

  protected _title?: Title
  protected _toolbar?: ToolbarPanel
  protected _attribution: Panel
  protected _notifications: Panel

  get toolbar_panel(): ToolbarPanelView | null {
    return this._toolbar != null ? this.views.find_one(this._toolbar) : null
  }

  protected _inner_bbox: BBox = new BBox()
  protected _needs_paint: boolean = true
  protected _invalidated_painters: Set<RendererView> = new Set()
  protected _invalidate_all: boolean = true

  protected _state_manager: StateManager

  get state(): StateManager {
    return this._state_manager
  }

  set invalidate_dataranges(_value: boolean) {}

  protected lod_started: boolean

  protected _initial_state: StateInfo

  protected throttled_paint: () => Promise<void>

  computed_renderers: Renderer[] = []
  protected _computed_renderer_views: RendererView[] = []

  get computed_renderer_views(): RendererView[] {
    return this._computed_renderer_views
  }

  get all_renderer_views(): RendererView[] {
    const collected: RendererView[] = []
    for (const rv of this.computed_renderer_views) {
      collected.push(rv)
      if (rv instanceof CompositeRendererView) {
        collected.push(...rv.computed_renderer_views)
      }
    }
    return collected
  }

  get auto_ranged_renderers(): (RendererView & AutoRanged)[] {
    return this.computed_renderer_views.filter(is_auto_ranged)
  }

  get base_font_size(): number | null {
    const font_size = getComputedStyle(this.el).fontSize
    const result = parse_css_font_size(font_size)

    if (result != null) {
      const {value, unit} = result
      if (unit == "px") {
        return value
      }
    }

    return null
  }

  /*protected*/ readonly renderer_views: ViewStorage<Renderer> = new Map()
  /*protected*/ readonly tool_views: ViewStorage<Tool> = new Map()

  override _children_views(): ChildView[] {
    return [...super._children_views(), ...this.renderer_views.values(), ...this.tool_views.values()]
  }

  get child_models(): LayoutDOM[] {
    return []
  }

  override get is_layout_container(): boolean {
    return false
  }

  private _is_paused: number = 0
  get is_paused(): boolean {
    return this._is_paused != 0
  }

  pause(): void {
    this._is_paused += 1
  }

  unpause(no_render: boolean = false): void {
    this._is_paused = max(this._is_paused - 1, 0)
    if (!this.is_paused && !no_render) {
      this.request_repaint()
    }
  }

  private _needs_notify: boolean = false
  notify_finished_after_paint(): void {
    this._needs_notify = true
  }

  request_repaint(): void {
    this.request_paint()
  }

  request_paint(...to_invalidate: (Renderer | RendererView)[]): void {
    this.invalidate_painters(...to_invalidate)
    this.schedule_paint()
  }

  invalidate_painters(...to_invalidate: (Renderer | RendererView)[]): void {
    if (to_invalidate.length == 0) {
      this._invalidate_all = true
      return
    }

    for (const item of to_invalidate) {
      const view = (() => {
        if (item instanceof RendererView) {
          return item
        } else {
          return this.views.get_one(item)
        }
      })()
      this._invalidated_painters.add(view)
    }
  }

  schedule_paint(): void {
    if (!this.is_paused) {
      this.schedule(() => this.throttled_paint())
    }
  }

  request_layout(force: boolean = false): void {
    if (force) {
      this._needs_layout = true
    }
    this.request_repaint()
  }

  reset(): void {
    if (this.model.reset_policy == "standard") {
      this.state.clear()
      this.reset_range()
      this.reset_selection()
    }
    this.model.trigger_event(new Reset())
  }

  protected override _provide_context_menu(): Menu | null {
    return ToolMenu.create({toolbar: this.model.toolbar})
  }

  override get_context_menu(xy: XY): ViewOf<Menu> | null {
    const {x, y} = xy
    for (const rv of reversed([...this.renderer_views.values()])) {
      if (rv.context_menu != null && rv.interactive_hit?.(x, y) == true) {
        return rv.context_menu
      }
    }

    return super.get_context_menu(xy)
  }

  protected abstract _create_frame(): Frame

  protected abstract _initialize_coordinates(): void

  protected _update_coordinate_ranges(): boolean {
    return false
  }

  protected _after_coordinate_layout(): void {}

  protected _capture_initial_ranges(): void {}

  override initialize(): void {
    this.pause()

    super.initialize()

    this.lod_started = false
    this.visuals = new Visuals(this) as Plot.Visuals

    this._initial_state = {
      selection: new Map(), // XXX: initial selection?
    }

    this._top_panel = CanvasPanel.create({place: "above"})
    this._bottom_panel = CanvasPanel.create({place: "below"})
    this._left_panel = CanvasPanel.create({place: "left"})
    this._right_panel = CanvasPanel.create({place: "right"})

    this._inner_top_panel = CanvasPanel.create({place: "above", inner: true})
    this._inner_bottom_panel = CanvasPanel.create({place: "below", inner: true})
    this._inner_left_panel = CanvasPanel.create({place: "left", inner: true})
    this._inner_right_panel = CanvasPanel.create({place: "right", inner: true})

    this._frame = this._create_frame()
    this._initialize_coordinates()
    this._state_manager = new StateManager(this, this._initial_state)

    this.throttled_paint = throttle(() => {
      if (!this.is_destroyed) {
        this.repaint()
      }
    }, 1000/60)

    const {title_location, title} = this.model
    if (title_location != null && title != null) {
      this._title = title instanceof Title ? title : Title.create({text: title})
    }

    const {toolbar_location, toolbar_inner, toolbar} = this.model
    if (toolbar_location != null) {
      this._toolbar = ToolbarPanel.create({toolbar})
      toolbar.location = toolbar_location
      toolbar.inner = toolbar_inner
    }

    this._canvas = Canvas.create({output_backend: this.model.output_backend})

    this._attribution = Panel.create({
      position: Node.create({target: "frame", symbol: "bottom_right"}),
      anchor: "bottom_right",
      elements: [],
      css_variables: {
        "--max-width": Node.create({target: "frame", symbol: "width"}),
      },
      stylesheets: [attribution_css.default],
    })

    this._notifications = Panel.create({
      position: Node.create({target: this.model, symbol: "top_center"}),
      anchor: "top_center",
      elements: [],
      stylesheets: [`
        :host {
          display: flex;
          flex-direction: column;
          gap: 1em;
          width: max-content;
          max-width: 80%;
        }

        :host:empty {
          display: none;
        }

        :host > div {
          padding: 0.5em;
          border: 1px solid gray;
          border-radius: 0.5em;
          opacity: 0.8;
        }
      `],
    })
  }

  override get elements(): ElementLike[] {
    return [
      this._canvas,
      this._frame,
      this._top_panel,
      this._bottom_panel,
      this._left_panel,
      this._right_panel,
      this._inner_top_panel,
      this._inner_bottom_panel,
      this._inner_left_panel,
      this._inner_right_panel,
      this._attribution,
      this._notifications,
      ...super.elements,
    ]
  }

  override async lazy_initialize(): Promise<void> {
    await super.lazy_initialize()

    this.canvas_view = this._element_views.get(this._canvas)! as CanvasView
    this.canvas_view.plot_views = [this]
    await this._compile_key_bindings()

    this.frame_view = this._element_views.get(this._frame)! as FrameView

    this.top_panel = this._element_views.get(this._top_panel)! as ViewOf<CanvasPanel>
    this.bottom_panel = this._element_views.get(this._bottom_panel)! as ViewOf<CanvasPanel>
    this.left_panel = this._element_views.get(this._left_panel)! as ViewOf<CanvasPanel>
    this.right_panel = this._element_views.get(this._right_panel)! as ViewOf<CanvasPanel>

    this.inner_top_panel = this._element_views.get(this._inner_top_panel)! as ViewOf<CanvasPanel>
    this.inner_bottom_panel = this._element_views.get(this._inner_bottom_panel)! as ViewOf<CanvasPanel>
    this.inner_left_panel = this._element_views.get(this._inner_left_panel)! as ViewOf<CanvasPanel>
    this.inner_right_panel = this._element_views.get(this._inner_right_panel)! as ViewOf<CanvasPanel>

    await this.build_tool_views()
    await this.build_renderer_views()

    this._update_coordinate_ranges()
    this._update_touch_action() // active_changed emits too early, so update manually the first time
  }

  override box_sizing(): DOMBoxSizing {
    const {width_policy, height_policy, ...sizing} = super.box_sizing()
    const {frame_width, frame_height} = this.model

    return {
      ...sizing,
      width_policy: frame_width != null && width_policy == "auto" ? "fit" : width_policy,
      height_policy: frame_height != null && height_policy == "auto" ? "fit" : height_policy,
    }
  }

  private _compute_layout_panels(): LayoutPanels {
    const outer_above: Panels = copy(this.model.above)
    const outer_below: Panels = copy(this.model.below)
    const outer_left:  Panels = copy(this.model.left)
    const outer_right: Panels = copy(this.model.right)

    const inner_above: Panels = []
    const inner_below: Panels = []
    const inner_left:  Panels = []
    const inner_right: Panels = []

    const get_side = (side: Side, inner: boolean = false): Panels => {
      switch (side) {
        case "above": return inner ? inner_above : outer_above
        case "below": return inner ? inner_below : outer_below
        case "left":  return inner ? inner_left  : outer_left
        case "right": return inner ? inner_right : outer_right
      }
    }

    const {title_location} = this.model
    if (title_location != null && this._title != null) {
      get_side(title_location).push(this._title)
    }

    if (this._toolbar != null) {
      const {location} = this._toolbar.toolbar

      if (!this.model.toolbar_inner) {
        const panels = get_side(location)
        let push_toolbar = true

        if (this.model.toolbar_sticky) {
          for (let i = 0, n = panels.length; i < n; i++) {
            const panel = panels[i]
            if (panel instanceof Title) {
              if (location == "above" || location == "below") {
                panels[i] = [panel, this._toolbar]
              } else {
                panels[i] = [this._toolbar, panel]
              }
              push_toolbar = false
              break
            }
          }
        }

        if (push_toolbar) {
          panels.push(this._toolbar)
        }
      } else {
        const panels = get_side(location, true)
        panels.push(this._toolbar)
      }
    }

    return {
      outer_above,
      outer_below,
      outer_left,
      outer_right,
      inner_above,
      inner_below,
      inner_left,
      inner_right,
    }
  }

  protected _make_layout(): BorderLayout {
    return new BorderLayout()
  }

  override _update_layout(): void {
    super._update_layout()

    // TODO: invalidating all should imply "needs paint"
    this._invalidate_all = true
    this._needs_paint = true

    const layout = this._make_layout()

    const {frame_align} = this.model
    layout.aligns = (() => {
      if (isBoolean(frame_align)) {
        return {left: frame_align, right: frame_align, top: frame_align, bottom: frame_align}
      } else {
        const {left=true, right=true, top=true, bottom=true} = frame_align
        return {left, right, top, bottom}
      }
    })()

    layout.set_sizing({width_policy: "max", height_policy: "max"})

    if (this.visuals.outline_line.doit) {
      const width = this.visuals.outline_line.line_width.get_value()
      layout.center_border_width = width
    }

    const set_layout = (side: Side, model: Annotation | Axis | StyledElement): Layoutable | undefined => {
      if (model instanceof Annotation || model instanceof Axis) {
        const view = this.views.get_one(model)
        view.panel = new SidePanel(side)
        view.update_layout?.()
        return view.layout
      } else {
        const view = this.views.get_one(model)
        const layout = new ElementLayout(view.el)
        layout.set_sizing({width_policy: "fixed", height_policy: "fixed"})
        return layout
      }
    }

    const set_layouts = (side: Side, panels: Panels) => {
      const horizontal = side == "above" || side == "below"
      const layouts: Layoutable[] = []

      for (const panel of panels) {
        const has_toolbar = panel instanceof ToolbarPanel || isArray(panel) &&
          panel.some((item) => item instanceof ToolbarPanel)
        if (has_toolbar && !this.model.toolbar_inner) {
          const depth = this._axis_label_depth(side)
          const occupied = layouts.reduce((total, item) => {
            const size = item.measure({width: 0, height: 0})
            return total + (horizontal ? size.height : size.width)
          }, 0)
          const gap = max(0, depth - occupied)
          if (gap > 0) {
            const spacer = new NodeLayout()
            if (horizontal) {
              spacer.set_sizing({width_policy: "fixed", width: 0, height_policy: "fixed", height: gap})
            } else {
              spacer.set_sizing({width_policy: "fixed", width: gap, height_policy: "fixed", height: 0})
            }
            layouts.push(spacer)
          }
        }
        if (isArray(panel)) {
          const items = panel.map((subpanel) => {
            const item = set_layout(side, subpanel)
            if (item == null) {
              return undefined
            }
            if (subpanel instanceof ToolbarPanel) {
              const dim = horizontal ? "width_policy" : "height_policy"
              item.set_sizing({...item.sizing, [dim]: "min"})
            }
            return item
          }).filter((item) => item != null)

          let layout: Row | Column
          if (horizontal) {
            layout = new Row(items)
            layout.set_sizing({width_policy: "max", height_policy: "min"})
          } else {
            layout = new Column(items)
            layout.set_sizing({width_policy: "min", height_policy: "max"})
          }

          layout.absolute = true
          layouts.push(layout)
        } else {
          const layout = set_layout(side, panel)
          if (layout != null) {
            layouts.push(layout)
          }
        }
      }

      return layouts
    }

    layout.min_border = this._axis_label_border()

    const center_panel = new NodeLayout()

    const top_panel    = new VStack()
    const bottom_panel = new VStack()
    const left_panel   = new HStack()
    const right_panel  = new HStack()

    const inner_top_panel    = new VStack()
    const inner_bottom_panel = new VStack()
    const inner_left_panel   = new HStack()
    const inner_right_panel  = new HStack()

    center_panel.absolute = true

    top_panel.absolute = true
    bottom_panel.absolute = true
    left_panel.absolute = true
    right_panel.absolute = true

    inner_top_panel.absolute = true
    inner_bottom_panel.absolute = true
    inner_left_panel.absolute = true
    inner_right_panel.absolute = true

    center_panel.children =
      this.model.center.filter((obj) => {
        return obj instanceof Annotation
      }).map((model) => {
        const view = this.views.get_one(model)
        view.update_layout?.()
        return view.layout
      }).filter((layout) => layout != null)

    const {frame_width, frame_height} = this.model

    center_panel.set_sizing({
      ...(frame_width  != null ? {width_policy:  "fixed", width:  frame_width} : {width_policy:  "fit"}),
      ...(frame_height != null ? {height_policy: "fixed", height: frame_height} : {height_policy: "fit"}),

    })
    center_panel.on_resize((bbox) => this.frame.set_geometry(bbox))

    top_panel.on_resize((bbox) => this.top_panel.set_geometry(bbox))
    bottom_panel.on_resize((bbox) => this.bottom_panel.set_geometry(bbox))
    left_panel.on_resize((bbox) => this.left_panel.set_geometry(bbox))
    right_panel.on_resize((bbox) => this.right_panel.set_geometry(bbox))

    const {
      outer_above,
      outer_below,
      outer_left,
      outer_right,
      inner_above,
      inner_below,
      inner_left,
      inner_right,
    } = this._compute_layout_panels()

    top_panel.children    = reversed(set_layouts("above", outer_above))
    bottom_panel.children =          set_layouts("below", outer_below)
    left_panel.children   = reversed(set_layouts("left",  outer_left))
    right_panel.children  =          set_layouts("right", outer_right)

    inner_top_panel.on_resize((bbox) => this.inner_top_panel.set_geometry(bbox))
    inner_bottom_panel.on_resize((bbox) => this.inner_bottom_panel.set_geometry(bbox))
    inner_left_panel.on_resize((bbox) => this.inner_left_panel.set_geometry(bbox))
    inner_right_panel.on_resize((bbox) => this.inner_right_panel.set_geometry(bbox))

    inner_top_panel.children    = set_layouts("above", inner_above)
    inner_bottom_panel.children = set_layouts("below", inner_below)
    inner_left_panel.children   = set_layouts("left",  inner_left)
    inner_right_panel.children  = set_layouts("right", inner_right)

    top_panel.set_sizing({width_policy: "fit", height_policy: "min"/*, min_height: layout.min_border.top*/})
    bottom_panel.set_sizing({width_policy: "fit", height_policy: "min"/*, min_height: layout.min_width.bottom*/})
    left_panel.set_sizing({width_policy: "min", height_policy: "fit"/*, min_width: layout.min_width.left*/})
    right_panel.set_sizing({width_policy: "min", height_policy: "fit"/*, min_width: layout.min_width.right*/})

    inner_top_panel.set_sizing({width_policy: "fit", height_policy: "min"})
    inner_bottom_panel.set_sizing({width_policy: "fit", height_policy: "min"})
    inner_left_panel.set_sizing({width_policy: "min", height_policy: "fit"})
    inner_right_panel.set_sizing({width_policy: "min", height_policy: "fit"})

    layout.center_panel = center_panel

    layout.top_panel = top_panel
    layout.bottom_panel = bottom_panel
    layout.left_panel = left_panel
    layout.right_panel = right_panel

    layout.inner_top_panel = inner_top_panel
    layout.inner_bottom_panel = inner_bottom_panel
    layout.inner_left_panel = inner_left_panel
    layout.inner_right_panel = inner_right_panel

    this.layout = layout

    const wrapper = (flex_direction: "row" | "column", children: Element[]) => {
      return div({
        style: {
          display: "flex",
          flex_direction,
          width: "100%",
          height: "100%",
        },
      }, children)
    }

    const process = (panels: Panels, dim: "x" | "y") => {
      return panels.map((obj) => {
        if (isArray(obj)) {
          const els = this.views.select(obj).map((view) => {
            const {el} = view
            // allow to shrink toolbars, but keep everything else content sized
            el.style.flex = view.model instanceof ToolbarPanel ? "1" : "none"
            return el
          })
          switch (dim) {
            case "x": return wrapper("row", els)
            case "y": return wrapper("column", els)
          }
        } else {
          return this.views.get_one(obj).el
        }
      })
    }

    const above_els = process(outer_above, "x")
    const below_els = process(outer_below, "x")
    const left_els = process(outer_left, "y")
    const right_els = process(outer_right, "y")

    this.top_panel.shadow_el.append(...reversed(above_els))
    this.bottom_panel.shadow_el.append(...below_els)
    this.left_panel.shadow_el.append(...reversed(left_els))
    this.right_panel.shadow_el.append(...right_els)

    const inner_above_els = process(inner_above, "x")
    const inner_below_els = process(inner_below, "x")
    const inner_left_els = process(inner_left, "y")
    const inner_right_els = process(inner_right, "y")

    this.inner_top_panel.shadow_el.append(...reversed(inner_above_els))
    this.inner_bottom_panel.shadow_el.append(...inner_below_els)
    this.inner_left_panel.shadow_el.append(...reversed(inner_left_els))
    this.inner_right_panel.shadow_el.append(...inner_right_els)

    const center_els = this.views.select(this.model.center).map((view) => view.el)
    const renderer_els = this.views.select(this.model.renderers).map((view) => view.el)

    this.frame.shadow_el.append(...renderer_els, ...center_els)
  }

  protected override _measure_layout(): void {
    const {frame_width, frame_height} = this.model

    const frame = {
      width: frame_width == null ? "1fr" : px(frame_width),
      height: frame_height == null ? "1fr" : px(frame_height),
    }

    const {layout} = this

    const top = layout.top_panel.measure({width: Infinity, height: Infinity})
    const bottom = layout.bottom_panel.measure({width: Infinity, height: Infinity})
    const left = layout.left_panel.measure({width: Infinity, height: Infinity})
    const right = layout.right_panel.measure({width: Infinity, height: Infinity})

    const top_height = max(top.height, layout.min_border.top, layout.align_border.top)
    const bottom_height = max(bottom.height, layout.min_border.bottom, layout.align_border.bottom)
    const left_width = max(left.width, layout.min_border.left, layout.align_border.left)
    const right_width = max(right.width, layout.min_border.right, layout.align_border.right)

    this._computed_style.replace(`
      ${this.host_selector} {
        grid-template-rows: ${top_height}px ${frame.height} ${bottom_height}px;
        grid-template-columns: ${left_width}px ${frame.width} ${right_width}px;
      }
    `)
  }

  get axis_views(): AxisView[] {
    const views = []
    for (const [, renderer_view] of this.renderer_views) {
      if (renderer_view instanceof AxisView) {
        views.push(renderer_view)
      }
    }
    return views
  }

  get_selection(): Map<DataRenderer, Selection> {
    const selection = new Map<DataRenderer, Selection>()
    for (const renderer of this.model.data_renderers) {
      const {selected} = renderer.selection_manager.source
      selection.set(renderer, selected)
    }
    return selection
  }

  update_selection(selections: Map<DataRenderer, Selection> | null): void {
    for (const renderer of this.model.data_renderers) {
      const ds = renderer.selection_manager.source
      if (selections != null) {
        const selection = selections.get(renderer)
        if (selection != null) {
          ds.selected.update(selection, true)
        }
      } else {
        ds.selection_manager.clear()
      }
    }
  }

  reset_selection(): void {
    this.update_selection(null)
  }

  private _needs_layout: boolean = false

  private readonly _axis_label_margins = new Map<object, {side: Side, depth: number}>()

  private _axis_label_depth(side: Side): number {
    let depth = 0
    for (const margin of this._axis_label_margins.values()) {
      if (margin.side == side) {
        depth = max(depth, margin.depth)
      }
    }
    return depth
  }

  private _axis_label_border(): Margin {
    const min_border = this.model.min_border ?? 0
    const border: Margin = {
      left:   this.model.min_border_left   ?? min_border,
      top:    this.model.min_border_top    ?? min_border,
      right:  this.model.min_border_right  ?? min_border,
      bottom: this.model.min_border_bottom ?? min_border,
    }
    for (const {side, depth} of this._axis_label_margins.values()) {
      const key = side == "above" ? "top" : side == "below" ? "bottom" : side
      border[key] = max(border[key], depth)
    }
    return border
  }

  private _update_axis_label_border(): void {
    this.invalidate_layout()
  }

  set_axis_label_margin(owner: object, side: Side, depth: number): void {
    const previous = this._axis_label_margins.get(owner)
    // Animated values and temporary culling should not make the frame edge jump.
    if (previous?.side == side && previous.depth >= depth) {
      return
    }
    this._axis_label_margins.set(owner, {side, depth})
    this._update_axis_label_border()
  }

  clear_axis_label_margin(owner: object): void {
    if (this._axis_label_margins.delete(owner)) {
      if (!this.is_destroyed && !this.abort_signal.aborted) {
        this._update_axis_label_border()
      }
    }
  }

  protected _invalidate_layout_if_needed(): void {
    const needs_layout = (() => {
      if (this._needs_layout) {
        this.invalidate_painters()
        return true
      } else {
        for (const panel of this.model.side_panels) {
          const view = this.renderer_views.get(panel as any) // TODO
          if (view != null) {
            if (view.layout?.has_size_changed() ?? false) {
              this.invalidate_painters(view)
              return true
            }
          }
        }
        return false
      }
    })()

    if (needs_layout) {
      this._needs_layout = false
      this.compute_layout()
    }
  }

  protected *_compute_renderers(): Generator<Renderer, void, undefined> {
    const {above, below, left, right, center, renderers} = this.model

    yield* renderers
    yield* [...above, ...below, ...left, ...right, ...center] as any // TODO

    if (this._title != null) {
      yield this._title
    }

    if (this._toolbar != null) {
      yield this._toolbar
    }

    for (const [, view] of this.tool_views) {
      yield* view.overlays
    }
  }

  protected _update_attribution(): void {
    const attribution = [
      ...this.model.attribution,
      ...this.computed_renderer_views.filter((rv) => rv.displayed).map((rv) => rv.attribution),
    ].filter((rv) => rv != null)
    const elements = attribution.map((attrib) => isString(attrib) ? Div.create({children: [attrib]}) : attrib)
    this._attribution.elements = elements
    // TODO this._attribution.title = contents_el.textContent!.replace(/\s*\n\s*/g, " ")
  }

  protected async _build_renderers(): Promise<BuildResult<Renderer>> {
    this.computed_renderers = [...this._compute_renderers()]
    const result = await build_views(this.renderer_views, this.computed_renderers, {parent: this})
    this._computed_renderer_views = this.computed_renderers.map((r) => this.renderer_views.get(r)).filter((rv) => rv != null) // TODO race condition again
    for (const renderer_view of result.created) {
      this.on_change(renderer_view.model.properties.visible, () => this._update_attribution())
    }
    this._update_attribution()
    return result
  }

  protected async _update_renderers(): Promise<void> {
    const {created} = await this._build_renderers()
    const created_views = new Set(created)

    // Since appending to a DOM node will move the node to the end if it has
    // already been added appending all the children in order will result in
    // correct ordering.
    for (const view of this.renderer_views.values()) {
      const is_new = created_views.has(view)
      const target = view.rendering_target() ?? this.self_target
      if (is_new) {
        view.render_to(target)
      } else {
        target.append(view.el)
      }
    }

    this.r_after_render()
  }

  async refresh_tool_overlays(): Promise<void> {
    await this._update_renderers()
    this.invalidate_layout()
  }

  async build_renderer_views(): Promise<void> {
    await this._build_renderers()
  }

  async build_tool_views(): Promise<void> {
    const tool_models = [...flat_map(this.model.toolbar.tools, (item) => item instanceof ToolProxy ? item.tools : [item])]
    for (const tool of tool_models) {
      this.model.validate_tool(tool)
    }
    const {created} = await build_views(this.tool_views, tool_models, {parent: this})
    for (const tool_view of created) {
      tool_view.on_change([...tool_view.model], () => this.model.validate_tool(tool_view.model))
      this.canvas_view.ui_event_bus.register_tool(tool_view)
    }
  }

  protected async _compile_key_bindings(): Promise<void> {
    await Promise.all(this.model.key_bindings.map((binding) => binding.compile()))
  }

  protected _unregister_key_scope: (() => void) | null = null

  protected _register_key_scope(): void {
    const {ui_event_bus} = this.canvas
    const {model} = this
    this._unregister_key_scope = key_dispatcher().register({
      el: this.el,
      get document() {
        return model.document
      },
      commands: ui_event_bus.commands,
      feedback: {
        key_strokes: (keys) => ui_event_bus.key_strokes.emit(keys),
        notify: (message) => ui_event_bus.notifications.emit(message),
      },
      key_bindings: () => this.computed_key_bindings,
      on_key: (event) => ui_event_bus.on_key(event),
    })
  }

  override remove(): void {
    this._unregister_key_scope?.()
    this._unregister_key_scope = null
    super.remove()
  }

  override connect_signals(): void {
    super.connect_signals()

    this._register_key_scope()

    const {above, below, left, right, center, renderers} = this.model.properties
    this.on_change([above, below, left, right, center, renderers], async () => {
      await this._update_renderers()
      // Renderers and annotations (e.g. BoxAnnotation) may take part in auto-ranging,
      // so recompute data ranges without the removed ones. This is done after the views
      // were rebuilt, so that a paint in between doesn't use and reset the flag early.
      this.invalidate_dataranges = true
      this.invalidate_layout()
    })

    this.on_transitive_change(this.model.toolbar.properties.tools, () => {
      for (const tool of this.model.toolbar.tools) {
        this.model.validate_tool(tool)
      }
      return (async () => {
        await this.build_tool_views()
        await this.refresh_tool_overlays()
      })()
    }, {signals: (model) => model instanceof ToolProxy ? [model.properties.tools.change] : []})

    const {frame_width, frame_height, frame_align} = this.model.properties
    this.on_change([frame_width, frame_height, frame_align], () => this.invalidate_layout())

    const {min_border, min_border_top, min_border_bottom, min_border_left, min_border_right} = this.model.properties
    this.on_change([min_border, min_border_top, min_border_bottom, min_border_left, min_border_right], () => this.invalidate_layout())

    this.connect(this.model.change, () => this.request_repaint())
    this.connect(this.model.reset, () => this.reset())

    const {toolbar_location} = this.model.properties
    this.on_change(toolbar_location, async () => {
      const {toolbar_location} = this.model
      if (this._toolbar != null) {
        if (toolbar_location != null) {
          this._toolbar.toolbar.location = toolbar_location
        } else {
          this._toolbar = undefined
          await this._update_renderers()
        }
      } else {
        if (toolbar_location != null) {
          const {toolbar, toolbar_inner} = this.model
          this._toolbar = ToolbarPanel.create({toolbar})
          toolbar.location = toolbar_location
          toolbar.inner = toolbar_inner
          await this._update_renderers()
        }
      }
      this.invalidate_layout()
    })

    const {hold_render} = this.model.properties
    this.on_change(hold_render, () => {
      if (!this.model.hold_render) {
        this.request_repaint()
      }
    })

    this.model.toolbar.active_changed.connect(() => this._update_touch_action())

    if (visualViewport != null) {
      visualViewport.addEventListener("resize", () => {
        if (this.canvas.resize()) {
          this.request_repaint()
        }
      }, {signal: this.abort_signal})
    }

    // shown only while a key sequence is pending, i.e. `keys` isn't empty
    const key_strokes = Div.create({children: []})
    this.canvas.ui_event_bus.key_strokes.connect((keys) => {
      const elements = this._notifications.elements.filter((el) => el != key_strokes)
      if (keys.length == 0) {
        if (elements.length != this._notifications.elements.length) {
          this._notifications.elements = elements
        }
      } else {
        key_strokes.children = [keys]
        if (elements.length == this._notifications.elements.length) {
          this._notifications.elements = [...elements, key_strokes]
        }
      }
    })

    this.canvas.ui_event_bus.notifications.connect((message) => {
      this.notify_about(message, "warning")
    })
  }

  protected _update_touch_action(): void {
    const {toolbar} = this.model
    let has_pan = false
    let has_scroll = false
    for (const tool of toolbar.tools) {
      if (tool.active) {
        const {event_types} = tool
        if (event_types.includes("pan")) {
          has_pan = true
        }
        if (event_types.includes("scroll")) {
          has_scroll = true
        }
        if (has_pan && has_scroll) {
          break
        }
      }
    }
    const touch_action = (() => {
      if (!has_pan && !has_scroll) {
        return "auto"
      } else if (!has_pan) {
        return "pan-x pan-y"
      } else if (!has_scroll) {
        return "pinch-zoom" // scroll implies pinch where applicable
      } else {
        return "none"
      }
    })()
    this.canvas.touch_action.replace(`
      .${canvas_css.events} {
        touch-action: ${touch_action};
      }
    `)
  }

  override has_finished(): boolean {
    if (!super.has_finished()) {
      return false
    }

    if (this.model.visible) {
      for (const [, renderer_view] of this.renderer_views) {
        if (!renderer_view.has_finished()) {
          return false
        }
      }
    }

    return true
  }

  override _after_layout(): void {
    super._after_layout()
    this.unpause(true)

    const left = this.layout.left_panel.bbox
    const right = this.layout.right_panel.bbox
    const center = this.layout.center_panel.bbox
    const top = this.layout.top_panel.bbox
    const bottom = this.layout.bottom_panel.bbox
    const {bbox} = this

    const top_height = top.bottom
    const bottom_height = bbox.height - bottom.top
    const left_width = left.right
    const right_width = bbox.width - right.left

    // TODO: don't replace here; inject stylesheet?
    this.canvas.parent_style.replace(`
      .bk-events {
        grid-template-rows: ${px(top_height)} ${px(center.height)} ${px(bottom_height)};
        grid-template-columns: ${px(left_width)} ${px(center.width)} ${px(right_width)};
      }
    `)

    for (const [, child_view] of this.renderer_views) {
      if (child_view instanceof AnnotationView) {
        child_view.after_layout?.()
      }
    }

    this.model.setv({
      inner_width: round(this.frame.bbox.width),
      inner_height: round(this.frame.bbox.height),
      outer_width: round(this.bbox.width),
      outer_height: round(this.bbox.height),
    }, {no_change: true})

    this._after_coordinate_layout()

    if (this.canvas_view.update_bbox()) {
      this._invalidate_all = true
      this._needs_paint = true
    }

    const {inner_bbox} = this.layout
    if (!this._inner_bbox.equals(inner_bbox)) {
      this._inner_bbox = inner_bbox
      this._invalidate_all = true
      this._needs_paint = true
    }

    if (this._needs_paint) {
      // XXX: can't be this.request_paint(), because it would trigger back-and-forth
      // layout recomputing feedback loop between plots. Plots are also much more
      // responsive this way, especially in interactive mode.
      this.paint()
    }
  }

  override render(): void {
    super.render()

    for (const renderer_view of this.computed_renderer_views) {
      const target = renderer_view.rendering_target() ?? this.self_target
      renderer_view.render_to(target)
    }
  }

  repaint(): void {
    this._invalidate_layout_if_needed()
    this.paint()
  }

  paint(): void {
    if (this.is_paused || this.model.hold_render) {
      return
    }

    if (this.is_displayed) {
      logger.trace(`${this.toString()}.paint()`)
      this._actual_paint()
    } else {
      // This is possibly the first render cycle, but plot isn't displayed,
      // so all renderers have to be manually marked as finished, because
      // their `render()` method didn't run.
      for (const renderer_view of this.computed_renderer_views) {
        renderer_view.force_finished()
      }
    }

    if (this._needs_notify) {
      this._needs_notify = false
      this.notify_finished()
    }
  }

  protected _actual_paint(): void {
    logger.trace(`${this.toString()}._actual_paint ${this._render_count} start`)

    const {document} = this.model
    if (document != null) {
      const interactive_duration = document.interactive_duration()
      if (interactive_duration >= 0 && interactive_duration < this.model.lod_interval) {
        setTimeout(() => {
          if (document.interactive_duration() > this.model.lod_timeout) {
            document.interactive_stop()
          }
          this.request_repaint() // TODO: this.schedule_paint()
        }, this.model.lod_timeout)
      } else {
        document.interactive_stop()
      }
    }

    if (this._update_coordinate_ranges()) {
      this._invalidate_layout_if_needed()
    }

    let do_primary = false
    let do_overlays = false

    if (this._invalidate_all) {
      do_primary = true
      do_overlays = true
    } else {
      for (const painter of this._invalidated_painters) {
        const {level} = painter.model
        if (level != "overlay") {
          do_primary = true
        } else {
          do_overlays = true
        }
        if (do_primary && do_overlays) {
          break
        }
      }
    }
    this._invalidated_painters.clear()
    this._invalidate_all = false

    if (do_primary) {
      const {primary} = this.canvas_view
      const ctx = primary.prepare()
      this._paint_primary(ctx)
      primary.finish()
      this.primary_repainted.emit()
    }

    if (do_overlays || settings.wireframe) {
      const {overlays} = this.canvas_view
      const ctx = overlays.prepare()
      this._paint_overlays(ctx)
      overlays.finish()
    }

    this._capture_initial_ranges()

    for (const element_view of this.element_views) {
      element_view.reposition()
    }

    this._needs_paint = false
    this.repainted.emit()

    logger.trace(`${this.toString()}._actual_paint ${this._render_count} end`)
    this._render_count++
  }

  protected _paint_primary(ctx: Context2d): void {
    const frame_box = this.frame.bbox
    this.canvas_view.prepare_webgl(frame_box)

    this._paint_empty(ctx, frame_box)
    this._paint_outline(ctx, frame_box)

    this._paint_levels(ctx, "image", frame_box, true)
    this._paint_levels(ctx, "underlay", frame_box, true)
    this._paint_levels(ctx, "glyph", frame_box, true)
    this._paint_levels(ctx, "guide", frame_box, false)
    this._paint_levels(ctx, "annotation", frame_box, false)
  }

  protected _paint_overlays(ctx: Context2d): void {
    const frame_box = this.frame.bbox
    this._paint_levels(ctx, "overlay", frame_box, false)
    if (settings.wireframe) {
      this.paint_layout(ctx, this.layout)
    }
  }

  protected _paint_levels(ctx: Context2d, level: RenderLevel, clip_box: BBox, global_clip: boolean): void {
    for (const renderer_view of this.computed_renderer_views) {
      if (renderer_view.model.level != level) {
        continue
      }

      ctx.save()
      if (global_clip || renderer_view.needs_clip) {
        ctx.beginPath()
        ctx.rect(...clip_box.args)
        ctx.clip()
      }

      renderer_view.paint(ctx)
      ctx.restore()

      if (renderer_view.has_webgl) {
        this.canvas_view.blit_webgl(ctx)
      }
    }
  }

  paint_layout(ctx: Context2d, layout: Layoutable) {
    const {x, y, width, height} = layout.bbox
    ctx.strokeStyle = "blue"
    ctx.strokeRect(x, y, width, height)
    for (const child of layout) {
      ctx.save()
      if (!layout.absolute) {
        ctx.translate(x, y)
      }
      this.paint_layout(ctx, child)
      ctx.restore()
    }
  }

  /**
   * Shrink bbox by 1px to make right and bottom lines visible if they are on the edge of the canvas.
   */
  private _shrink_to_canvas(bbox: BBox): BBox {
    let {x, y, width, height} = bbox
    if (width > 0 && x + width == this.bbox.width) {
      width -= 1
    }
    if (height > 0 && y + height == this.bbox.height) {
      height -= 1
    }
    return new BBox({x, y, width, height})
  }

  protected _paint_empty(ctx: Context2d, frame_box: BBox): void {
    const canvas_box = this.bbox.relative()

    const {border_fill, border_hatch} = this.visuals
    if (border_fill.doit || border_hatch.doit) {
      ctx.save()
      ctx.beginPath()
      ctx.rect_bbox(canvas_box)
      ctx.rect_bbox(frame_box)
      ctx.clip("evenodd")

      ctx.beginPath()
      ctx.rect_bbox(canvas_box)
      border_fill.apply(ctx)
      border_hatch.apply(ctx)
      ctx.restore()
    }

    const {border_line} = this.visuals
    if (border_line.doit) {
      ctx.beginPath()
      ctx.rect_bbox(this._shrink_to_canvas(canvas_box))
      border_line.apply(ctx)
    }

    const {background_fill, background_hatch} = this.visuals
    if (background_fill.doit || background_hatch.doit) {
      ctx.save()
      try {
        ctx.beginPath()
        this._trace_frame(ctx, frame_box)
        background_fill.apply(ctx)
        background_hatch.apply(ctx)
      } finally {
        ctx.restore()
      }
    }
  }

  protected _trace_frame(ctx: Context2d, frame_box: BBox, outline: boolean = false): void {
    ctx.rect_bbox(outline ? this._shrink_to_canvas(frame_box) : frame_box)
  }

  protected _paint_outline(ctx: Context2d, frame_box: BBox): void {
    const {outline_line} = this.visuals
    if (outline_line.doit) {
      // Preserve the stroke state used by existing renderers while scoping frame clipping.
      outline_line.set_value(ctx)
      ctx.save()
      try {
        this._trace_frame(ctx, frame_box, true)
        ctx.stroke()
      } finally {
        ctx.restore()
      }
    }
  }

  private _force_paint: boolean = false
  get is_forcing_paint(): boolean {
    return this._force_paint
  }

  force_paint(fn: () => void): void {
    try {
      this._force_paint = true
      fn()
    } finally {
      this._force_paint = false
    }
  }

  override export(type: "auto" | "png" | "svg" = "auto"): CanvasLayer {
    const output_backend = (() => {
      switch (type) {
        case "auto": return this.canvas_view.model.output_backend
        case "png":  return "canvas"
        case "svg":  return "svg"
      }
    })()

    const composite = new CanvasLayer(output_backend)

    const {width, height} = this.bbox
    composite.resize(width, height)

    if (width != 0 && height != 0) {
      this.force_paint(() => {
        const ctx = composite.prepare()
        this._paint_primary(ctx)
        this._paint_overlays(ctx)
        for (const renderer_view of this.computed_renderer_views) {
          renderer_view.paint_export_overlay(ctx)
        }
        composite.finish()
      })

      for (const view of this.renderer_views.values()) {
        if (is_Exportable(view)) {
          const region = view.export(type)
          const {x, y} = view.bbox.scale(composite.pixel_ratio)
          composite.ctx.drawImage(region.canvas, x, y)
        }
      }
    }

    return composite
  }

  override resolve_frame(): View | null {
    return this.frame
  }

  override resolve_canvas(): View | null {
    return this.canvas
  }

  override resolve_plot(): View | null {
    return this
  }

  override resolve_xy(coord: XY_): XY {
    const {x, y} = coord
    const [sx, sy] = this.get_coordinates().compute(x, y)
    if (this.frame.bbox.contains(sx, sy)) {
      return {x: sx, y: sy}
    } else {
      return {x: NaN, y: NaN}
    }
  }

  override resolve_indexed(coord: Indexed): XY {
    const {index: i, renderer} = coord
    const rv = this.views.find_one(renderer)
    if (rv != null && rv.has_finished()) {
      const [sx, sy] = rv.glyph.scenterxy(i, NaN, NaN)
      if (this.frame.bbox.contains(sx, sy)) {
        return {x: sx, y: sy}
      }
    }
    return {x: NaN, y: NaN}
  }

  protected _messages: Map<string, number> = new Map()

  notify_about(message: string, type: "message" | "info" | "success" | "warning" | "error" = "message"): void {
    if (this._messages.has(message)) {
      return
    }
    const bg = (() => {
      switch (type) {
        case "message": return "white"
        case "info":    return "rgb(207, 244, 252)"
        case "success": return "rgb(209, 231, 221)"
        case "warning": return "rgb(255, 243, 205)"
        case "error":   return "rgb(248, 215, 218)"
      }
    })()
    const el = Div.create({children: [message], style: {background_color: bg}})
    const timer = setTimeout(() => {
      this._messages.delete(message)
      this._notifications.elements = this._notifications.elements.filter((item) => item != el)
    }, 2000)
    this._messages.set(message, timer)
    this._notifications.elements = [...this._notifications.elements, el]
    logger.info(message)
  }

  override serializable_children(): View[] {
    // TODO temporarily remove CanvasPanel views to reduce baseline noise
    return super.serializable_children().filter((view) => view.model instanceof Frame || !(view.model instanceof CanvasPanel))
  }

  /**
   * Plot's own key bindings followed by key bindings of its tools.
   */
  override get computed_key_bindings(): InternalKeyBinding[] {
    const tool_bindings = [...this.tool_views.values()].flatMap((tool_view) => tool_view.key_bindings())
    return [...super.computed_key_bindings, ...this.key_bindings, ...tool_bindings]
  }

  override get computed_commands(): Command[] {
    return [...super.computed_commands, ...this.canvas.ui_event_bus.commands.commands]
  }

  override get key_bindings(): InternalKeyBinding[] {
    return [...super.key_bindings, ...this.model.key_bindings.map((kb) => kb.to_internal(this.model))]
  }
}
