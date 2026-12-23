import type {HasProps, HasPropsClass, ModelAttrs} from "core/has_props"
import {check_2_segments_intersect} from "core/hittest"
import type * as p from "core/properties"
import type {Arrayable, Data} from "core/types"
import {zip} from "core/util/array"
import type {NDArray} from "core/util/ndarray"
import {get_array_item, get_row, is_NDArray} from "core/util/ndarray"
import {dict} from "core/util/object"
import {SpatialIndex} from "core/util/spatial"
import {isArrayable, isArrayableOf, isInteger, isNumber, isPlainObject, isString} from "core/util/types"
import type {Index} from "core/util/templating"
import {gather_values} from "../expressions/indexed_lookup"
import {ColumnDataSource} from "./column_data_source"
import {IndexedDataSource} from "./indexed_data_source"

const {min, max} = Math
const invalid_vertex_id = "mesh vertex IDs must be strings or integers in the JavaScript safe integer range"

export namespace MeshDataSource {
  export type Attrs = p.AttrsOf<Props>

  export type Columns = {[key: string]: Arrayable | undefined}
  export type VertexID = string | number
  export type EdgeIntersection = {a: number, b: number, x: number, y: number, t: number, u: number}
  export type CellRecord = {[key: string]: unknown}
  export type CellWithAttrs = [Arrayable<VertexID>, CellRecord]
  export type Vertices = IndexedDataSource | Columns | Arrayable<Arrayable<number>> | NDArray
  export type Cells = IndexedDataSource | Columns | Arrayable<Arrayable<VertexID> | CellRecord | CellWithAttrs> | Arrayable<VertexID>
  export type Init = Omit<Partial<Attrs>, "vertices" | "cells"> & {vertices?: Vertices, cells?: Cells}

  export type Props = IndexedDataSource.Props & {
    vertices: p.Property<IndexedDataSource>
    cells: p.Property<IndexedDataSource>
    connectivity_field: p.Property<string>
    vertex_id_field: p.Property<string | null>
    invalid_references: p.Property<"error" | "omit">
    x_field: p.Property<string>
    y_field: p.Property<string>
    z_field: p.Property<string>
  }
}

export interface MeshDataSource extends MeshDataSource.Attrs {}

const coordinate_fields = ["xs", "ys", "zs"] as const
type CoordinateField = typeof coordinate_fields[number]

function edge_key(a: number, b: number): string {
  return a < b ? `${a},${b}` : `${b},${a}`
}

function cell_edge(rows: number[], i: number): {a: number, b: number, key: string | null} {
  const a = rows[i], b = rows[(i + 1) % rows.length]
  return {a, b, key: a != b ? edge_key(a, b) : null}
}

function mesh_field(source: IndexedDataSource, name: string, mode: "required" | "optional" = "required"): Arrayable | null {
  const values = source.get_field(name)
  if (values?.length == 0) {
    // Web sources return [] for absent columns. Accept placeholders for
    // required fields only while the source is waiting for its first columns.
    const fields = source.fields()
    if (!fields.includes(name) && (fields.length != 0 || mode == "optional")) {
      return null
    }
  }
  return values
}

function columns_source(columns: MeshDataSource.Columns): ColumnDataSource {
  const data: Data = {}
  for (const [field, values] of Object.entries(columns)) {
    if (values == null) {
      throw new Error(`mesh field '${field}' has an invalid value`)
    }
    dict(data).set(field, values)
  }
  return ColumnDataSource.create({data})
}

function vertex_source(vertices: MeshDataSource.Vertices, attrs: MeshDataSource.Init): IndexedDataSource {
  if (vertices instanceof IndexedDataSource) {
    return vertices
  }
  if (isPlainObject(vertices)) {
    return columns_source(vertices as MeshDataSource.Columns)
  }

  const {x_field = "x", y_field = "y", z_field = "z", vertex_id_field} = attrs
  if (new Set([x_field, y_field, z_field]).size != 3) {
    throw new Error("mesh coordinate field names must be distinct for vertex arrays")
  }

  const rows: Arrayable<unknown> = (() => {
    if (is_NDArray(vertices)) {
      if (vertices.dimension != 2 || ![2, 3].includes(vertices.shape[1])) {
        throw new Error("mesh vertices must be an (n, 2) or (n, 3) array")
      }
      return Array.from({length: vertices.shape[0]}, (_, row) => get_row(vertices, row))
    }
    return vertices
  })()

  const x: number[] = []
  const y: number[] = []
  const z: number[] = []
  let dimension: number | null = is_NDArray(vertices) ? vertices.shape[1] : null
  for (const vertex of rows) {
    if (!isArrayable(vertex)) {
      throw new Error("mesh vertices must contain coordinate sequences")
    }
    if (vertex.length != 2 && vertex.length != 3) {
      throw new Error("mesh vertices must have two or three coordinates")
    }
    if (dimension != null && dimension != vertex.length) {
      throw new Error("mesh vertices must have a consistent coordinate dimension")
    }
    if (!isArrayableOf(vertex, isNumber)) {
      throw new Error("mesh vertex coordinates must be numbers")
    }
    dimension = vertex.length
    x.push(vertex[0])
    y.push(vertex[1])
    if (vertex.length == 3) {
      z.push(vertex[2])
    }
  }
  const data: Data = {[x_field]: x, [y_field]: y}
  if (dimension == 3) {
    dict(data).set(z_field, z)
  }
  if (rows.length == 0 && vertex_id_field != null) {
    dict(data).set(vertex_id_field, [])
  }
  return ColumnDataSource.create({data})
}

function is_vertex_id(value: unknown): value is MeshDataSource.VertexID {
  return isString(value) || Number.isSafeInteger(value)
}

function cell_source(cells: MeshDataSource.Cells, connectivity_field: string, by_id: boolean): IndexedDataSource {
  if (cells instanceof IndexedDataSource) {
    return cells
  }
  if (isPlainObject(cells) && !is_NDArray(cells)) {
    return columns_source(cells as MeshDataSource.Columns)
  }

  const valid_reference: (value: unknown) => value is MeshDataSource.VertexID = by_id ? is_vertex_id : isInteger
  const invalid_reference = by_id ? "mesh connectivity must contain sequences of string or safe integer vertex IDs"
    : "mesh connectivity must contain sequences of integer vertex indices"
  const checked_cell = (cell: unknown): Arrayable<MeshDataSource.VertexID> => {
    if ((is_NDArray(cell) && cell.dimension != 1) || !isArrayableOf(cell, valid_reference)) {
      throw new Error(invalid_reference)
    }
    return cell
  }
  let connectivity: Arrayable<unknown>
  if (is_NDArray(cells)) {
    if (cells.dimension != 1 && cells.dimension != 2) {
      throw new Error("dense mesh connectivity must be a one- or two-dimensional array")
    }
    const [rows] = cells.shape
    if (cells.dimension == 2) {
      connectivity = Array.from({length: rows}, (_, row) => get_row(cells, row))
    } else {
      connectivity = rows == 0 ? [] : [cells]
    }
  } else {
    const items = Array.from(cells as Arrayable<unknown>)
    const is_record = (cell: unknown): boolean => {
      return isPlainObject(cell) || (
        isArrayable(cell) && cell.length == 2 && isArrayable(cell[0]) && isPlainObject(cell[1])
      )
    }
    if (items.some(is_record)) {
      if (!items.every(is_record)) {
        throw new Error("mesh cells cannot mix connectivity sequences and cell records")
      }

      const records = items.map((cell) => {
        if (isPlainObject(cell)) {
          if (!Object.hasOwn(cell, connectivity_field)) {
            throw new Error(`mesh cell records must define the '${connectivity_field}' connectivity field`)
          }
          return {...cell}
        }

        const [indices, attrs] = cell as MeshDataSource.CellWithAttrs
        if (Object.hasOwn(attrs, connectivity_field)) {
          throw new Error(`mesh cell attributes cannot contain the reserved '${connectivity_field}' field`)
        }
        return {[connectivity_field]: indices, ...attrs}
      })
      const fields = new Set(records.flatMap((record) => Object.keys(record)))
      const data: Data = {}
      for (const field of fields) {
        dict(data).set(field, records.map((record) => dict(record).get(field) ?? null))
      }
      data[connectivity_field] = Array.from(data[connectivity_field], (cell) => Array.from(checked_cell(cell)))
      return ColumnDataSource.create({data})
    }

    connectivity = items.length != 0 && items.every(valid_reference) ? [cells] : items
  }
  return ColumnDataSource.create({data: {[connectivity_field]: Array.from(connectivity, checked_cell)}})
}

/** A cell-indexed source containing shared vertices and mesh connectivity. */
export class MeshDataSource extends IndexedDataSource {
  declare properties: MeshDataSource.Props

  private _coordinates: Partial<Record<CoordinateField, unknown[][]>> = {}
  private _geometry: Arrayable | null = null
  private _resolved_indices: Arrayable | null = null
  private _edge_cells: Map<string, number[]> | null = null
  private _cell_index: SpatialIndex | null = null

  static override create<T extends MeshDataSource>(
    this: HasPropsClass<T>, attrs?: MeshDataSource.Init,
  ): T
  static override create<T extends HasProps>(
    this: HasPropsClass<T>, attrs?: ModelAttrs<T>,
  ): T
  static override create<T extends HasProps>(
    this: HasPropsClass<T>, attrs: MeshDataSource.Init | ModelAttrs<T> = {},
  ): T {
    return super.create<T>(attrs as ModelAttrs<T>)
  }

  protected constructor(attrs: MeshDataSource.Init = {}) {
    const normalized = {...attrs}
    super(normalized)
    // Deferred deserialization supplies both child sources after allocation.
    if (this.is_deferred) {
      return
    }

    const {
      vertices: raw_vertices, cells: raw_cells, connectivity_field = "vertices", vertex_id_field = null, ...rest
    } = attrs
    const vertices = vertex_source(raw_vertices ?? [], attrs)
    const cells = cell_source(raw_cells ?? {[connectivity_field]: []}, connectivity_field, vertex_id_field != null)
    const selected = rest.selected ?? cells.selected
    const selection_policy = rest.selection_policy ?? cells.selection_policy
    Object.assign(normalized, {connectivity_field, vertex_id_field, vertices, cells, selected, selection_policy})
  }

  static {
    this.define<MeshDataSource.Props>(({Enum, Nullable, Ref, Str}) => ({
      vertices:           [ Ref(IndexedDataSource), () => ColumnDataSource.create({data: {x: [], y: []}}), {readonly: true} ],
      cells:              [ Ref(IndexedDataSource), () => ColumnDataSource.create({data: {vertices: []}}), {readonly: true} ],
      connectivity_field: [ Str, "vertices" ],
      vertex_id_field:    [ Nullable(Str), null ],
      invalid_references: [ Enum("error", "omit"), "error" ],
      x_field:            [ Str, "x" ],
      y_field:            [ Str, "y" ],
      z_field:            [ Str, "z" ],
    }))
  }

  override connect_signals(): void {
    // Mesh consumers already listen to change as well as child data events.
    this._connect_explicit_data_changes(() => {
      this._invalidate()
      this._clear_watchers()
    })
    super.connect_signals()
    this.on_change([
      this.properties.connectivity_field,
      this.properties.vertex_id_field,
      this.properties.invalid_references,
      this.properties.x_field,
      this.properties.y_field,
      this.properties.z_field,
    ], () => this._invalidate())
    for (const source of [this.vertices, this.cells]) {
      // Respect sources that report record changes exclusively through data_changed.
      if (source.data_change_signals.includes(source.change)) {
        this.connect(source.change, () => {
          this._invalidate()
          this.data_changed.emit({structural: true})
        })
      }
    }
    this.connect(this.vertices.data_changed, (change) => {
      this._invalidate()
      this.data_changed.emit({structural: change.structural})
    })
    this.connect(this.cells.data_changed, (change) => {
      this._invalidate()
      this.data_changed.emit({indices: change.indices, structural: change.structural})
    })
  }

  get_length(): number | null {
    return this.cells.get_length()
  }

  private _invalidate(): void {
    this._coordinates = {}
    this._geometry = null
    this._resolved_indices = null
    this._edge_cells = null
    this._cell_index = null
  }

  override get_index_field(name: string, target: IndexedDataSource): Arrayable | null {
    if (name != this.connectivity_field || target != this.vertices) {
      return super.get_index_field(name, target)
    }
    if (this._resolved_indices != null) {
      return this._resolved_indices
    }
    const indices = mesh_field(this.cells, name)
    if (indices == null) {
      return null
    }
    if (is_NDArray(indices) && indices.dimension != 1 && indices.dimension != 2) {
      throw new Error("mesh connectivity must contain one-dimensional sequences")
    }
    const length = is_NDArray(indices) ? indices.shape[0] : indices.length
    const vertex_length = this.vertices.get_length()
    const rows = this.vertex_id_field == null ? null : this._vertex_rows(this.vertex_id_field)
    this._resolved_indices = Array.from({length}, (_, i) => {
      const cell = get_array_item(indices, i)
      if (!isArrayable(cell) || (is_NDArray(cell) && cell.dimension != 1)) {
        throw new Error("mesh connectivity must contain sequences of vertex IDs or indices")
      }

      const resolved = Array.from(cell, (value) => {
        if (rows == null) {
          if (!isInteger(value)) {
            throw new Error("mesh connectivity indices must be integers")
          }
          return value
        }
        if (!is_vertex_id(value)) {
          throw new Error(invalid_vertex_id)
        }
        const index = rows.get(value)
        if (index == null && this.invalid_references == "error") {
          throw new Error(`unknown mesh vertex ID '${value}' in cell ${i}`)
        }
        return index
      })
      // An ID can exist before its coordinate columns have caught up.
      for (const index of resolved) {
        if (index == null) {
          return []
        }
        if (index < 0 || (vertex_length != null && index >= vertex_length)) {
          if (this.invalid_references == "error") {
            throw new Error(`mesh connectivity index ${index} is out of bounds`)
          }
          return []
        }
      }
      return resolved
    })
    return this._resolved_indices
  }

  private _connectivity(): number[][] {
    const rows = this.get_index_field(this.connectivity_field, this.vertices)
    if (rows == null) {
      throw new Error(`unknown connectivity field '${this.connectivity_field}' in ${this.cells}`)
    }
    return rows as number[][]
  }

  /** A copy of the vertex row indices for each cell in the mesh. */
  vertex_indices(): number[][]
  /** A copy of one cell's vertex row indices in connectivity order. */
  vertex_indices(cell: number): number[]
  vertex_indices(cell?: number): number[][] | number[] {
    const rows = this._connectivity()
    if (cell == null) {
      return rows.map((row) => row.slice())
    }
    if (!isInteger(cell) || cell < 0 || cell >= rows.length) {
      throw new RangeError(`unknown mesh cell ${cell}`)
    }
    return rows[cell].slice()
  }

  /** Yield each undirected edge once, in the direction first encountered. */
  *edges(): IterableIterator<[number, number]> {
    yield* this._edges(this._connectivity())
  }

  private *_edges(cells: Iterable<number[]>): IterableIterator<[number, number]> {
    const seen = new Set<string>()
    for (const rows of cells) {
      for (let i = 0, n = rows.length; i < n; i++) {
        const {a, b, key} = cell_edge(rows, i)
        if (key != null && !seen.has(key)) {
          seen.add(key)
          yield [a, b]
        }
      }
    }
  }

  /** Return the distinct cell rows sharing the undirected edge between vertex rows a and b. */
  edge_cells(a: number, b: number): number[] {
    if (this._edge_cells == null) {
      const index = new Map<string, number[]>()
      for (const [cell, rows] of this._connectivity().entries()) {
        for (let i = 0, n = rows.length; i < n; i++) {
          const {key} = cell_edge(rows, i)
          if (key == null) {
            continue
          }
          const cells = index.get(key)
          // A cell can traverse the same edge more than once.
          if (cells == null) {
            index.set(key, [cell])
          } else if (cells.at(-1) != cell) {
            cells.push(cell)
          }
        }
      }
      this._edge_cells = index
    }
    return this._edge_cells.get(edge_key(a, b))?.slice() ?? []
  }

  // Index cells directly from connectivity so we don't need a table of all unique edges.
  private _index_cells(cells: number[][], xs: Arrayable<number>, ys: Arrayable<number>): SpatialIndex {
    const index = new SpatialIndex(cells.length)
    for (const rows of cells) {
      let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity
      for (const i of rows) {
        const x = xs[i], y = ys[i]
        if (isFinite(x) && isFinite(y)) {
          x0 = min(x0, x)
          y0 = min(y0, y)
          x1 = max(x1, x)
          y1 = max(y1, y)
        }
      }
      index.add_rect(x0, y0, x1, y1)
    }
    index.finish()
    return index
  }

  /**
   * Intersect a finite segment in data coordinates with each unique mesh edge.
   * Results include endpoints, ordered by fraction t along the query segment.
   * The fraction u runs from vertex row a to b. At a shared vertex, each
   * non-collinear incident edge gives a separate result.
   */
  edge_intersections(x0: number, y0: number, x1: number, y1: number): MeshDataSource.EdgeIntersection[] {
    const xs = this._coordinate_values(this.x_field)
    const ys = this._coordinate_values(this.y_field)
    const cells = this._connectivity()
    const index = this._cell_index ??= this._index_cells(cells, xs, ys)
    // Source order preserves the direction of shared edges and the order of tied hits.
    const candidates = index.indices_for_segment(x0, y0, x1, y1)
    const results: MeshDataSource.EdgeIntersection[] = []
    for (const [a, b] of this._edges(candidates.select(cells))) {
      const {hit, x, y, t, u} = check_2_segments_intersect(x0, y0, x1, y1, xs[a], ys[a], xs[b], ys[b], "closed")
      if (hit) {
        results.push({a, b, x, y, t, u})
      }
    }
    return results.sort((left, right) => left.t - right.t)
  }

  private _vertex_rows(id_field: string): Map<MeshDataSource.VertexID, number> {
    const ids = mesh_field(this.vertices, id_field)
    if (ids == null) {
      throw new Error(`unknown vertex ID field '${id_field}'`)
    }
    if (is_NDArray(ids) && ids.dimension != 1) {
      throw new Error(`mesh vertex ID field '${id_field}' must be one-dimensional`)
    }
    const rows = new Map<MeshDataSource.VertexID, number>()
    for (let i = 0, n = ids.length; i < n; i++) {
      const id = ids[i]
      if (!is_vertex_id(id)) {
        throw new Error(invalid_vertex_id)
      }
      if (rows.has(id)) {
        throw new Error(`duplicate mesh vertex ID '${id}' at row ${i}`)
      }
      rows.set(id, i)
    }
    return rows
  }

  private _coordinate_values(field: string): Arrayable<number> {
    const values = mesh_field(this.vertices, field)
    if (values == null) {
      throw new Error(`unknown mesh coordinate field '${field}'`)
    }
    return values
  }

  private _coordinate_field(name: CoordinateField): unknown[][] | null {
    const cached = this._coordinates[name]
    if (cached != null) {
      return cached
    }
    const values = name == "zs" ? mesh_field(this.vertices, this.z_field, "optional")
                                : this._coordinate_values(name == "xs" ? this.x_field : this.y_field)
    if (values == null) {
      return null
    }
    const indices = this._connectivity()
    // Resolved indices contain one sequence per cell, so gather returns one row per cell.
    const result = gather_values(values, indices) as unknown[][]
    this._coordinates[name] = result
    return result
  }

  private _geometry_field(): Arrayable {
    if (this._geometry != null) {
      return this._geometry
    }
    const xs = this._coordinate_field("xs") ?? []
    const ys = this._coordinate_field("ys") ?? []
    const zs = this._coordinate_field("zs")
    this._geometry = Array.from({length: min(xs.length, ys.length)}, (_, i) => {
      // Each axis was gathered with the same connectivity, so the rows have equal lengths.
      const cell_xs = xs[i]
      const cell_ys = ys[i]
      const cell_zs = zs?.[i]
      const ring = cell_zs == null ? zip(cell_xs, cell_ys) : zip(cell_xs, cell_ys, cell_zs)
      return {type: "Polygon", coordinates: [ring]}
    })
    return this._geometry
  }

  get_field(name: string): Arrayable | null {
    if (name == "geometry") {
      return this._geometry_field()
    }
    const coordinate = coordinate_fields.find((field) => field == name)
    return coordinate != null ? this._coordinate_field(coordinate) : this.cells.get_field(name)
  }

  get_record(index: Index): {[key: string]: unknown} {
    const i = isNumber(index) ? index : index.index
    const result = {...this.cells.get_record(index)}
    result.geometry = this._geometry_field()[i]
    for (const name of coordinate_fields) {
      const values = this._coordinate_field(name)
      if (values == null) {
        delete result[name]
      } else {
        result[name] = values[i]
      }
    }
    return result
  }

  fields(): string[] {
    const fields = new Set([...this.cells.fields(), "geometry", ...coordinate_fields])
    if (mesh_field(this.vertices, this.z_field, "optional") == null) {
      fields.delete("zs")
    }
    return [...fields]
  }
}
