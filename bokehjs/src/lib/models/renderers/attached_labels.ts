import {RowAttachment, RowAttachmentView} from "./row_attachment"
import {attachment_anchor, is_line_path_anchor, resolve_anchor} from "./attachment_anchor"
import type {AttachmentAnchor} from "../common/kinds"
import {label_hit_geometry, label_hits_geometry, paint_label, upright_angle} from "./label_layout"
import type {LabelHitGeometry} from "./label_layout"
import type {PreparedAttachment} from "./glyph_attachment"
import {HBarView} from "../glyphs/hbar"
import {VBarView} from "../glyphs/vbar"
import {LineView} from "../glyphs/line"
import type {GlyphView} from "../glyphs/glyph"
import {FactorRange} from "../ranges/factor_range"
import type {Range} from "../ranges/range"
import type {Geometry} from "core/geometry"
import type {Color, Indices, Size} from "core/types"
import type {BBox, XY} from "core/util/bbox"
import {TextBox} from "core/graphics"
import {TextVector} from "core/property_mixins"
import * as visuals from "core/visuals"
import * as p from "core/properties"
import {isNumber} from "core/util/types"
import type {Vector} from "core/vectorization"
import {SpatialUnits, TextOrientation} from "core/enums"

const {abs, cos, hypot, max, sin} = Math

class TextOrientationSpec extends p.DataSpec<TextOrientation> {
  override valid(value: unknown): boolean {
    return TextOrientation.valid(value)
  }
}

class SignedOffsetSpec extends p.NumberUnitsSpec<SpatialUnits> {
  get default_units(): SpatialUnits {
    return "screen"
  }

  get valid_units(): SpatialUnits[] {
    return [...SpatialUnits]
  }
}

type LabelCulling = {
  bounds: BBox
  base_font_size: number
  font_requests: Set<string>
}

type HitSnapshot = {
  canvas_left: number
  canvas_top: number
  canvas_right: number
  canvas_bottom: number
  x_source_range: Range
  x_start: number
  x_end: number
  x_target_start: number
  x_target_end: number
  y_source_range: Range
  y_start: number
  y_end: number
  y_target_start: number
  y_target_end: number
  base_font_size: number
  fonts_ready: Promise<FontFaceSet>
  fonts_status: FontFaceSetLoadStatus
}

type PreparedLabel = {
  box: TextBox
  hit: LabelHitGeometry | null
}

function position_label(box: TextBox, anchor: XY, start: XY, glyph: HBarView | VBarView, padding: number): void {
  const vertical = glyph instanceof VBarView
  const scale = vertical ? glyph.renderer.yscale : glyph.renderer.xscale
  const {source_range, target_range} = scale
  const delta = vertical ? anchor.y - start.y : anchor.x - start.x
  // A zero-length bar uses the positive value direction, including on reversed axes.
  const positive = source_range.is_reversed == target_range.is_reversed ? 1 : -1
  const sign = delta == 0 ? positive : Math.sign(delta)
  const direction = vertical ? {x: 0, y: sign} : {x: sign, y: 0}
  const {p0, p2} = box.rect(padding + 2)
  box.position = {
    sx: anchor.x + (direction.x > 0 ? anchor.x - p0.x : direction.x < 0 ? anchor.x - p2.x : 0),
    sy: anchor.y + (direction.y > 0 ? anchor.y - p0.y : direction.y < 0 ? anchor.y - p2.y : 0),
  }
}

export class AttachedLabelsView extends RowAttachmentView {
  declare model: AttachedLabels

  private _text: visuals.TextVector
  private _fonts_ready?: Promise<FontFaceSet>
  private readonly _extents = new Map<string, {font: string, line_height: number, reach: Size}>()
  // Exact row measurements cost 16 bytes per source row and survive pan/zoom repaints.
  private _widths = new Float64Array(0)
  private _heights = new Float64Array(0)
  private _base_font_size?: number
  private _line_prepared = false
  private _hit_targets: LabelHitGeometry[] = []
  private _hits_valid = false
  private _in_hit_pass = false
  private _hit_snapshot?: HitSnapshot

  override initialize(): void {
    super.initialize()
    this._text = new visuals.TextVector(this)
  }

  override async lazy_initialize(): Promise<void> {
    await super.lazy_initialize()
    this._validate_coordinates()
  }

  private _validate_coordinates(): void {
    const {x_offset, y_offset, normal_offset} = this.model.properties
    const {mapping} = this.parent
    if (!mapping.is_separable && [x_offset, y_offset, normal_offset].some((prop) => prop.units == "data")) {
      throw new Error(`AttachedLabels data offsets are not supported by ${mapping.type}. Use screen offsets`)
    }
  }

  private _clear_extents(): void {
    this._extents.clear()
    this._widths = new Float64Array(0)
    this._heights = new Float64Array(0)
  }

  private _invalidate_hits(): void {
    this._hits_valid = false
  }

  override clear_hits(): void {
    this._hit_targets = []
    this._hits_valid = false
    this._in_hit_pass = false
    delete this._hit_snapshot
  }

  override begin_hit_pass(): void {
    this._hit_targets = []
    this._hits_valid = false
    this._in_hit_pass = true
  }

  override end_hit_pass(): void {
    this._in_hit_pass = false
    this._hits_valid = true
    this._hit_snapshot = this._capture_hit_snapshot()
  }

  private _capture_hit_snapshot(): HitSnapshot {
    const {bbox} = this.canvas
    const {xscale, yscale, plot_view} = this.parent
    return {
      canvas_left: bbox.left,
      canvas_top: bbox.top,
      canvas_right: bbox.right,
      canvas_bottom: bbox.bottom,
      x_source_range: xscale.source_range,
      x_start: xscale.source_range.start,
      x_end: xscale.source_range.end,
      x_target_start: xscale.target_range.start,
      x_target_end: xscale.target_range.end,
      y_source_range: yscale.source_range,
      y_start: yscale.source_range.start,
      y_end: yscale.source_range.end,
      y_target_start: yscale.target_range.start,
      y_target_end: yscale.target_range.end,
      base_font_size: plot_view.base_font_size ?? TextBox.default_base_font_size,
      fonts_ready: document.fonts.ready,
      fonts_status: document.fonts.status,
    }
  }

  private _is_hit_cache_current(): boolean {
    const snap = this._hit_snapshot
    if (snap == null) {
      return false
    }
    const {bbox} = this.canvas
    const {xscale, yscale, plot_view} = this.parent
    const base_font_size = plot_view.base_font_size ?? TextBox.default_base_font_size
    return (
      snap.canvas_left == bbox.left &&
      snap.canvas_top == bbox.top &&
      snap.canvas_right == bbox.right &&
      snap.canvas_bottom == bbox.bottom &&
      snap.x_source_range == xscale.source_range &&
      snap.x_start == xscale.source_range.start &&
      snap.x_end == xscale.source_range.end &&
      snap.x_target_start == xscale.target_range.start &&
      snap.x_target_end == xscale.target_range.end &&
      snap.y_source_range == yscale.source_range &&
      snap.y_start == yscale.source_range.start &&
      snap.y_end == yscale.source_range.end &&
      snap.y_target_start == yscale.target_range.start &&
      snap.y_target_end == yscale.target_range.end &&
      snap.base_font_size == base_font_size &&
      snap.fonts_ready == document.fonts.ready &&
      snap.fonts_status == document.fonts.status
    )
  }

  override connect_signals(): void {
    super.connect_signals()
    const clear = () => {
      this._clear_extents()
      this._invalidate_hits()
    }
    const invalidate = () => this._invalidate_hits()
    this.connect(this.model.change, () => {
      this._validate_coordinates()
      clear()
    })
    this.connect(this.model.transformchange, clear)
    this.connect(this.model.exprchange, clear)

    const {parent} = this
    let source = parent.model.data_source
    const connect = () => {
      this.connect(source.change, clear)
      this.connect(source.data_changed, clear)
      this.connect(source.selected.change, invalidate)
    }
    connect()
    this.on_change(parent.model.properties.data_source, () => {
      this.disconnect(source.change, clear)
      this.disconnect(source.data_changed, clear)
      this.disconnect(source.selected.change, invalidate)
      source = parent.model.data_source
      clear()
      connect()
    })
    this.on_change([
      parent.model.properties.visible,
      parent.model.properties.x_range_name,
      parent.model.properties.y_range_name,
      parent.model.properties.coordinates,
    ], invalidate)
    this.on_transitive_change(parent.model.properties.view, invalidate, {
      signals: (view) => [view.change, view.properties.indices.change],
    })
    this.connect(parent.glyph.model.change, invalidate)
    this.connect(parent.glyph.model.transformchange, invalidate)
    this.connect(parent.glyph.model.exprchange, invalidate)
    for (const variant of [parent.selection_glyph, parent.nonselection_glyph, parent.hover_glyph, parent.muted_glyph]) {
      if (variant != null) {
        this.connect(variant.model.change, invalidate)
      }
    }
    this.connect(parent.plot_view.frame.model.change, invalidate)
    for (const property of parent.plot_view.coordinate_source_properties) {
      this.on_transitive_change(property, invalidate, {
        signals: (range) => range instanceof FactorRange ? [range.change, range.invalidate_synthetic] : [range.change],
      })
    }
  }

  override paint_candidates(glyph: GlyphView, masked: Indices): Indices {
    this._line_prepared = false
    return super.paint_candidates(glyph, masked)
  }

  override prepare_attachment(glyph: GlyphView, indices: Int32Array): PreparedAttachment | null {
    const {model} = this
    if (!this.is_active(glyph)) {
      if (!this._in_hit_pass) {
        this.clear_hits()
      }
      return null
    }
    if (indices.length == 0) {
      if (!this._in_hit_pass) {
        this._hit_targets = []
        this._hits_valid = true
        this._hit_snapshot = this._capture_hit_snapshot()
      }
      return null
    }
    const {data_source, view} = this.parent.model
    this.set_visuals(data_source, view.indices, this._text)
    const prepared = this._prepare_labels(glyph, indices)
    if (!this._in_hit_pass) {
      this._hit_targets = []
      this._hits_valid = true
      this._hit_snapshot = this._capture_hit_snapshot()
    }
    for (const {hit} of prepared) {
      if (hit != null) {
        this._hit_targets.push(hit)
      }
    }
    if (prepared.length == 0) {
      return null
    }
    const {padding, background_fill_color, background_fill_alpha} = model
    return {
      paint: (ctx) => {
        for (const {box} of prepared) {
          paint_label(ctx, box, background_fill_color, background_fill_alpha, padding)
        }
      },
    }
  }

  override hit_test(geometry: Geometry): number[] | null {
    const {parent} = this
    if (!this.is_active(parent.glyph) || !parent.displayed || !parent.is_renderable) {
      this.clear_hits()
      return null
    }
    if (!this._hits_valid || !this._is_hit_cache_current()) {
      parent.sync_attachment_hits()
    }
    if (this._hit_targets.length == 0) {
      return null
    }
    const hits: number[] = []
    for (const target of this._hit_targets) {
      if (label_hits_geometry(target, geometry)) {
        hits.push(target.index)
      }
    }
    return hits.length > 0 ? hits : null
  }

  private _text_reach(label: string, row: number, base_font_size: number, font_requests: Set<string>): Size {
    if (this._widths.length == 0) {
      const length = this.parent.model.data_source.length
      this._widths = new Float64Array(length).fill(NaN)
      this._heights = new Float64Array(length)
    }
    const width = this._widths[row]
    if (!Number.isNaN(width)) {
      return {width, height: this._heights[row]}
    }
    const style = this._text
    const font = TextBox.font_value(style.text_font_style.get(row), style.text_font_size.get(row), style.text_font.get(row), 1, base_font_size)
    const line_height = style.text_line_height.get(row)
    if (!font_requests.has(font)) {
      style.values(row) // Request the font even if its labels are currently culled.
      font_requests.add(font)
    }
    const cached = this._extents.get(label)
    const reach = cached?.font == font && cached.line_height == line_height
      ? cached.reach : TextBox.text_reach(label, font, line_height)
    if (document.fonts.status == "loaded") {
      if (this._extents.size < 32_768) {
        this._extents.set(label, {font, line_height, reach})
      }
      this._widths[row] = reach.width
      this._heights[row] = reach.height
    }
    return reach
  }

  private _is_culled(label: string, row: number, sx: number, sy: number, auto: boolean, orientation: TextOrientation,
      culling: LabelCulling): boolean {
    const {model, _text: style} = this
    const {bounds: {left, right, top, bottom}, base_font_size, font_requests} = culling
    const {padding} = model
    const x_distance = max(sx - right, left - sx)
    const y_distance = max(sy - bottom, top - sy)
    if (x_distance > 0 || y_distance > 0) {
      const reach = this._text_reach(label, row, base_font_size, font_requests)
      const width = orientation == "path" ? hypot(reach.width, reach.height) : reach.width
      const height = orientation == "path" ? width : reach.height
      // Auto placement can shift by one box size.
      // The default miter limit lets strokes reach five line widths beyond their paths.
      const stroke = 5*max(1, abs(style.text_outline_width.get(row)))
      const x_reach = width + max(padding, stroke) + (auto ? width + padding + 2 : 0)
      const y_reach = height + max(padding, stroke) + (auto ? height + padding + 2 : 0)
      if (x_distance > x_reach || y_distance > y_reach) {
        return true
      }
    }
    return false
  }

  private _offset_position(anchor: XY & {angle?: number}, dx: number, dy: number, normal: number): XY | null {
    const {x_offset, y_offset, normal_offset} = this.model.properties
    const {xscale, yscale} = this.parent
    const tangent = anchor.angle ?? 0
    const nx = sin(tangent)
    const ny = -cos(tangent)
    const x_in_data = x_offset.units == "data"
    const y_in_data = y_offset.units == "data"
    let data_dx = x_in_data ? dx : 0
    let data_dy = y_in_data ? dy : 0
    const normal_data = anchor.angle != null && normal != 0 && normal_offset.units == "data"
    const x_data = normal_data || data_dx != 0 ? xscale.invert(anchor.x) : null
    const y_data = normal_data || data_dy != 0 ? yscale.invert(anchor.y) : null
    if ((x_data != null && !Number.isFinite(x_data)) || (y_data != null && !Number.isFinite(y_data))) {
      return null
    }
    if (normal_data && x_data != null && y_data != null) {
      const ux = xscale.invert(anchor.x + nx) - x_data
      const uy = yscale.invert(anchor.y + ny) - y_data
      const length = hypot(ux, uy)
      if (!(length > 0) || !Number.isFinite(length)) {
        return null
      }
      data_dx += normal*ux/length
      data_dy += normal*uy/length
    }
    const screen_normal = anchor.angle != null && normal_offset.units == "screen" ? normal : 0
    const sx = (x_data != null && data_dx != 0 ? xscale.compute(x_data + data_dx) : anchor.x) +
      (x_in_data ? 0 : dx) + screen_normal*nx
    const sy = (y_data != null && data_dy != 0 ? yscale.compute(y_data + data_dy) : anchor.y) -
      (y_in_data ? 0 : dy) + screen_normal*ny
    return Number.isFinite(sx + sy) ? {x: sx, y: sy} : null
  }

  private _prepare_labels(glyph: GlyphView, indices: Int32Array): PreparedLabel[] {
    const {model} = this
    const {data_source, view} = this.parent.model
    const style = this._text
    const {text, at, orientation, x_offset, y_offset, normal_offset} = model.properties
    const anchors = at.uniform(data_source, view.indices)
    const scalar_at = anchors.is_Scalar() ? anchors.value : null
    const scalar_anchor = scalar_at == null ? null : attachment_anchor(glyph.model, scalar_at)
    if (anchors.is_scalar && scalar_anchor == null) {
      return []
    }

    const labels = text.uniform(data_source, view.indices)
    const orientations = orientation.uniform(data_source, view.indices)
    const x_offsets = x_offset.uniform(data_source, view.indices)
    const y_offsets = y_offset.uniform(data_source, view.indices)
    const normal_offsets = normal_offset.uniform(data_source, view.indices)
    const {padding, background_fill_color, background_fill_alpha} = model
    const {plot_view} = this.parent
    const base_font_size = plot_view.base_font_size ?? TextBox.default_base_font_size
    const bounds = this.canvas.bbox
    const fonts_ready = document.fonts.ready
    if (fonts_ready != this._fonts_ready || base_font_size != this._base_font_size) {
      this._clear_extents()
      this._base_font_size = base_font_size
      this._fonts_ready = fonts_ready
    }
    const culling: LabelCulling = {bounds, base_font_size, font_requests: new Set()}
    const placed: PreparedLabel[] = []
    const line_path = glyph instanceof LineView && scalar_anchor != null && is_line_path_anchor(scalar_anchor)
    if (line_path && this._line_prepared) {
      return []
    }
    const line_anchor = line_path ? resolve_anchor(glyph, 0, scalar_anchor) : null
    if (line_anchor != null) {
      this._line_prepared = true
    }
    const selected = line_path ? line_anchor?.index == null ? [] : [line_anchor.index] : this.selected_indices(indices)
    for (const i of selected) {
      const row = view.indices_array[i]
      if (line_path && model.rows != null && !model.rows.includes(row)) {
        continue
      }
      const value = labels.get(row)
      if (value == null || value == "" || !style.v_doit(row)) {
        continue
      }
      const anchor_at = scalar_anchor ?? (() => {
        const fraction = anchors.get(row)
        return isNumber(fraction) ? attachment_anchor(glyph.model, fraction) : null
      })()
      const orientation_value = orientations.get(row)
      if (anchor_at == null || !TextOrientation.valid(orientation_value)) {
        continue
      }
      const label = String(value)
      const anchor = line_path ? line_anchor : resolve_anchor(glyph, i, anchor_at)
      const dx = x_offsets.get(row)
      const dy = y_offsets.get(row)
      if (anchor == null) {
        continue
      }
      const normal = anchor.angle == null ? 0 : normal_offsets.get(row)
      if (!Number.isFinite(dx + dy + normal)) {
        continue
      }
      const position = this._offset_position(anchor, dx, dy, normal)
      if (position == null) {
        continue
      }
      const {x: sx, y: sy} = position
      const auto = scalar_at == "auto" && anchor_at != "center" && dx == 0 && dy == 0
      if (this._is_culled(label, row, sx, sy, auto, orientation_value, culling)) {
        continue
      }
      const angle = (() => {
        const angle = orientation_value == "path" ? anchor.angle ?? 0 : 0
        return model.keep_upright ? upright_angle(angle) : angle
      })()
      const box = new TextBox({text: label})
      box.base_font_size = base_font_size
      box.position = {sx, sy}
      box.angle = angle
      box.visuals = style.values(row)
      if (auto && (glyph instanceof HBarView || glyph instanceof VBarView)) {
        const start = resolve_anchor(glyph, i, "start") ?? anchor
        position_label(box, anchor, start, glyph, padding)
      }
      const hit = label_hit_geometry(i, box, background_fill_color, background_fill_alpha, padding)
      placed.push({box, hit})
    }
    return placed
  }
}

export namespace AttachedLabels {
  export type Props = RowAttachment.Props & TextVector & {
    text: p.NullStringSpec
    x_offset: SignedOffsetSpec
    y_offset: SignedOffsetSpec
    normal_offset: SignedOffsetSpec
    background_fill_color: p.Property<Color | null>
    background_fill_alpha: p.Property<number>
    padding: p.Property<number>
    orientation: TextOrientationSpec
    keep_upright: p.Property<boolean>
  }
  export type Attrs = p.AttrsOf<Props>
}
export type AttachedLabelsOptions = Partial<Omit<AttachedLabels.Attrs, "text" | "at" | "orientation">> & {
  at?: AttachmentAnchor | Vector<AttachmentAnchor>
  orientation?: TextOrientation | Vector<TextOrientation>
}
export interface AttachedLabels extends AttachedLabels.Attrs {}
export class AttachedLabels extends RowAttachment {
  declare properties: AttachedLabels.Props
  declare __view_type__: AttachedLabelsView

  static {
    this.prototype.default_view = AttachedLabelsView
    this.mixins<TextVector>(TextVector)
    this.define<AttachedLabels.Props>(({Alpha, Bool, Color, NonNegative, Nullable, Number}) => ({
      text: [p.NullStringSpec, null],
      x_offset: [SignedOffsetSpec, 0],
      y_offset: [SignedOffsetSpec, 0],
      normal_offset: [SignedOffsetSpec, 0],
      background_fill_color: [Nullable(Color), null],
      background_fill_alpha: [Alpha, 1],
      padding: [NonNegative(Number), 3],
      orientation: [TextOrientationSpec, "screen"],
      keep_upright: [Bool, true],
    }))
    this.override<AttachedLabels.Props>({text_font_size: "10pt", text_align: "center", text_baseline: "middle"})
  }
}
