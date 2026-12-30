import type {BasePatchView} from "./base_patch"
import {PolarPatchView} from "./polar_patch"
import type {GlyphView} from "./glyph"
import {XYGlyph, XYGlyphView} from "./xy_glyph"
import type {BasePatch} from "./base_patch"
import {patch_view, define_patch} from "./base_patch"
import type * as p from "core/properties"

export interface PatchView extends Patch.Data {
  load_glglyph(): ReturnType<BasePatchView["load_glglyph"]>
}

export class PatchView extends patch_view(XYGlyphView) {
  declare model: Patch
}

export namespace Patch {
  export type Attrs = p.AttrsOf<Props>
  export type Props = XYGlyph.Props & BasePatch.Props
  export type Mixins = BasePatch.Mixins
  export type Visuals = XYGlyph.Visuals & BasePatch.Visuals
  export type Data = p.GlyphDataOf<Props> & BasePatch.Data
}

export interface Patch extends Patch.Attrs {}

export class Patch extends XYGlyph {
  declare properties: Patch.Props
  declare __view_type__: PatchView

  static {
    this.prototype.default_view = PatchView
    define_patch(this)
  }
}

export function is_patch_view(view: GlyphView): view is PatchView | PolarPatchView {
  return view instanceof PatchView || view instanceof PolarPatchView
}
