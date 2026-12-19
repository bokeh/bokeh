import {CanvasLayer} from "@bokehjs/core/util/canvas"
import type {GlyphView} from "@bokehjs/models/glyphs/glyph"
import type {FigureView} from "@bokehjs/models/plots/figure"
import {Geometry} from "@bokehjs/models/glyphs/geometry"
import type {GeometryView} from "@bokehjs/models/glyphs/geometry"
import type {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import type {GeometryDataSource} from "@bokehjs/models/sources/geometry_data_source"
import {display, fig} from "#framework/layouts"

export function glyph_pixels(view: FigureView, glyph: GlyphView): Uint8ClampedArray {
  const layer = new CanvasLayer("canvas")
  layer.resize(300, 300)
  const ctx = layer.prepare()
  view.canvas_view.prepare_webgl(view.frame.bbox)
  glyph.paint(ctx, Int32Array.of(0, 1))
  view.canvas_view.blit_webgl(ctx)
  layer.finish()
  return layer.ctx.getImageData(0, 0, layer.canvas.width, layer.canvas.height).data
}

export async function render_geometry(backend: "canvas" | "webgl" | "svg", source: ColumnDataSource | GeometryDataSource) {
  const plot = fig([300, 300], {x_range: [-1, 10], y_range: [-1, 10], output_backend: backend})
  const model = Geometry.create({geometry: {field: "geometry"}, fill_alpha: 0.5, hatch_pattern: "/", line_width: 2})
  const renderer = plot.add_glyph(model, source, {nonselection_glyph: model.clone()})
  const {view} = await display(plot)
  const glyph = view.owner.get_one(renderer).glyph as GeometryView
  return {plot, view, glyph, renderer}
}
