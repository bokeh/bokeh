import type {CoordinateContext} from "../coordinates/coordinate_context"
import {Plot} from "./plot"
import {PolarPlotView} from "./polar_plot_canvas"
import {PolarMapping} from "../coordinates/polar_mapping"
import {Range1d} from "../ranges/range1d"
import {FactorRange} from "../ranges/factor_range"
import type * as p from "core/properties"

export namespace PolarPlot {
  export type Attrs = p.AttrsOf<Props>
  export type Props = Omit<Plot.Props, "coordinate_system"> & {
    coordinate_system: p.Property<PolarMapping>
    radial_range: p.Property<Range1d>
    angular_range: p.Property<Range1d | FactorRange>
  }
}

export interface PolarPlot extends PolarPlot.Attrs {}

export class PolarPlot extends Plot {
  declare properties: PolarPlot.Props
  declare __view_type__: PolarPlotView
  declare coordinate_system: PolarMapping

  override coordinates_error(coordinates: CoordinateContext | null): string | null {
    return coordinates != null ? "Subplots and renderer-level coordinate systems require a Cartesian parent plot" : null
  }

  static {
    this.prototype.default_view = PolarPlotView
    this.define<PolarPlot.Props>(({Or, Ref}) => ({
      coordinate_system: [ Ref(PolarMapping), () => PolarMapping.create(), {once: true} ],
      radial_range: [ Ref(Range1d), () => Range1d.create({start: 0, end: 1}) ],
      angular_range: [ Or(Ref(Range1d), Ref(FactorRange)), () => Range1d.create({start: 0, end: 360}) ],
    }))
  }
}
