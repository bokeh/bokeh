import {BaseColorBar, BaseColorBarView} from "./base_color_bar"
import type {Range} from "../ranges"
import {Range1d} from "../ranges"
import {ContourRenderer, ContourRendererView} from "../renderers/contour_renderer"
import {GlyphRenderer} from "../renderers/glyph_renderer"
import type {ChildView, ViewStorage} from "core/build_views"
import {build_views, remove_views} from "core/build_views"
import type * as p from "core/properties"
import {assert} from "core/util/assert"
import type {BBox} from "core/util/bbox"
import type {Context2d} from "core/util/canvas"
import {FillVector, HatchVector, LineVector} from "core/visuals"

export class ContourColorBarView extends BaseColorBarView {
  declare model: ContourColorBar

  private readonly _standalone: ViewStorage<GlyphRenderer> = new Map()
  private _contour: ContourRendererView | null = null

  override _children_views(): ChildView[] {
    return [...super._children_views(), ...this._standalone.values()]
  }

  override async lazy_initialize(): Promise<void> {
    await super.lazy_initialize()
    await this._sync_views()
  }

  override remove(): void {
    remove_views(this._standalone)
    super.remove()
  }

  override connect_signals(): void {
    super.connect_signals()
    const {fill_renderer, line_renderer, levels} = this.model.properties
    this.on_change([fill_renderer, line_renderer], () => this._sync_views())
    this.on_change(levels, () => this._major_range.setv(this._limits()))
  }

  override after_render(): void {
    super.after_render()
    this.schedule(() => this._sync_views())
  }

  private _matching_contour(): ContourRendererView | "pending" | null {
    const {fill_renderer, line_renderer} = this.model
    for (const renderer of this.plot_model.renderers) {
      if (!(renderer instanceof ContourRenderer)) {
        continue
      }
      const view = this.plot_view.renderer_views.get(renderer)
      if (view instanceof ContourRendererView) {
        // A renderer's properties can change after its children were built.
        if (view.fill_view.model == fill_renderer && view.line_view.model == line_renderer) {
          return view
        }
      } else if (view == null && renderer.fill_renderer == fill_renderer && renderer.line_renderer == line_renderer) {
        // Overlapping builds can finish in either order. Retry in after_render().
        return "pending"
      }
    }
    return null
  }

  private async _sync_views(): Promise<void> {
    const match = this._matching_contour()
    const contour = match == "pending" ? null : match
    if (this._signals_connected && this._contour != contour) {
      if (this._contour != null) {
        this.disconnect(this._contour.paint_requested, this._invalidate)
      }
      this._contour = contour
      if (contour != null) {
        this.connect(contour.paint_requested, this._invalidate)
      }
    }
    const {fill_renderer, line_renderer} = this.model
    const owned = match == null ? [fill_renderer, line_renderer] : []
    const {created} = await build_views(this._standalone, owned, {parent: this})
    if (created.length != 0 && this._signals_connected) {
      this.request_paint()
    }
  }

  private _invalidate(): void {
    // The contour and the bar can be on different canvas layers.
    this.plot_view.invalidate_painters(this)
  }

  private _limits() {
    const {levels} = this.model
    return {start: levels[0] ?? 0, end: levels.at(-1) ?? 1}
  }

  override _create_major_range(): Range {
    return Range1d.create(this._limits())
  }

  protected _paint_colors(ctx: Context2d, bbox: BBox): void {
    const {fill_renderer, line_renderer} = this.model
    const fill = this._contour?.fill_view ?? this._standalone.get(fill_renderer)
    const line = this._contour?.line_view ?? this._standalone.get(line_renderer)
    if (fill == null || line == null || fill.is_destroyed || line.is_destroyed) {
      return
    }

    const vertical = this.orientation == "vertical"
    const levels = this.model.levels
    const scale = this._major_scale
    scale.source_range = this._major_range
    if (vertical) {
      scale.target_range = Range1d.create({start: bbox.bottom, end: bbox.top})
    } else {
      scale.target_range = Range1d.create({start: bbox.left, end: bbox.right})
    }
    const scaled_levels = scale.v_compute(levels)

    const polygons = fill.glyph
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

    const lines = line.glyph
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
