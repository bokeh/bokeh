import {label_coordinate_error, uses_data_coordinates} from "./annotation"
import {FactorRange} from "../ranges/factor_range"
import {DataAnnotation, DataAnnotationView} from "./data_annotation"
import * as mixins from "core/property_mixins"
import type * as visuals from "core/visuals"
import {CoordinateUnits} from "core/enums"
import {TextBox} from "core/graphics"
import * as p from "core/properties"
import type {FloatArray} from "core/types"
import {ScreenArray} from "core/types"
import type {Context2d} from "core/util/canvas"
import {trace_rect} from "core/util/canvas"

export class LabelSetView extends DataAnnotationView {
  declare model: LabelSet
  declare visuals: LabelSet.Visuals

  protected override get data_error(): string | null {
    const {x_units, y_units} = this.model
    return label_coordinate_error(this.coordinates, x_units, y_units)
  }

  override get uses_plot_coordinate_system(): boolean {
    return true
  }

  protected _x: FloatArray
  protected _y: FloatArray
  protected sx: ScreenArray
  protected sy: ScreenArray
  protected text: p.Uniform<string | null>
  protected angle: p.Uniform<number>
  protected x_offset: p.Uniform<number>
  protected y_offset: p.Uniform<number>

  map_data(): void {
    if (!this.has_valid_data) {
      this.sx = new ScreenArray(this._x.length).fill(NaN)
      this.sy = new ScreenArray(this._y.length).fill(NaN)
      return
    }
    if (uses_data_coordinates(this.model.x_units, this.model.y_units)) {
      const {coordinates} = this
      const {y_source} = coordinates
      const y = !coordinates.is_separable && y_source instanceof FactorRange ? y_source.v_synthetic(this._y) : this._y
      ;[this.sx, this.sy] = coordinates.map_to_screen(this._x, y)
      return
    }
    const {x_scale, y_scale} = this.coordinates
    const panel = this.layout ?? this.plot_view.frame

    this.sx = (() => {
      switch (this.model.x_units) {
        case "canvas":
          return new ScreenArray(this._x)
        case "screen":
          return panel.bbox.xview.v_compute(this._x)
        case "data":
          return x_scale.v_compute(this._x)
      }
    })()

    this.sy = (() => {
      switch (this.model.y_units) {
        case "canvas":
          return new ScreenArray(this._y)
        case "screen":
          return panel.bbox.yview.v_compute(this._y)
        case "data":
          return y_scale.v_compute(this._y)
      }
    })()
  }

  _paint_data(ctx: Context2d): void {
    for (let i = 0, end = this.text.length; i < end; i++) {
      const x_offset_i = this.x_offset.get(i)
      const y_offset_i = this.y_offset.get(i)
      const sx_i = this.sx[i] + x_offset_i
      const sy_i = this.sy[i] - y_offset_i
      const angle_i = this.angle.get(i)
      const text_i = this.text.get(i)

      if (!isFinite(sx_i + sy_i + angle_i) || text_i == null) {
        continue
      }

      this._paint_text(ctx, i, `${text_i}`, sx_i, sy_i, angle_i)
    }
  }

  protected _paint_text(ctx: Context2d, i: number, text: string, sx: number, sy: number, angle: number): void {
    const graphics = new TextBox({text})
    graphics.angle = angle
    graphics.position = {sx, sy}
    graphics.visuals = this.visuals.text.values(i)

    const {background_fill, background_hatch, border_line} = this.visuals
    if (background_fill.doit || background_hatch.doit || border_line.doit) {
      ctx.beginPath()
      trace_rect(ctx, graphics.rect())

      this.visuals.background_fill.apply(ctx, i)
      this.visuals.background_hatch.apply(ctx, i)
      this.visuals.border_line.apply(ctx, i)
    }

    if (this.visuals.text.v_doit(i)) {
      graphics.paint(ctx)
    }
  }
}

export namespace LabelSet {
  export type Attrs = p.AttrsOf<Props>

  export type Props = DataAnnotation.Props & {
    x: p.XCoordinateSpec
    y: p.YCoordinateSpec
    x_units: p.Property<CoordinateUnits>
    y_units: p.Property<CoordinateUnits>
    text: p.NullStringSpec
    angle: p.AngleSpec
    x_offset: p.NumberSpec
    y_offset: p.NumberSpec
  } & Mixins

  export type Mixins =
    mixins.TextVector &
    mixins.Prefixed<"border", mixins.LineVector> &
    mixins.Prefixed<"background", mixins.FillVector> &
    mixins.Prefixed<"background", mixins.HatchVector>

  export type Visuals = DataAnnotation.Visuals & {
    text: visuals.TextVector
    border_line: visuals.LineVector
    background_fill: visuals.FillVector
    background_hatch: visuals.HatchVector
  }
}

export interface LabelSet extends LabelSet.Attrs {}

export class LabelSet extends DataAnnotation {
  declare properties: LabelSet.Props
  declare __view_type__: LabelSetView

  static {
    this.prototype.default_view = LabelSetView

    this.mixins<LabelSet.Mixins>([
      mixins.TextVector,
      ["border_",     mixins.LineVector],
      ["background_", mixins.FillVector],
      ["background_", mixins.HatchVector],
    ])

    this.define<LabelSet.Props>({
      x:            [ p.XCoordinateSpec, {field: "x"} ],
      y:            [ p.YCoordinateSpec, {field: "y"} ],
      x_units:      [ CoordinateUnits, "data" ],
      y_units:      [ CoordinateUnits, "data" ],
      text:         [ p.NullStringSpec, {field: "text"} ],
      angle:        [ p.AngleSpec, 0 ],
      x_offset:     [ p.NumberSpec, {value: 0} ],
      y_offset:     [ p.NumberSpec, {value: 0} ],
    })

    this.override<LabelSet.Props>({
      background_fill_color: null,
      border_line_color: null,
    })
  }
}
