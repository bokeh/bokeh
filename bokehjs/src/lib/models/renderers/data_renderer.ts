import {Renderer, RendererView} from "./renderer"
import {trace_polar_frame} from "./polar"
import type {Glyph, GlyphView} from "../glyphs/glyph"
import {PolarCoordinateTransform} from "../coordinates/polar_mapping"
import type {Scale} from "../scales/scale"
import type {WindowAxis} from "core/enums"
import {AutoRanging} from "core/enums"
import type {AutoRangeable} from "../ranges/auto_rangeable"
import {auto_rangeable} from "../ranges/auto_rangeable"
import type {SelectionManager} from "core/selection_manager"
import type {Geometry} from "core/geometry"
import type {HitTestResult} from "core/hittest"
import type * as p from "core/properties"
import type {Context2d} from "core/util/canvas"
import type {Rect} from "core/types"

export abstract class DataRendererView extends RendererView implements AutoRangeable {
  declare model: DataRenderer
  declare visuals: DataRenderer.Visuals

  override get uses_plot_coordinate_system(): boolean {
    return true
  }

  get polar_transform(): PolarCoordinateTransform | null {
    const transform = this.coordinates
    return transform instanceof PolarCoordinateTransform ? transform : null
  }

  protected get _glyph_models(): readonly Glyph[] | null {
    return null
  }

  protected override get coordinate_error(): string | null {
    const problem = super.coordinate_error
    if (problem != null) {
      return problem
    }
    const glyphs = this._glyph_models
    if (glyphs == null) {
      return this.mapping.is_separable ? null : `is not supported by ${this.mapping.type}`
    }
    for (const glyph of glyphs) {
      const problem = glyph.coordinate_error(this.mapping)
      if (problem != null) {
        return problem
      }
    }
    return null
  }

  override paint(ctx: Context2d): void {
    const polar = this.plot_view.polar_transform
    if (polar == null) {
      super.paint(ctx)
      return
    }
    ctx.save()
    try {
      ctx.beginPath()
      trace_polar_frame(ctx, polar)
      ctx.clip()
      super.paint(ctx)
    } finally {
      ctx.restore()
    }
  }

  get xscale(): Scale {
    return this.coordinates.x_scale
  }

  get yscale(): Scale {
    return this.coordinates.y_scale
  }

  protected abstract get glyph_view(): GlyphView

  readonly [auto_rangeable] = true

  override connect_signals(): void {
    super.connect_signals()
    this.connect(this.model.properties.auto_ranging.change, () => {
      this.plot_view.invalidate_dataranges = true
      this.request_paint()
    })
  }

  bounds(window_axis: WindowAxis = "none"): Rect {
    return this.glyph_view.bounds(window_axis)
  }

  bounds_dimensions(): AutoRanging {
    return this.model.auto_ranging
  }

  log_bounds(): Rect {
    return this.glyph_view.log_bounds()
  }

  abstract hit_test(geometry: Geometry): HitTestResult
}

export namespace DataRenderer {
  export type Attrs = p.AttrsOf<Props>

  export type Props = Renderer.Props & {
    auto_ranging: p.Property<AutoRanging>
  }

  export type Visuals = Renderer.Visuals
}

export interface DataRenderer extends DataRenderer.Attrs {}

export abstract class DataRenderer extends Renderer {
  declare properties: DataRenderer.Props
  declare __view_type__: DataRendererView

  static {
    this.define<DataRenderer.Props>({
      auto_ranging: [ AutoRanging, "both" ],
    })

    this.override<DataRenderer.Props>({
      level: "glyph",
    })
  }

  abstract get_selection_manager(): SelectionManager

  get selection_manager(): SelectionManager {
    return this.get_selection_manager()
  }
}
