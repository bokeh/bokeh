import type {BaseScatterView} from "./base_scatter"
import {XYGlyph, XYGlyphView} from "./xy_glyph"
import type {BaseScatter} from "./base_scatter"
import {scatter_view, define_scatter} from "./base_scatter"
import type * as p from "core/properties"
import type {Indices, Rect} from "core/types"
import type {SpanGeometry} from "core/geometry"
import {Selection} from "../selections/selection"
import type {RenderOne} from "./defs"

export interface MarkerView extends Marker.Data {
  load_glglyph(): ReturnType<BaseScatterView["load_glglyph"]>
}

export abstract class MarkerView extends scatter_view(XYGlyphView) {
  declare model: Marker
  declare protected _render_one: RenderOne

  protected override _candidates(rect: Rect): Indices {
    const [x0, x1] = this.renderer.xscale.r_invert(rect.x0, rect.x1)
    const [y0, y1] = this.renderer.yscale.r_invert(rect.y0, rect.y1)
    return this.index.indices({x0, x1, y0, y1})
  }

  protected override _mask_data(): Indices {
    const {bbox} = this.renderer.plot_view.frame
    const d = this.max_size
    return this._candidates({x0: bbox.left - d, x1: bbox.right + d, y0: bbox.top - d, y1: bbox.bottom + d})
  }

  protected override _hit_span(geometry: SpanGeometry): Selection {
    const {sx, sy} = geometry
    const half_size = this.max_size/2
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

    return Selection.create({indices: [...this.index.indices({x0, x1, y0, y1})]})
  }
}

export namespace Marker {
  export type Attrs = p.AttrsOf<Props>
  export type Props = XYGlyph.Props & BaseScatter.Props
  export type Visuals = XYGlyph.Visuals & BaseScatter.Visuals
  export type Mixins = BaseScatter.Mixins
  export type Data = p.GlyphDataOf<Props> & BaseScatter.Data & XYGlyph.Data
}

export interface Marker extends Marker.Attrs {}

export abstract class Marker extends XYGlyph {
  declare properties: Marker.Props
  declare __view_type__: MarkerView

  static {
    define_scatter(this)
  }
}
