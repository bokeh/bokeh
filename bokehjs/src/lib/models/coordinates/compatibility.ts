import type {Glyph} from "../glyphs/glyph"
import {PolarSubplot} from "./polar_subplot"
import {CoordinateMapping} from "./coordinate_mapping"
import type {CoordinateContext} from "./coordinate_context"
import type {Model} from "../../model"
import type {PlotMapping} from "./plot_mapping"

/** For implementations that transform coordinates independently along each axis. */
export function require_separable_coordinates(model: Model, mapping: PlotMapping): string | null {
  return mapping.is_separable ? null : `${model.type} is not supported by ${mapping.type}`
}

export function glyph_coordinate_error(glyph: Glyph, mapping: CoordinateContext | PlotMapping): string | null {
  const system = mapping instanceof PolarSubplot ? mapping.coordinate_system : mapping
  return system instanceof CoordinateMapping ? null : glyph.coordinate_error(system)
}
