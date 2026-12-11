import type {AbstractConstructor, ViewMixin} from "core/class"
import {Glyph, SupportsHitDilation} from "./glyph"
import type {PositionedGlyphView} from "./positioned_glyph"
import type {PositionedGlyphData} from "./positioned_glyph"
import type {PointGeometry, SpanGeometry, RectGeometry, PolyGeometry} from "core/geometry"
import {LineVector, FillVector, HatchVector} from "core/property_mixins"
import type * as visuals from "core/visuals"
import {Indices} from "core/types"
import type {Arrayable, Rect, KeyVal} from "core/types"
import {is_equal} from "core/util/eq"
import * as hittest from "core/hittest"
import * as p from "core/properties"
import type {Context2d} from "core/util/canvas"
import {minmax2} from "core/util/arrayable"
import {SpatialIndex} from "core/util/spatial"
import {Selection} from "../selections/selection"
import {PolarCoordinateTransform} from "../coordinates/polar_mapping"

import {MarkerType} from "core/enums"
import {marker_funcs} from "./defs"
import type {VectorVisuals} from "./defs"
import * as k from "core/kinds"
import * as u from "core/uniforms"
import type {MultiMarkerGL} from "./webgl/multi_marker"
import {CustomJS} from "../callbacks/customjs"
import {execute_sync} from "core/util/callbacks"
import type {SyncExecutableLike} from "core/util/callbacks"
import {dict, is_empty} from "core/util/object"

const {abs, min, max} = Math

function is_MarkerType(type: string | null): type is MarkerType {
  return MarkerType.valid(type)
}

/** A named surface preserves protected hooks in emitted declarations. */
declare abstract class BaseScatterViewSurface extends PositionedGlyphView {
  model: BaseScatter
  visuals: BaseScatter.Visuals
  /** @internal */
  glglyph?: MultiMarkerGL
  /** @internal Maps flattened markers back to their owning glyph and subset rows. */
  marker_owner?: {model: Glyph, rows: number[]}
  protected _paint(ctx: Context2d, indices: Int32Array, data?: Partial<BaseScatter.Data>): void
  protected _hit_point(geometry: PointGeometry): Selection
  protected _hit_span(geometry: SpanGeometry): Selection
  protected _hit_rect(geometry: RectGeometry): Selection
  protected _hit_poly(geometry: PolyGeometry): Selection
  protected _map_data(): void
  protected _mask_data(): Indices
  protected _compute_can_use_webgl(): boolean
  protected _update_defs(): Promise<void>
  _get_legend_args(rect: Rect, index: number): Partial<BaseScatter.Data>
  private _screen_index?: {index?: SpatialIndex, valid: Indices, sx: Arrayable<number>, sy: Arrayable<number>}
  private _candidates(rect: Rect): Indices
  load_glglyph(): Promise<typeof MultiMarkerGL>
}
interface BaseScatterViewSurface extends BaseScatter.Data {}
export type {BaseScatterViewSurface as BaseScatterView}

export function scatter_view<Base extends AbstractConstructor<PositionedGlyphView>>(
  Base: Base,
): ViewMixin<Base, BaseScatterViewSurface> {
  interface BaseScatterView extends BaseScatter.Data {}

  abstract class BaseScatterView extends Base {
    declare model: BaseScatter
    declare visuals: BaseScatter.Visuals

    private _screen_index?: {index?: SpatialIndex, valid: Indices, sx: Arrayable<number>, sy: Arrayable<number>}

    protected override _map_data(): void {
      const {coordinates} = this.renderer
      if (!coordinates.is_separable) {
        const {base_glyph} = this
        const [x, y] = this.coordinate_props
        if (base_glyph != null && this._is_inherited(x) && this._is_inherited(y)) {
          this._screen_index = base_glyph._screen_index
          return
        }
        const {sx, sy} = this
        const cached = this._screen_index
        if (cached != null && is_equal(sx, cached.sx) && is_equal(sy, cached.sy)) {
          return
        }
        const valid = new Indices(this.data_size)
        for (let i = 0; i < this.data_size; i++) {
          valid.set(i, isFinite(sx[i]) && isFinite(sy[i]))
        }
        this._screen_index = {valid, sx, sy}
      } else {
        this._screen_index = undefined
      }
    }

    private _candidates(rect: Rect): Indices {
      if (this._screen_index != null) {
        const data = this._screen_index
        if (data.index == null) {
          const index = new SpatialIndex(this.data_size)
          for (let i = 0; i < this.data_size; i++) {
            index.add_point(this.sx[i], this.sy[i])
          }
          index.finish()
          data.index = index
        }
        const {index, valid} = data
        // Whole-node spatial queries can include empty leaves.
        return index.indices(rect).intersection(valid)
      }
      const [x0, x1] = this.renderer.xscale.r_invert(rect.x0, rect.x1)
      const [y0, y1] = this.renderer.yscale.r_invert(rect.y0, rect.y1)
      return this.index.indices({x0, x1, y0, y1})
    }

    protected override _mask_data(): Indices {
      if (this._screen_index != null) {
        return this._screen_index.valid
      }
      const {bbox} = this.renderer.plot_view.frame
      const d = this.max_size
      return this._candidates({x0: bbox.left - d, x1: bbox.right + d, y0: bbox.top - d, y1: bbox.bottom + d})
    }

    protected override _hit_point(geometry: PointGeometry): Selection {
      const {sx, sy} = geometry
      const {coordinates} = this.renderer
      if (coordinates instanceof PolarCoordinateTransform && !coordinates.contains(sx, sy)) {
        return Selection.create()
      }
      const {max_size} = this
      const {hit_dilation} = this.model

      const sx0 = sx - max_size/2 - hit_dilation
      const sx1 = sx + max_size/2 + hit_dilation
      const sy0 = sy - max_size/2 - hit_dilation
      const sy1 = sy + max_size/2 + hit_dilation
      const candidates = this._candidates({x0: sx0, x1: sx1, y0: sy0, y1: sy1})
      const indices: number[] = []

      for (const i of candidates) {
        const s2 = this.size.get(i)/2 + hit_dilation
        if (abs(this.sx[i] - sx) <= s2 && abs(this.sy[i] - sy) <= s2) {
          indices.push(i)
        }
      }

      return Selection.create({indices})
    }

    protected override _hit_span(geometry: SpanGeometry): Selection {
      const {sx, sy} = geometry
      const half_size = this.max_size/2
      if (this._screen_index != null) {
        const {left, right, top, bottom} = this.renderer.plot_view.frame.bbox
        const rect = geometry.direction == "h"
          ? {x0: sx - half_size, x1: sx + half_size, y0: top, y1: bottom}
          : {x0: left, x1: right, y0: sy - half_size, y1: sy + half_size}
        return Selection.create({indices: [...this._candidates(rect)]})
      }
      const bounds = this.bounds()

      const [x0, x1, y0, y1] = (() => {
        if (geometry.direction == "h") {
          const {y0, y1} = bounds
          const sx0 = sx - half_size
          const sx1 = sx + half_size
          const [x0, x1] = this.renderer.xscale.r_invert(sx0, sx1)
          return [x0, x1, y0, y1]
        } else {
          const {x0, x1} = bounds
          const sy0 = sy - half_size
          const sy1 = sy + half_size
          const [y0, y1] = this.renderer.yscale.r_invert(sy0, sy1)
          return [x0, x1, y0, y1]
        }
      })()

      const indices = [...this.index.indices({x0, x1, y0, y1})]
      return Selection.create({indices})
    }

    protected override _hit_rect(geometry: RectGeometry): Selection {
      const {sx0, sx1, sy0, sy1} = geometry
      const indices = [...this._candidates({x0: min(sx0, sx1), x1: max(sx0, sx1), y0: min(sy0, sy1), y1: max(sy0, sy1)})]
      return Selection.create({indices})
    }

    protected override _hit_poly(geometry: PolyGeometry): Selection {
      const {sx: sxs, sy: sys} = geometry

      const candidates = (() => {
        const [x0, x1, y0, y1] = minmax2(sxs, sys)
        return this._candidates({x0, x1, y0, y1})
      })()

      const indices = []
      for (const i of candidates) {
        if (hittest.point_in_poly(this.sx[i], this.sy[i], sxs, sys)) {
          indices.push(i)
        }
      }

      return Selection.create({indices})
    }

    _get_legend_args({x0, x1, y0, y1}: Rect, index: number): Partial<BaseScatter.Data> {
      // using objects like this seems a little wonky, since the keys are coerced to strings, but it works
      const n = index + 1

      const sx: number[] = new Array(n)
      const sy: number[] = new Array(n)

      sx[index] = (x0 + x1)/2
      sy[index] = (y0 + y1)/2

      const vsize = min(abs(x1 - x0), abs(y1 - y0))*0.4
      const size = new p.UniformScalar(vsize, n)

      const angle = new p.UniformScalar(0, n) // don't attempt to match glyph angle

      return {sx, sy, size, angle}
    }

    /** @internal */
    declare glglyph?: MultiMarkerGL

    /** @internal Maps flattened markers back to their owning glyph and subset rows. */
    marker_owner?: {model: Glyph, rows: number[]}

    override async load_glglyph() {
      const {MultiMarkerGL} = await import("./webgl/multi_marker")
      return MultiMarkerGL
    }

    protected override _compute_can_use_webgl(): boolean {
      return is_empty(this.model.defs) || u.every(this.marker, is_MarkerType)
    }

    protected async _update_defs(): Promise<void> {
      await compile_custom_marker_defs(this.model.defs)
    }

    override connect_signals(): void {
      super.connect_signals()
      const {defs} = this.model.properties
      this.on_change(defs, () => this._update_defs())
    }

    override async lazy_initialize(): Promise<void> {
      await super.lazy_initialize()
      await this._update_defs()
    }

    protected override _paint(ctx: Context2d, indices: Int32Array, data?: Partial<BaseScatter.Data>): void {
      const {sx, sy, size, angle, marker} = {...this, ...data}
      const defs = dict(this.model.defs)
      const {visuals, marker_owner} = this

      for (const i of indices) {
        const sx_i = sx[i]
        const sy_i = sy[i]
        const size_i = size.get(i)
        const angle_i = angle.get(i)
        const marker_i = marker.get(i)

        if (!isFinite(sx_i + sy_i + size_i + angle_i) || marker_i == null) {
          continue
        }

        ctx.beginPath()
        ctx.translate(sx_i, sy_i)

        if (angle_i != 0) {
          ctx.rotate(angle_i)
        }

        const r = size_i/2

        if (is_MarkerType(marker_i)) {
          marker_funcs[marker_i](ctx, i, r, visuals)
        } else {
          const fn = defs.get(marker_i)
          if (fn != null) {
            const args: CustomMarkerArgs & {feature_index?: number} = {ctx, i, r, visuals}
            if (marker_owner != null) {
              args.feature_index = this.renderer.model.view.indices_array[marker_owner.rows[i]]
            }
            const path = execute_sync(fn as CustomMarkerDef<Glyph>, marker_owner?.model ?? this.model, args)
            if (path instanceof Path2D) {
              this.visuals.fill.apply(ctx, i, path)
              this.visuals.hatch.apply(ctx, i, path)
              this.visuals.line.apply(ctx, i, path)
            }
          }
        }

        if (angle_i != 0) {
          ctx.rotate(-angle_i)
        }

        ctx.translate(-sx_i, -sy_i)
      }
    }

    override draw_legend_for_index(ctx: Context2d, {x0, x1, y0, y1}: Rect, index: number): void {
      const n = index + 1
      const marker = this.marker.get(index)

      const args = {
        ...this._get_legend_args({x0, x1, y0, y1}, index),
        marker: new p.UniformScalar(marker, n),
      }

      this._paint(ctx, Int32Array.of(index), args)
    }
  }

  return BaseScatterView as unknown as ViewMixin<Base, BaseScatterViewSurface>
}

export type CustomMarkerArgs = {ctx: Context2d, i: number, r: number, visuals: VectorVisuals}
type CustomMarkerDef<Obj, Args = CustomMarkerArgs> = SyncExecutableLike<Obj, [Args], void | Path2D>
type MarkerDefinitions<Obj, Args> = KeyVal<p.ExtMarkerType, CustomMarkerDef<Obj, Args> | CustomJS>

export type CustomMarkerDefs<Obj = BaseScatter, Args = CustomMarkerArgs> = {
  defs: p.Property<MarkerDefinitions<Obj, Args>>
}

export function custom_marker_defs<Obj, Args = CustomMarkerArgs>(): p.DefineOf<CustomMarkerDefs<Obj, Args>> {
  return {
    defs: [ k.KeyVal(p.ExtMarkerType, k.Or(k.Func<unknown[], void | Path2D>(), k.Ref(CustomJS))), {} ],
  }
}

export async function compile_custom_marker_defs<Obj, Args>(defs: MarkerDefinitions<Obj, Args>): Promise<void> {
  for (const definition of dict(defs).values()) {
    if (definition instanceof CustomJS) {
      await definition.compile()
    }
  }
}

export namespace BaseScatter {
  export type Attrs = p.AttrsOf<Props>

  // The base stores callbacks for a concrete owner that only its view can supply.
  export type Props = Glyph.Props & CustomMarkerDefs<never> & SupportsHitDilation & {
    marker: p.MarkerSpec
    size: p.DistanceSpec
    angle: p.AngleSpec
  } & Mixins

  export type Mixins = LineVector & FillVector & HatchVector

  export type Visuals = Glyph.Visuals & {line: visuals.LineVector, fill: visuals.FillVector, hatch: visuals.HatchVector}

  export type Data = p.GlyphDataOf<Props> & PositionedGlyphData
}

export interface BaseScatter extends BaseScatter.Attrs {}

export abstract class BaseScatter extends Glyph {
  declare properties: BaseScatter.Props
  declare __view_type__: BaseScatterViewSurface

  static {
    define_scatter(this)
  }
}

export function define_scatter(cls: typeof Glyph): void {
  cls.mixins<BaseScatter.Mixins>([LineVector, FillVector, HatchVector])
  cls.define<SupportsHitDilation>(SupportsHitDilation)
  cls.define<BaseScatter.Props>({
    size: [p.ScreenSizeSpec, {value: 4}],
    angle: [p.AngleSpec, 0],
    marker: [ p.MarkerSpec, {value: "circle"} ],
    ...custom_marker_defs<never>(),
  })
}
