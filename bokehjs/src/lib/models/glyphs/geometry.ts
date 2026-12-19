import type {Geometry as GeoGeometry} from "geojson"
import type {Attrs, Data, Indices, Rect} from "core/types"
import type {Context2d} from "core/util/canvas"
import type {Geometry as HitTestGeometry, HitTestPoint, HitTestRect, HitTestPoly, SpanGeometry} from "core/geometry"
import type {SpatialIndex} from "core/util/spatial"
import type * as visuals from "core/visuals"
import * as p from "core/properties"
import * as hittest from "core/hittest"
import {GeometryFamily} from "core/enums"
import {Uniform} from "core/uniforms"
import {Indices as IndexSet} from "core/types"
import {every, minmax2} from "core/util/arrayable"
import {dict} from "core/util/object"
import {sorted, uniq, unzip} from "core/util/array"
import type {PathVisitor} from "core/util/polygon"
import {interleave_coordinates, ring_center, visit_ring_ranges} from "core/util/polygon"
import {isArrayable, isPlainObject} from "core/util/types"
import {assert, AssertionError} from "core/util/assert"
import {is_equal} from "core/util/eq"
import {build_view} from "core/build_views"
import {LineVector, FillVector, HatchVector} from "core/property_mixins"
import {ColumnDataSource} from "../sources/column_data_source"
import type {IndexedDataSource} from "../sources/indexed_data_source"
import {coordinate_paths} from "../sources/geometry_data_source"
import {Selection} from "../selections/selection"
import {generic_area_vector_legend, generic_line_vector_legend, index_paths, path_hit_threshold} from "./utils"
import {Glyph, GlyphView, SupportsPathMarking} from "./glyph"
import {Scatter, ScatterView, compile_custom_marker_defs, custom_marker_defs} from "./scatter"
import type {CustomMarkerArgs, CustomMarkerDefs} from "./scatter"
import {MultiLine, MultiLineView} from "./multi_line"
import {polygon_glyph} from "./geometry_polygon"
import {hit_line_path, paint_line_path, path_hits_span, path_marking_hits_rect, path_marking_hits_span, trim_path} from "./marked_path"
import type {PathSegment} from "./marked_path"
import type {Transform} from "./webgl/base"
import type {GeometryGL} from "./webgl/geometry"

const {min} = Math

const POINT = 0
const LINE = 1
const POLYGON = 2

class GeometrySpec extends p.DataSpec<GeoGeometry | null> {}

type Command = {kind: number, start: number, end: number}
type ComponentData = {data: Data, rows: number[]}
type PreparedGeometry = {components: ComponentData[], commands: Command[][], line_rows: number[]}
type Component = {
  view: GlyphView
  source: ColumnDataSource
  data: ComponentData
  visit: (i: number, screen: boolean, visit: PathVisitor) => boolean
}

/** Flatten backend inputs while keeping their logical feature row separately. */
function prepare_geometry(geometry: Uniform<GeoGeometry | null>, length: number, geometry_types: GeometryFamily[]): PreparedGeometry {
  const families: GeometryFamily[] = ["point", "line", "polygon"]
  const enabled = new Set(geometry_types)
  const x: number[] = [], y: number[] = []
  const xs: number[][] = [], ys: number[][] = []
  const polygons: GeoGeometry[] = []
  const components: ComponentData[] = [
    {data: {x, y}, rows: []},
    {data: {xs, ys}, rows: []},
    {data: {geometry: polygons}, rows: []},
  ]
  const commands: Command[][] = Array.from({length}, () => [])
  const append = (value: GeoGeometry | null, row: number): void => {
    if (!isPlainObject(value)) {
      return
    }
    if (value.type == "GeometryCollection") {
      if (isArrayable(value.geometries)) {
        for (const member of value.geometries) {
          append(member, row)
        }
      }
      return
    }
    const kind = ((): number | undefined => {
      switch (value.type) {
        case "Point": case "MultiPoint": return POINT
        case "LineString": case "MultiLineString": return LINE
        case "Polygon": case "MultiPolygon": return POLYGON
      }
    })()
    if (kind == null || !enabled.has(families[kind])) {
      return
    }
    const {rows} = components[kind]
    const start = rows.length
    if (kind == POLYGON) {
      polygons.push(value)
      rows.push(row)
    } else if (isArrayable(value.coordinates)) {
      for (const path of coordinate_paths(value)) {
        if (!isArrayable(path)) {
          continue
        }
        if (kind == POINT) {
          for (const position of path) {
            if (isArrayable(position)) {
              x.push(position[0] ?? NaN)
              y.push(position[1] ?? NaN)
              rows.push(row)
            }
          }
        } else {
          if (!every(path, isArrayable)) {
            continue
          }
          const [px=[], py=[]] = unzip(path)
          xs.push(px)
          ys.push(py)
          rows.push(row)
        }
      }
    }
    commands[row].push({kind, start, end: rows.length})
  }
  for (let row = 0; row < length; row++) {
    append(geometry.get(row), row)
  }
  return {components, commands, line_rows: uniq(components[LINE].rows)}
}

export interface GeometryView extends Geometry.Data {}

/** One public glyph. Existing glyph views implement its backend-specific parts. */
export class GeometryView extends GlyphView {
  declare model: Geometry
  declare visuals: Geometry.Visuals
  declare glglyph?: GeometryGL

  private _prepared: PreparedGeometry = {components: [], commands: [], line_rows: []}
  private _components: Component[] = []
  private readonly _visual_names = new Set<string>()
  private _point_anchors: {sx: number, sy: number, anchors: Map<number, [number, number]>} | null = null

  override async load_glglyph() {
    const {GeometryGL} = await import("./webgl/geometry")
    return GeometryGL
  }

  override async lazy_initialize(): Promise<void> {
    await super.lazy_initialize()
    for (const prop of this._iter_visuals()) {
      this._visual_names.add(prop.attr)
    }
    const parent = this.renderer
    const points = await build_view(Scatter.create({x: {field: "x"}, y: {field: "y"}}), {parent})
    this._components.push({
      view: points,
      source: ColumnDataSource.create(),
      data: {data: {}, rows: []},
      visit: (i, screen, visit) => visit(screen ? points.sx : points.x, screen ? points.sy : points.y, i, i + 1),
    })
    const lines = await build_view(MultiLine.create({xs: {field: "xs"}, ys: {field: "ys"}}), {parent})
    this._components.push({
      view: lines,
      source: ColumnDataSource.create(),
      data: {data: {}, rows: []},
      visit: (i, screen, visit) => {
        const x = (screen ? lines.sxs : lines.xs).get(i)
        const y = (screen ? lines.sys : lines.ys).get(i)
        return visit(x, y, 0, min(x.length, y.length))
      },
    })
    const polygons = await build_view(polygon_glyph(), {parent})
    this._components.push({
      view: polygons,
      source: ColumnDataSource.create(),
      data: {data: {}, rows: []},
      visit: (i, screen, visit) => polygons.visit_paths(i, screen, visit),
    })
  }

  override remove(): void {
    for (const {view} of this._components) {
      view.remove()
    }
    super.remove()
  }

  protected override _compute_can_use_webgl(): boolean {
    if (this.model.path_markings.length != 0 && this._prepared.line_rows.length != 0) {
      return false
    }
    return this._components.every(({view, data}) => data.rows.length == 0 || view.has_webgl())
  }

  protected override _set_data(): void {
    this._point_anchors = null
    // Visual variants must not re-enable families hidden by the main glyph.
    const geometry_types = (this.base_glyph ?? this).model.geometry_types
    this._prepared = this.base_glyph != null && this._is_inherited("geometry") ? this.base_glyph._prepared
      : prepare_geometry(this.geometry, this.data_size, geometry_types)
  }

  private _uniform(name: string): Uniform<unknown> {
    const value = this[name as keyof this]
    if (!(value instanceof Uniform)) {
      throw new AssertionError(`expected a materialized '${name}' specification`)
    }
    return value
  }

  private _component_columns(component: Component, visual: boolean): void {
    const {view, data, source} = component
    const attrs: Attrs = {}
    const coordinates = dict(data.data)
    const columns = new Map([...dict(source.data), ...coordinates])
    for (const prop of view.model) {
      if (coordinates.has(prop.attr)) {
        continue
      }
      if (prop instanceof p.VectorSpec || prop instanceof p.ScalarSpec) {
        if (!(prop.attr in this.model.properties) || this._visual_names.has(prop.attr) != visual) {
          continue
        }
        const uniform = this._uniform(prop.attr)
        const angle = prop instanceof p.AngleSpec
        // Parent angles are already negated radians. Undo that conversion before
        // the child Scatter materializes its own AngleSpec.
        const value_at = (row: number) => {
          const value = uniform.get(row)
          return angle ? -(value as number) : value
        }
        const units = angle ? {units: "rad"} : {}
        // Distinct variant fields prevent accidental inheritance from the main handler.
        const field = `__geometry_${this.model.id}_${prop.attr}`
        const scalar = uniform.is_scalar ? {value: value_at(0), ...units} : null
        // A child default must not override an explicit parent-variant scalar.
        // Expand only conflicting defaults, preserving scalar storage otherwise.
        const use_field = scalar != null && this.base_glyph != null && !this._is_inherited(prop.attr) &&
          is_equal(scalar, prop.default_value(view.model))
        if (scalar != null && !use_field) {
          attrs[prop.attr] = scalar
          columns.delete(field)
        } else {
          columns.set(field, data.rows.map(value_at))
          attrs[prop.attr] = {field, ...units}
        }
      } else if (!visual && prop.attr != "path_markings" && !(prop.attr in Glyph.prototype._props) && prop.attr in this.model.properties) {
        attrs[prop.attr] = this.model.properties[prop.attr as keyof Geometry.Props].get_value()
      }
    }
    view.model.setv(attrs)
    source.data = columns
  }

  protected override async _set_lazy_data(): Promise<void> {
    // Private Scatter views are initialized before their definitions are assigned.
    await compile_custom_marker_defs(this.model.defs)
    for (const [kind, component] of this._components.entries()) {
      component.data = this._prepared.components[kind]
      if (component.view instanceof ScatterView) {
        component.view.marker_owner = {model: this.model, rows: component.data.rows}
      }
      const base = this.base_glyph != null && this._is_inherited("geometry") ? this.base_glyph._components[kind].view : component.view
      component.view.set_base_glyph(base)
      // Each handler owns its materialized columns. The renderer's source is never edited.
      component.source.data = component.data.data
      this._component_columns(component, false)
      await component.view.set_data(component.source, IndexSet.all_set(component.data.rows.length))
    }
  }

  override set_visuals(source: IndexedDataSource, indices: Indices): void {
    super.set_visuals(source, indices)
    for (const component of this._components) {
      this._component_columns(component, true)
      component.view.set_visuals(component.source, IndexSet.all_set(component.data.rows.length))
      component.view.after_visuals()
    }
  }

  override async after_lazy_visuals(): Promise<void> {
    await Promise.all(this._components.map(({view}) => view.after_lazy_visuals()))
  }

  protected override _map_data(): void {
    this._point_anchors = null
    for (const {view} of this._components) {
      view.map_data()
    }
  }

  private _visit_paths(i: number, screen: boolean, visit: PathVisitor): boolean {
    const commands = this._prepared.commands[i] ?? []
    for (let k = 0, n = commands.length; k < n; k++) {
      const {kind, start, end} = commands[k]
      const component = this._components[kind]
      for (let j = start; j < end; j++) {
        if (!component.visit(j, screen, visit)) {
          return false
        }
      }
    }
    return true
  }

  screen_coordinates(i: number): number[][] {
    const result: number[][] = []
    this._visit_paths(i, true, (x, y, start, end) => {
      result.push(interleave_coordinates(x, y, start, end))
      return true
    })
    return result
  }

  screen_path(i: number): PathSegment[] {
    const {view} = this._components[LINE]
    assert(view instanceof MultiLineView)
    const result: PathSegment[] = []
    for (const {kind, start, end} of this._prepared.commands[i] ?? []) {
      if (kind != LINE) {
        continue
      }
      for (let j = start; j < end; j++) {
        // Track the line part so markings keep their place among other collection members.
        for (const segment of view.screen_path(j)) {
          segment.index = j
          result.push(segment)
        }
      }
    }
    return result
  }

  protected _index_data(index: SpatialIndex): void {
    for (let i = 0, n = this.data_size; i < n; i++) {
      index_paths(index, (visit) => this._visit_paths(i, false, visit))
    }
  }

  protected override _mask_data(): Indices {
    const result = new IndexSet(this.data_size)
    for (const {view, data} of this._components) {
      if (data.rows.length != 0) {
        for (const i of view.mask_data()) {
          result.set(data.rows[i])
        }
      }
    }
    return result
  }

  private *_batches(indices: Int32Array): Iterable<{component: Component, indices: Int32Array}> {
    // Batch consecutive types only, preserving feature and collection stacking order.
    let kind = -1
    let members: number[] = []
    for (const i of indices) {
      for (const command of this._prepared.commands[i] ?? []) {
        if (kind != command.kind && members.length != 0) {
          yield {component: this._components[kind], indices: Int32Array.from(members)}
          members = []
        }
        kind = command.kind
        for (let j = command.start; j < command.end; j++) {
          members.push(j)
        }
      }
    }
    if (members.length != 0) {
      yield {component: this._components[kind], indices: Int32Array.from(members)}
    }
  }

  protected _paint(ctx: Context2d, indices: Int32Array): void {
    for (const {component, indices: members} of this._batches(indices)) {
      if (component.view instanceof MultiLineView && this.path_markings.size != 0) {
        // Place markings once per feature and paint only the parts in this batch.
        const {rows} = component.data
        for (let k = 0, n = members.length; k < n;) {
          const first = members[k]
          const row = rows[first]
          do {
            k++
          } while (k < n && rows[members[k]] == row)
          const last = members[k-1]
          paint_line_path(ctx, this.visuals.line, row, this.screen_path(row), this.path_markings.values(),
            this._path_marking_insets(row), ({index}) => first <= index && index <= last)
        }
      } else {
        component.view.paint_canvas(ctx, members)
      }
    }
  }

  draw_geometry(indices: Int32Array, transform: Transform): void {
    for (const {component, indices: members} of this._batches(indices)) {
      assert(component.view.has_webgl())
      component.view.glglyph.draw(members, component.view.base_glyph ?? component.view, transform)
    }
  }

  override hit_test(geometry: HitTestGeometry): hittest.HitTestResult {
    this._point_anchors = null
    return super.hit_test(geometry)
  }

  protected override _hit_point(geometry: HitTestPoint): Selection {
    const anchors = new Map<number, [number, number]>()
    // Reuse this point query without repeating component hit tests for hover anchors.
    this._point_anchors = {sx: geometry.sx, sy: geometry.sy, anchors}
    for (const {view, data} of this._components) {
      if (view instanceof MultiLineView) {
        const point = {x: geometry.sx, y: geometry.sy}
        const {hit_dilation} = view.model
        let shortest = Infinity
        for (const row of this._prepared.line_rows) {
          const threshold = min(shortest, path_hit_threshold(this.line_width.get(row), hit_dilation))
          const hit = hit_line_path(point, row, this.screen_path(row), threshold, hit_dilation,
            this.path_markings.values(), this._path_marking_insets(row))
          if (hit != null) {
            shortest = hit.distance
            if (!anchors.has(row)) {
              anchors.set(row, [hit.anchor.x, hit.anchor.y])
            }
          }
        }
        continue
      }
      const hits = view.hit_test(geometry)
      for (const i of hits?.indices ?? []) {
        const row = data.rows[i]
        if (!anchors.has(row)) {
          anchors.set(row, view.scenterxy(i, geometry.sx, geometry.sy))
        }
      }
    }
    return Selection.create({indices: sorted(anchors.keys())})
  }

  protected override _hit_span(geometry: SpanGeometry): Selection {
    const {direction} = geometry
    const value = direction == "h" ? geometry.sx : geometry.sy
    const markings = [...this.path_markings.values()]
    const indices = this._prepared.line_rows.filter((row) => {
      const path = this.screen_path(row)
      const {start, end} = this._path_marking_insets(row)
      return path_hits_span(trim_path(path, start, end), direction, value) ||
        markings.some((marking) => path_marking_hits_span(marking, row, path, direction, value) != null)
    })
    return Selection.create({indices})
  }

  protected override _hit_poly(geometry: HitTestPoly): Selection {
    const xs = this.renderer.xscale.v_invert(geometry.sx)
    const ys = this.renderer.yscale.v_invert(geometry.sy)
    const [x0, x1, y0, y1] = minmax2(xs, ys)
    const indices = hittest.hit_test_polygon_vertices(
      this.index.indices({x0, x1, y0, y1}), geometry, (i, visit) => this._visit_paths(i, true, visit),
    )
    return Selection.create({indices})
  }

  protected override _hit_rect(geometry: HitTestRect): Selection {
    const {greedy = false} = geometry
    const selection = this._hit_poly(hittest.rect_to_poly(geometry))
    // A partial marking hit must still respect non-greedy whole-feature selection.
    if (!greedy || this.path_markings.size == 0) {
      return selection
    }
    const indices = new Set(selection.indices)
    for (const row of this._prepared.line_rows) {
      const path = this.screen_path(row)
      for (const marking of this.path_markings.values()) {
        if (path_marking_hits_rect(marking, row, path, geometry) != null) {
          indices.add(row)
          break
        }
      }
    }
    return Selection.create({indices: sorted(indices)})
  }

  scenterxy(i: number, sx: number, sy: number): [number, number] {
    const cached = this._point_anchors
    if (cached != null && cached.sx == sx && cached.sy == sy) {
      const point = cached.anchors.get(i)
      if (point != null) {
        return point
      }
    }
    let center: [number, number] = [sx, sy]
    this._visit_paths(i, true, (x, y, start, end) => {
      return visit_ring_ranges(x, y, (ring_start, ring_end) => {
        center = ring_center(x, y, ring_start, ring_end) ?? [sx, sy]
        return false
      }, start, end)
    })
    return center
  }

  override draw_legend_for_index(ctx: Context2d, bbox: Rect, index: number): void {
    const command = this._prepared.commands[index]?.find(({start, end}) => end > start)
    if (command != null) {
      this._components[command.kind].view.draw_legend_for_index(ctx, bbox, command.start)
    } else if (this.model.geometry_types.length == 1 && this.model.geometry_types[0] == "line") {
      generic_line_vector_legend(this.visuals, ctx, bbox, index)
    } else if (this.model.geometry_types.length == 1 && this.model.geometry_types[0] == "polygon") {
      generic_area_vector_legend(this.visuals, ctx, bbox, index)
    }
  }
}

export namespace Geometry {
  export type MarkerData = CustomMarkerArgs & {
    /** Original source row, shared by all markers in a feature. Use i for drawing. */
    feature_index: number
  }
  export type Attrs = p.AttrsOf<Props>
  export type Props = Glyph.Props & {
    geometry: GeometrySpec
    geometry_types: p.Property<GeometryFamily[]>
    size: p.ScreenSizeSpec
    angle: p.AngleSpec
    marker: p.MarkerSpec
  } & Mixins & CustomMarkerDefs<Geometry, MarkerData> & SupportsPathMarking
  export type Mixins = LineVector & FillVector & HatchVector
  export type Visuals = Glyph.Visuals & {line: visuals.LineVector, fill: visuals.FillVector, hatch: visuals.HatchVector}
  export type Data = p.GlyphDataOf<Props>
}

export interface Geometry extends Geometry.Attrs {}

export class Geometry extends Glyph {
  declare properties: Geometry.Props
  declare __view_type__: GeometryView

  static {
    this.prototype.default_view = GeometryView
    this.define<Geometry.Props>(({List}) => ({
      geometry: [ GeometrySpec, {value: null} ],
      geometry_types: [ List(GeometryFamily), [...GeometryFamily] ],
      size: [ p.ScreenSizeSpec, {value: 8} ],
      angle: [ p.AngleSpec, {value: 0} ],
      marker: [ p.MarkerSpec, {value: "circle"} ],
      ...custom_marker_defs<Geometry, Geometry.MarkerData>(),
    }))
    this.mixins<Geometry.Mixins>([LineVector, FillVector, HatchVector])
    this.define<SupportsPathMarking>(SupportsPathMarking)
  }
}
