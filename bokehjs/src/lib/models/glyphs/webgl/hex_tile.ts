import type {ReglWrapper} from "./regl_wrap"
import {SXSYGlyphGL} from "./sxsy"
import type {GLMarkerType} from "./types"
import type {HexTileView} from "../hex_tile"

const {PI, sqrt} = Math

export class HexTileGL extends SXSYGlyphGL {
  constructor(regl_wrapper: ReglWrapper, override readonly glyph: HexTileView) {
    super(regl_wrapper, glyph)
  }

  get marker_type(): GLMarkerType {
    return "hex_tile"
  }

  protected override _set_data(): void {
    super._set_data()

    let width: number
    let height: number
    if (this.glyph.model.orientation == "pointytop") {
      this._angles.set_from_scalar(0.5*PI)
      width = this.glyph.svy[0]*2
      height = this.glyph.svx[4]*4/sqrt(3)
    } else {
      this._angles.set_from_scalar(0)
      width = this.glyph.svx[0]*2
      height = this.glyph.svy[4]*4/sqrt(3)
    }

    const {scale} = this.glyph
    this._widths.set_from_prop(scale.map((scale_i) => width*scale_i))
    this._heights.set_from_prop(scale.map((scale_i) => height*scale_i))
  }

  protected override _set_once(): void {
    super._set_once()
    this._auxs.set_from_scalar(0)
  }
}
