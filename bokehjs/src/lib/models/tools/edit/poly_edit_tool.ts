import type {PanEvent, TapEvent, MoveEvent, KeyEvent, UIEvent} from "core/ui_events"
import {isField, isValue} from "core/vectorization"
import {assert} from "core/util/assert"
import {isArray, isArrayable} from "core/util/types"
import type {Arrayable} from "core/types"
import {dict, entries} from "core/util/object"
import {is_equal} from "core/util/eq"
import {GlyphRenderer} from "../../renderers/glyph_renderer"
import {PolyTool, PolyToolView} from "./poly_tool"
import type {EditablePolyGlyph} from "./common"
import type * as p from "core/properties"
import {tool_icon_poly_edit} from "styles/icons.css"
import type {ColumnarDataSource} from "../../sources/columnar_data_source"

export class PolyEditToolView extends PolyToolView {
  declare model: PolyEditTool

  _selected_renderer: GlyphRenderer<EditablePolyGlyph> | null
  _drawing: boolean = false
  _cur_index: number | null = null
  private _edited_source: ColumnarDataSource | null = null
  private _edited_renderer: GlyphRenderer<EditablePolyGlyph> | null = null

  private _edited_row: {x: number[], y: number[], matches: (data: Map<string, Arrayable<unknown>>, index: number) => boolean} | null = null

  private _resolve_edited_row(): boolean {
    const renderer = this._selected_renderer
    const row = this._edited_row
    if (renderer == null || row == null) {
      return false
    }
    const source = this._data_source(renderer)
    const {xs, ys} = renderer.glyph
    const xkey = isField(xs) ? xs.field : null
    const ykey = isField(ys) ? ys.field : null
    const xcolumn = xkey == null ? null : source.get_array(xkey)
    const ycolumn = ykey == null ? null : source.get_array(ykey)
    const n = source.length
    const same_identity = (i: number) => (xcolumn == null || xcolumn[i] === row.x) && (ycolumn == null || ycolumn[i] === row.y)
    if (this._cur_index != null && this._cur_index < n && same_identity(this._cur_index)) {
      return true
    }
    const data = dict(source.data)
    const matches: number[] = []
    for (let i = 0; i < n; i++) {
      if (same_identity(i)) {
        this._cur_index = i
        return true
      }
      // Fresh server coordinates can retain a feature's unique attributes.
      const same = row.matches(data, i)
      if (same) {
        matches.push(i)
      }
    }
    if (matches.length == 1) {
      this._cur_index = matches[0]
      return true
    }
    return false
  }

  private readonly _vertices_changed = () => {
    if (this._selected_renderer != null) {
      if (this._resolve_edited_row()) {
        if (this._drawing || this._basepoint != null) {
          const source = this._data_source(this._selected_renderer)
          const row = this._edited_row!
          const {xs, ys} = this._selected_renderer.glyph
          let changed = false
          for (const [spec, values] of [[xs, row.x], [ys, row.y]] as const) {
            if (isField(spec)) {
              const column = source.get_array<number[]>(spec.field)
              if (column[this._cur_index!] !== values) {
                column[this._cur_index!] = values
                changed = true
              }
            }
          }
          if (changed) {
            source.change.emit()
          }
        } else {
          this._update_vertices(this._selected_renderer)
        }
      } else {
        this._clear_vertices()
      }
    }
  }

  private _watch_vertices(source: ColumnarDataSource | null): void {
    if (this._edited_renderer != null) {
      this.disconnect(this._edited_renderer.properties.data_source.change, this._clear_vertices)
    }
    this._edited_renderer = source == null ? null : this._selected_renderer
    if (this._edited_renderer != null) {
      this.connect(this._edited_renderer.properties.data_source.change, this._clear_vertices)
    }
    if (this._edited_source != null) {
      this.disconnect(this._edited_source.data_changed, this._vertices_changed)
    }
    this._edited_source = source
    if (source != null) {
      this.connect(source.data_changed, this._vertices_changed)
    }
  }

  private _clear_vertices(): void {
    const source = this._edited_source
    this._watch_vertices(null)
    if (source != null) {
      if (this._drawing) {
        this._remove_vertex(source)
      } else if (this._basepoint != null) {
        this._emit_cds_changes(source, true, false)
      }
    }
    this._selected_renderer = null
    this._cur_index = null
    this._edited_row = null
    this._drawing = false
    this._basepoint = null
    if (this.model.vertex_renderer != null) {
      this._hide_vertices()
    }
  }

  override _press(ev: TapEvent): void {
    if (this.model.vertex_renderer == null || !this.model.active) {
      return
    }
    const point = this._map_drag(ev.sx, ev.sy, this.model.vertex_renderer)
    if (point == null) {
      return
    }
    const [x, y] = point

    // Perform hit testing
    const point_cds = this._data_source(this.model.vertex_renderer)
    const selected_vertices = point_cds.selected.indices
    const vertex_selected = this._select_event(ev, "replace", [this.model.vertex_renderer])
    if (this._drawing && vertex_selected.length == 0) {
      point_cds.selected.indices = selected_vertices
      return
    }
    // Type once dataspecs are typed
    const point_glyph = this.model.vertex_renderer.glyph
    const pxkey = isField(point_glyph.x) ? point_glyph.x.field : null
    const pykey = isField(point_glyph.y) ? point_glyph.y.field : null
    if (vertex_selected.length != 0 && this._selected_renderer != null) {
      // Insert a new point after the selected vertex and enter draw mode
      const index = point_cds.selected.indices[0]
      if (this._drawing) {
        this._drawing = false
        point_cds.selection_manager.clear()
      } else {
        point_cds.selected.indices = [index+1]
        if (pxkey != null) {
          point_cds.get_array(pxkey).splice(index+1, 0, x)
        }
        if (pykey != null) {
          point_cds.get_array(pykey).splice(index+1, 0, y)
        }
        this._drawing = true
      }
      point_cds.change.emit()
      this._emit_cds_changes(this._data_source(this._selected_renderer))
    } else {
      this._show_vertices(ev)
    }
  }

  _show_vertices(ev: UIEvent): void {
    if (!this.model.active) {
      return
    }
    if (this.model.renderers.length == 0) {
      return
    }

    const renderers = this._select_event(ev, "replace", this.model.renderers)
    if (renderers.length == 0) {
      this._clear_vertices()
      return
    }

    this._cur_index = this._data_source(renderers[0]).selected.indices[0]
    this._update_vertices(renderers[0])
    this._watch_vertices(this._selected_renderer == null ? null : this._data_source(renderers[0]))
  }

  _update_vertices(renderer: GlyphRenderer<EditablePolyGlyph>): void {
    const {glyph} = renderer
    const source = this._data_source(renderer)
    const index = this._cur_index

    if (this._drawing) {
      return
    }
    if (index == null) {
      return
    }
    if (index >= source.length) {
      this._clear_vertices()
      return
    }

    let xs: number[]
    let ys: number[]
    const xkey = isField(glyph.xs) ? glyph.xs.field : null
    const ykey = isField(glyph.ys) ? glyph.ys.field : null
    if (xkey != null) {
      const column = source.get_array<number[]>(xkey)
      xs = column[index]
      if (!isArray(xs)) {
        column[index] = xs = Array.from(xs)
      }
    } else {
      assert(isValue(glyph.xs))
      xs = glyph.xs.value as number[] // TODO this cast is wrong
    }

    if (ykey != null) {
      const column = source.get_array<number[]>(ykey)
      ys = column[index]
      if (!isArray(ys)) {
        column[index] = ys = Array.from(ys)
      }
    } else {
      assert(isValue(glyph.ys))
      ys = glyph.ys.value as number[] // TODO this cast is wrong
    }

    this._selected_renderer = renderer
    const attributes = entries(source.data).filter(([key]) => key != xkey && key != ykey).map(([key, column]) => [key, column[index]] as const)
    const coordinates = [[xkey, xs], [ykey, ys]] as const
    const matches = (data: Map<string, Arrayable<unknown>>, i: number) => {
      if (attributes.length != 0) {
        return attributes.every(([key, value]) => is_equal(data.get(key)?.[i], value))
      }
      return coordinates.every(([key, values]) => {
        const row = key == null ? values : data.get(key)?.[i]
        return isArrayable(row) && is_equal(Array.from(row), values)
      })
    }
    const data = dict(source.data)
    const n = source.length
    let count = 0
    for (let i = 0; i < n; i++) {
      if (matches(data, i) && ++count > 1) {
        break
      }
    }
    // A replacement must be identifiable both before and after the update.
    this._edited_row = {x: xs, y: ys, matches: count == 1 ? matches : () => false}
    this._set_vertices(xs, ys)
  }

  override _move(ev: MoveEvent): void {
    if (this._drawing && this._selected_renderer != null) {
      const renderer = this.model.vertex_renderer
      if (renderer == null) {
        return
      }
      const cds = this._data_source(renderer)
      const data = dict(cds.data)
      const {glyph} = renderer
      const point = this._map_drag(ev.sx, ev.sy, renderer)
      if (point == null) {
        return
      }
      let [x, y] = point
      const indices = cds.selected.indices
      ;[x, y] = this._snap_to_vertex(ev, x, y)
      cds.selected.indices = indices
      const xkey = isField(glyph.x) ? glyph.x.field : null
      const ykey = isField(glyph.y) ? glyph.y.field : null
      const index = indices[0]
      if (xkey != null) {
        data.get(xkey)![index] = x
      }
      if (ykey != null) {
        data.get(ykey)![index] = y
      }
      cds.change.emit()
      this._data_source(this._selected_renderer).change.emit()
    }
  }

  override _tap(ev: TapEvent): void {
    const renderer = this.model.vertex_renderer
    if (renderer == null) {
      return
    }
    const point = this._map_drag(ev.sx, ev.sy, renderer)
    if (point == null) {
      return
    } else if (this._drawing && this._selected_renderer != null) {
      let [x, y] = point
      const cds = this._data_source(renderer)
      // Type once dataspecs are typed
      const {glyph} = renderer
      const xkey = isField(glyph.x) ? glyph.x.field : null
      const ykey = isField(glyph.y) ? glyph.y.field : null
      const indices = cds.selected.indices
      ;[x, y] = this._snap_to_vertex(ev, x, y)
      const index = indices[0]
      cds.selected.indices = [index+1]
      if (xkey != null) {
        const xs = cds.get_array(xkey)
        const nx = xs[index]
        xs[index] = x
        xs.splice(index+1, 0, nx)
      }
      if (ykey != null) {
        const ys = cds.get_array(ykey)
        const ny = ys[index]
        ys[index] = y
        ys.splice(index+1, 0, ny)
      }
      cds.change.emit()
      this._emit_cds_changes(this._data_source(this._selected_renderer), true, false, true)
      return
    }
    const mode = this._select_mode(ev)
    this._select_event(ev, mode, [renderer])
    this._select_event(ev, mode, this.model.renderers)
  }

  _remove_vertex(source_override?: ColumnarDataSource): void {
    if (!this._drawing || this._selected_renderer == null) {
      return
    }
    const renderer = this.model.vertex_renderer
    if (renderer == null) {
      return
    }
    const {glyph} = renderer
    const data_source = this._data_source(renderer)
    const index = data_source.selected.indices[0]
    const xkey = isField(glyph.x) ? glyph.x.field : null
    const ykey = isField(glyph.y) ? glyph.y.field : null
    if (xkey != null) {
      data_source.get_array(xkey).splice(index, 1)
    }
    if (ykey != null) {
      data_source.get_array(ykey).splice(index, 1)
    }
    data_source.change.emit()
    const source = source_override ?? this._data_source(this._selected_renderer)
    this._emit_cds_changes(source)
  }

  override _pan_start(ev: PanEvent): void {
    if (this.model.vertex_renderer == null) {
      return
    }
    this._select_event(ev, "append", [this.model.vertex_renderer])
    this._basepoint = [ev.sx, ev.sy]
  }

  override _pan(ev: PanEvent): void {
    if (this._basepoint == null) {
      return
    }
    if (this.model.vertex_renderer == null) {
      return
    }
    this._drag_points(ev, [this.model.vertex_renderer])
    if (this._selected_renderer != null) {
      this._data_source(this._selected_renderer).change.emit()
    }
  }

  override _pan_end(ev: PanEvent): void {
    if (this._basepoint == null) {
      return
    }
    if (this.model.vertex_renderer == null) {
      return
    }
    this._drag_points(ev, [this.model.vertex_renderer])
    this._emit_cds_changes(this._data_source(this.model.vertex_renderer), false, true, true)
    if (this._selected_renderer != null) {
      this._emit_cds_changes(this._data_source(this._selected_renderer))
    }
    this._basepoint = null
  }

  override _keyup(ev: KeyEvent): void {
    if (!this.model.active || !this._mouse_in_frame) {
      return
    }
    let renderers: GlyphRenderer[]
    if (this._selected_renderer != null) {
      const {vertex_renderer} = this.model
      renderers = vertex_renderer != null ? [vertex_renderer] : []
    } else {
      renderers = this.model.renderers
    }
    for (const renderer of renderers) {
      if (ev.key == "Backspace") {
        this._delete_selected(renderer)
        if (this._selected_renderer != null) {
          this._emit_cds_changes(this._data_source(this._selected_renderer))
        }
      } else if (ev.key == "Escape") {
        if (this._drawing) {
          this._remove_vertex()
          this._drawing = false
        } else if (this._selected_renderer != null) {
          this._data_source(this._selected_renderer).selection_manager.clear()
          this._clear_vertices()
        }
        this._data_source(renderer).selection_manager.clear()
      }
    }
  }

  override deactivate(): void {
    this._clear_vertices()
  }

  override remove(): void {
    this._clear_vertices()
    super.remove()
  }
}

export namespace PolyEditTool {
  export type Attrs = p.AttrsOf<Props>

  export type Props = PolyTool.Props & {
    renderers: p.Property<GlyphRenderer<EditablePolyGlyph>[]>
  }
}

export interface PolyEditTool extends PolyEditTool.Attrs {}

export class PolyEditTool extends PolyTool {
  declare properties: PolyEditTool.Props
  declare __view_type__: PolyEditToolView

  static {
    this.prototype.default_view = PolyEditToolView

    this.define<PolyEditTool.Props>(({List, Ref}) => ({
      renderers: [ List(Ref(GlyphRenderer<EditablePolyGlyph>)), [] ],
    }))
  }

  override tool_name = "Poly Edit Tool"
  override tool_icon = tool_icon_poly_edit
  override event_type = ["tap" as "tap", "press" as "press", "pan" as "pan", "move" as "move"]
  override default_order = 4
}
