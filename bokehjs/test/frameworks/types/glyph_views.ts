import {PolarLineView} from "../../../build/js/lib/models/glyphs/polar_line.js"
import type {PolarLine} from "../../../build/js/lib/models/glyphs/polar_line.js"
import type {RThetaGlyphView} from "../../../build/js/lib/models/glyphs/rtheta_glyph.js"
import type {MultiLine} from "../../../build/js/lib/models/glyphs/multi_line.js"
import {LineView} from "../../../build/js/lib/models/glyphs/line.js"
import {PatchView} from "../../../build/js/lib/models/glyphs/patch.js"
import {TextView} from "../../../build/js/lib/models/glyphs/text.js"
import type {Line} from "../../../build/js/lib/models/glyphs/line.js"
import type {Patch} from "../../../build/js/lib/models/glyphs/patch.js"
import type {Text} from "../../../build/js/lib/models/glyphs/text.js"
import type {Context2d} from "../../../build/js/lib/core/util/canvas.js"
import type {PointGeometry, SpanGeometry} from "../../../build/js/lib/core/geometry.js"
import type {Rect as AffineRect} from "../../../build/js/lib/core/util/affine.js"
import type {BBox, Corners} from "../../../build/js/lib/core/util/bbox.js"
import type {OutlineShapeName} from "../../../build/js/lib/core/enums.js"
import type {VectorVisuals} from "../../../build/js/lib/models/glyphs/defs.js"
import type {XYGlyphView} from "../../../build/js/lib/models/glyphs/xy_glyph.js"

export class DerivedLineView extends LineView {
  static override tag_name = "span" as const
  static override readonly _vars_style = LineView._vars_style
  static override readonly _core_style = LineView._core_style

  override get_interpolation_hit(i: number, geometry: PointGeometry | SpanGeometry): [number, number] {
    return super.get_interpolation_hit(i, geometry)
  }

  protected override _paint(ctx: Context2d, indices: Int32Array, data?: Partial<Line.Data>): void {
    super._paint(ctx, indices, data)
  }

  protected override _hit_point(...args: Parameters<LineView["_hit_point"]>): ReturnType<LineView["_hit_point"]> {
    return super._hit_point(...args)
  }

  protected override _hit_span(...args: Parameters<LineView["_hit_span"]>): ReturnType<LineView["_hit_span"]> {
    return super._hit_span(...args)
  }

  protected override _project_data(...args: Parameters<LineView["_project_data"]>): ReturnType<LineView["_project_data"]> {
    return super._project_data(...args)
  }

  protected override _compute_can_use_webgl(...args: Parameters<LineView["_compute_can_use_webgl"]>): ReturnType<LineView["_compute_can_use_webgl"]> {
    return super._compute_can_use_webgl(...args)
  }

  override load_glglyph(...args: Parameters<LineView["load_glglyph"]>): ReturnType<LineView["load_glglyph"]> {
    return super.load_glglyph(...args)
  }
}

export class DerivedPatchView extends PatchView {
  protected override _paint(ctx: Context2d, indices: Int32Array, data?: Partial<Patch.Data>): void {
    super._paint(ctx, indices, data)
  }

  protected override _hit_point(...args: Parameters<PatchView["_hit_point"]>): ReturnType<PatchView["_hit_point"]> {
    return super._hit_point(...args)
  }

  protected override _project_data(...args: Parameters<PatchView["_project_data"]>): ReturnType<PatchView["_project_data"]> {
    return super._project_data(...args)
  }

  override load_glglyph(...args: Parameters<PatchView["load_glglyph"]>): ReturnType<PatchView["load_glglyph"]> {
    return super.load_glglyph(...args)
  }
}

export class DerivedTextView extends TextView {
  override rect_i(i: number): AffineRect {
    return super.rect_i(i)
  }

  protected override _paint_shape(ctx: Context2d, i: number, shape: OutlineShapeName, bbox: BBox, visuals: VectorVisuals, border_radius: Corners<number>): void {
    super._paint_shape(ctx, i, shape, bbox, visuals, border_radius)
  }

  protected override _paint(ctx: Context2d, indices: Int32Array, data?: Partial<Text.Data>): void {
    super._paint(ctx, indices, data)
  }

  protected override _hit_point(...args: Parameters<TextView["_hit_point"]>): ReturnType<TextView["_hit_point"]> {
    return super._hit_point(...args)
  }

  protected override _project_data(...args: Parameters<TextView["_project_data"]>): ReturnType<TextView["_project_data"]> {
    return super._project_data(...args)
  }

  override _set_lazy_data(...args: Parameters<TextView["_set_lazy_data"]>): ReturnType<TextView["_set_lazy_data"]> {
    return super._set_lazy_data(...args)
  }

  protected override _build_labels(...args: Parameters<TextView["_build_labels"]>): ReturnType<TextView["_build_labels"]> {
    return super._build_labels(...args)
  }
}

export function as_cartesian(view: DerivedLineView | DerivedPatchView | DerivedTextView): XYGlyphView {
  return view
}

// @ts-expect-error View constructors still require View.Options.
new LineView("invalid")

void LineView.tag_name
void PatchView._vars_style
void TextView._core_style

export class DerivedPolarLineView extends PolarLineView {
  protected override _paint(ctx: Context2d, indices: Int32Array, data?: Partial<PolarLine.Data>): void {
    super._paint(ctx, indices, data)
  }

  override get_interpolation_hit(i: number, geometry: PointGeometry | SpanGeometry): [number, number] {
    return super.get_interpolation_hit(i, geometry)
  }
}

export function as_polar(view: DerivedPolarLineView): RThetaGlyphView {
  return view
}

export type FamilyMixins = Line.Mixins | Patch.Mixins | MultiLine.Mixins | Text.Mixins
