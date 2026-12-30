import type {ReglWrapper} from "./regl_wrap"
import {SingleMarkerGL} from "./single_marker"
import {SXSYGlyphGL} from "./sxsy"
import type {GLMarkerType} from "./types"
import type {RectView} from "../rect"

const {max} = Math

export class RectGL extends SXSYGlyphGL {
  constructor(regl_wrapper: ReglWrapper, override readonly glyph: RectView) {
    super(regl_wrapper, glyph)
  }

  get marker_type(): GLMarkerType {
    return this._border_radius_nonzero ? "round_rect" : "rect"
  }

  protected override _set_data(): void {
    // Rectangles are centered on the mapped screen midpoint of their corners,
    // not on sx/sy. Those coincide only on linear axes: on a log axis,
    // (log(x - w/2) + log(x + w/2))/2 != log(x), so uploading sx/sy as the
    // center shifts the whole rectangle off its data bounds.
    const {sx0, sy1, swidth, sheight} = this.glyph
    const n = swidth.length
    const centers = this._centers.get_sized_array(2*n)
    const {missing_point} = SingleMarkerGL
    for (let i = 0; i < n; i++) {
      const x0 = sx0[i]
      const y1 = sy1[i]
      const width = swidth[i]
      const height = sheight[i]
      if (isFinite(x0 + y1 + width + height)) {
        centers[2*i] = x0 + width/2
        centers[2*i+1] = y1 + height/2
      } else {
        centers[2*i] = missing_point
        centers[2*i+1] = missing_point
      }
    }
    this._centers.update()

    // Canvas skips a rect with zero width or zero height, while the marker
    // shader only hides markers whose width and height are both zero.
    const widths = this._widths.get_sized_array(n)
    const heights = this._heights.get_sized_array(n)
    for (let i = 0; i < n; i++) {
      const empty = swidth[i] == 0 || sheight[i] == 0
      widths[i] = empty ? 0 : swidth[i]
      heights[i] = empty ? 0 : sheight[i]
    }
    this._widths.update()
    this._heights.update()

    this._angles.set_from_prop(this.glyph.angle)

    const {top_left, top_right, bottom_right, bottom_left} = this.glyph.border_radius
    this._border_radius = [top_left, top_right, bottom_right, bottom_left]
    this._border_radius_nonzero = max(...this._border_radius) > 0.0
  }

  protected override _set_once(): void {
    super._set_once()
    this._auxs.set_from_scalar(0)
  }
}
