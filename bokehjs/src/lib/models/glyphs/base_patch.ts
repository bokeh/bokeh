import type {AbstractConstructor, ViewMixin} from "core/class"
import type {Glyph} from "./glyph"
import type {PositionedGlyphView} from "./positioned_glyph"
import type {PositionedGlyphData} from "./positioned_glyph"
import {generic_area_scalar_legend} from "./utils"
import type {PointGeometry} from "core/geometry"
import type {FloatArray, Rect} from "core/types"
import type * as visuals from "core/visuals"
import type {Context2d} from "core/util/canvas"
import * as hittest from "core/hittest"
import * as mixins from "core/property_mixins"
import type * as p from "core/properties"
import {Selection} from "../selections/selection"
import type {PatchGL} from "./webgl/patch"

/** A named surface preserves protected hooks in emitted declarations. */
declare abstract class BasePatchViewSurface extends PositionedGlyphView {
  model: BasePatch
  visuals: BasePatch.Visuals
  /** @internal */
  glglyph?: PatchGL
  protected _paint(ctx: Context2d, indices: Int32Array, data?: Partial<BasePatch.Data>): void
  protected _hit_point(geometry: PointGeometry): Selection
  load_glglyph(): Promise<typeof PatchGL>
}
interface BasePatchViewSurface extends BasePatch.Data {}
export type {BasePatchViewSurface as BasePatchView}

export function patch_view<Base extends AbstractConstructor<PositionedGlyphView>>(
  Base: Base,
): ViewMixin<Base, BasePatchViewSurface> {
  interface BasePatchView extends BasePatch.Data {}

  abstract class BasePatchView extends Base {
    declare model: BasePatch
    declare visuals: BasePatch.Visuals

    /** @internal */
    declare glglyph?: PatchGL

    override async load_glglyph() {
      const {PatchGL} = await import("./webgl/patch")
      return PatchGL
    }

    protected _paint(ctx: Context2d, indices: Int32Array, data?: Partial<BasePatch.Data>): void {
      const {sx, sy} = {...this, ...data}

      let move = true
      ctx.beginPath()

      for (const i of indices) {
        const sx_i = sx[i]
        const sy_i = sy[i]

        if (!isFinite(sx_i + sy_i)) {
          ctx.closePath()
          move = true
        } else {
          if (move) {
            ctx.moveTo(sx_i, sy_i)
            move = false
          } else {
            ctx.lineTo(sx_i, sy_i)
          }
        }
      }

      ctx.closePath()

      this.visuals.fill.apply(ctx, "evenodd")
      this.visuals.hatch.apply(ctx, "evenodd")
      this.visuals.line.apply(ctx)
    }

    override draw_legend_for_index(ctx: Context2d, bbox: Rect, _index: number): void {
      generic_area_scalar_legend(this.visuals, ctx, bbox)
    }

    protected override _hit_point(geometry: PointGeometry): Selection {
      const result = Selection.create()
      const {sx, sy} = geometry

      // Collect NaN-separated sub-paths
      const sub_paths_sx: FloatArray[] = []
      const sub_paths_sy: FloatArray[] = []
      const n = this.sx.length
      let k = 0
      for (let j = 0; j <= n; j++) {
        if (j == n || isNaN(this.sx[j])) {
          if (j > k) {
            // Use subarray to create views (like patches.ts does)
            sub_paths_sx.push((this.sx as FloatArray).subarray(k, j))
            sub_paths_sy.push((this.sy as FloatArray).subarray(k, j))
          }
          k = j + 1
        }
      }

      if (sub_paths_sx.length == 0) {
        return result
      }

      // Use "evenodd" fill rule (matches Canvas2D rendering):
      // A point is inside the filled region if it's contained by an odd number of sub-paths.
      // This handles both holes (even count = outside) and disjoint polygons (each adds to count).
      let inside_count = 0
      for (let i = 0, n_i = sub_paths_sx.length; i < n_i; i++) {
        if (hittest.point_in_poly(sx, sy, sub_paths_sx[i], sub_paths_sy[i])) {
          inside_count++
        }
      }

      // Odd count = inside filled region, Even count = inside hole or outside
      if (inside_count % 2 === 1) {
        result.add_to_selected_glyphs(this.model)
        result.view = this
      }

      return result
    }
  }

  return BasePatchView as unknown as ViewMixin<Base, BasePatchViewSurface>
}

export namespace BasePatch {
  export type Attrs = p.AttrsOf<Props>

  export type Props = Glyph.Props & Mixins

  export type Mixins = mixins.LineScalar & mixins.FillScalar & mixins.HatchScalar

  export type Visuals = Glyph.Visuals & {line: visuals.LineScalar, fill: visuals.FillScalar, hatch: visuals.HatchScalar}

  export type Data = p.GlyphDataOf<Props> & PositionedGlyphData
}

export interface BasePatch extends Glyph, BasePatch.Attrs {
  properties: BasePatch.Props
  __view_type__: BasePatchViewSurface
}

export function define_patch(cls: typeof Glyph): void {
  cls.mixins<BasePatch.Mixins>([mixins.LineScalar, mixins.FillScalar, mixins.HatchScalar])
}
