import type {Constructor} from "core/class"
import type {Glyph} from "./glyph"
import type {PositionedGlyphView} from "./positioned_glyph"
import type {PositionedGlyphData} from "./positioned_glyph"
import type {PointGeometry, RectGeometry, PolyGeometry} from "core/geometry"
import {LineVector, FillVector, HatchVector} from "core/property_mixins"
import type * as visuals from "core/visuals"
import type {Indices, Rect, KeyVal} from "core/types"
import * as hittest from "core/hittest"
import * as p from "core/properties"
import type {Context2d} from "core/util/canvas"
import {minmax2} from "core/util/arrayable"
import {Selection} from "../selections/selection"

import {MarkerType} from "core/enums"
import {marker_funcs} from "./defs"
import type {RenderOne, VectorVisuals} from "./defs"
import * as k from "core/kinds"
import * as u from "core/uniforms"
import type {MultiMarkerGL} from "./webgl/multi_marker"
import {CustomJS} from "../callbacks/customjs"
import {execute_sync} from "core/util/callbacks"
import type {SyncExecutableLike} from "core/util/callbacks"
import {dict, is_empty} from "core/util/object"

const {abs, min, max} = Math

type AbstractConstructor<T = object> = abstract new (...args: ConstructorParameters<Constructor>) => T
type ViewMixin<Base extends AbstractConstructor, Surface> =
  (abstract new (...args: ConstructorParameters<Base>) => Surface & InstanceType<Base>) & Omit<Base, "prototype">

function is_MarkerType(type: string | null): type is MarkerType {
  return MarkerType.valid(type)
}

/** A named surface preserves protected hooks in emitted declarations. */
declare abstract class BaseScatterViewSurface extends PositionedGlyphView {
  model: BaseScatter
  visuals: BaseScatter.Visuals
  /** @internal */
  glglyph?: MultiMarkerGL
  protected _paint(ctx: Context2d, indices: Int32Array, data?: Partial<BaseScatter.Data>): void
  protected _render_one?: RenderOne
  protected _hit_point(geometry: PointGeometry): Selection
  protected _hit_rect(geometry: RectGeometry): Selection
  protected _hit_poly(geometry: PolyGeometry): Selection
  protected abstract _candidates(rect: Rect): Indices
  protected _compute_can_use_webgl(): boolean
  protected _update_defs(): Promise<void>
  _get_legend_args(rect: Rect, index: number): Partial<BaseScatter.Data>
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
    protected _render_one?: RenderOne

    protected abstract _candidates(rect: Rect): Indices

    protected override _hit_point(geometry: PointGeometry): Selection {
      const {sx, sy} = geometry
      const {max_size} = this
      const {hit_dilation} = this.model

      const sx0 = sx - max_size*hit_dilation
      const sx1 = sx + max_size*hit_dilation

      const sy0 = sy - max_size*hit_dilation
      const sy1 = sy + max_size*hit_dilation
      const candidates = this._candidates({x0: sx0, x1: sx1, y0: sy0, y1: sy1})
      const indices: number[] = []

      for (const i of candidates) {
        const s2 = this.size.get(i)/2*hit_dilation
        if (abs(this.sx[i] - sx) <= s2 && abs(this.sy[i] - sy) <= s2) {
          indices.push(i)
        }
      }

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

    override async load_glglyph() {
      const {MultiMarkerGL} = await import("./webgl/multi_marker")
      return MultiMarkerGL
    }

    protected override _compute_can_use_webgl(): boolean {
      return this._render_one == null && (is_empty(this.model.defs) || u.every(this.marker, is_MarkerType))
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
      const {visuals} = this

      for (const i of indices) {
        const sx_i = sx[i]
        const sy_i = sy[i]
        const size_i = size.get(i)
        const angle_i = angle.get(i)
        const marker_i = marker.get(i)

        if (!isFinite(sx_i + sy_i + size_i + angle_i) || (marker_i == null && this._render_one == null)) {
          continue
        }

        ctx.beginPath()
        ctx.translate(sx_i, sy_i)

        if (angle_i != 0) {
          ctx.rotate(angle_i)
        }

        const r = size_i/2

        if (this._render_one != null) {
          this._render_one(ctx, i, r, visuals)
        } else if (marker_i != null && is_MarkerType(marker_i)) {
          marker_funcs[marker_i](ctx, i, r, visuals)
        } else if (marker_i != null) {
          const fn = defs.get(marker_i)
          if (fn != null) {
            // Definitions are typed for their owning model, which is this.model.
            const path = execute_sync(fn as CustomMarkerDef<BaseScatter>, this.model, {ctx, i, r, visuals})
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

type CustomMarkerArgs = {ctx: Context2d, i: number, r: number, visuals: VectorVisuals}
type CustomMarkerDef<Obj> = SyncExecutableLike<Obj, [CustomMarkerArgs], void | Path2D>

export type CustomMarkerDefs<Obj> = {
  defs: p.Property<KeyVal<p.ExtMarkerType, CustomMarkerDef<Obj> | CustomJS>>
}

export function custom_marker_defs<Obj>(): p.DefineOf<CustomMarkerDefs<Obj>> {
  return {
    defs: [ k.KeyVal(p.ExtMarkerType, k.Or(k.Func<[Obj, CustomMarkerArgs], void | Path2D>(), k.Ref(CustomJS))), {} ],
  }
}

export async function compile_custom_marker_defs(defs: p.AttrsOf<CustomMarkerDefs<never>>["defs"]): Promise<void> {
  for (const definition of dict(defs).values()) {
    if (definition instanceof CustomJS) {
      await definition.compile()
    }
  }
}

export namespace BaseScatter {
  export type Attrs = p.AttrsOf<Props>

  // The base stores callbacks for a concrete owner that only its view can supply.
  export type Props = Glyph.Props & CustomMarkerDefs<never> & {
    marker: p.MarkerSpec
    size: p.DistanceSpec
    angle: p.AngleSpec
    hit_dilation: p.Property<number>
  } & Mixins

  export type Mixins = LineVector & FillVector & HatchVector

  export type Visuals = Glyph.Visuals & {line: visuals.LineVector, fill: visuals.FillVector, hatch: visuals.HatchVector}

  export type Data = p.GlyphDataOf<Props> & PositionedGlyphData
}

export interface BaseScatter extends Glyph, BaseScatter.Attrs {
  properties: BaseScatter.Props
}

export function define_scatter(cls: typeof Glyph): void {
  cls.mixins<BaseScatter.Mixins>([LineVector, FillVector, HatchVector])
  cls.define<BaseScatter.Props>(({Float}) => ({
    size: [p.ScreenSizeSpec, {value: 4}],
    angle: [p.AngleSpec, 0],
    hit_dilation: [Float, 1],
    marker: [ p.MarkerSpec, {value: "circle"} ],
    ...custom_marker_defs<never>(),
  }))
}
