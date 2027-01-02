import {Plot} from "./plot"
import {XYPlotView} from "./xy_plot_canvas"
export {XYPlotView}
import {CartesianMapping} from "../coordinates/cartesian_mapping"
import {Range} from "../ranges/range"
import {DataRange1d} from "../ranges/data_range1d"
import {Scale} from "../scales/scale"
import {LinearScale} from "../scales/linear_scale"
import {WindowAxis} from "core/enums"
import type {Dict} from "core/types"
import type {Side} from "core/enums"
import type {Many} from "core/collections"
import {many} from "core/collections"
import type * as p from "core/properties"
import {Axis} from "../axes/axis"
import {Grid} from "../grids/grid"

export namespace XYPlot {
  export type Attrs = p.AttrsOf<Props>
  export type Props = Omit<Plot.Props, "coordinate_system"> & {
    readonly coordinate_system: p.InitOnly<CartesianMapping>
    x_range: p.Property<Range>
    y_range: p.Property<Range>

    x_scale: p.Property<Scale>
    y_scale: p.Property<Scale>

    extra_x_ranges: p.Property<Dict<Range>>
    extra_y_ranges: p.Property<Dict<Range>>

    extra_x_scales: p.Property<Dict<Scale>>
    extra_y_scales: p.Property<Dict<Scale>>

    window_axis: p.Property<WindowAxis>

    match_aspect: p.Property<boolean>
    aspect_scale: p.Property<number>
  }
}

export interface XYPlot extends XYPlot.Attrs {}

export class XYPlot extends Plot {
  declare __view_type__: XYPlotView
  declare properties: XYPlot.Props
  declare readonly coordinate_system: CartesianMapping

  protected _axes(...sides: Side[]): Many<Axis> {
    return this._guides(Axis, ...sides)
  }

  get xaxis(): Axis {
    return this._first(this.xaxes, "x-axis", "xaxes")
  }
  get xaxes(): Many<Axis> {
    return this._axes("above", "below")
  }
  get yaxis(): Axis {
    return this._first(this.yaxes, "y-axis", "yaxes")
  }
  get yaxes(): Many<Axis> {
    return this._axes("left", "right")
  }
  get axis(): Axis {
    return this._first(this.axes, "axis", "axes")
  }
  get axes(): Many<Axis> {
    return this._axes("above", "below", "left", "right")
  }

  protected _grids(...dimensions: (0 | 1)[]): Many<Grid> {
    return many(dimensions.flatMap((dimension) => {
      return this._guides(Grid, "center").filter((renderer) => renderer.dimension == dimension)
    }))
  }

  get xgrid(): Grid {
    return this._first(this.xgrids, "x-grid", "xgrids")
  }
  get xgrids(): Many<Grid> {
    return this._grids(0)
  }
  get ygrid(): Grid {
    return this._first(this.ygrids, "y-grid", "ygrids")
  }
  get ygrids(): Many<Grid> {
    return this._grids(1)
  }
  get grid(): Grid {
    return this._first(this.grids, "grid", "grids")
  }
  get grids(): Many<Grid> {
    return this._grids(0, 1)
  }

  static {
    this.prototype.default_view = XYPlotView

    this.define<XYPlot.Props>(({Bool, Dict, InitOnly, Num, Ref}) => ({
      coordinate_system: [ InitOnly(Ref(CartesianMapping)), () => CartesianMapping.create() ],

      x_range:           [ Ref(Range), () => DataRange1d.create() ],
      y_range:           [ Ref(Range), () => DataRange1d.create() ],

      x_scale:           [ Ref(Scale), () => LinearScale.create() ],
      y_scale:           [ Ref(Scale), () => LinearScale.create() ],

      extra_x_ranges:    [ Dict(Ref(Range)), {} ],
      extra_y_ranges:    [ Dict(Ref(Range)), {} ],

      extra_x_scales:    [ Dict(Ref(Scale)), {} ],
      extra_y_scales:    [ Dict(Ref(Scale)), {} ],

      window_axis:       [ WindowAxis, "none" ],

      match_aspect:      [ Bool, false ],
      aspect_scale:      [ Num, 1 ],
    }))
  }
}
