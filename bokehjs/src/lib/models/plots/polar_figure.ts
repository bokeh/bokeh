import {PolarPlot} from "./polar_plot"
import type * as p from "core/properties"

export namespace PolarFigure {
  export type Attrs = p.AttrsOf<Props>
  export type Props = PolarPlot.Props
}

export interface PolarFigure extends PolarFigure.Attrs {}

export class PolarFigure extends PolarPlot {
  declare properties: PolarFigure.Props
}
