import type {Arrayable} from "../types"
import {clamp, degrees, radians} from "./math"
import {to_mercator, from_mercator, wrap_longitude} from "./projections"

export {to_mercator, from_mercator}

const {abs, atan2, cos, hypot, min, sin, sqrt} = Math

// IUGG mean Earth radius (2a + b)/3 for WGS 84, in meters.
const mean_earth_radius = 6_371_008.8

function is_valid_position(lon: number, lat: number): boolean {
  return isFinite(lon) && abs(lat) <= 90
}

/** Great-circle distance in meters between two longitude/latitude pairs in degrees. */
export function haversine(lon0: number, lat0: number, lon1: number, lat1: number): number {
  if (!is_valid_position(lon0, lat0) || !is_valid_position(lon1, lat1)) {
    return NaN
  }
  if (lat0 == lat1 && abs(lat0) == 90) {
    return 0
  }

  const dlon = radians(wrap_longitude(lon1 - lon0))
  const dlat = radians(lat1 - lat0)
  // Rounding can push the haversine above one at antipodes.
  const a = clamp(sin(dlat/2)**2 + cos(radians(lat0))*cos(radians(lat1))*sin(dlon/2)**2, 0, 1)
  return 2*mean_earth_radius*atan2(sqrt(a), sqrt(1 - a))
}

/** Great-circle distance in meters between two Web Mercator positions. */
export function mercator_distance(x0: number, y0: number, x1: number, y1: number): number {
  return haversine(...from_mercator(x0, y0), ...from_mercator(x1, y1))
}

/** Cumulative great-circle distances in meters along a Web Mercator path. */
export function mercator_distances(xs: Arrayable<number>, ys: Arrayable<number>): number[] {
  const n = min(xs.length, ys.length)
  if (n == 0) {
    return []
  }

  const distances = new Array<number>(n)
  let previous = from_mercator(xs[0], ys[0])
  distances[0] = is_valid_position(...previous) ? 0 : NaN
  for (let i = 1; i < n; i++) {
    const current = from_mercator(xs[i], ys[i])
    distances[i] = distances[i-1] + haversine(...previous, ...current)
    previous = current
  }
  return distances
}

/** Initial great-circle bearing in degrees clockwise from true north. */
export function bearing(lon0: number, lat0: number, lon1: number, lat1: number): number {
  if (!is_valid_position(lon0, lat0) || !is_valid_position(lon1, lat1)) {
    return NaN
  }

  if (abs(lat1) == 90) {
    if (abs(lat0) == 90) {
      return NaN
    }
    return lat1 > 0 ? 0 : 180
  }

  // Coincident points and antipodes have no unique initial bearing.
  const delta = wrap_longitude(lon1 - lon0)
  if ((lat0 == lat1 && delta == 0) || (lat0 == -lat1 && abs(delta) == 180)) {
    return NaN
  }

  const phi0 = radians(lat0)
  const phi1 = radians(lat1)
  const dlon = radians(delta)
  const east = sin(dlon)*cos(phi1)
  const north = cos(phi0)*sin(phi1) - sin(phi0)*cos(phi1)*cos(dlon)
  return (degrees(atan2(east, north)) + 360)%360
}

/** Follow a great circle from [lon, lat] with an initial bearing in degrees. */
export function destination(lon: number, lat: number, bearing: number, meters: number): [number, number] {
  if (!is_valid_position(lon, lat) || !isFinite(bearing) || !isFinite(meters)) {
    return [NaN, NaN]
  }

  const phi = radians(lat)
  const theta = radians(bearing)
  const delta = meters/mean_earth_radius

  // Resolve the endpoint in the local frame, then rotate by the start latitude.
  // This avoids dividing by cos(phi) near the poles.
  const east = sin(delta)*sin(theta)
  const north = sin(delta)*cos(theta)
  const x = cos(phi)*cos(delta) - sin(phi)*north
  const z = sin(phi)*cos(delta) + cos(phi)*north
  const lon1 = wrap_longitude(lon + degrees(atan2(east, x)))
  const lat1 = degrees(atan2(z, hypot(x, east)))
  return [lon1, lat1]
}
