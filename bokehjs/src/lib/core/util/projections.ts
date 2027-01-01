import type {LatLon} from "../enums"
import type {Arrayable} from "../types"
import {infer_type} from "../types"
import {degrees, radians} from "./math"

const {PI, abs, atan, exp, log, max, min, sign, tan} = Math

// Web Mercator (EPSG:3857) uses the WGS 84 semi-major axis in meters.
export const mercator_radius = 6_378_137

/** Wrap longitude in degrees, preserving the sign of the antimeridian. */
export function wrap_longitude(lon: number): number {
  if (abs(lon) <= 180) {
    return lon
  }
  const wrapped = lon%360
  // Rounding error at a projected world edge grows with the unwrapped longitude.
  const tolerance = 1e-11 + 2*Number.EPSILON*abs(lon)
  if (abs(abs(wrapped) - 180) < tolerance) {
    return sign(wrapped)*180
  }
  return abs(wrapped) <= 180 ? wrapped : wrapped - sign(wrapped)*360
}

/** Project longitude and latitude in degrees to Web Mercator meters. */
export function to_mercator(lon: number, lat: number): [number, number] {
  if (!isFinite(lon) || !isFinite(lat)) {
    return [NaN, NaN]
  }

  const phi = radians(lat)
  if (abs(phi) >= PI/2 - 1e-10) {
    return [NaN, NaN]
  }

  const x = mercator_radius*radians(wrap_longitude(lon))
  const y = mercator_radius*log(tan(PI/4 + phi/2))
  return [x, y]
}

/** Convert Web Mercator meters to longitude and latitude in degrees. */
export function from_mercator(x: number, y: number): [number, number] {
  if (!isFinite(x) || !isFinite(y)) {
    return [NaN, NaN]
  }

  const lon = wrap_longitude(degrees(x/mercator_radius))
  const lat = degrees(PI/2 - 2*atan(exp(-y/mercator_radius)))
  return [lon, lat]
}

export const wgs84_mercator = {
  compute: to_mercator,
  invert: from_mercator,
}

const mercator_bounds = {
  lon: [-20026376.39, 20026376.39],
  lat: [-20048966.10, 20048966.10],
}

const latlon_bounds = {
  lon: [-180, 180],
  lat: [-85.06, 85.06],
}

export function clip_mercator(low: number, high: number, dimension: LatLon): [number, number] {
  const [vmin, vmax] = mercator_bounds[dimension]
  return [max(low, vmin), min(high, vmax)]
}

export function in_bounds(value: number, dimension: LatLon): boolean {
  const [min, max] = latlon_bounds[dimension]
  return min < value && value < max
}

export namespace inplace {
  export function project_xy(x: Arrayable<number>, y: Arrayable<number>, merc_x?: Arrayable<number>, merc_y?: Arrayable<number>): void {
    const n = min(x.length, y.length)
    merc_x ??= x
    merc_y ??= y
    for (let i = 0; i < n; i++) {
      const xi = x[i]
      const yi = y[i]
      const [merc_xi, merc_yi] = wgs84_mercator.compute(xi, yi)
      merc_x[i] = merc_xi
      merc_y[i] = merc_yi
    }
  }

  export function project_xsys(xs: Arrayable<number>[], ys: Arrayable<number>[], merc_xs?: Arrayable<number>[], merc_ys?: Arrayable<number>[]): void {
    const n = min(xs.length, ys.length)
    merc_xs ??= xs
    merc_ys ??= ys
    for (let i = 0; i < n; i++) {
      project_xy(xs[i], ys[i], merc_xs[i], merc_ys[i])
    }
  }
}

export function project_xy(x: Arrayable<number>, y: Arrayable<number>): [Arrayable<number>, Arrayable<number>] {
  const n = min(x.length, y.length)
  const ArrayType = infer_type(x, y)
  const merc_x = new ArrayType(n)
  const merc_y = new ArrayType(n)
  inplace.project_xy(x, y, merc_x, merc_y)
  return [merc_x, merc_y]
}

export function project_xsys(xs: Arrayable<number>[], ys: Arrayable<number>[]): [Arrayable<number>[], Arrayable<number>[]] {
  const n = min(xs.length, ys.length)
  const merc_xs: Arrayable<number>[] = new Array(n)
  const merc_ys: Arrayable<number>[] = new Array(n)
  for (let i = 0; i < n; i++) {
    const [merc_x, merc_y] = project_xy(xs[i], ys[i])
    merc_xs[i] = merc_x
    merc_ys[i] = merc_y
  }
  return [merc_xs, merc_ys]
}
