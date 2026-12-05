import type {UIEvent, PanEvent, TapEvent, MoveEvent, KeyEvent} from "core/ui_events"
import type * as p from "core/properties"
import {isField} from "core/vectorization"
import {isArray, isArrayable} from "core/util/types"
import {dict} from "core/util/object"
import {is_similar} from "core/util/eq"
import {GlyphRenderer} from "../../renderers/glyph_renderer"
import type {ColumnarDataSource} from "../../sources/columnar_data_source"
import {PolyTool, PolyToolView} from "./poly_tool"
import type {EditablePolyGlyph} from "./common"
import {tool_icon_poly_draw} from "styles/icons.css"

type DrawingState = {
  renderer: GlyphRenderer<EditablePolyGlyph>
  source: ColumnarDataSource
  index: number
  xkey: string | null
  ykey: string | null
  xrow: unknown
  yrow: unknown
}

export class PolyDrawToolView extends PolyToolView {
  declare model: PolyDrawTool
  _drawing: boolean = false
  _initialized: boolean = false

  private _drawing_state: DrawingState | null = null
  private _watched_renderers = new Set<GlyphRenderer<EditablePolyGlyph>>()
  private _watched_sources = new Set<ColumnarDataSource>()

  override connect_signals(): void {
    super.connect_signals()
    this.on_change(this.model.properties.renderers, () => {
      this._reset_drawing()
      this._connect_renderers()
    })
    this._connect_renderers()
  }

  private _connect_renderers(): void {
    for (const renderer of this._watched_renderers) {
      this.disconnect(renderer.properties.data_source.change, this._source_changed)
    }
    this._watched_renderers = new Set(this.model.renderers)
    for (const renderer of this._watched_renderers) {
      this.connect(renderer.properties.data_source.change, this._source_changed)
    }
    this._source_changed()
  }

  private readonly _source_changed = () => {
    this._reset_drawing()
    for (const source of this._watched_sources) {
      this.disconnect(source.data_changed, this._data_changed)
    }
    this._watched_sources = new Set(this.model.renderers.flatMap((renderer) => {
      const source = this._data_source(renderer, false)
      return source == null ? [] : [source]
    }))
    for (const source of this._watched_sources) {
      this.connect(source.data_changed, this._data_changed)
    }
    this._data_changed()
  }

  private readonly _data_changed = () => {
    const state = this._drawing_state
    if (state != null) {
      if (!this._is_current_drawing()) {
        this._reset_drawing()
      } else if (this._adopt_drawing_row(state)) {
        state.source.change.emit()
      }
    }
    if (this.model.vertex_renderer != null) {
      this._show_vertices()
    }
  }

  private _is_current_drawing(): boolean {
    const state = this._drawing_state
    return state != null && state.renderer == this.model.renderers[0] &&
      state.renderer.data_source == state.source && this._resolve_drawing_row(state) && state.source.length == state.index + 1
  }

  private _resolve_drawing_row(state: DrawingState): boolean {
    const {source, index, xkey, ykey, xrow, yrow} = state
    const current_index = (() => {
      const xs = xkey == null ? null : source.get_array(xkey)
      const ys = ykey == null ? null : source.get_array(ykey)
      if ((xs == null || xs[index] === xrow) && (ys == null || ys[index] === yrow)) {
        return index
      } else if (xs != null) {
        return xs.findIndex((row, i) => row === xrow && (ys == null || ys[i] === yrow))
      } else if (ys != null) {
        return ys.indexOf(yrow)
      }
      return -1
    })()
    if (current_index != -1) {
      state.index = current_index
      return true
    }
    // Retention callbacks can echo the last row at a new position with fresh coordinate objects.
    for (const candidate of [index, source.length - 1]) {
      if (candidate >= 0 && this._same_drawing_coordinates(state, candidate)) {
        state.index = candidate
        return true
      }
    }
    return false
  }

  private _same_drawing_coordinates({source, xkey, ykey, xrow, yrow}: DrawingState, index: number): boolean {
    const same_row = (key: string | null, row: unknown) => {
      if (key == null) {
        return true
      }
      const current = source.get_array(key)[index]
      // Server callbacks can replace coordinate rows while the provisional point moves locally.
      return current === row || (isArrayable(current) && isArrayable(row) && current.length == row.length &&
        is_similar(Array.from(current).slice(0, -1), Array.from(row).slice(0, -1), 1e-6))
    }
    return same_row(xkey, xrow) && same_row(ykey, yrow)
  }

  private _adopt_drawing_row(state: DrawingState): boolean {
    const {source, index, xkey, ykey} = state
    let changed = false
    for (const [key, attr] of [[xkey, "xrow"], [ykey, "yrow"]] as const) {
      if (key != null) {
        const current = source.get_array<number[]>(key)[index]
        if (current !== state[attr]) {
          const previous = state[attr]
          if (current.length != 0 && isArrayable(previous)) {
            current[current.length - 1] = previous[previous.length - 1] as number
          }
          state[attr] = current
          changed = true
        }
      }
    }
    return changed
  }

  private _reset_drawing(): void {
    const state = this._drawing_state
    this._drawing_state = null
    this._drawing = false
    if (state == null || !this._resolve_drawing_row(state)) {
      return
    }
    const {source, index, xkey, ykey} = state
    for (const key of [xkey, ykey]) {
      if (key != null) {
        const column = source.get_array<number[]>(key)
        const row = column[index]
        const coordinates = isArray<number>(row) ? row : Array.from<number>(row)
        coordinates.pop()
        column[index] = coordinates
      }
    }

    this._emit_cds_changes(source, true, false)
  }

  override _tap(ev: TapEvent): void {
    if (this._drawing) {
      this._draw(ev, "add", true)
    } else {
      this._select_event(ev, this._select_mode(ev), this.model.renderers)
    }
  }

  _draw(ev: UIEvent, mode: string, emit: boolean = false): void {
    const renderer = this.model.renderers[0]
    const point = this._map_drag(ev.sx, ev.sy, renderer)

    if (!this._initialized) {
      this.activate() // Ensure that activate has been called
    }

    if (point == null) {
      return
    }

    if (mode != "new" && !this._is_current_drawing()) {
      this._reset_drawing()
      return
    }
    if (mode != "new" && this._drawing_state != null) {
      this._adopt_drawing_row(this._drawing_state)
    }
    const [x, y] = this._snap_to_vertex(ev, ...point)

    const cds = this._data_source(renderer)
    const data = dict(cds.data)
    const glyph = renderer.glyph
    const xkey = isField(glyph.xs) ? glyph.xs.field : null
    const ykey = isField(glyph.ys) ? glyph.ys.field : null
    if (mode == "new") {
      this._pop_glyphs(cds, this.model.num_objects)
      if (xkey != null) {
        cds.get_array(xkey).push([x, x])
      }
      if (ykey != null) {
        cds.get_array(ykey).push([y, y])
      }
      this._pad_empty_columns(cds, [xkey, ykey])
    } else if (mode == "edit") {
      if (xkey != null) {
        const column = data.get(xkey) ?? []
        const xs = column[column.length-1] as number[]
        xs[xs.length-1] = x
      }
      if (ykey != null) {
        const column = data.get(ykey) ?? []
        const ys = column[column.length-1] as number[]
        ys[ys.length-1] = y
      }
    } else if (mode == "add") {
      if (xkey != null) {
        const column = data.get(xkey) ?? []
        const xidx = column.length-1
        let xs = cds.get_array<number[]>(xkey)[xidx]
        const nx = xs[xs.length-1]
        xs[xs.length-1] = x
        if (!isArray(xs)) {
          xs = Array.from(xs)
          column[xidx] = xs
        }
        xs.push(nx)
      }
      if (ykey != null) {
        const column = data.get(ykey) ?? []
        const yidx = column.length-1
        let ys = cds.get_array<number[]>(ykey)[yidx]
        const ny = ys[ys.length-1]
        ys[ys.length-1] = y
        if (!isArray(ys)) {
          ys = Array.from(ys)
          column[yidx] = ys
        }
        ys.push(ny)
      }
    }
    const index = cds.length - 1
    this._drawing_state = {
      renderer, source: cds, index, xkey, ykey,
      xrow: xkey == null ? null : cds.get_array(xkey)[index],
      yrow: ykey == null ? null : cds.get_array(ykey)[index],
    }
    this._emit_cds_changes(cds, true, false, emit)
    if (!this._drawing) {
      this._drawing_state = null
    }
  }

  _show_vertices(): void {
    if (!this.model.active) {
      return
    }
    const xs: number[] = []
    const ys: number[] = []
    for (let i = 0, n = this.model.renderers.length; i < n; i++) {
      const renderer = this.model.renderers[i]
      const {glyph} = renderer
      const data_source = this._data_source(renderer, false)
      if (data_source == null) {
        continue
      }
      const xkey = isField(glyph.xs) ? glyph.xs.field : null
      const ykey = isField(glyph.ys) ? glyph.ys.field : null
      if (xkey != null) {
        for (const array of data_source.get_array<number[]>(xkey)) {
          xs.push(...array)
        }
      }
      if (ykey != null) {
        for (const array of data_source.get_array<number[]>(ykey)) {
          ys.push(...array)
        }
      }

      if (this._drawing && (i == (this.model.renderers.length-1))) {
        // Skip currently drawn vertex
        xs.splice(xs.length-1, 1)
        ys.splice(ys.length-1, 1)
      }
    }
    this._set_vertices(xs, ys)
  }

  override _press(ev: TapEvent): void {
    if (!this.model.active) {
      return
    }
    if (this._drawing) {
      this._drawing = false
      this._draw(ev, "edit", true)
    } else {
      this._drawing = true
      this._draw(ev, "new", true)
    }
  }

  override _move(ev: MoveEvent): void {
    if (this._drawing) {
      this._draw(ev, "edit")
    }
  }

  _remove(): void {
    this._reset_drawing()
  }

  override _keyup(ev: KeyEvent): void {
    if (!this.model.active || !this._mouse_in_frame) {
      return
    }
    for (const renderer of this.model.renderers) {
      if (ev.key == "Backspace") {
        this._delete_selected(renderer)
      } else if (ev.key == "Escape") {
        if (this._drawing) {
          this._remove()
          this._drawing = false
        }
        this._data_source(renderer).selection_manager.clear()
      }
    }
  }

  override _pan_start(ev: PanEvent): void {
    if (!this.model.drag) {
      return
    }
    this._select_event(ev, "append", this.model.renderers)
    this._basepoint = [ev.sx, ev.sy]
  }

  override _pan(ev: PanEvent): void {
    if (this._basepoint == null || !this.model.drag) {
      return
    }
    const [bx, by] = this._basepoint
    // Process polygon/line dragging
    for (const renderer of this.model.renderers) {
      const basepoint = this._map_drag(bx, by, renderer)
      const point = this._map_drag(ev.sx, ev.sy, renderer)
      if (point == null || basepoint == null) {
        continue
      }

      const source = this._data_source(renderer)
      const {glyph} = renderer
      const [x, y] = point
      const [px, py] = basepoint
      const [dx, dy] = [x-px, y-py]
      const xkey = isField(glyph.xs) ? glyph.xs.field : null
      const ykey = isField(glyph.ys) ? glyph.ys.field : null
      if (xkey == null && ykey == null) {
        continue
      }
      for (const index of source.selected.indices) {
        let length, xs: any, ys: any
        if (xkey != null) {
          const column = source.get_array<number[]>(xkey)
          xs = column[index]
        }
        if (ykey != null) {
          const column = source.get_array<number[]>(ykey)
          ys = column[index]
          length = ys.length
        } else {
          length = xs.length
        }
        for (let i = 0; i < length; i++) {
          if (xs) {
            xs[i] += dx
          }
          if (ys) {
            ys[i] += dy
          }
        }
      }

      source.change.emit()
    }
    this._basepoint = [ev.sx, ev.sy]
  }

  override _pan_end(ev: PanEvent): void {
    if (!this.model.drag) {
      return
    }
    this._pan(ev)
    for (const renderer of this.model.renderers) {
      this._emit_cds_changes(this._data_source(renderer))
    }
    this._basepoint = null
  }

  override activate(): void {
    this._initialized = true
    if (this.model.vertex_renderer != null) {
      this._show_vertices()
    }
  }

  override deactivate(): void {
    if (this._drawing) {
      this._remove()
      this._drawing = false
    }
    if (this.model.vertex_renderer != null) {
      this._hide_vertices()
    }
  }
  override remove(): void {
    this._reset_drawing()
    super.remove()
  }

}

export namespace PolyDrawTool {
  export type Attrs = p.AttrsOf<Props>

  export type Props = PolyTool.Props & {
    drag: p.Property<boolean>
    num_objects: p.Property<number>
    renderers: p.Property<GlyphRenderer<EditablePolyGlyph>[]>
  }
}

export interface PolyDrawTool extends PolyDrawTool.Attrs {}

export class PolyDrawTool extends PolyTool {
  declare properties: PolyDrawTool.Props
  declare __view_type__: PolyDrawToolView

  static {
    this.prototype.default_view = PolyDrawToolView

    this.define<PolyDrawTool.Props>(({Bool, Int, List, Ref}) => ({
      drag:        [ Bool, true ],
      num_objects: [ Int, 0 ],
      renderers:   [ List(Ref(GlyphRenderer<EditablePolyGlyph>)), [] ],
    }))
  }

  override tool_name = "Polygon Draw Tool"
  override tool_icon = tool_icon_poly_draw
  override event_type = ["pan" as "pan", "tap" as "tap", "press" as "press", "move" as "move"]
  override default_order = 3
}
