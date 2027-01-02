import type {UIEvent, PanEvent, TapEvent, MoveEvent, KeyEvent} from "core/ui_events"
import type * as p from "core/properties"
import {isField} from "core/vectorization"
import {dict} from "core/util/object"
import {isArray} from "core/util/types"
import {GlyphRenderer} from "../../renderers/glyph_renderer"
import {shift_value} from "./edit_tool"
import {PolyTool, PolyToolView} from "./poly_tool"
import type {EditableRenderer, XsYsGlyph} from "./common"
import {tool_icon_poly_draw} from "styles/icons.css"

export class PolyDrawToolView extends PolyToolView {
  declare model: PolyDrawTool
  _drawing: boolean = false
  _initialized: boolean = false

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
    this._emit_cds_changes(cds, true, false, emit)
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
      const data_source = this._data_source(renderer)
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
    const renderer = this.model.renderers[0]
    const {glyph} = renderer
    const data_source = this._data_source(renderer)
    const xkey = isField(glyph.xs) ? glyph.xs.field : null
    const ykey = isField(glyph.ys) ? glyph.ys.field : null
    const data = dict(data_source.data)
    if (xkey != null) {
      const column = data.get(xkey) ?? []
      const xidx = column.length-1
      const xs = data_source.get_array<number[]>(xkey)[xidx]
      xs.splice(xs.length-1, 1)
    }
    if (ykey != null) {
      const column = data.get(ykey) ?? []
      const yidx = column.length-1
      const ys = data_source.get_array<number[]>(ykey)[yidx]
      ys.splice(ys.length-1, 1)
    }
    this._emit_cds_changes(data_source)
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
    const delta = this._drag_delta(ev)
    if (delta == null) {
      return
    }
    // The movement is applied in screen space, so that it is correct for
    // non-linear (e.g. log) scales. Only an axis that actually moved is touched.
    const [dsx, dsy] = delta
    // Process polygon/line dragging
    for (const renderer of this.model.renderers) {
      const renderer_view = this.plot_view.views.find_one(renderer)
      if (renderer_view == null) {
        continue
      }
      const {x_scale, y_scale} = renderer_view.coordinates
      const {s_compute: x_compute, s_invert: x_invert} = x_scale
      const {s_compute: y_compute, s_invert: y_invert} = y_scale

      const cds = this._data_source(renderer)
      const {glyph} = renderer
      const xkey = isField(glyph.xs) ? glyph.xs.field : null
      const ykey = isField(glyph.ys) ? glyph.ys.field : null
      if (xkey == null && ykey == null) {
        continue
      }
      const data = dict(cds.data)
      for (const index of cds.selected.indices) {
        if (xkey != null && dsx != 0) {
          const xs = (data.get(xkey) ?? [])[index] as number[]
          for (let i = 0, n = xs.length; i < n; i++) {
            xs[i] = shift_value(x_compute, x_invert, xs[i], dsx)
          }
        }
        if (ykey != null && dsy != 0) {
          const ys = (data.get(ykey) ?? [])[index] as number[]
          for (let i = 0, n = ys.length; i < n; i++) {
            ys[i] = shift_value(y_compute, y_invert, ys[i], dsy)
          }
        }
      }
      cds.change.emit()
    }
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
    if (this.model.vertex_renderer == null || !this.model.active) {
      return
    }
    this._show_vertices()
    if (!this._initialized) {
      for (const renderer of this.model.renderers) {
        const cds = this._data_source(renderer)
        cds.connect(cds.properties.data.change, () => this._show_vertices())
      }
    }
    this._initialized = true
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
}

export namespace PolyDrawTool {
  export type Attrs = p.AttrsOf<Props>

  export type Props = PolyTool.Props & {
    drag: p.Property<boolean>
    num_objects: p.Property<number>
    renderers: p.Property<EditableRenderer<XsYsGlyph>[]>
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
      renderers:   [ List(Ref<EditableRenderer<XsYsGlyph>>(GlyphRenderer)), [] ],
    }))
  }

  override tool_name = "Polygon Draw Tool"
  override tool_icon = tool_icon_poly_draw
  override event_type = ["pan" as "pan", "tap" as "tap", "press" as "press", "move" as "move"]
  override default_order = 3
}
