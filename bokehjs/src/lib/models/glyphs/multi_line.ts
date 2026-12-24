import {BaseMultiLine, BaseMultiLineView} from "./base_multi_line"
import * as p from "core/properties"

const coordinate_props = ["xs", "ys"] as const

export interface MultiLineView extends MultiLine.Data {}

export class MultiLineView extends BaseMultiLineView {
  declare model: MultiLine

  override get coordinate_props(): typeof coordinate_props {
    return coordinate_props
  }

  protected override _project_data(): void {
    this._project_xy<MultiLine.Data>("xs", this.xs.data, "ys", this.ys.data)
  }
}

export namespace MultiLine {
  export type Attrs = p.AttrsOf<Props>
  export type Props = BaseMultiLine.Props & {xs: p.CoordinateSeqSpec, ys: p.CoordinateSeqSpec}
  export type Mixins = BaseMultiLine.Mixins
  export type Visuals = BaseMultiLine.Visuals
  export type Data = p.GlyphDataOf<Props> & BaseMultiLine.Data
}

export interface MultiLine extends MultiLine.Attrs {}

export class MultiLine extends BaseMultiLine {
  declare properties: MultiLine.Props
  declare __view_type__: MultiLineView

  static {
    this.prototype.default_view = MultiLineView
    this.define<MultiLine.Props>({
      xs: [p.XCoordinateSeqSpec, {field: "xs"}],
      ys: [p.YCoordinateSeqSpec, {field: "ys"}],
    })
  }
}
