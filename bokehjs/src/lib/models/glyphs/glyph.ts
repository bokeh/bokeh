import type {PlotMapping} from "../coordinates/plot_mapping"
import {require_separable_coordinates} from "../coordinates/compatibility"
import type {HitTestResult} from "core/hittest"
import * as p from "core/properties"
import * as bbox from "core/util/bbox"
import * as visuals from "core/visuals"
import * as uniforms from "core/uniforms"
import type * as geometry from "core/geometry"
import {settings} from "core/settings"
import type {Context2d} from "core/util/canvas"
import {DOMComponentView} from "core/dom_view"
import {Model} from "../../model"
import type {Anchor, WindowAxis} from "core/enums"
import type {ViewStorage, ChildView} from "core/build_views"
import {build_views, remove_views} from "core/build_views"
import {logger} from "core/logging"
import type {Arrayable, Color, Dict, Rect, FloatArray} from "core/types"
import {ScreenArray, Indices} from "core/types"
import {isArrayable, isString} from "core/util/types"
import {RaggedArray} from "core/util/ragged_array"
import {every} from "core/util/array"
import {inplace, project_xy} from "core/util/projections"
import {is_equal, EqNotImplemented} from "core/util/eq"
import {SpatialIndex} from "core/util/spatial"
import {assert} from "core/util/assert"
import {BBox} from "core/util/bbox"
import type {Scale} from "../scales/scale"
import type {Factor} from "../ranges/factor_range"
import {FactorRange} from "../ranges/factor_range"
import {Selection} from "../selections/selection"
import type {GlyphRendererView} from "../renderers/glyph_renderer"
import type {IndexedDataSource} from "../sources/indexed_data_source"
import {PathPlacement} from "../graphics/path_placement"
import * as k from "core/kinds"
import {Float, List, NonNegative, Ref} from "core/kinds"
import {dict} from "core/util/object"
import {isValue} from "core/vectorization"
import {color2rgba, encode_rgba} from "core/util/color"
import type {BaseGLGlyph, BaseGLGlyphConstructor} from "./webgl/base"

const {abs, ceil, max} = Math

export const inherit = Symbol("inherit")

type ValueLike = number | uniforms.Uniform<unknown> | Arrayable<unknown> | RaggedArray<any>

export interface GlyphView extends Glyph.Data {}

export abstract class GlyphView extends DOMComponentView {
  declare model: Glyph
  visuals: Glyph.Visuals
  host_theme_color: string | null = null

  declare readonly parent: GlyphRendererView

  get renderer(): GlyphRendererView {
    return this.parent
  }

  /** @internal */
  glglyph?: BaseGLGlyph

  async load_glglyph?(): Promise<typeof BaseGLGlyph>

  has_webgl(): this is {glglyph: BaseGLGlyph} {
    return this.glglyph != null && this._can_use_webgl && this.renderer.coordinates.is_separable
  }

  private _can_use_webgl: boolean = false
  protected _compute_can_use_webgl(): boolean {
    return true
  }

  private _index: SpatialIndex | null = null

  private _data_size: number | null = null

  protected _nohit_warned: Set<geometry.Geometry["type"]> = new Set()

  get index(): SpatialIndex {
    const {_index} = this
    if (_index != null) {
      return _index
    } else {
      throw new Error(`${this}.index_data() wasn't called`)
    }
  }

  get data_size(): number {
    const {base_glyph} = this
    if (base_glyph != null) {
      return base_glyph.data_size
    } else {
      const {_data_size} = this
      if (_data_size != null) {
        return _data_size
      } else {
        throw new Error(`${this}.set_data() wasn't called`)
      }
    }
  }

  override initialize(): void {
    super.initialize()
    this.visuals = new visuals.Visuals(this)
  }

  readonly path_markings: ViewStorage<PathPlacement> = new Map()

  protected async _build_path_markings(): Promise<void> {
    const models = supports_path_marking(this.model) ? this.model.path_markings : []
    await build_views(this.path_markings, models, {parent: this})
  }

  protected _path_marking_insets(i: number): {start: number, end: number} {
    let start = 0
    let end = 0

    for (const path_marking of this.path_markings.values()) {
      const inset = path_marking.shaft_inset(i)
      if (path_marking.node == "start") {
        start = max(start, inset)
      } else if (path_marking.node == "end") {
        end = max(end, inset)
      }
    }

    return {start, end}
  }

  override _children_views(): ChildView[] {
    return [...super._children_views(), ...this.path_markings.values()]
  }

  override async lazy_initialize(): Promise<void> {
    await super.lazy_initialize()
    await this._build_path_markings()

    const {webgl} = this.canvas
    if (webgl != null && this.load_glglyph != null) {
      const cls = await this.load_glglyph() as BaseGLGlyphConstructor
      this.glglyph = new cls(webgl.regl_wrapper, this)
    }
  }

  override connect_signals(): void {
    super.connect_signals()
    if (!supports_path_marking(this.model)) {
      return
    }
    this.connect(this.model.properties.path_markings.change, async () => {
      await this._build_path_markings()
      if (this.is_destroyed) {
        return
      }
      const source = this.renderer.model.data_source
      const indices = this.renderer.model.view.indices
      for (const path_marking of this.path_markings.values()) {
        path_marking.set_data(source, indices)
      }
      if (this.glglyph != null) {
        this._can_use_webgl = this._compute_can_use_webgl()
      }
      this.request_paint()
    })
  }

  override remove(): void {
    remove_views(this.path_markings)
    super.remove()
  }

  request_paint(): void {
    this.parent.request_paint()
  }

  request_layout(): void {
    this.parent.request_layout()
  }

  notify_finished_after_paint(): void {
    this.parent.notify_finished_after_paint()
  }

  get canvas() {
    return this.renderer.plot_view.canvas_view
  }

  // oxlint-disable-next-line typescript/no-generated-empty-object-type -- subclasses define their own data
  paint(ctx: Context2d, indices: Int32Array, data?: Partial<Glyph.Data>): void {
    if (this.has_webgl()) {
      this._inherit_path_marking_visuals()
      this.glglyph.render(ctx, indices, this.base_glyph ?? this)
    } else if (this.canvas.webgl != null && settings.force_webgl) {
      throw new Error(`${this} doesn't support webgl rendering`)
    } else {
      this.paint_canvas(ctx, indices, data)
    }
  }

  private _inherit_path_marking_visuals(): void {
    for (const path_marking of this.path_markings.values()) {
      path_marking.marking.inherit_from(this)
    }
  }

  /** @internal Paint directly to the canvas when an attachment needs the same context. */
  // oxlint-disable-next-line typescript/no-generated-empty-object-type -- subclasses define their own data
  paint_canvas(ctx: Context2d, indices: Int32Array, data?: Partial<Glyph.Data>): void {
    this._inherit_path_marking_visuals()
    this._paint(ctx, indices, data)
  }

  protected abstract _paint(ctx: Context2d, indices: Int32Array, data?: Glyph.Data): void

  /**
   * Synchronizes DOM representation of this glyph (if any) with the given
   * indices (in subset space). This is called once per paint, for the base
   * glyph only, regardless of which glyph variants were actually painted.
   */
  update_dom(_indices: Int32Array): void {}

  override has_finished(): boolean {
    return true
  }

  override notify_finished(): void {
    this.renderer.notify_finished()
  }

  protected _bounds(bounds: Rect): Rect {
    return bounds
  }

  bounds(window_axis: WindowAxis = "none"): Rect {
    switch (window_axis) {
      case "none": {
        return this._bounds(this.index.bbox)
      }
      case "x": {
        const x_range = this.renderer.coordinates.x_source
        if (isNaN(x_range.start) || isNaN(x_range.end)) {
          return this._bounds(this.index.bbox)
        }
        const hit_box = bbox.x_range(x_range.start, x_range.end)
        const {x0, y0, x1, y1} = this.index.bounds(hit_box)
        if (!isFinite(y0+y1)) {
          return this._bounds(this.index.bbox)
        }
        return this._bounds({x0, y0, x1, y1})
      }
      case "y": {
        const y_range = this.renderer.coordinates.y_source
        if (isNaN(y_range.start) || isNaN(y_range.end)) {
          return this._bounds(this.index.bbox)
        }
        const hit_box = bbox.y_range(y_range.start, y_range.end)
        const {x0, y0, x1, y1} = this.index.bounds(hit_box)
        if (!isFinite(x0+x1)) {
          return this._bounds(this.index.bbox)
        }
        return this._bounds({x0, y0, x1, y1})
      }
    }
  }

  log_bounds(): Rect {
    const {x0, x1} = this.index.bounds(bbox.positive_x())
    const {y0, y1} = this.index.bounds(bbox.positive_y())
    return this._bounds({x0, y0, x1, y1})
  }

  get_anchor_point(anchor: Anchor, i: number, [sx, sy]: [number, number]): {x: number, y: number} | null {
    switch (anchor) {
      case "center":
      case "center_center": {
        const [x, y] = this.scenterxy(i, sx, sy)
        return {x, y}
      }
      default:
        return null
    }
  }

  // glyphs that need more sophisticated "snap to data" behaviour (like
  // snapping to a patch centroid, e.g, should override these
  abstract scenterxy(i: number, sx: number, sy: number): [number, number]

  sdist(scale: Scale, pts: Arrayable<number>, spans: p.Uniform<number>,
        pts_location: "center" | "edge" = "edge", dilate: boolean = false): ScreenArray {
    const n = pts.length
    const sdist = new ScreenArray(n)

    const compute = scale.s_compute
    if (pts_location == "center") {
      for (let i = 0; i < n; i++) {
        const pts_i = pts[i]
        const halfspan_i = spans.get(i)/2
        const spt0 = compute(pts_i - halfspan_i)
        const spt1 = compute(pts_i + halfspan_i)
        sdist[i] = abs(spt1 - spt0)
      }
    } else {
      for (let i = 0; i < n; i++) {
        const pts_i = pts[i]
        const spt0 = compute(pts_i)
        const spt1 = compute(pts_i + spans.get(i))
        sdist[i] = abs(spt1 - spt0)
      }
    }

    if (dilate) {
      for (let i = 0; i < n; i++) {
        sdist[i] = ceil(sdist[i])
      }
    }

    return sdist
  }

  draw_legend_for_index(_ctx: Context2d, _bbox: Rect, _index: number): void {}

  protected _hit_point?(geometry: geometry.PointGeometry): Selection
  protected _hit_span?(geometry: geometry.SpanGeometry): Selection
  protected _hit_rect?(geometry: geometry.RectGeometry): Selection
  protected _hit_poly?(geometry: geometry.PolyGeometry): Selection

  hit_test(geometry: geometry.Geometry): HitTestResult {
    if (geometry.type == "point") {
      const transform = this.renderer.polar_transform
      if (transform != null && !transform.contains(geometry.sx, geometry.sy)) {
        return Selection.create()
      }
    }
    const hit = (() => {
      switch (geometry.type) {
        case "point": return this._hit_point?.(geometry)
        case "span":  return this._hit_span?.(geometry)
        case "rect":  return this._hit_rect?.(geometry)
        case "poly":  return this._hit_poly?.(geometry)
      }
    })()

    if (hit != null) {
      return hit
    }

    if (!this._nohit_warned.has(geometry.type)) {
      logger.debug(`'${geometry.type}' selection not available for ${this.model.type}`)
      this._nohit_warned.add(geometry.type)
    }

    return null
  }

  protected _hit_rect_against_index(geometry: geometry.RectGeometry): Selection {
    const {sx0, sx1, sy0, sy1} = geometry
    const [x0, x1] = this.renderer.coordinates.x_scale.r_invert(sx0, sx1)
    const [y0, y1] = this.renderer.coordinates.y_scale.r_invert(sy0, sy1)
    const indices = [...this.index.indices({x0, x1, y0, y1})]
    return Selection.create({indices})
  }

  protected _project_xy<Data>(x: keyof Data, xs: Arrayable<number>, y: keyof Data, ys: Arrayable<number>): void {
    const inherited_x = this._is_inherited(x as string)
    const inherited_y = this._is_inherited(y as string)

    if (!inherited_x && !inherited_y) {
      inplace.project_xy(xs, ys)
    } else if (!inherited_x || !inherited_y) {
      const [proj_x, proj_y] = project_xy(xs, ys)
      this._define_attr(x, proj_x)
      this._define_attr(y, proj_y)
    }
  }

  protected _project_data(): void {}

  protected *_iter_visuals(): Generator<p.VectorSpec<unknown> | p.ScalarSpec<unknown>> {
    for (const visual of this.visuals) {
      for (const prop of visual) {
        if (prop instanceof p.VectorSpec || prop instanceof p.ScalarSpec) {
          yield prop
        }
      }
    }
  }

  protected _base_glyph: this | null = null

  get base_glyph(): this | null {
    return this._base_glyph
  }

  set_base_glyph<T extends this>(base_glyph: T): void {
    if (base_glyph != this && base_glyph instanceof this.constructor) {
      this._base_glyph = base_glyph
    } else {
      this._base_glyph = null
    }
  }

  protected _define_or_inherit_attr<Data>(attr: keyof Data, fn: () => typeof inherit | ValueLike): void {
    const value = fn()
    if (value === inherit) {
      this._inherit_attr<Data>(attr)
    } else {
      this._define_attr<Data>(attr, value)
    }
  }

  protected _define_attr<Data>(attr: keyof Data, value: ValueLike): void {
    Object.defineProperty(this, attr, {
      configurable: true,
      enumerable: true,
      value,
    })
    this._define_inherited(attr, false)
  }

  protected _inherit_attr<Data>(attr: keyof Data): void {
    const {base_glyph} = this
    assert(base_glyph != null)
    this._inherit_from(attr, base_glyph)
  }

  protected _inherit_from<Data>(attr: keyof Data, base_glyph: this): void {
    Object.defineProperty(this, attr, {
      configurable: true,
      enumerable: true,
      get() {
        return base_glyph[attr as keyof typeof base_glyph]
      },
    })
    this._define_inherited(attr, true)
  }

  protected _define_inherited<Data>(attr: keyof Data, value: boolean): void {
    Object.defineProperty(this, `inherited_${attr as string}`, {
      configurable: true,
      enumerable: true,
      value,
    })
  }

  /**
   * Determine if this view can inherit a property value from the base glyph.
   *
   * This enables selection/hover/muted glyphs to inherit properties from the base
   * glyph when not explicitly overridden, which is critical when a derived glyph
   * only overrides some properties (e.g., radius) but should inherit others
   * (e.g., start_angle, end_angle).
   *
   * Inheritance occurs when either:
   * 1. The derived property value equals the base value (original behavior), OR
   * 2. The derived property value equals its default (new behavior)
   *
   * Example (case 2):
   *   Base glyph: start_angle: {value: 0}
   *   Selection glyph: (unspecified) → gets default {field: "start_angle"}
   *   Without inheritance: would try to read missing field → rendering fails
   *   With inheritance: inherits {value: 0} from base → renders correctly ✓
   *
   * @param prop - The property to check for inheritance
   * @param base_glyph - The base glyph view to potentially inherit from
   * @returns true if the property should be inherited from base
   */
  protected _can_inherit_from<T>(prop: p.Property<T>, base_glyph: this | null): boolean {
    if (base_glyph == null) {
      return false
    }

    const base_prop = base_glyph.model.property(prop.attr)

    const value = prop.get_value()
    const base_value = base_prop.get_value()

    try {
      if (is_equal(value, base_value)) {
        return true
      }
      // If the selection glyph's property has its default value, inherit from base
      // This handles cases like: base glyph has start_angle={value:0}, selection glyph
      // doesn't specify start_angle (gets default {field:"start_angle"}), but should
      // inherit the base value instead of trying to read a non-existent field
      const default_value = prop.default_value(this.model)
      return is_equal(value, default_value)
    } catch (error) {
      if (error instanceof EqNotImplemented) {
        return false
      } else {
        throw error
      }
    }
  }

  protected _is_inherited<T>(prop: p.Property<T> | string): boolean {
    const name = isString(prop) ? prop : prop.attr
    return this[`inherited_${name}` as keyof this] as boolean
  }

  set_visuals(source: IndexedDataSource, indices: Indices): void {
    for (const prop of this._iter_visuals()) {
      const {base_glyph} = this
      if (base_glyph != null && this._can_inherit_from(prop, base_glyph)) {
        this._inherit_from(prop.attr, base_glyph)
      } else {
        const value = prop.get_value()
        const themed = this.host_theme_color != null && !prop.dirty && (prop.attr == "line_color" || prop.attr == "fill_color") &&
          isValue(value) && value.value != null && value.transform == null
        const uniform = themed && prop instanceof p.ColorSpec
          ? new uniforms.UniformScalar(encode_rgba(color2rgba(this.host_theme_color)), indices.count)
          : themed && prop instanceof p.ColorScalar
            ? new uniforms.UniformScalar(this.host_theme_color, indices.count)
            : prop.uniform(source, indices).select(indices)
        this._define_attr(prop.attr, uniform)
      }
    }

    for (const visual of this.visuals) {
      visual.update()
    }

    if (this.has_webgl()) {
      this.glglyph.set_visuals_changed()
    }
  }

  protected _transform_array<T>(prop: p.BaseCoordinateSpec<T>, array: Arrayable<unknown>) {
    // examine just the top level of a 2-d array to validate
    // that every subitem is an array of some kind, as expected
    if (prop instanceof p.CoordinateSeqSpec) {
      // work around issues with empty data sources (see #14424)
      const indeterminate_length = this.renderer.data_source.get_value().get_length() == null
      if (!indeterminate_length && !every(array, isArrayable)) {
        const msg = `expected a 2-d array for ${this.model.type}.${prop.attr}`
        logger.error(msg)
        throw new Error(msg)
      }
    }

    const {x_source, y_source} = this.renderer.coordinates
    const range = prop.dimension == "x" ? x_source : y_source

    if (range instanceof FactorRange) {
      if (prop instanceof p.CoordinateSpec) {
        array = range.v_synthetic(array as Arrayable<number | Factor>)
      } else if (prop instanceof p.CoordinateSeqSpec) {
        for (let i = 0, n = array.length; i < n; i++) {
          array[i] = range.v_synthetic(array[i] as Arrayable<number | Factor>)
        }
      } else if (prop instanceof p.CoordinateSeqSeqSeqSpec) {
        // TODO
      }
    }

    let final_array: Arrayable<unknown> | RaggedArray<FloatArray>
    if (prop instanceof p.CoordinateSeqSpec) {
      // TODO: infer precision
      final_array = RaggedArray.from(array as Arrayable<Arrayable<number>>, Float64Array)
    } else if (prop instanceof p.CoordinateSeqSeqSeqSpec) {
      // TODO RaggedArrayN
      final_array = array
    } else {
      final_array = array
    }

    return final_array
  }

  async set_data(source: IndexedDataSource, indices: Indices, indices_to_update?: number[]): Promise<void> {
    const visuals = new Set(this._iter_visuals())
    const {base_glyph} = this

    this._data_size = indices.count

    for (const prop of this.model) {
      if (!(prop instanceof p.VectorSpec || prop instanceof p.ScalarSpec)) {
        continue
      }

      if (visuals.has(prop)) { // let set_visuals() do the work, at least for now
        continue
      }

      if (base_glyph != null && this._can_inherit_from(prop, base_glyph)) {
        this._inherit_from(prop.attr, base_glyph)

        if (prop instanceof p.DistanceSpec || prop instanceof p.ScreenSizeSpec) {
          this._inherit_from(`max_${prop.attr}`, base_glyph)
        }
      } else {
        if (prop instanceof p.BaseCoordinateSpec) {
          const range = prop.dimension == "x" ? this.renderer.coordinates.x_source : this.renderer.coordinates.y_source
          const array = this._transform_array(prop, indices.select(prop.array(source, !(range instanceof FactorRange), indices)))
          this._define_attr(prop.attr, array)
        } else {
          const uniform = prop.uniform(source, indices).select(indices)
          this._define_attr(prop.attr, uniform)

          if (prop instanceof p.DistanceSpec || prop instanceof p.ScreenSizeSpec) {
            const max_value = uniforms.max(uniform)
            this._define_attr(`max_${prop.attr}`, max_value)
          }
        }
      }
    }

    if (this.renderer.plot_view.model.use_map) {
      this._project_data()
    }

    this._set_data(indices_to_update ?? null) // TODO doesn't take subset indices into account
    await this._set_lazy_data(indices_to_update ?? null) // TODO doesn't take subset indices into account

    for (const path_marking of this.path_markings.values()) {
      path_marking.set_data(source, indices)
    }

    if (this.glglyph != null) {
      this._can_use_webgl = this._compute_can_use_webgl()
    }

    if (this.has_webgl()) {
      this.glglyph.set_data_changed()
    }

    if (base_glyph == null) {
      this.index_data()
    }
  }

  protected _set_data(_indices: number[] | null): void {}
  protected async _set_lazy_data(_indices: number[] | null): Promise<void> {}

  /**
   * Any data transformations that require visuals.
   */
  after_visuals(): void {}

  async after_lazy_visuals(): Promise<void> {}

  protected get _index_size(): number {
    return this.data_size
  }

  protected abstract _index_data(index: SpatialIndex): void

  index_data(): void {
    const index = new SpatialIndex(this._index_size)
    this._index_data(index)
    index.finish()
    this._index = index
  }

  mask_data(): Indices {
    /** Returns subset indices in the viewport. */
    if (this._mask_data == null) {
      return Indices.all_set(this.data_size)
    } else {
      return this._mask_data()
    }
  }

  protected _mask_data?(): Indices

  map_data(): void {
    if (this.renderer.coordinates.is_separable) {
      const {x_scale, y_scale} = this.renderer.coordinates
      const {base_glyph} = this

      const v_compute = <T>(prop: p.BaseCoordinateSpec<T>) => {
        const scale = prop.dimension == "x" ? x_scale : y_scale
        const array = this[prop.attr as keyof this] as Arrayable<number> | RaggedArray
        if (array instanceof RaggedArray) {
          return new RaggedArray(array.offsets, scale.v_compute(array.data))
        } else {
          return scale.v_compute(array)
        }
      }

      for (const prop of this.model) {
        if (prop instanceof p.BaseCoordinateSpec) {
          if (base_glyph != null && this._is_inherited(prop)) {
            this._inherit_from(`s${prop.attr}`, base_glyph)
          } else {
            const array = v_compute(prop)
            this._define_attr(`s${prop.attr}`, array)
          }
        }
      }
    } else {
      this._map_coordinates()
    }

    this._map_data()
    if (this.has_webgl()) {
      this.glglyph.set_data_mapped()
    }
  }

  // Map paired coordinates before shape calculations for non-separable transforms.
  protected _map_coordinates(): void {}

  // This is where specs not included in coords are computed, e.g. radius.
  protected _map_data(): void {}

  override get bbox(): BBox | undefined {
    if (this.base_glyph == null) {
      if (!this.renderer.coordinates.is_separable) {
        return this.renderer.plot_view.frame.bbox
      }
      const {x0, y0, x1, y1} = this.index.bbox
      const {x_scale, y_scale} = this.renderer.coordinates
      const [sx0, sx1] = x_scale.r_compute(x0, x1)
      const [sy0, sy1] = y_scale.r_compute(y0, y1)
      return BBox.from_rect({x0: sx0, y0: sy0, x1: sx1, y1: sy1})
    } else {
      return undefined
    }
  }
}

export namespace Glyph {
  export type Attrs = p.AttrsOf<Props>

  export type Props = Model.Props & {
    generated_colors: p.Property<Dict<Color>>
    series_index: p.Property<number | null>
  }

  export type Visuals = visuals.Visuals

  // oxlint-disable-next-line typescript/no-generated-empty-object-type -- the base glyph has no data
  export type Data = p.GlyphDataOf<Props>
}

export interface Glyph extends Glyph.Attrs {}

export abstract class Glyph extends Model {
  declare properties: Glyph.Props
  declare __view_type__: GlyphView

  static {
    this.define<Glyph.Props>({
      generated_colors: [k.Dict(k.Color), {}],
      series_index: [k.Nullable(k.Int), null],
    })
  }

  override instance_default(attr: string): unknown {
    return this.properties.generated_colors.initialized ? dict(this.generated_colors).get(attr) ?? p.unset : p.unset
  }

  /** Geometry requirement for this glyph type, independent of its property values. */
  coordinate_error(mapping: PlotMapping): string | null {
    return require_separable_coordinates(this, mapping)
  }

  check_source(_source: IndexedDataSource): void {}
}

export type SupportsPathMarking = {
  path_markings: p.Property<PathPlacement[]>
}

export type SupportsHitDilation = {
  hit_dilation: p.Property<number>
}

export const SupportsHitDilation: p.DefineOf<SupportsHitDilation> = {
  hit_dilation: [NonNegative(Float), 0],
}

export const SupportsStrokeHitDilation: p.DefineOf<SupportsHitDilation> = {
  hit_dilation: [NonNegative(Float), 3],
}

export const SupportsPathMarking: p.DefineOf<SupportsPathMarking> = {
  path_markings: [List(Ref(PathPlacement)), []],
}

export function supports_path_marking<T extends Glyph>(glyph: T): glyph is T & p.AttrsOf<SupportsPathMarking> & {
  properties: SupportsPathMarking
} {
  return "path_markings" in glyph.properties
}
