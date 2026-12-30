import type {PanEvent, TapEvent, KeyEvent, UIEvent, MoveEvent} from "core/ui_events"
import {Dimensions} from "core/enums"
import type * as p from "core/properties"
import {isField} from "core/vectorization"
import {XYGlyph} from "../../glyphs/xy_glyph"
import {Rect} from "../../glyphs/rect"
import type {LRTB} from "../../glyphs/lrtb"
import {Block} from "../../glyphs/block"
import {Quad} from "../../glyphs/quad"
import {HBar} from "../../glyphs/hbar"
import {VBar} from "../../glyphs/vbar"
import {HStrip} from "../../glyphs/hstrip"
import {VStrip} from "../../glyphs/vstrip"
import {GlyphRenderer} from "../../renderers/glyph_renderer"
import type {IndexedDataSource} from "../../sources/indexed_data_source"
import type {Scale} from "../../scales/scale"
import {LinearScale} from "../../scales/linear_scale"
import type {Compute, Invert} from "./edit_tool"
import {EditTool, EditToolView, shift_interval, shift_value} from "./edit_tool"
import {tool_icon_box_edit} from "styles/icons.css"
import {unreachable} from "core/util/assert"
import {entries, keys, dict} from "core/util/object"

export type BoxLikeGlyph = LRTB | Rect | HStrip | VStrip

export type BoxLikeGlyphRenderer = GlyphRenderer & {
  glyph: BoxLikeGlyph
  data_source: IndexedDataSource
}

type SizeSpec = {field: string | null, units: string}

export class BoxEditToolView extends EditToolView {
  declare model: BoxEditTool
  _draw_basepoint: [number, number] | null

  protected _recent_renderers: GlyphRenderer[] = []

  override _tap(ev: TapEvent): void {
    if ((this._draw_basepoint != null) || (this._basepoint != null)) {
      return
    }
    this._recent_renderers = this._select_event(ev, this._select_mode(ev), this.model.renderers)
  }

  override _keyup(ev: KeyEvent): void {
    if (!this.model.active || !this._mouse_in_frame) {
      return
    }
    for (const renderer of this.model.renderers) {
      if (ev.key == "Backspace") {
        this._delete_selected(renderer)
      } else if (ev.key == "Escape") {
        // Type properly once selection_manager is typed
        const cds = this._data_source(renderer)
        cds.selection_manager.clear()
      }
    }
  }

  _set_extent([sx0, sx1]: [number, number], [sy0, sy1]: [number, number],
              append: boolean, emit: boolean = false): void {
    const renderer = this._recent_renderers[0] ?? this._draw_renderer(this.model.renderers)
    const renderer_view = this.plot_view.views.find_one(renderer)
    if (renderer_view == null) {
      return
    }
    const {glyph} = renderer
    const cds = this._data_source(renderer)
    const data = dict(cds.data)
    const [dx0, dx1] = renderer_view.coordinates.x_scale.r_invert(sx0, sx1)
    const [dy0, dy1] = renderer_view.coordinates.y_scale.r_invert(sy0, sy1)
    const fields: {[key: string]: number} | null = (() => {
      if (glyph instanceof Rect) {
        const {x, y, width, height} = glyph
        if (isField(x) && isField(y) && isField(width) && isField(height)) {
          return {
            [x.field]: (dx0 + dx1)/2,
            [y.field]: (dy0 + dy1)/2,
            [width.field]:  dx1 - dx0,
            [height.field]: dy1 - dy0,
          }
        }
      } else if (glyph instanceof Block) {
        const {x, y, width, height} = glyph
        if (isField(x) && isField(y) && isField(width) && isField(height)) {
          return {
            [x.field]:      dx0,
            [y.field]:      dy0,
            [width.field]:  dx1 - dx0,
            [height.field]: dy1 - dy0,
          }
        }
      } else if (glyph instanceof Quad) {
        const {right, bottom, left, top} = glyph
        if (isField(right) && isField(bottom) && isField(left) && isField(top)) {
          return {
            [right.field]:  dx1,
            [bottom.field]: dy0,
            [left.field]:   dx0,
            [top.field]:    dy1,
          }
        }
      } else if (glyph instanceof HBar) {
        const {left, y, height, right} = glyph
        if (isField(left) && isField(y) && isField(height) && isField(right)) {
          return {
            [left.field]:   dx0,
            [y.field]:      (dy0 + dy1)/2.0,
            [height.field]: dy1 - dy0,
            [right.field]:  dx1,
          }
        }
      } else if (glyph instanceof VBar) {
        const {x, bottom, width, top} = glyph
        if (isField(x) && isField(bottom) && isField(width) && isField(top)) {
          return {
            [x.field]:      (dx0 + dx1)/2.0,
            [bottom.field]: dy0,
            [width.field]:  dx1 - dx0,
            [top.field]:    dy1,
          }
        }
      } else if (glyph instanceof HStrip) {
        const {y0, y1} = glyph
        if (isField(y0) && isField(y1)) {
          return {
            [y0.field]: dy0,
            [y1.field]: dy1,
          }
        }
      } else if (glyph instanceof VStrip) {
        const {x0, x1} = glyph
        if (isField(x0) && isField(x1)) {
          return {
            [x0.field]: dx0,
            [x1.field]: dx1,
          }
        }
      } else {
        unreachable(`'${glyph.type}' is not supported"`)
      }
      return null
    })()

    if (fields == null) {
      return
    }

    if (append) {
      this._pop_glyphs(cds, this.model.num_objects)
      for (const [key, val] of entries(fields)) {
        cds.get_array(key).push(val)
      }
      this._pad_empty_columns(cds, keys(fields))
    } else {
      const length = cds.get_length()
      if (length == null) {
        return
      }
      const index = length - 1
      for (const [key, val] of entries(fields)) {
        data.get(key)![index] = val
      }
    }
    this._emit_cds_changes(cds, true, false, emit)
  }

  _update_box(ev: UIEvent, append: boolean = false, emit: boolean = false): void {
    if (this._draw_basepoint == null) {
      return
    }
    const curpoint: [number, number] = [ev.sx, ev.sy]
    const frame = this.plot_view.frame
    const dims = this.model.dimensions
    const [sxlim, sylim] = this.model._get_dim_limits(this._draw_basepoint, curpoint, frame, dims)
    this._set_extent(sxlim, sylim, append, emit)
  }

  override _press(ev: TapEvent): void {
    if (!this.model.active) {
      return
    }
    if (this._draw_basepoint != null) {
      this._update_box(ev, false, true)
      this._draw_basepoint = null
    } else {
      this._draw_basepoint = [ev.sx, ev.sy]
      this._select_event(ev, "append", this.model.renderers)
      this._update_box(ev, true, false)
    }
  }

  override _move(ev: MoveEvent): void {
    this._update_box(ev, false, false)
  }

  override _pan_start(ev: PanEvent): void {
    if (ev.modifiers.shift) {
      if (this._draw_basepoint != null) {
        return
      }
      this._draw_basepoint = [ev.sx, ev.sy]
      this._update_box(ev, true, false)
    } else {
      if (this._basepoint != null) {
        return
      }
      this._recent_renderers = this._select_event(ev, "append", this.model.renderers)
      this._basepoint = [ev.sx, ev.sy]
    }
  }

  override _pan(ev: PanEvent, append: boolean = false, emit: boolean = false): void {
    if (ev.modifiers.shift) {
      if (this._draw_basepoint == null) {
        return
      }
      this._update_box(ev, append, emit)
    } else {
      if (this._basepoint == null) {
        return
      }
      this._drag_points(ev, this.model.renderers)
    }
  }

  override _drag_points(ev: UIEvent, renderers: GlyphRenderer[], dim: Dimensions = "both"): void {
    const delta = this._drag_delta(ev)
    if (delta == null) {
      return
    }
    const dx = dim == "width" || dim == "both" ? delta[0] : 0
    const dy = dim == "height" || dim == "both" ? delta[1] : 0

    for (const renderer of renderers) {
      const renderer_view = this.plot_view.views.find_one(renderer)
      if (renderer_view == null) {
        continue
      }
      const cds = this._data_source(renderer)
      const {indices} = cds.selected
      if (indices.length == 0) {
        continue
      }
      const {x_scale, y_scale} = renderer_view.coordinates
      const {s_compute: x_compute, s_invert: x_invert} = x_scale
      const {s_compute: y_compute, s_invert: y_invert} = y_scale
      const {glyph} = renderer
      const column = (field: string) => cds.get_array<number>(field)

      // The movement is applied in screen space, so that it is correct for
      // non-linear (e.g. log) scales. Only an axis that actually moved is touched.

      // A value, e.g. the x coordinate of a point.
      const move_value = (compute: Compute, invert: Invert, d: number, field: string) => {
        if (d == 0) {
          return
        }
        const values = column(field)
        for (const i of indices) {
          values[i] = shift_value(compute, invert, values[i], d)
        }
      }
      // An interval given by two edges, e.g. left and right.
      const move_edges = (compute: Compute, invert: Invert, d: number, lo: string, hi: string) => {
        if (d == 0) {
          return
        }
        const los = column(lo)
        const his = column(hi)
        for (const i of indices) {
          const span = shift_interval(compute, invert, los[i], his[i], d)
          if (span != null) {
            [los[i], his[i]] = span
          }
        }
      }
      // An interval given by a position and a size. The interval covers
      // [pos + from*size, pos + to*size], e.g. from=-0.5 and to=0.5 if the
      // position is the center. A size in data units has to be updated as well
      // on a non-linear scale, to keep the extent on screen. On a linear scale
      // moving doesn't change it, and a size in screen units never changes.
      const move_sized = (scale: Scale, compute: Compute, invert: Invert, d: number, pos: string, size: SizeSpec, from: number, to: number) => {
        if (d == 0) {
          return
        }
        if (size.field == null || size.units != "data" || scale instanceof LinearScale) {
          move_value(compute, invert, d, pos)
          return
        }
        const ps = column(pos)
        const ss = column(size.field)
        for (const i of indices) {
          const span = shift_interval(compute, invert, ps[i] + from*ss[i], ps[i] + to*ss[i], d)
          if (span != null) {
            const new_size = (span[1] - span[0])/(to - from)
            ss[i] = new_size
            ps[i] = span[0] - from*new_size
          }
        }
      }
      const field_of = (spec: unknown): string | null => isField(spec) ? spec.field : null
      const size_of = (spec: unknown, units: string): SizeSpec => ({field: field_of(spec), units})

      if (glyph instanceof Rect) {
        const {x, y, width, height} = glyph
        const [xf, yf] = [field_of(x), field_of(y)]
        if (xf != null) {
          move_sized(x_scale, x_compute, x_invert, dx, xf, size_of(width, glyph.properties.width.units), -0.5, 0.5)
        }
        if (yf != null) {
          move_sized(y_scale, y_compute, y_invert, dy, yf, size_of(height, glyph.properties.height.units), -0.5, 0.5)
        }
      } else if (glyph instanceof XYGlyph) {
        const [xf, yf] = [field_of(glyph.x), field_of(glyph.y)]
        if (xf != null) {
          move_value(x_compute, x_invert, dx, xf)
        }
        if (yf != null) {
          move_value(y_compute, y_invert, dy, yf)
        }
      } else if (glyph instanceof Block) {
        const {x, y, width, height} = glyph
        const [xf, yf] = [field_of(x), field_of(y)]
        if (xf != null) {
          move_sized(x_scale, x_compute, x_invert, dx, xf, size_of(width, glyph.properties.width.units), 0, 1)
        }
        if (yf != null) {
          move_sized(y_scale, y_compute, y_invert, dy, yf, size_of(height, glyph.properties.height.units), 0, 1)
        }
      } else if (glyph instanceof Quad) {
        const {right, bottom, left, top} = glyph
        if (isField(left) && isField(right)) {
          move_edges(x_compute, x_invert, dx, left.field, right.field)
        }
        if (isField(top) && isField(bottom)) {
          move_edges(y_compute, y_invert, dy, bottom.field, top.field)
        }
      } else if (glyph instanceof HBar) {
        const {left, right, y, height} = glyph
        if (isField(left) && isField(right)) {
          move_edges(x_compute, x_invert, dx, left.field, right.field)
        }
        const yf = field_of(y)
        if (yf != null) {
          move_sized(y_scale, y_compute, y_invert, dy, yf, size_of(height, glyph.properties.height.units), -0.5, 0.5)
        }
      } else if (glyph instanceof VBar) {
        const {x, width, top, bottom} = glyph
        const xf = field_of(x)
        if (xf != null) {
          move_sized(x_scale, x_compute, x_invert, dx, xf, size_of(width, glyph.properties.width.units), -0.5, 0.5)
        }
        if (isField(top) && isField(bottom)) {
          move_edges(y_compute, y_invert, dy, bottom.field, top.field)
        }
      } else if (glyph instanceof HStrip) {
        const {y0, y1} = glyph
        if (isField(y0) && isField(y1)) {
          move_edges(y_compute, y_invert, dy, y0.field, y1.field)
        }
      } else if (glyph instanceof VStrip) {
        const {x0, x1} = glyph
        if (isField(x0) && isField(x1)) {
          move_edges(x_compute, x_invert, dx, x0.field, x1.field)
        }
      } else {
        unreachable(`'${glyph.type}' is not supported"`)
      }

      cds.change.emit()
    }
  }

  override _pan_end(ev: PanEvent): void {
    this._pan(ev, false, true)
    if (ev.modifiers.shift) {
      this._draw_basepoint = null
    } else {
      this._basepoint = null
      for (const renderer of this.model.renderers) {
        this._emit_cds_changes(this._data_source(renderer), false, true, true)
      }
    }
  }
}

export namespace BoxEditTool {
  export type Attrs = p.AttrsOf<Props>

  export type Props = EditTool.Props & {
    dimensions: p.Property<Dimensions>
    num_objects: p.Property<number>
    renderers: p.Property<BoxLikeGlyphRenderer[]>
  }
}

export interface BoxEditTool extends BoxEditTool.Attrs {}

export class BoxEditTool extends EditTool {
  declare properties: BoxEditTool.Props
  declare __view_type__: BoxEditToolView

  static {
    this.prototype.default_view = BoxEditToolView

    this.define<BoxEditTool.Props>(({Int, List, Ref}) => ({
      dimensions:  [ Dimensions, "both" ],
      num_objects: [ Int, 0 ],
      renderers:   [ List(Ref<BoxLikeGlyphRenderer>(GlyphRenderer as any)), [] ],
    }))
  }

  override tool_name = "Box Edit Tool"
  override tool_icon = tool_icon_box_edit
  override event_type = ["tap" as "tap", "press" as "press", "pan" as "pan", "move" as "move"]
  override default_order = 1
}
