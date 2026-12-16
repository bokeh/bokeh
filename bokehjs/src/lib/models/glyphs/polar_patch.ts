import type {BasePatchView} from "./base_patch"
import {RThetaGlyph, RThetaGlyphView} from "./rtheta_glyph"
import type {BasePatch} from "./base_patch"
import {patch_view, define_patch} from "./base_patch"
import type * as p from "core/properties"

export interface PolarPatchView extends PolarPatch.Data {
  load_glglyph(): ReturnType<BasePatchView["load_glglyph"]>
}

export class PolarPatchView extends patch_view(RThetaGlyphView) {
  declare model: PolarPatch
}

export namespace PolarPatch {
  export type Attrs = p.AttrsOf<Props>
  export type Props = RThetaGlyph.Props & BasePatch.Props
  export type Visuals = RThetaGlyph.Visuals & BasePatch.Visuals
  export type Data = RThetaGlyph.DataOf<Props> & BasePatch.Data & RThetaGlyph.Data
}

export interface PolarPatch extends PolarPatch.Attrs {}

export class PolarPatch extends RThetaGlyph {
  declare properties: PolarPatch.Props
  declare __view_type__: PolarPatchView

  static {
    this.prototype.default_view = PolarPatchView
    define_patch(this)
  }
}
