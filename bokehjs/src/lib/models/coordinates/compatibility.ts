import type {Model} from "../../model"
import type {PlotMapping} from "./plot_mapping"
import {PolarMapping} from "./polar_mapping"

/** For implementations that transform coordinates independently along each axis. */
export function require_separable_coordinates(model: Model, mapping: PlotMapping): string | null {
  return mapping.is_separable ? null : `${model.type} is not supported by ${mapping.type}`
}

export function require_polar_mapping(model: Model, mapping: PlotMapping): string | null {
  return mapping instanceof PolarMapping ? null : `${model.type} requires PolarMapping`
}
