import type {ReglWrapper} from "./regl_wrap"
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

  protected override _set_data(data_changed: boolean = true): void {
    super._set_data()

    if (data_changed || this.glyph.model.properties.width.units == "data" || this.glyph.model.properties.height.units == "data") {
      // Canvas skips a rect with zero width or zero height, while the marker
      // shader only hides markers whose width and height are both zero.
      const {swidth, sheight} = this.glyph
      const n = swidth.length
      const widths = this._widths.get_sized_array(n)
      const heights = this._heights.get_sized_array(n)
      for (let i = 0; i < n; i++) {
        const empty = swidth[i] == 0 || sheight[i] == 0
        widths[i] = empty ? 0 : swidth[i]
        heights[i] = empty ? 0 : sheight[i]
      }
      this._widths.update()
      this._heights.update()
    }

    if (data_changed) {
      this._angles.set_from_prop(this.glyph.angle)

      const {top_left, top_right, bottom_right, bottom_left} = this.glyph.border_radius
      this._border_radius = [top_left, top_right, bottom_right, bottom_left]
      this._border_radius_nonzero = max(...this._border_radius) > 0.0
    }
  }

  protected override _set_once(): void {
    super._set_once()
    this._auxs.set_from_scalar(0)
  }
}
