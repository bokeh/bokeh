import {logger} from "core/logging"
import {TextAnnotation, TextAnnotationView} from "./text_annotation"
import {compute_angle, invert_angle, atan2} from "core/util/math"
import type {CoordinateMapper} from "core/util/bbox"
import {CoordinateUnits, AngleUnits, Direction} from "core/enums"
import type * as p from "core/properties"
import type {Pannable, PanEvent, KeyModifiers} from "core/ui_events"
import {Signal} from "core/signaling"
import {DragSession} from "core/drag_session"
import type {PanPhase} from "core/drag_session"
import {rotate_around} from "core/util/affine"
import type {XY, SXY} from "core/util/bbox"
import {TextAnchor} from "../common/kinds"
import * as resolve from "../common/resolve"
import {isNumber} from "core/util/types"
import {Coordinate} from "../coordinates/coordinate"

const {PI} = Math

type HitTarget = "area"

type RotateSnapshot = {
  /** Screen-space angle at the start of rotation. */
  angle: number
  /** Where rotation started. */
  base: SXY
  /** The model's angle (in its units and direction), to restore on cancel. */
  model_angle: number
}

function xy<T>(x: T, y: T): XY<T> {
  return {x, y}
}

export class LabelView extends TextAnnotationView implements Pannable {
  declare model: Label
  declare visuals: Label.Visuals

  private get data_error(): string | null {
    if (this.coordinates.is_separable) {
      return null
    }
    const {x, y, x_units, y_units} = this.model
    if ((x_units == "data") != (y_units == "data")) {
      return "Polar labels require both x_units and y_units to be data, or neither"
    }
    if (x_units == "data" && (x instanceof Coordinate || y instanceof Coordinate)) {
      return "Polar data labels require numeric radius and angle positions"
    }
    return null
  }

  private _reported_data_error = false

  override get uses_plot_coordinate_system(): boolean {
    return true
  }

  get mappers(): XY<CoordinateMapper> {
    function mapper(units: CoordinateUnits, scale: CoordinateMapper, view: CoordinateMapper, canvas: CoordinateMapper) {
      switch (units) {
        case "canvas": return canvas
        case "screen": return view
        case "data":   return scale
      }
    }

    const overlay = this.model
    const parent = this.layout ?? this.plot_view.frame
    const {x_scale, y_scale} = this.coordinates
    const {x_view, y_view} = parent.bbox
    const {x_screen, y_screen} = this.plot_view.canvas.bbox

    const xy = {
      x: mapper(overlay.x_units, x_scale, x_view, x_screen),
      y: mapper(overlay.y_units, y_scale, y_view, y_screen),
    }

    return xy
  }

  get anchor(): XY<number> {
    const {align, baseline} = this.visuals.text.values()
    return resolve.text_anchor(this.model.anchor, align, baseline)
  }

  get angle(): number {
    const {angle, angle_units, direction} = this.model
    return compute_angle(angle, angle_units, direction)
  }

  get origin(): SXY {
    const {x, y, x_offset, y_offset, x_units, y_units} = this.model
    const problem = this.data_error
    if (problem != null) {
      if (!this._reported_data_error) {
        logger.warn(`Skipping ${this.model.type}: ${problem}`)
        this._reported_data_error = true
      }
      return {sx: NaN, sy: NaN}
    }
    this._reported_data_error = false
    if (x_units == "data" && y_units == "data" && isNumber(x) && isNumber(y)) {
      const [sx, sy] = this.coordinates.compute(x, y)
      return {sx: sx + x_offset, sy: sy - y_offset}
    }
    const {mappers} = this

    const compute = (dim: "x" | "y", value: number | Coordinate, mapper: CoordinateMapper): number => {
      return value instanceof Coordinate ? this.resolve_as_scalar(value, dim) : mapper.compute(value)
    }

    const sx = compute("x", x, mappers.x) + x_offset
    const sy = compute("y", y, mappers.y) - y_offset // TODO this needs to be unified with the rest of bokehjs

    return {sx, sy}
  }

  override interactive_hit(sx: number, sy: number): boolean {
    if (!this.model.visible || !this.model.editable) {
      return false
    }
    return this._hit_test(sx, sy) == "area"
  }

  protected _hit_test(cx: number, cy: number): HitTarget | null {
    const {sx, sy, anchor, angle, width, height} = this._rect

    const {x, y} = rotate_around(xy(cx, cy), xy(sx, sy), -angle)

    const left = sx - anchor.x*width
    const top = sy - anchor.y*height
    const right = left + width
    const bottom = top + height

    if (left <= x && x <= right && top <= y && y <= bottom) {
      return "area"
    } else {
      return null
    }
  }

  private _can_hit(_target: HitTarget): boolean {
    return true
  }

  private readonly _drag = new DragSession<HitTarget, RotateSnapshot>(({model_angle}) => {
    this.model.angle = model_angle
  })

  on_pan_start(ev: PanEvent): boolean {
    if (this.model.visible && this.model.editable) {
      const {sx, sy} = ev
      const target = this._hit_test(sx, sy)
      if (target != null && this._can_hit(target)) {
        this._drag.start(target, {angle: this.angle, base: {sx, sy}, model_angle: this.model.angle})
        this.model.pan.emit(["pan:start", ev.modifiers])
        return true
      }
    }
    return false
  }

  on_pan(ev: PanEvent): void {
    const {dx, dy} = ev
    const {angle, base} = this._drag.state.snapshot
    const {origin} = this

    const angle0 = atan2([origin.sx, origin.sy], [base.sx, base.sy])
    const angle1 = atan2([origin.sx, origin.sy], [base.sx + dx, base.sy + dy])

    const da = angle1 - angle0
    const na = angle + da

    const nna = na % (2*PI)

    const {angle_units, direction} = this.model
    this.model.angle = invert_angle(nna, angle_units, direction)

    this.model.pan.emit(["pan", ev.modifiers])
  }

  on_pan_end(ev: PanEvent): void {
    this._drag.end()
    this.model.pan.emit(["pan:end", ev.modifiers])
  }

  on_pan_cancel(ev: PanEvent): void {
    this._drag.cancel()
    this.model.pan.emit(["pan:cancel", ev.modifiers])
  }

  override cursor(sx: number, sy: number): string | null {
    const target = this._drag.target ?? this._hit_test(sx, sy)
    if (target == null || !this._can_hit(target)) {
      return null
    }
    return "var(--bokeh-cursor-rotate)"
  }
}

export namespace Label {
  export type Props = TextAnnotation.Props & {
    anchor: p.Property<TextAnchor>
    x: p.Property<number | Coordinate>
    y: p.Property<number | Coordinate>
    x_units: p.Property<CoordinateUnits>
    y_units: p.Property<CoordinateUnits>
    x_offset: p.Property<number>
    y_offset: p.Property<number>
    angle: p.Property<number>
    angle_units: p.Property<AngleUnits>
    direction: p.Property<Direction>
    editable: p.Property<boolean>
  }

  export type Attrs = p.AttrsOf<Props>

  export type Visuals = TextAnnotation.Visuals
}

export interface Label extends Label.Attrs {}

export class Label extends TextAnnotation {
  declare properties: Label.Props
  declare __view_type__: LabelView

  static {
    this.prototype.default_view = LabelView

    this.define<Label.Props>(({Angle, Bool, Float, Number, Or, Ref}) => ({
      anchor:      [ TextAnchor, "auto" ],
      x:           [ Or(Float, Ref(Coordinate)) ],
      y:           [ Or(Float, Ref(Coordinate)) ],
      x_units:     [ CoordinateUnits, "data" ],
      y_units:     [ CoordinateUnits, "data" ],
      x_offset:    [ Number, 0 ],
      y_offset:    [ Number, 0 ],
      angle:       [ Angle, 0 ],
      angle_units: [ AngleUnits, "rad" ],
      direction:   [ Direction, "anticlock" ],
      editable:    [ Bool, false ],
    }))
  }

  readonly pan = new Signal<[PanPhase, KeyModifiers], this>(this, "pan")
}
