import {Marker, MarkerView} from "./marker"
import type {Glyph} from "./glyph"
import {MarkerType} from "core/enums"
import {marker_funcs} from "./defs"
import type {VectorVisuals} from "./defs"
import type {Rect, KeyVal} from "core/types"
import * as p from "core/properties"
import * as k from "core/kinds"
import * as u from "core/uniforms"
import type {Context2d} from "core/util/canvas"
import type {MultiMarkerGL} from "./webgl/multi_marker"
import {CustomJS} from "../callbacks/customjs"
import {execute_sync} from "core/util/callbacks"
import type {SyncExecutableLike} from "core/util/callbacks"
import {dict, is_empty} from "core/util/object"

function is_MarkerType(type: string | null): type is MarkerType {
  return MarkerType.valid(type)
}

export interface ScatterView extends Scatter.Data {}

export class ScatterView extends MarkerView {
  declare model: Scatter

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

  protected override _paint(ctx: Context2d, indices: Int32Array, data?: Partial<Scatter.Data>): void {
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

export type CustomMarkerArgs = {ctx: Context2d, i: number, r: number, visuals: VectorVisuals}
type CustomMarkerDef<Obj, Args = CustomMarkerArgs> = SyncExecutableLike<Obj, [Args], void | Path2D>
type MarkerDefinitions<Obj, Args> = KeyVal<p.ExtMarkerType, CustomMarkerDef<Obj, Args> | CustomJS>

export type CustomMarkerDefs<Obj = Scatter, Args = CustomMarkerArgs> = {
  defs: p.Property<MarkerDefinitions<Obj, Args>>
}

export const CustomMarkerDefs = {
  defs: [ k.KeyVal(p.ExtMarkerType, k.Or(k.Func<unknown[], void | Path2D>(), k.Ref(CustomJS))), {} ],
} satisfies p.DefineOf<CustomMarkerDefs>

export async function compile_custom_marker_defs<Obj, Args>(defs: MarkerDefinitions<Obj, Args>): Promise<void> {
  for (const definition of dict(defs).values()) {
    if (definition instanceof CustomJS) {
      await definition.compile()
    }
  }
}

export namespace Scatter {
  export type Attrs = p.AttrsOf<Props>

  export type Props = Marker.Props & CustomMarkerDefs & {
    marker: p.MarkerSpec
  }

  export type Visuals = Marker.Visuals

  export type Data = p.GlyphDataOf<Props>
}

export interface Scatter extends Scatter.Attrs {}

export class Scatter extends Marker {
  declare properties: Scatter.Props
  declare __view_type__: ScatterView

  static {
    this.prototype.default_view = ScatterView
    this.define<Scatter.Props>({
      marker: [ p.MarkerSpec, {value: "circle"} ],
      ...CustomMarkerDefs,
    })
  }
}
