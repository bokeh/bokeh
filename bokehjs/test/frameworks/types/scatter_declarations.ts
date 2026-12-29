import {Scatter, ScatterView} from "../../../build/js/lib/models/glyphs/scatter.js"
import {Marker, MarkerView} from "../../../build/js/lib/models/glyphs/marker.js"
import {PolarScatter, PolarScatterView} from "../../../build/js/lib/models/glyphs/polar_scatter.js"
import {polar_figure} from "../../../build/js/lib/api/polar_figure.js"
import type {PointGeometry, SpanGeometry, RectGeometry, PolyGeometry} from "../../../build/js/lib/core/geometry.js"
import type {Selection} from "../../../build/js/lib/models/selections/selection.js"
import type {Context2d} from "../../../build/js/lib/core/util/canvas.js"
import type {Indices, Rect} from "../../../build/js/lib/core/types.js"
import type {BaseScatter} from "../../../build/js/lib/models/glyphs/base_scatter.js"
import type {MultiMarkerGL} from "../../../build/js/lib/models/glyphs/webgl/multi_marker.js"
import type {RenderOne} from "../../../build/js/lib/models/glyphs/defs.js"

class CustomMarkerView extends MarkerView {
  protected override _render_one: RenderOne = () => {}
}

class CustomMarker extends Marker {
  declare __view_type__: CustomMarkerView

  static {
    this.prototype.default_view = CustomMarkerView
  }
}

class CustomScatter extends Scatter {
  protected constructor(attrs: Partial<Scatter.Attrs> = {}) {
    super(attrs)
  }
}

class CustomPolarScatter extends PolarScatter {
  protected constructor(attrs: Partial<PolarScatter.Attrs> = {}) {
    super(attrs)
  }
}

class CustomScatterView extends ScatterView {
  protected override _map_data(): void {
    super._map_data()
  }

  protected override _mask_data(): Indices {
    return super._mask_data()
  }

  protected override _project_data(): void {
    super._project_data()
  }

  protected override _hit_point(geometry: PointGeometry): Selection {
    return super._hit_point(geometry)
  }

  override draw_legend_for_index(ctx: Context2d, rect: Rect, index: number): void {
    super.draw_legend_for_index(ctx, rect, index)
    super._get_legend_args(rect, index)
  }

  protected override _update_defs(): Promise<void> {
    return super._update_defs()
  }

  protected override _hit_span(geometry: SpanGeometry): Selection {
    return super._hit_span(geometry)
  }

  protected override _hit_rect(geometry: RectGeometry): Selection {
    return super._hit_rect(geometry)
  }

  protected override _hit_poly(geometry: PolyGeometry): Selection {
    return super._hit_poly(geometry)
  }

  protected override _paint(ctx: Context2d, indices: Int32Array, data?: Partial<BaseScatter.Data>): void {
    super._paint(ctx, indices, data)
  }

  protected override _compute_can_use_webgl(): boolean {
    return super._compute_can_use_webgl()
  }

  protected override _candidates(rect: Rect): Indices {
    return super._candidates(rect)
  }

  override load_glglyph(): Promise<typeof MultiMarkerGL> {
    return super.load_glglyph()
  }
}

class CustomPolarScatterView extends PolarScatterView {
  protected override _hit_point(geometry: PointGeometry): Selection {
    return super._hit_point(geometry)
  }

  override draw_legend_for_index(ctx: Context2d, rect: Rect, index: number): void {
    super.draw_legend_for_index(ctx, rect, index)
    super._get_legend_args(rect, index)
  }

  protected override _map_data(): void {
    super._map_data()
  }

  protected override _hit_span(geometry: SpanGeometry): Selection {
    return super._hit_span(geometry)
  }

  protected override _candidates(rect: Rect): Indices {
    return super._candidates(rect)
  }

  override load_glglyph(): Promise<typeof MultiMarkerGL> {
    return super.load_glglyph()
  }
}

const cartesian: Scatter = CustomScatter.create({x: 1, y: 2, marker: "circle"})
const marker: Marker = CustomMarker.create({x: 1, y: 2})
const polar: PolarScatter = CustomPolarScatter.create({radius: 1, theta: 90, marker: "circle"})
const cartesian_name: string = CustomScatter.__qualified__
const polar_name: string = CustomPolarScatter.__qualified__
Scatter.create({defs: {"@custom": (owner: Scatter) => { owner.x }}})
PolarScatter.create({defs: {"@custom": (owner: PolarScatter) => { owner.radius }}})
const figure = polar_figure({tools: []})
figure.scatter({radius: [1], theta: [90], defs: {"@custom": (owner) => { owner.radius }}})
figure.scatter({radius: [1], theta: [90], defs: {"@custom": (owner: PolarScatter) => { owner.theta }}})
// @ts-expect-error Polar figure callbacks cannot require the Cartesian model.
figure.scatter({radius: [1], theta: [90], defs: {"@wrong": (owner: Scatter) => { owner.x }}})
// @ts-expect-error A polar callback cannot require the Cartesian model.
PolarScatter.create({defs: {"@wrong": (owner: Scatter) => { owner.x }}})
// @ts-expect-error Native polar glyphs do not have an x property.
PolarScatter.create({x: 1})
void [cartesian, marker, polar, cartesian_name, polar_name, CustomScatterView, CustomPolarScatterView]

// @ts-expect-error Cartesian marker callbacks cannot require a polar owner.
Scatter.create({defs: {"@wrong": (_obj: PolarScatter) => {}}})

// @ts-expect-error Positional bounds aren't options for the same call.
figure.polar_sector(0, 1, 0, 90, {inner_radius: 0})
// @ts-expect-error Positional text can't also be supplied as an option.
figure.text([1], [90], ["A"], {text: ["B"]})
