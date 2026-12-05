import type {PanEvent, TapEvent, MoveEvent, KeyEvent, UIEvent} from "core/ui_events"
import {isField, isValue} from "core/vectorization"
import {assert} from "core/util/assert"
import {isArray} from "core/util/types"
import {dict} from "core/util/object"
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
  private _vertex_source: ColumnarDataSource | null = null
  private _vertex_renderer: GlyphRenderer<EditablePolyGlyph> | null = null

  private readonly _vertices_changed = () => {
    if (this._selected_renderer != null && this._basepoint == null) {
      this._update_vertices(this._selected_renderer)
    }
  }

  private _watch_vertices(source: ColumnarDataSource | null): void {
    if (this._vertex_renderer != null) {
      this.disconnect(this._vertex_renderer.properties.data_source.change, this._clear_vertices)
    }
    this._vertex_renderer = source == null ? null : this._selected_renderer
    if (this._vertex_renderer != null) {
      this.connect(this._vertex_renderer.properties.data_source.change, this._clear_vertices)
    }
    if (this._vertex_source != null) {
      const source = this._vertex_source
      this.disconnect(source.properties.data.change,
        this._vertices_changed)
      this.disconnect(source.data_changed, this._vertices_changed)
    }
    this._vertex_source = source
    if (source != null) {
      this.connect(source.properties.data.change,
        this._vertices_changed)
      this.connect(source.data_changed, this._vertices_changed)
    }
  }

  private _clear_vertices(): void {
    const source = this._vertex_source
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
