import {DataRenderer, DataRendererView} from "./data_renderer"
import type {GlyphRendererView} from "./glyph_renderer"
import {GraphDataSource} from "../sources/graph_data_source"
import type {IndexedDataSource} from "../sources/indexed_data_source"
import type {GlyphRendererWithSource} from "./glyph_renderer"
import {GlyphRenderer} from "./glyph_renderer"
import {GlyphView, supports_path_marking} from "../glyphs/glyph"
import {LayoutProvider} from "../graphs/layout_provider"
import {GraphHitTestPolicy, NodesOnly} from "../graphs/graph_hit_test_policy"
import type * as p from "core/properties"
import type {ChildView} from "core/build_views"
import {build_view} from "core/build_views"
import {logger} from "core/logging"
import type {Geometry} from "core/geometry"
import type {HitTestResult} from "core/hittest"
import type {Context2d} from "core/util/canvas"
import type {SelectionManager} from "core/selection_manager"
import {XYGlyph} from "../glyphs/xy_glyph"
import {MultiLine} from "../glyphs/multi_line"
import {Scatter} from "../glyphs/scatter"
import {Segment} from "../glyphs/segment"
import {Bezier} from "../glyphs/bezier"
import {Patches} from "../glyphs/patches"
import type {AttachedLabels} from "./attached_labels"
import type {AttachedLabelsOptions} from "./attached_labels"
import {ScatterView} from "../glyphs/scatter"
import {CircleView} from "../glyphs/circle"
import {NormalHead} from "../annotations/arrow_head"
import {path_length} from "../glyphs/marked_path"
import type {PathSegment} from "../glyphs/marked_path"

const {max, min, sqrt} = Math

type EdgeGlyph = MultiLine | Patches | Segment | Bezier
type NodeRenderer = GlyphRendererWithSource<XYGlyph, IndexedDataSource>
type EdgeRenderer = GlyphRendererWithSource<EdgeGlyph, IndexedDataSource>

export class GraphRendererView extends DataRendererView {
  declare model: GraphRenderer

  edge_view: GlyphRendererView
  node_view: GlyphRendererView

  node_boundary_inset(i: number, endpoint: "start" | "end", segments: PathSegment[]): number {
    const base = this.node_view.glyph
    if (!(base instanceof ScatterView) && !(base instanceof CircleView)) {
      return 0
    }
    const edges = this.model.data_source.edges.get_field(endpoint == "start" ? "start" : "end")
    if (edges == null || segments.length == 0) {
      return 0
    }
    const edge_index = this.model.edge_renderer.view.indices_array[i]
    const id = edges[edge_index]
    const source_index = this.model.data_source.node_index(id)
    if (source_index == null) {
      return 0
    }
    const {indices_map} = this.node_view.model.view
    if (!indices_map.has_subset_index(source_index)) {
      return 0
    }
    const node_index = indices_map.get_subset_index(source_index)
    const x = (base.sx as typeof base.sx | undefined)?.[node_index]
    const y = (base.sy as typeof base.sy | undefined)?.[node_index]
    const {selected, inspected} = this.model.data_source.nodes
    const {selection_glyph, nonselection_glyph, hover_glyph, muted_glyph} = this.node_view
    const current = selected.is_empty()
      ? this.node_view.model.muted ? muted_glyph : base
      : selected.indices.includes(source_index) ? selection_glyph : nonselection_glyph
    const glyphs = inspected.indices.includes(source_index) && hover_glyph != null
      ? [current, hover_glyph] : [current]
    let radius = 0
    for (const node of new Set(glyphs)) {
      if (node instanceof ScatterView) {
        const size = (node.size as typeof node.size | undefined)?.get(node_index)
        if (size != null) {
          const marker = (node.marker as typeof node.marker | undefined)?.get(node_index)
          const shape_radius = marker == "circle" || marker?.startsWith("circle_") == true ? size/2 : size/sqrt(2)
          radius = max(radius, shape_radius +
            (node.visuals.line.doit ? node.line_width.get(node_index)/2 : 0))
        }
      } else if (node instanceof CircleView) {
        const shape_radius = (node.sradius as typeof node.sradius | undefined)?.[node_index]
        if (shape_radius != null) {
          radius = max(radius, shape_radius +
            (node.visuals.line.doit ? node.line_width.get(node_index)/2 : 0))
        }
      }
    }
    if (x == null || y == null) {
      return 0
    }
    if (!isFinite(x + y + radius) || radius <= 0) {
      return 0
    }
    let distance = 0
    const ordered = endpoint == "start" ? segments : [...segments].reverse()
    for (const segment of ordered) {
      const sx0 = endpoint == "start" ? segment.sx0 : segment.sx1
      const sy0 = endpoint == "start" ? segment.sy0 : segment.sy1
      const sx1 = endpoint == "start" ? segment.sx1 : segment.sx0
      const sy1 = endpoint == "start" ? segment.sy1 : segment.sy0
      const dx = sx1 - sx0
      const dy = sy1 - sy0
      const a = dx*dx + dy*dy
      const b = 2*((sx0 - x)*dx + (sy0 - y)*dy)
      const c = (sx0 - x)**2 + (sy0 - y)**2 - radius**2
      if (c > 0) {
        return 0
      }
      const discriminant = b*b - 4*a*c
      if (discriminant >= 0) {
        const t = (-b + sqrt(discriminant))/(2*a)
        if (t >= 0 && t <= 1) {
          return distance + t*segment.length
        }
      }
      distance += segment.length
    }
    return distance
  }

  node_boundaries_overlap(i: number, segments: PathSegment[], gap: number): boolean {
    return this.node_boundary_inset(i, "start", segments) + this.node_boundary_inset(i, "end", segments) + 2*gap >= path_length(segments)
  }

  graph_edge_insets(i: number, segments: PathSegment[], hit_padding: number = 0): {start: number, end: number} {
    if (!this.model.data_source.directed) {
      return {start: 0, end: 0}
    }
    const gap = this.model.edge_gap
    const start_boundary = this.node_boundary_inset(i, "start", segments)
    const end_boundary = this.node_boundary_inset(i, "end", segments)
    const start = start_boundary + gap
    const end = end_boundary + gap
    const visible = path_length(segments) - start - end
    if (visible <= 0) {
      return {start: Infinity, end: Infinity}
    }
    const padding = min(hit_padding, visible/3)
    return {
      start: start + (start_boundary > 0 ? padding : 0),
      end: end + (end_boundary > 0 ? padding : 0),
    }
  }

  graph_arrowheads(): boolean {
    return this.model.data_source.directed && this.model.arrowheads
  }

  graph_edge_gap(): number {
    return this.model.edge_gap
  }

  get glyph_view(): GlyphView {
    return this.node_view.glyph
  }

  override _children_views(): ChildView[] {
    return [...super._children_views(), this.edge_view, this.node_view]
  }

  override async lazy_initialize(): Promise<void> {
    await super.lazy_initialize()
    this.apply_coordinates()
    const {edge_renderer, node_renderer} = this.model
    this.node_view = await build_view(node_renderer, {parent: this})
    this.edge_view = await build_view(edge_renderer, {parent: this})
  }

  override connect_signals(): void {
    super.connect_signals()

    this.connect(this.model.data_source.nodes.change, () => this.edge_view.request_paint())
    this.connect(this.model.data_source.nodes.data_changed, () => this.edge_view.request_paint())
    this.connect(this.model.properties.arrowheads.change, () => this.edge_view.request_paint())
    this.connect(this.model.properties.edge_gap.change, () => this.edge_view.request_paint())

    this.connect(this.model.layout_provider.change, () => {
      this.apply_coordinates()
      this.edge_view.update_data()
      this.node_view.update_data()
    })
  }

  protected apply_coordinates(): void {
    const {edge_renderer, node_renderer} = this.model

    const edge_coords = this.model.layout_provider.edge_coordinates
    const node_coords = this.model.layout_provider.node_coordinates

    const start = this.model.layout_provider.edge_point_coordinates("start")
    const end = this.model.layout_provider.edge_point_coordinates("end")
    const control0 = this.model.layout_provider.edge_point_coordinates("control0")
    const control1 = this.model.layout_provider.edge_point_coordinates("control1")
    const xs = {expr: edge_coords.x}
    const ys = {expr: edge_coords.y}

    const x = {expr: node_coords.x}
    const y = {expr: node_coords.y}

    // Include generated visual-state glyphs, whose expressions otherwise keep the old layout cached.
    const state_glyphs = (view?: GlyphRendererView) => view?._children_views()
      .filter((child): child is GlyphView => child instanceof GlyphView).map(child => child.model) ?? []

    const edge_glyphs = [
      edge_renderer.glyph,
      edge_renderer.hover_glyph,
      edge_renderer.muted_glyph,
      edge_renderer.selection_glyph,
      edge_renderer.nonselection_glyph,
      ...state_glyphs(this.edge_view),
    ]

    const node_glyphs = [
      node_renderer.glyph,
      node_renderer.hover_glyph,
      node_renderer.muted_glyph,
      node_renderer.selection_glyph,
      node_renderer.nonselection_glyph,
      ...state_glyphs(this.node_view),
    ]

    for (const glyph of new Set(edge_glyphs)) {
      if (glyph == null || glyph == "auto") {
        continue
      }

      const set = (attr: string, value: unknown) => {
        glyph.property(attr).internal = true
        glyph.setv({[attr]: value})
      }
      if (glyph instanceof MultiLine || glyph instanceof Patches) {
        set("xs", xs)
        set("ys", ys)
      } else if (glyph instanceof Segment || glyph instanceof Bezier) {
        set("x0", {expr: start.x})
        set("y0", {expr: start.y})
        set("x1", {expr: end.x})
        set("y1", {expr: end.y})
        if (glyph instanceof Bezier) {
          set("cx0", {expr: control0.x})
          set("cy0", {expr: control0.y})
          set("cx1", {expr: control1.x})
          set("cy1", {expr: control1.y})
        }
      } else {
        logger.warn(`${this}.edge_renderer only supports MultiLine, Patches, Segment, or Bezier glyphs`)
      }
    }

    for (const glyph of new Set(node_glyphs)) {
      if (glyph == null || glyph == "auto") {
        continue
      }

      if (!(glyph instanceof XYGlyph)) {
        logger.warn(`${this}.node_renderer only supports XY glyphs`)
        continue
      }

      glyph.properties.x.internal = true
      glyph.properties.y.internal = true

      glyph.x = x
      glyph.y = y
    }
  }

  protected _paint(ctx: Context2d): void {
    // Edge endpoints depend on mapped node bounds, while edges paint before nodes.
    this.node_view.map_data()
    this.edge_view.paint(ctx)
    this.node_view.paint_mapped(ctx)
  }

  override paint_export_overlay(ctx: Context2d): void {
    if (this.displayed && this.is_renderable) {
      this.edge_view.paint_export_overlay(ctx)
      this.node_view.paint_export_overlay(ctx)
    }
  }

  override get has_webgl(): boolean {
    return this.edge_view.has_webgl || this.node_view.has_webgl
  }

  hit_test(geometry: Geometry): HitTestResult {
    return this.model.inspection_policy.hit_test(geometry, this)
  }
}

export namespace GraphRenderer {
  export type Attrs = p.AttrsOf<Props>

  export type Props = DataRenderer.Props & {
    data_source: p.Property<GraphDataSource>
    layout_provider: p.Property<LayoutProvider>
    node_renderer: p.Property<NodeRenderer>
    edge_renderer: p.Property<EdgeRenderer>
    selection_policy: p.Property<GraphHitTestPolicy>
    inspection_policy: p.Property<GraphHitTestPolicy>
    arrowheads: p.Property<boolean>
    edge_gap: p.Property<number>
  }
}

export interface GraphRenderer extends GraphRenderer.Attrs {}

export class GraphRenderer extends DataRenderer {
  declare properties: GraphRenderer.Props
  declare __view_type__: GraphRendererView

  add_node_labels(text: AttachedLabels["text"], options: AttachedLabelsOptions = {}): AttachedLabels {
    return this.node_renderer.add_labels(text, options)
  }

  add_edge_labels(text: AttachedLabels["text"], options: AttachedLabelsOptions = {}): AttachedLabels {
    const {edge_renderer} = this
    const {glyph} = edge_renderer
    if (!(glyph instanceof MultiLine || glyph instanceof Segment || glyph instanceof Bezier)) {
      throw new Error("add_edge_labels() requires MultiLine, Segment or Bezier edges")
    }
    return (edge_renderer as GlyphRenderer & {glyph: MultiLine | Segment | Bezier}).add_labels(text, {at: "middle", ...options})
  }

  protected constructor(attrs: Partial<GraphRenderer.Attrs> = {}) {
    const normalized = {...attrs}
    super(normalized)

    // Serialized graphs carry the source and both renderers, even with defaults omitted.
    if (this.is_deferred) {
      return
    }

    const {node_renderer, edge_renderer} = attrs
    const data_source = attrs.data_source ?? GraphDataSource.create({
      nodes: node_renderer?.data_source,
      edges: edge_renderer?.data_source,
    })

    // HasProps applies the normalized attributes after construction.
    Object.assign(normalized, {
      data_source,
      arrowheads: attrs.arrowheads ?? data_source.directed,
      node_renderer: node_renderer ?? GlyphRenderer.create({glyph: Scatter.create(), data_source: data_source.nodes}),
      edge_renderer: edge_renderer ?? GlyphRenderer.create({glyph: MultiLine.create(), data_source: data_source.edges}),
    })
  }

  override initialize(): void {
    super.initialize()

    // Referenced renderers have their properties by this point, including when decoding a cycle.
    const {data_source, node_renderer, edge_renderer} = this
    if (node_renderer.data_source != data_source.nodes) {
      throw new Error("GraphRenderer node_renderer and data_source must use the same node source")
    }
    if (edge_renderer.data_source != data_source.edges) {
      throw new Error("GraphRenderer edge_renderer and data_source must use the same edge source")
    }
    if (this.arrowheads && !data_source.directed) {
      throw new Error("arrowheads require a directed graph source")
    }
    if (data_source.directed && !supports_path_marking(edge_renderer.glyph)) {
      throw new Error("GraphRenderer directed edges require a path edge glyph")
    }
    if (data_source.directed && supports_path_marking(edge_renderer.glyph) &&
        !edge_renderer.glyph.path_markings.some((placement) => placement.node_boundary == "end")) {
      const edge = edge_renderer as GlyphRenderer<MultiLine>
      const end = edge.add_path_marking(NormalHead.create({
        size: 12,
        line_color: null,
        inherit_visuals: ["fill_color", "fill_alpha"],
      }), {at: "end", inset: 0})
      end.node_boundary = "end"
      end.graph_arrowhead = true
    }
  }

  static {
    this.prototype.default_view = GraphRendererView

    this.define<GraphRenderer.Props>(({Bool, Float, NonNegative, Ref}) => ({
      data_source:       [ Ref(GraphDataSource), undefined, {readonly: true} ],
      layout_provider:   [ Ref(LayoutProvider) ],
      node_renderer:     [ Ref(GlyphRenderer<XYGlyph>), undefined, {readonly: true} ],
      edge_renderer:     [ Ref(GlyphRenderer<EdgeGlyph>), undefined, {readonly: true} ],
      selection_policy:  [ Ref(GraphHitTestPolicy), () => NodesOnly.create() ],
      inspection_policy: [ Ref(GraphHitTestPolicy), () => NodesOnly.create() ],
      arrowheads: [Bool, false],
      edge_gap: [NonNegative(Float), 0],
    }))
  }

  get_selection_manager(): SelectionManager {
    return this.node_renderer.data_source.selection_manager
  }
}
