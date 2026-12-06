import type {Glyph} from "../glyphs/glyph"
import type {Tool} from "../tools/tool"
import type {CoordinateMapping} from "../coordinates/coordinate_mapping"
import {is_polar_glyph, polar_tool_error} from "../coordinates/compatibility"
import {Plot} from "./plot"
import {PolarPlotView} from "./polar_plot_canvas"
import {PolarMapping} from "../coordinates/polar_mapping"
import {Range1d} from "../ranges/range1d"
import type * as p from "core/properties"

export namespace PolarPlot {
  export type Attrs = p.AttrsOf<Props>
  export type Props = Omit<Plot.Props, "coordinate_system"> & {
    coordinate_system: p.Property<PolarMapping>
    radial_range: p.Property<Range1d>
    angular_range: p.Property<Range1d>
  }
}

export interface PolarPlot extends PolarPlot.Attrs {}

export class PolarPlot extends Plot {
  declare properties: PolarPlot.Props
  declare __view_type__: PolarPlotView
  declare coordinate_system: PolarMapping

  override coordinates_error(coordinates: CoordinateMapping | null): string | null {
    return coordinates != null ? "Subplots and renderer-level coordinate systems require a Cartesian parent plot" : null
  }

  override glyph_error(glyph: Glyph, coordinates: CoordinateMapping | null = null): string | null {
    return this.coordinates_error(coordinates) ?? (is_polar_glyph(glyph) ? null : `${glyph.type} is not supported by PolarMapping`)
  }

  override tool_error(tool: Tool): string | null {
    return polar_tool_error(tool)
  }

  static {
    this.prototype.default_view = PolarPlotView
    this.define<PolarPlot.Props>(({Ref}) => ({
      coordinate_system: [ Ref(PolarMapping), () => PolarMapping.create(), {once: true} ],
      radial_range: [ Ref(Range1d), () => Range1d.create({start: 0, end: 1}) ],
      angular_range: [ Ref(Range1d), () => Range1d.create({start: 0, end: 360}) ],
    }))
  }
}
