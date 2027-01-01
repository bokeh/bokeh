import {
  BoxEditTool, ColumnDataSource, FreehandDrawTool, GeoJSONDataSource, GlyphRenderer, LineEditTool,
  MeshDataSource, Plotting, PointDrawTool, PolyDrawTool, PolyEditTool, RecordDataSource, Scatter,
} from "@bokeh/bokehjs"

// Edit tools require columnar sources for both edited and auxiliary renderers (#16034).
const plot = Plotting.figure({tools: []})
const source = ColumnDataSource.create({data: {x: [0, 1], y: [1, 0]}})
const mesh = MeshDataSource.create()
const records = plot.scatter({source: RecordDataSource.create()})
const points = plot.scatter([1], [2])
const direct = GlyphRenderer.create({glyph: Scatter.create(), data_source: source})
direct.data_source.stream({x: [2], y: [2]})
const renderers = [points, direct]
const draw = PointDrawTool.create({renderers})
draw.renderers.push(plot.scatter({source: GeoJSONDataSource.create()}))
// @ts-expect-error Mesh sources cannot be edited as columns.
PointDrawTool.create({renderers: [plot.scatter({source: mesh})]})
// @ts-expect-error Appending a renderer must enforce the same source constraint.
draw.renderers.push(records)
// @ts-expect-error A directly constructed renderer still has a mesh source.
draw.renderers.push(GlyphRenderer.create({glyph: Scatter.create(), data_source: mesh}))

const line = plot.line({field: "x"}, {field: "y"}, {source})
const edit = LineEditTool.create({renderers: [line], intersection_renderer: points})
// @ts-expect-error Editing requires a columnar source.
edit.intersection_renderer = records
// @ts-expect-error Intersection glyphs require x and y coordinates.
edit.intersection_renderer = plot.quad()
// @ts-expect-error The editable glyphs must still be lines.
edit.renderers = [points]
// @ts-expect-error A line backed by a mesh cannot be edited.
edit.renderers = [plot.line({source: mesh})]

const boxes = BoxEditTool.create({renderers: [plot.rect(), plot.quad()]})
// @ts-expect-error Box editing requires a columnar source.
boxes.renderers.push(plot.rect({source: mesh}))

const paths = [plot.multi_line(), plot.patches()]
const poly = PolyDrawTool.create({renderers: paths, vertex_renderer: direct})
PolyEditTool.create({renderers: paths, vertex_renderer: null})
FreehandDrawTool.create({renderers: paths})
// @ts-expect-error Polygon vertices require a columnar source.
poly.vertex_renderer = records
// @ts-expect-error Vertex glyphs require x and y coordinates.
poly.vertex_renderer = plot.quad()
// @ts-expect-error Mesh cells cannot be edited as patches.
PolyEditTool.create({renderers: [plot.patches({source: mesh})]})
// @ts-expect-error Polygon drawing requires editable paths.
poly.renderers = [plot.multi_line({source: mesh})]
// @ts-expect-error Freehand drawing requires editable paths.
FreehandDrawTool.create({renderers: [plot.multi_line({source: mesh})]})
