import * as p from "core/properties"
import {ColumnarDataSource} from "../sources/columnar_data_source"
import type {IndexedDataSource} from "../sources/indexed_data_source"
import {GroupedMarker, GroupedMarkerView} from "./grouped_marker"

export interface MultiScatterView extends MultiScatter.Data {}

export class MultiScatterView extends GroupedMarkerView {
  declare model: MultiScatter
}

export namespace MultiScatter {
  export type Attrs = p.AttrsOf<Props>
  export type Props = GroupedMarker.Props & {xs: p.CoordinateSeqSpec, ys: p.CoordinateSeqSpec}
  export type Data = GroupedMarker.Data
}

export interface MultiScatter extends MultiScatter.Attrs {}

export class MultiScatter extends GroupedMarker {
  declare properties: MultiScatter.Props
  declare __view_type__: MultiScatterView

  check_source(source: IndexedDataSource): void {
    if (!(source instanceof ColumnarDataSource)) {
      throw new Error("MultiScatter requires a ColumnarDataSource")
    }
  }

  static {
    this.prototype.default_view = MultiScatterView
    this.define<MultiScatter.Props>(() => ({
      xs: [ p.XCoordinateSeqSpec, {field: "xs"} ],
      ys: [ p.YCoordinateSeqSpec, {field: "ys"} ],
    }))
  }
}
