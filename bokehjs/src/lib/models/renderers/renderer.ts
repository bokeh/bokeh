import type {ViewOf, ChildView, View} from "core/view"
import {StyledElement, StyledElementView} from "../ui/styled_element"
import {build_view} from "core/build_views"
import * as visuals from "core/visuals"
import {RenderLevel} from "core/enums"
import type * as p from "core/properties"
import {isNumber} from "core/util/types"
import type {CanvasLayer, Context2d} from "core/util/canvas"
import type {Plot, PlotView} from "../plots/plot"
import type {CanvasView} from "../canvas/canvas"
import {CoordinateMapping} from "../coordinates/coordinate_mapping"
import type {CoordinateTransform} from "../coordinates/coordinate_transform"
import type {PlotMapping} from "../coordinates/plot_mapping"
import type {Node} from "../coordinates/node"
import type {XY} from "core/util/bbox"
import {Menu} from "../ui/menus/menu"
import type {HTML} from "../dom/html"
import {RendererGroup} from "./renderer_group"
import {InlineStyleSheet} from "core/dom"
import type {RenderingTarget} from "core/dom_view"
import type {SidePanel} from "core/layout/side_panel"
import type {Layoutable} from "core/layout"

export abstract class RendererView extends StyledElementView implements visuals.Paintable {
  declare model: Renderer
  visuals: Renderer.Visuals

  declare readonly parent: PlotView | RendererView

  layout?: Layoutable

  protected _panel: SidePanel | null = null
  get panel(): SidePanel | null {
    return this._panel
  }
  set panel(panel: SidePanel | null) {
    this._panel = panel
  }

  readonly position = new InlineStyleSheet("", "position")

  override computed_stylesheets(): InlineStyleSheet[] {
    return [...super.computed_stylesheets(), this.position]
  }

  override rendering_target(): RenderingTarget | null {
    return this.plot_view.canvas_view.underlays_el
  }

  protected _context_menu: ViewOf<Menu> | null = null
  get context_menu(): ViewOf<Menu> | null {
    return this._context_menu
  }

  override _children_views(): ChildView[] {
    return [...super._children_views(), this._context_menu]
  }

  get uses_plot_coordinate_system(): boolean {
    return false
  }

  invalidate_coordinates(): void {
    delete this._coordinates
    for (const child of this._children_views()) {
      if (child instanceof RendererView) {
        child.invalidate_coordinates()
      }
    }
  }

  protected _coordinates?: CoordinateTransform
  get coordinates(): CoordinateTransform {
    const {_coordinates} = this
    if (_coordinates != null) {
      return _coordinates
    } else {
      return this._coordinates = this._initialize_coordinates()
    }
  }

  private _custom_coordinates: CoordinateTransform | null = null
  set coordinates(custom_coordinates: CoordinateTransform | null) {
    this._custom_coordinates = custom_coordinates
    delete this._coordinates
  }

  override initialize(): void {
    super.initialize()
    this.visuals = new visuals.Visuals(this)
  }

  override async lazy_initialize(): Promise<void> {
    await super.lazy_initialize()
    this.validate_coordinates()
    const {context_menu} = this.model
    if (context_menu != null) {
      this._context_menu = await build_view(context_menu, {parent: this})
    }
  }

  override connect_signals(): void {
    super.connect_signals()

    this.on_change([...this.model], () => this.validate_coordinates())

    const {group} = this.model
    if (group != null) {
      this.on_change(group.properties.visible, () => {
        this.model.visible = group.visible
      })
    }

    this.on_transitive_change(this.model.properties.coordinates, () => {
      this.invalidate_coordinates()
      this.plot_view.invalidate_dataranges = true
      this.request_paint()
    })
    const {x_range_name, y_range_name} = this.model.properties
    this.on_change([x_range_name, y_range_name], () => delete this._coordinates)
    this.connect(this.plot_view.frame.model.change, () => delete this._coordinates)
  }

  protected _initialize_coordinates(): CoordinateTransform {
    if (this._custom_coordinates != null) {
      return this._custom_coordinates
    }
    return this.plot_view.get_coordinates(this)
  }

  /** The plot this renderer paints in and is laid out by. */
  get plot_view(): PlotView {
    const {parent} = this
    return parent instanceof RendererView ? parent.plot_view_for(this) : parent
  }

  /**
   * The plot, which a descendant `view` of this renderer paints in and is
   * laid out by. Allows composite renderers to substitute their own context.
   */
  plot_view_for(_view: View): PlotView {
    return this.plot_view
  }

  get plot_model(): Plot {
    return this.plot_view.model
  }

  get layer(): CanvasLayer {
    const {overlays, primary} = this.canvas
    return this.model.level == "overlay" ? overlays : primary
  }

  get canvas(): CanvasView {
    return this.plot_view.canvas_view
  }

  request_paint(): void {
    if (this.parent instanceof RendererView) {
      this.parent.request_paint()
    } else {
      this.plot_view.request_paint(this)
    }
  }

  request_layout(): void {
    this.plot_view.request_layout()
  }

  override notify_finished(): void {
    this.plot_view.notify_finished()
  }

  notify_finished_after_paint(): void {
    this.plot_view.notify_finished_after_paint()
  }

  interactive_hit?(sx: number, sy: number): boolean

  get needs_clip(): boolean {
    return false
  }

  get has_webgl(): boolean {
    return false
  }

  /** Top-level renderer view responsible for scheduling this renderer tree on the plot canvas. */
  get host_renderer(): RendererView {
    return this.parent instanceof RendererView ? this.parent.host_renderer : this
  }

  /** Effective render level of this renderer tree in the plot's paint schedule. */
  get host_level(): RenderLevel {
    return this.host_renderer.model.level
  }

  protected _attachment_renderers(): Iterable<RendererView> {
    return []
  }

  has_attachments_at(level: RenderLevel): boolean {
    for (const rv of this._attachment_renderers()) {
      if (rv.has_attachments_at(level)) {
        return true
      }
    }
    return false
  }

  has_primary_attachments(): boolean {
    for (const rv of this._attachment_renderers()) {
      if (rv.has_primary_attachments()) {
        return true
      }
    }
    return false
  }

  attachment_needs_clip(level: RenderLevel): boolean {
    for (const rv of this._attachment_renderers()) {
      if (rv.has_attachments_at(level) && rv.attachment_needs_clip(level)) {
        return true
      }
    }
    return false
  }

  paint_attachments(ctx: Context2d, level: RenderLevel): void {
    if (this.displayed && this.is_renderable) {
      for (const rv of this._attachment_renderers()) {
        if (rv.has_attachments_at(level)) {
          rv.paint_attachments(ctx, level)
        }
      }
    }
  }

  /*
  get visible(): boolean {
    const {visible, group} = this.model
    return !visible ? false : (group?.visible ?? true)
  }
  */

  get displayed(): boolean {
    const {parent} = this
    return this.model.visible && (parent instanceof RendererView ? parent.displayed : true)
  }

  get mapping(): PlotMapping {
    const {coordinate_system} = this.plot_view
    return this.model.coordinates?.get_mapping(coordinate_system) ?? coordinate_system
  }

  protected get coordinate_error(): string | null {
    const {coordinates} = this.model
    return coordinates != null ? this.plot_view.model.coordinates_error(coordinates) : null
  }

  validate_coordinates(): void {
    const problem = this.coordinate_error
    if (problem != null) {
      throw new Error(`${this.model.type}: ${problem}`)
    }
  }

  get is_renderable(): boolean {
    return true
  }

  get is_dual_renderer(): boolean {
    return false
  }

  paint(ctx: Context2d): void {
    // It would be better to update geometry (the internal layout) only when
    // necessary, but conditions for that are not clear, so for now update
    // at every paint.
    this.update_geometry()
    this.compute_geometry()
    this.update_position()

    if (this.displayed && this.is_renderable) {
      this._paint(ctx)
    }

    this.mark_finished()
  }

  /** Paint content that belongs outside the frame clip in an exported plot. */
  paint_export_overlay(_ctx: Context2d): void {}

  protected abstract _paint(ctx: Context2d): void

  renderer_view<T extends Renderer>(_renderer: T): T["__view_type__"] | undefined {
    return undefined
  }

  /**
   * Geometry setup that doesn't change between paints.
   */
  update_geometry(): void {}

  /**
   * Geometry setup that changes between paints.
   */
  compute_geometry(): void {}

  /**
   * Updates the position of the associated DOM element.
   */
  update_position(): void {
    const {bbox, position} = this
    if (bbox != null && bbox.is_valid) {
      if (this.panel != null) {
        position.replace(`
        ${this.host_selector} {
          position: relative;
          width:    ${bbox.width}px;
          height:   ${bbox.height}px;
        }
        `)
      } else {
        // `bbox` is in canvas coordinates, but top-level renderers (plot's
        // `renderers` and `center`) are rendered into the frame's element,
        // so position relative to it in that case.
        const {frame} = this.plot_view
        const origin = this.el.parentNode === frame.shadow_el ? frame.bbox : {x: 0, y: 0}
        position.replace(`
        ${this.host_selector} {
          position: absolute;
          left:     ${bbox.left - origin.x}px;
          top:      ${bbox.top - origin.y}px;
          width:    ${bbox.width}px;
          height:   ${bbox.height}px;
        }
        `)
      }
    } else {
      position.replace(`
      ${this.host_selector} {
        display: none;
      }
      `)
    }
  }

  override resolve_frame(): View | null {
    return this.plot_view.frame // TODO CartesianFrameView (PR #13286)
  }

  override resolve_canvas(): View | null {
    return this.plot_view.canvas
  }

  override resolve_plot(): View | null {
    return this.plot_view
  }

  override resolve_symbol(node: Node): XY | number {
    const target = this
    const {bbox} = target
    if (bbox == null) {
      return {x: NaN, y: NaN}
    } else {
      const value = bbox.resolve(node.symbol)
      const {offset} = node
      if (isNumber(value)) {
        return value + offset
      } else {
        const {x, y} = value
        return {x: x + offset, y: y + offset}
      }
    }
  }

  get attribution(): HTML | string | null {
    return null
  }
}

export namespace Renderer {
  export type Attrs = p.AttrsOf<Props>

  export type Props = StyledElement.Props & {
    group: p.Property<RendererGroup | null>
    level: p.Property<RenderLevel>
    visible: p.Property<boolean>
    x_range_name: p.Property<string>
    y_range_name: p.Property<string>
    coordinates: p.Property<CoordinateMapping | null>
    propagate_hover: p.Property<boolean>
    context_menu: p.Property<Menu | null>
  }

  export type Visuals = visuals.Visuals
}

export interface Renderer extends Renderer.Attrs {}

export abstract class Renderer extends StyledElement {
  declare properties: Renderer.Props
  declare __view_type__: RendererView

  static {
    this.define<Renderer.Props>(({Bool, Nullable, Ref, Str}) => ({
      group:        [ Nullable(Ref(RendererGroup)), null ],
      level:        [ RenderLevel, "image" ],
      visible:      [ Bool, true ],
      x_range_name: [ Str, "default" ],
      y_range_name: [ Str, "default" ],
      coordinates:  [ Nullable(Ref(CoordinateMapping)), null ],
      propagate_hover: [ Bool, false ],
      context_menu: [ Nullable(Ref(Menu)), null ],
    }))
  }
}
