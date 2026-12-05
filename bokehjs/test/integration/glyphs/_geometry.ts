import type {Polygon, MultiPolygon} from "geojson"
import type {OutputBackend} from "@bokehjs/core/enums"
import type {Figure} from "@bokehjs/api/figure"
import type {GlyphRenderer} from "@bokehjs/models/renderers/glyph_renderer"
import {HoverTool} from "@bokehjs/models/tools/inspectors/hover_tool"
import {SVGRenderingContext2D} from "@bokehjs/core/util/svg"
import {display, fig} from "#framework/layouts"
import {settle_webgl} from "#framework/webgl"
import {expect} from "#framework/assertions"
import {expect_pixel} from "#framework/pixels"

export async function test_geometry_visuals(output_backend: OutputBackend,
    create_renderer: (p: Figure, shapes: (Polygon | MultiPolygon)[], columns: {[key: string]: string[]}) => GlyphRenderer): Promise<void> {
  const shapes: (Polygon | MultiPolygon)[] = [
    {type: "MultiPolygon", coordinates: [
      [[[0, 0], [3, 0], [3, 3], [0, 3]], [[1, 1], [2, 1], [2, 2], [1, 2]]],
      [[[4, 0], [5, 0], [5, 1], [4, 1]]],
    ]},
    {type: "Polygon", coordinates: [[[6, 0], [8, 0], [6, 3]]]},
  ]
  const columns = {
    fill_color: ["red", "blue"], selection_fill_color: ["green", "orange"],
    nonselection_fill_color: ["gray", "gray"], hover_fill_color: ["purple", "brown"],
    muted_fill_color: ["black", "black"],
  }
  const hover = HoverTool.create({tooltips: [["feature", "$index"]]})
  const p = fig([400, 300], {x_range: [-1, 9], y_range: [-1, 4], output_backend,
                             background_fill_color: "white", tools: [hover]})
  p.axes.visible = false
  p.grids.visible = false
  const renderer = create_renderer(p, shapes, columns)
  const {view} = await display(p)
  const check_colors = (first: number[], second: number[]) => {
    const ctx = view.canvas_view.primary.ctx
    if (ctx instanceof SVGRenderingContext2D) {
      const doc = new DOMParser().parseFromString(ctx.get_serialized_svg(true), "image/svg+xml")
      const fills = [...doc.querySelectorAll("path[fill-rule=evenodd]")].map((path) => path.getAttribute("fill"))
      for (const color of [first, second]) {
        expect(fills.includes(`rgb(${color.join(",")})`)).to.be.true
      }
    } else {
      expect_pixel(view, [0.5, 0.5], [...first, 255])
      expect_pixel(view, [4.5, 0.5], [...first, 255])
      expect_pixel(view, [6.5, 0.5], [...second, 255])
    }
  }
  check_colors([255, 0, 0], [0, 0, 255])
  renderer.data_source.selected.indices = [0]
  await settle_webgl(view)
  check_colors([0, 128, 0], [128, 128, 128])
  const rview = view.owner.get_one(renderer)
  const hover_view = view.owner.get_one(hover)
  const inspect = (x: number, y: number) => hover_view._move({type: "move",
                                                              sx: rview.xscale.compute(x), sy: rview.yscale.compute(y),
                                                              modifiers: {shift: false, ctrl: false, alt: false}, native: new PointerEvent("pointermove")})
  inspect(6.5, 0.5)
  await settle_webgl(view)
  check_colors([0, 128, 0], [165, 42, 42])
  inspect(-0.5, -0.5)
  renderer.data_source.selected.indices = []
  renderer.muted = true
  await settle_webgl(view)
  check_colors([0, 0, 0], [0, 0, 0])
}
