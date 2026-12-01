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
import type {Scale} from "../../scales/scale"
import {ColumnarDataSource} from "../../sources/columnar_data_source"
import type {GlyphRenderer} from "../../renderers/glyph_renderer"
import {GestureTool, GestureToolView} from "../gestures/gesture_tool"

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

  _drag_points(ev: UIEvent, renderers: GlyphRenderer<XYGlyph>[], dim: Dimensions = "both"): void {
    if (this._basepoint == null) {
      return
    }
    const [bx, by] = this._basepoint

    let dsx = ev.sx - bx
    let dsy = ev.sy - by

    const move_x = dim == "width" || dim == "both"
    const move_y = dim == "height" || dim == "both"
    const {x0, x1, y0, y1} = this.plot_view.frame.bbox

    type Target = {
      cds: ColumnarDataSource
      x_scale: Scale
      y_scale: Scale
      xcol: number[] | null
      ycol: number[] | null
    }

    const targets: Target[] = []
    for (const renderer of renderers) {
      const renderer_view = this.plot_view.views.find_one(renderer)
      if (renderer_view == null) {
        continue
      }
      const {x_scale, y_scale} = renderer_view.coordinates
      // Type once dataspecs are typed
      const {glyph} = renderer
      const cds = this._data_source(renderer)
      const data = dict(cds.data)
      const xkey = isField(glyph.x) ? glyph.x.field : null
      const ykey = isField(glyph.y) ? glyph.y.field : null
      const xcol = xkey != null && move_x ? (data.get(xkey) ?? []) as number[] : null
      const ycol = ykey != null && move_y ? (data.get(ykey) ?? []) as number[] : null
      targets.push({cds, x_scale, y_scale, xcol, ycol})
    }

    // Limit the movement so that no selected point can leave the frame. This
    // keeps points from being clipped away, and (together with only consuming
    // the applied movement below) keeps them aligned with the cursor when it
    // returns from outside of the frame. A point that is already outside of
    // the frame is still free to move back in.
    for (const {x_scale, y_scale, xcol, ycol, cds} of targets) {
      for (const index of cds.selected.indices) {
        if (xcol != null) {
          const sx = x_scale.compute(xcol[index])
          if (isFinite(sx)) {
            dsx = Math.min(Math.max(dsx, Math.min(x0 - sx, 0)), Math.max(x1 - sx, 0))
          }
        }
        if (ycol != null) {
          const sy = y_scale.compute(ycol[index])
          if (isFinite(sy)) {
            dsy = Math.min(Math.max(dsy, Math.min(y0 - sy, 0)), Math.max(y1 - sy, 0))
          }
        }
      }
    }

    for (const {cds, x_scale, y_scale, xcol, ycol} of targets) {
      for (const index of cds.selected.indices) {
        if (xcol != null) {
          xcol[index] = x_scale.invert(x_scale.compute(xcol[index]) + dsx)
        }
        if (ycol != null) {
          ycol[index] = y_scale.invert(y_scale.compute(ycol[index]) + dsy)
        }
      }
      cds.change.emit()
    }

    this._basepoint = [bx + dsx, by + dsy]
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
