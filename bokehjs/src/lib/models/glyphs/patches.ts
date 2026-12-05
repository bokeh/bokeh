import type {SpatialIndex} from "core/util/spatial"
import {Glyph, GlyphView} from "./glyph"
import {generic_area_vector_legend} from "./utils"
import {minmax2} from "core/util/arrayable"
import type {Rect, Indices} from "core/types"
import type {HitTestPoint, HitTestRect, HitTestPoly} from "core/geometry"
import type {Context2d} from "core/util/canvas"
import {LineVector, FillVector, HatchVector} from "core/property_mixins"
import type * as visuals from "core/visuals"
import * as hittest from "core/hittest"
import * as p from "core/properties"
import {Selection} from "../selections/selection"
import type {PathVisitor} from "core/util/polygon"
import {ring_center, ring_ranges} from "core/util/polygon"
import type {PatchesGL} from "./webgl/patches"

const {min} = Math

export interface PatchesView extends Patches.Data {}

export class PatchesView extends GlyphView {
  declare model: Patches
  declare visuals: Patches.Visuals

  /** @internal */
  declare glglyph?: PatchesGL

  override async load_glglyph() {
    const {PatchesGL} = await import("./webgl/patches")
    return PatchesGL
  }

  protected override _project_data(): void {
    this._project_xy<Patches.Data>("xs", this.xs.data, "ys", this.ys.data)
  }

  protected _index_data(index: SpatialIndex): void {
    const {data_size} = this

    for (let i = 0; i < data_size; i++) {
      const xsi = this.xs.get(i)
      const ysi = this.ys.get(i)

      const [x0, x1, y0, y1] = minmax2(xsi, ysi)
      index.add_rect(x0, y0, x1, y1)
    }
  }

  protected override _mask_data(): Indices {
    const {x_source, y_source} = this.renderer.coordinates
    return this.index.indices({
      x0: x_source.min, x1: x_source.max,
      y0: y_source.min, y1: y_source.max,
    })
  }

  protected _paint(ctx: Context2d, indices: Int32Array, data?: Partial<Patches.Data>): void {
    const {sxs, sys} = {...this, ...data}

    for (const i of indices) {
      const sx_i = sxs.get(i)
      const sy_i = sys.get(i)

      ctx.beginPath()
      for (const [start, end] of ring_ranges(sx_i, sy_i)) {
        ctx.moveTo(sx_i[start], sy_i[start])
        for (let j = start + 1; j < end; j++) {
          ctx.lineTo(sx_i[j], sy_i[j])
        }
        ctx.closePath()
      }

      this.visuals.fill.apply(ctx, i, "evenodd")
      this.visuals.hatch.apply(ctx, i, "evenodd")
      this.visuals.line.apply(ctx, i)
    }
  }

  protected override _hit_poly(geometry: HitTestPoly): Selection {
    const paths = (i: number, visit: PathVisitor) => {
      const x = this.sxs.get(i)
      const y = this.sys.get(i)
      return visit(x, y, 0, min(x.length, y.length))
    }
    const xs = this.renderer.xscale.v_invert(geometry.sx)
    const ys = this.renderer.yscale.v_invert(geometry.sy)
    const [x0, x1, y0, y1] = minmax2(xs, ys)
    const indices = hittest.hit_test_polygon_vertices(
      this.index.indices({x0, x1, y0, y1}), geometry, paths)
    return Selection.create({indices})
  }

  protected override _hit_rect(geometry: HitTestRect): Selection {
    return this._hit_poly(hittest.rect_to_poly(geometry))
  }

  protected override _hit_point(geometry: HitTestPoint): Selection {
    const {sx, sy} = geometry

    const x = this.renderer.xscale.invert(sx)
    const y = this.renderer.yscale.invert(sy)

    const candidates = this.index.indices({x0: x, y0: y, x1: x, y1: y})
    const indices = []

    for (const index of candidates) {
      const sxsi = this.sxs.get(index)
      const sysi = this.sys.get(index)

      // Toggle for each containing ring to match the even-odd fill.
      let inside = false
      for (const [start, end] of ring_ranges(sxsi, sysi)) {
        if (hittest.point_in_poly(sx, sy, sxsi.subarray(start, end), sysi.subarray(start, end))) {
          inside = !inside
        }
      }
      if (inside) {
        indices.push(index)
      }
    }

    return Selection.create({indices})
  }

  scenterxy(i: number, sx: number, sy: number): [number, number] {
    const xs = this.sxs.get(i)
    const ys = this.sys.get(i)
    const [first] = ring_ranges(xs, ys)
    const range = ((): [number, number] | undefined => {
      let containing: [number, number] | undefined
      for (const [start, end] of ring_ranges(xs, ys)) {
        if (hittest.point_in_poly(sx, sy, xs.subarray(start, end), ys.subarray(start, end))) {
          // Prefer the innermost ring, independently of multipart ordering.
          if (containing == null || hittest.point_in_poly(xs[start], ys[start],
            xs.subarray(...containing), ys.subarray(...containing))) {
            containing = [start, end]
          }
        }
      }
      return containing ?? first
    })()
    if (range == null) {
      return [sx, sy]
    }
    const [start, end] = range
    return ring_center(xs, ys, start, end) ?? [sx, sy]
  }

  override draw_legend_for_index(ctx: Context2d, bbox: Rect, index: number): void {
    generic_area_vector_legend(this.visuals, ctx, bbox, index)
  }
}

export namespace Patches {
  export type Attrs = p.AttrsOf<Props>

  export type Props = Glyph.Props & {
    xs: p.CoordinateSeqSpec
    ys: p.CoordinateSeqSpec
  } & Mixins

  export type Mixins = LineVector & FillVector & HatchVector

  export type Visuals = Glyph.Visuals & {line: visuals.LineVector, fill: visuals.FillVector, hatch: visuals.HatchVector}

  export type Data = p.GlyphDataOf<Props>
}

export interface Patches extends Patches.Attrs {}

export class Patches extends Glyph {
  declare properties: Patches.Props
  declare __view_type__: PatchesView

  static {
    this.prototype.default_view = PatchesView

    this.define<Patches.Props>(({}) => ({
      xs: [ p.XCoordinateSeqSpec, {field: "xs"} ],
      ys: [ p.YCoordinateSeqSpec, {field: "ys"} ],
    }))
    this.mixins<Patches.Mixins>([LineVector, FillVector, HatchVector])
  }
}
