import {DataRenderer, DataRendererView} from "./data_renderer"
import type {GlyphRendererView} from "./glyph_renderer"
import {ContourLabels} from "./contour_labels"
import {GlyphRenderer} from "./glyph_renderer"
import {Geometry as GeometryGlyph} from "../glyphs/geometry"
import type {GlyphView} from "../glyphs/glyph"
import type * as p from "core/properties"
import type {HasPropsClass, ModelAttrs} from "core/has_props"
import type {ChildView} from "core/build_views"
import {build_view} from "core/build_views"
import {Signal0} from "core/signaling"
import type {SelectionManager} from "core/selection_manager"
import type {Geometry} from "core/geometry"
import type {HitTestResult} from "core/hittest"
import type {Context2d} from "core/util/canvas"
import {isField} from "core/vectorization"

type ContourLabelOptions = Omit<Partial<ContourLabels.Attrs>, "text">

export class ContourRendererView extends DataRendererView {
  declare model: ContourRenderer

  fill_view: GlyphRendererView
  line_view: GlyphRendererView

  /** @internal */
  readonly paint_requested = new Signal0(this, "paint_requested")

  override request_paint(): void {
    this.paint_requested.emit()
    super.request_paint()
  }

  override _children_views(): ChildView[] {
    return [...super._children_views(), this.fill_view, this.line_view]
  }

  get glyph_view(): GlyphView {
    if (this.fill_view.glyph.data_size > 0) {
      return this.fill_view.glyph
    } else {
      return this.line_view.glyph
    }
  }

  override async lazy_initialize(): Promise<void> {
    await super.lazy_initialize()
    const {fill_renderer, line_renderer} = this.model
    this.fill_view = await build_view(fill_renderer, {parent: this})
    this.line_view = await build_view(line_renderer, {parent: this})
  }

  override connect_signals(): void {
    super.connect_signals()
    this.connect(this.model.change, () => this.request_paint())
  }

  override get has_webgl(): boolean {
    return (this.fill_view.displayed && this.fill_view.has_webgl) || (this.line_view.displayed && this.line_view.has_webgl)
  }

  protected _paint(ctx: Context2d): void {
    this.fill_view.paint(ctx)
    this.line_view.paint(ctx)
  }

  hit_test(geometry: Geometry): HitTestResult {
    return this.fill_view.hit_test(geometry)
  }
}

export namespace ContourRenderer {
  export type Attrs = p.AttrsOf<Props>

  export type Props = DataRenderer.Props & {
    fill_renderer: p.Property<GlyphRenderer>
    line_renderer: p.Property<GlyphRenderer>
    levels: p.Property<number[]>
  }
}

export interface ContourRenderer extends ContourRenderer.Attrs {}

export class ContourRenderer extends DataRenderer {
  declare properties: ContourRenderer.Props
  declare __view_type__: ContourRendererView

  // Preserve the line glyph's attachment capabilities through the composite renderer.
  declare static create: {
    <Renderer extends ContourRenderer, Lines extends GlyphRenderer>(
      this: HasPropsClass<Renderer>, attrs: ModelAttrs<Renderer> & {line_renderer: Lines},
    ): Renderer & {line_renderer: Lines}
  } & typeof DataRenderer.create

  static {
    this.prototype.default_view = ContourRendererView

    this.define<ContourRenderer.Props>(({Float, List, Ref}) => ({
      fill_renderer: [ Ref(GlyphRenderer) ],
      line_renderer: [ Ref(GlyphRenderer) ],
      levels:        [ List(Float), [] ],
    }))
  }

  /** Label the current levels by default, or use the supplied text spec. */
  add_labels(text: ContourLabels.Attrs["text"] = null, options: ContourLabelOptions = {}): ContourLabels {
    const {line_renderer} = this
    if (!(line_renderer.glyph instanceof GeometryGlyph) || !isField(line_renderer.glyph.geometry) ||
        line_renderer.glyph.geometry.field != "geometry") {
      throw new Error("ContourRenderer.line_renderer requires a Geometry glyph bound to the geometry field")
    }
    const labels = ContourLabels.create({
      background_fill_color: options.inline_gap === true ? null : "white",
      ...options,
      text,
    })
    line_renderer.attachments = [...line_renderer.attachments, labels]
    return labels
  }

  get_selection_manager(): SelectionManager {
    return this.fill_renderer.data_source.selection_manager
  }
}
