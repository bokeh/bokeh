import type {PlotMapping} from "../../coordinates/plot_mapping"
import {require_separable_coordinates} from "../../coordinates/compatibility"
import type {XYPlotView} from "../../plots/xy_plot_canvas"
import type * as p from "core/properties"
import {isField} from "core/vectorization"
import type {PointGeometry} from "core/geometry"
import type {UIEvent, MoveEvent} from "core/ui_events"
import type {Dimensions, SelectionMode} from "core/enums"
import type {Dict} from "core/types"
import {includes, sorted} from "core/util/array"
import {dict} from "core/util/object"
import {isArray} from "core/util/types"
import {unreachable} from "core/util/assert"
import type {Glyph} from "../../glyphs/glyph"
import type {XYGlyph} from "../../glyphs/xy_glyph"
import {ColumnarDataSource} from "../../sources/columnar_data_source"
import type {GlyphRenderer} from "../../renderers/glyph_renderer"
import {GestureTool, GestureToolView} from "../gestures/gesture_tool"

const {min, max} = Math

export type Compute = (x: number) => number
export type Invert = (sx: number) => number

// Moves the interval [lo, hi] by `d` pixels, given the compute and invert
// functions of a scale. Returns null if the result is not finite (e.g. values
// <= 0 on a log axis).
export function shift_interval(compute: Compute, invert: Invert, lo: number, hi: number, d: number): [number, number] | null {
  const new_lo = invert(compute(lo) + d)
  const new_hi = invert(compute(hi) + d)
  return isFinite(new_lo) && isFinite(new_hi) ? [new_lo, new_hi] : null
}

// Moves a single value by `d` pixels, or keeps it if the result is not finite.
export function shift_value(compute: Compute, invert: Invert, value: number, d: number): number {
  const new_value = invert(compute(value) + d)
  return isFinite(new_value) ? new_value : value
}

export abstract class EditToolView extends GestureToolView<XYPlotView> {
  declare model: EditTool

  override connect_signals(): void {
    super.connect_signals()
    this.on_transitive_change(this.model.property("renderers"), () => this.plot_view.model.validate_tool(this.model), {
      signals: (renderer) => [renderer.property("coordinates").change],
      on_replace: null,
    })
  }

  _basepoint: [number, number] | null
  _drag_start: [number, number] | null = null
  _last_basepoint: [number, number] | null = null
  _mouse_in_frame: boolean = true

  protected _select_mode(ev: UIEvent): SelectionMode {
    const {shift, ctrl} = ev.modifiers

    if (!shift && !ctrl) {
      return "replace"
    } else if (shift && !ctrl) {
      return "append"
    } else if (!shift && ctrl) {
      return "intersect"
    } else if (shift && ctrl) {
      return "subtract"
    } else {
      unreachable()
    }
  }

  override _move_enter(_e: MoveEvent): void {
    this._mouse_in_frame = true
  }

  override _move_exit(_e: MoveEvent): void {
    this._mouse_in_frame = false
  }

  // Returns the renderer to draw with. A tool can be shared between plots, thus
  // prefer the first renderer that belongs to the plot of this view.
  protected _draw_renderer<T extends GlyphRenderer>(renderers: T[]): T {
    return renderers.find((renderer) => this.plot_view.views.find_one(renderer) != null) ?? renderers[0]
  }

  _map_drag(sx: number, sy: number, renderer: GlyphRenderer): [number, number] | null {
    // Maps screen to data coordinates
    const frame = this.plot_view.frame
    if (!frame.bbox.contains(sx, sy)) {
      return null
    }
    const renderer_view = this.plot_view.views.find_one(renderer)
    if (renderer_view == null) {
      return null
    }

    const x = renderer_view.coordinates.x_scale.invert(sx)
    const y = renderer_view.coordinates.y_scale.invert(sy)
    return [x, y]
  }

  _data_source(renderer: GlyphRenderer): ColumnarDataSource {
    const {data_source} = renderer
    if (!(data_source instanceof ColumnarDataSource)) {
      throw new Error(`${this.model} requires a ColumnarDataSource`)
    }
    return data_source
  }

  _delete_selected(renderer: GlyphRenderer): void {
    // Deletes all selected rows in the ColumnDataSource
    const cds = this._data_source(renderer)
    const indices = sorted(cds.selected.indices)
    for (const column of cds.columns()) {
      const values = cds.get_array(column)
      for (let index = 0, n = indices.length; index < n; index++) {
        const ind = indices[index]
        values.splice(ind-index, 1)
      }
    }
    this._emit_cds_changes(cds)
  }

  _pop_glyphs(cds: ColumnarDataSource, num_objects: number): void {
    // Pops rows in the CDS until only num_objects are left
    const columns = cds.columns()
    if (num_objects == 0 || columns.length == 0) {
      return
    }
    const data = dict(cds.data)
    for (const column of columns) {
      let array = cds.get_array(column)
      const drop = array.length-num_objects+1
      if (drop < 1) {
        continue
      }
      if (!isArray(array)) {
        array = Array.from(array)
        data.set(column, array)
      }
      array.splice(0, drop)
    }
  }

  _emit_cds_changes(cds: ColumnarDataSource, redraw: boolean = true, clear: boolean = true, emit: boolean = true): void {
    if (clear) {
      cds.selection_manager.clear()
    }
    if (redraw) {
      cds.change.emit()
    }
    if (emit) {
      const {data} = cds
      cds.setv({data}, {check_eq: false})
    }
  }

  // Returns how far the pointer has moved in screen space since the previous
  // drag event, and advances the base point. Returns null if there is no drag
  // in progress. All tools that move data by dragging use this, so that they
  // behave the same way: the movement is applied in screen space (see below),
  // and the pointer is kept in the frame.
  _drag_delta(ev: UIEvent): [number, number] | null {
    if (this._basepoint == null) {
      return null
    }
    // Every tool assigns a fresh array to `_basepoint` when a drag starts, so
    // a different identity means that this is the first event of a new drag.
    if (this._basepoint !== this._last_basepoint) {
      this._drag_start = this._basepoint
    }
    // A drag that starts outside of the frame (e.g. over the axes) doesn't
    // move anything, as nothing could have been grabbed there.
    if (this._drag_start != null && !this.plot_view.frame.bbox.contains(...this._drag_start)) {
      return null
    }
    const [ox, oy] = this._drag_start ?? this._basepoint

    // Clamp the pointer to the frame, shrunk by a padding, so that a point
    // can't be dragged out of reach. Otherwise the base point would keep
    // following the cursor outside of the frame while the points stay put,
    // leaving them permanently offset from the cursor once it comes back.
    // The allowed range is widened to include the position where the drag
    // started, so grabbing a point inside the padding doesn't make it jump.
    const {x0, x1, y0, y1} = this.plot_view.frame.bbox
    const padding = 5
    const clamp_x = (sx: number) => min(max(sx, min(x0 + padding, ox)), max(x1 - padding, ox))
    const clamp_y = (sy: number) => min(max(sy, min(y0 + padding, oy)), max(y1 - padding, oy))
    const [bx, by] = [clamp_x(this._basepoint[0]), clamp_y(this._basepoint[1])]
    const [sx, sy] = [clamp_x(ev.sx), clamp_y(ev.sy)]

    this._basepoint = [sx, sy]
    this._last_basepoint = this._basepoint
    return [sx - bx, sy - by]
  }

  _drag_points(ev: UIEvent, renderers: GlyphRenderer<XYGlyph>[], dim: Dimensions = "both"): void {
    const delta = this._drag_delta(ev)
    if (delta == null) {
      return
    }
    // Apply the movement in screen space, so that it is correct for
    // non-linear (e.g. log) scales, where a constant data-space delta does
    // not correspond to a constant on-screen displacement.
    const [dsx, dsy] = delta
    for (const renderer of renderers) {
      const renderer_view = this.plot_view.views.find_one(renderer)
      if (renderer_view == null) {
        continue
      }
      const {x_scale, y_scale} = renderer_view.coordinates
      const {s_compute: x_compute, s_invert: x_invert} = x_scale
      const {s_compute: y_compute, s_invert: y_invert} = y_scale
      // Type once dataspecs are typed
      const {glyph} = renderer
      const cds = this._data_source(renderer)
      const data = dict(cds.data)
      const xkey = isField(glyph.x) ? glyph.x.field : null
      const ykey = isField(glyph.y) ? glyph.y.field : null
      for (const index of cds.selected.indices) {
        // Only touch an axis that actually moved, to avoid round-trip drift.
        if (xkey != null && (dim == "width" || dim == "both") && dsx != 0) {
          const column = (data.get(xkey) ?? []) as number[]
          column[index] = shift_value(x_compute, x_invert, column[index], dsx)
        }
        if (ykey != null && (dim == "height" || dim == "both") && dsy != 0) {
          const column = (data.get(ykey) ?? []) as number[]
          column[index] = shift_value(y_compute, y_invert, column[index], dsy)
        }
      }
      cds.change.emit()
    }
  }

  _pad_empty_columns(cds: ColumnarDataSource, coord_columns: (string | null)[]): void {
    // Pad ColumnDataSource non-coordinate columns with default values
    const {inferred_defaults} = cds
    const default_values = dict(cds.default_values)
    const default_overrides = dict(this.model.default_overrides)

    for (const column of cds.columns()) {
      if (!includes(coord_columns, column)) {
        const default_value = (() => {
          if (default_overrides.has(column)) {
            return default_overrides.get(column)
          } else if (default_values.has(column)) {
            return default_values.get(column)
          } else if (inferred_defaults.has(column)) {
            return inferred_defaults.get(column)
          } else {
            return this.model.empty_value
          }
        })()
        cds.get_array(column).push(default_value)
      }
    }
  }

  _select_event<T extends Glyph>(ev: UIEvent, mode: SelectionMode, renderers: GlyphRenderer<T>[]): GlyphRenderer<T>[] {
    // Process selection event on the supplied renderers and return selected renderers
    const frame = this.plot_view.frame
    const {sx, sy} = ev
    if (!frame.bbox.contains(sx, sy)) {
      return []
    }
    const geometry: PointGeometry = {type: "point", sx, sy}
    const selected = []
    for (const renderer of renderers) {
      const sm = renderer.get_selection_manager()
      const cds = this._data_source(renderer)
      const view = this.plot_view.views.find_one(renderer)
      if (view != null) {
        const did_hit = sm.select([view], geometry, true, mode)
        if (did_hit) {
          selected.push(renderer)
        }
        cds.properties.selected.change.emit()
      }
    }
    return selected
  }
}

export namespace EditTool {
  export type Attrs = p.AttrsOf<Props>

  export type Props = GestureTool.Props & {
    default_overrides: p.Property<Dict<unknown>>
    empty_value: p.Property<unknown>
  }
}

export interface EditTool extends EditTool.Attrs {}

export abstract class EditTool extends GestureTool {
  declare properties: EditTool.Props
  declare __view_type__: EditToolView

  override coordinate_error(mapping: PlotMapping): string | null {
    const renderers = this.property("renderers").get_value() as GlyphRenderer[]
    const mappings = [mapping, ...renderers.map((renderer) => renderer.coordinates?.get_mapping(mapping) ?? mapping)]
    for (const target of mappings) {
      const problem = require_separable_coordinates(this, target)
      if (problem != null) {
        return problem
      }
    }
    return null
  }

  static {
    this.define<EditTool.Props>(({Dict, Unknown}) => ({
      default_overrides: [ Dict(Unknown), {} ],
      empty_value: [ Unknown, 0 ],
    }))
  }
}
