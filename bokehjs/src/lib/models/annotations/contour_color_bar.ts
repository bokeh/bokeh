import {BaseColorBar, BaseColorBarView} from "./base_color_bar"
import type {GlyphView} from "../glyphs/glyph"
import type {Range} from "../ranges"
import {Range1d} from "../ranges"
import {ContourRenderer, ContourRendererView} from "../renderers/contour_renderer"
import {GlyphRenderer} from "../renderers/glyph_renderer"
import type {ChildView, ViewStorage} from "core/build_views"
import {build_views, remove_views} from "core/build_views"
import type * as p from "core/properties"
import {assert} from "core/util/assert"
import {is_equal} from "core/util/eq"
import type {BBox} from "core/util/bbox"
import type {Context2d} from "core/util/canvas"
import {FillVector, HatchVector, LineVector} from "core/visuals"

export class ContourColorBarView extends BaseColorBarView {
  declare model: ContourColorBar

  private readonly _standalone: ViewStorage<GlyphRenderer> = new Map()
  private _shared: ViewStorage<GlyphRenderer> = new Map()
  private readonly _fallback = new Map<GlyphRenderer, Pick<GlyphView, "visuals" | "data_size">>()

  override _children_views(): ChildView[] {
    return [...super._children_views(), ...this._standalone.values()]
  }

  override async lazy_initialize(): Promise<void> {
    await super.lazy_initialize()
    const {shared, owned} = this._resolve_views()
    this._shared = shared
    await build_views(this._standalone, owned, {parent: this})
  }

  override connect_signals(): void {
    super.connect_signals()
    this._connect_contours()
    const {fill_renderer, line_renderer, levels} = this.model.properties
    this.on_change([fill_renderer, line_renderer, levels], () => this._fallback.clear())
    this.on_change([fill_renderer, line_renderer], () => this._sync_views())
  }

  override disconnect_signals(): void {
    super.disconnect_signals()
    this._fallback.clear()
    remove_views(this._standalone)
  }

  override after_render(): void {
    super.after_render()
    this.schedule(() => this._sync_views())
  }

  private _resolve_views() {
    const {fill_renderer, line_renderer} = this.model
    const shared: ViewStorage<GlyphRenderer> = new Map()
    const owned = new Set([fill_renderer, line_renderer])
    for (const renderer of this.plot_model.renderers) {
      if (!(renderer instanceof ContourRenderer)) {
        continue
      }
      const view = this.plot_view.renderer_views.get(renderer)
      if (view instanceof ContourRendererView) {
        // A renderer's properties can change after its children were built.
        for (const child of [view.fill_view, view.line_view]) {
          if (child.model == fill_renderer || child.model == line_renderer) {
            shared.set(child.model, child)
            owned.delete(child.model)
          }
        }
      } else if (view == null) {
        // Let an in-flight contour build its glyphs. Retry in after_render().
        owned.delete(renderer.fill_renderer)
        owned.delete(renderer.line_renderer)
      }
    }
    return {shared, owned: [...owned]}
  }

  private get _contours() {
    const parents = [...this._shared.values()].map((view) => view.parent)
    return new Set(parents.filter((parent) => parent instanceof ContourRendererView))
  }

  private _connect_contours(): void {
    for (const view of this._contours) {
      this.connect(view.paint_requested, this._invalidate)
    }
  }

  private async _sync_views(): Promise<void> {
    const {shared, owned} = this._resolve_views()
    const changed = !is_equal(this._shared, shared)
    if (changed) {
      for (const view of this._contours) {
        this.disconnect(view.paint_requested, this._invalidate)
      }
      this._shared = shared
      this._connect_contours()
    }
    const {created} = await build_views(this._standalone, owned, {parent: this})
    for (const view of created) {
      this._fallback.delete(view.model)
    }
    if ((changed || created.length != 0) && !this.is_destroyed) {
      this.request_paint()
    }
  }

  private _invalidate(): void {
    // The contour and the bar can be on different canvas layers.
    this.plot_view.invalidate_painters(this)
  }

  override _create_major_range(): Range {
    const levels = this.model.levels
    if (levels.length > 0) {
      return Range1d.create({start: levels[0], end: levels[levels.length-1]})
    } else {
      return Range1d.create({start: 0, end: 1})
    }
  }

  private _swatch(renderer: GlyphRenderer) {
    const view = this._shared.get(renderer)
    if (view != null && !view.is_destroyed) {
      // Layout can paint after the contour is removed but before the bar's
      // own views are ready. Keep just the last swatch for that interval.
      const {visuals, data_size} = view.glyph
      this._fallback.set(renderer, {visuals, data_size})
      return view.glyph
    }
    return this._standalone.get(renderer)?.glyph ?? this._fallback.get(renderer)
  }

  protected _paint_colors(ctx: Context2d, bbox: BBox): void {
    const {fill_renderer, line_renderer, levels} = this.model
    const polygons = this._swatch(fill_renderer)
    const lines = this._swatch(line_renderer)
    if (polygons == null || lines == null) {
      return
    }

    const vertical = this.orientation == "vertical"
    const scale = this._major_scale
    scale.source_range = this._major_range
    if (vertical) {
      scale.target_range = Range1d.create({start: bbox.bottom, end: bbox.top})
    } else {
      scale.target_range = Range1d.create({start: bbox.left, end: bbox.right})
    }
    const scaled_levels = scale.v_compute(levels)

    const nfill = polygons.data_size
    if (nfill > 0) {
      assert("fill" in polygons.visuals && polygons.visuals.fill instanceof FillVector &&
             "hatch" in polygons.visuals && polygons.visuals.hatch instanceof HatchVector, "Expected vector fill and hatch visuals")
      assert(levels.length == nfill+1, "Inconsistent number of filled contour levels")
      ctx.save()
      for (let i = 0; i < nfill; i++) {
        ctx.beginPath()
        const level = scaled_levels[i]
        const size = scaled_levels[i+1] - level
        if (vertical) {
          ctx.rect(bbox.left, level, bbox.width, size)
        } else {
          ctx.rect(level, bbox.top, size, bbox.height)
        }
        polygons.visuals.fill.apply(ctx, i)
        polygons.visuals.hatch.apply(ctx, i)
      }
      ctx.restore()
    }

    const nline = lines.data_size
    if (nline > 0) {
      assert("line" in lines.visuals && lines.visuals.line instanceof LineVector, "Expected vector line visuals")
      assert(levels.length == nline, "Inconsistent number of line contour levels")
      ctx.save()
      for (let i = 0; i < nline; i++) {
        ctx.beginPath()
        const level = scaled_levels[i]
        if (vertical) {
          ctx.moveTo(bbox.left, level)
          ctx.lineTo(bbox.right, level)
        } else {
          ctx.moveTo(level, bbox.bottom)
          ctx.lineTo(level, bbox.top)
        }
        lines.visuals.line.set_vectorize(ctx, i)
        ctx.stroke()
      }
      ctx.restore()
    }
  }
}

export namespace ContourColorBar {
  export type Attrs = p.AttrsOf<Props>

  export type Props = BaseColorBar.Props & {
    fill_renderer: p.Property<GlyphRenderer>
    line_renderer: p.Property<GlyphRenderer>
    levels: p.Property<number[]>
  }
}

export interface ContourColorBar extends ContourColorBar.Attrs {}

export class ContourColorBar extends BaseColorBar {
  declare properties: ContourColorBar.Props
  declare __view_type__: ContourColorBarView

  static {
    this.prototype.default_view = ContourColorBarView

    this.define<ContourColorBar.Props>(({List, Number, Ref}) => ({
      fill_renderer: [ Ref(GlyphRenderer) ],
      line_renderer: [ Ref(GlyphRenderer) ],
      levels:        [ List(Number), [] ],
    }))
  }
}
