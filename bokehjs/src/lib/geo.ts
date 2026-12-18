import {clamp, radians} from "./core/util/math"
import {wgs84_mercator} from "./core/util/projections"

const {atan2, cos, sin, sqrt} = Math

// IUGG mean Earth radius (2a + b)/3 for WGS 84, in meters.
const mean_earth_radius = 6_371_008.8

/** Project longitude and latitude in degrees to Web Mercator meters. */
export function to_mercator(lon: number, lat: number): [number, number] {
  return wgs84_mercator.compute(lon, lat)
}

/** Convert Web Mercator meters to longitude and latitude in degrees. */
export function from_mercator(x: number, y: number): [number, number] {
  return wgs84_mercator.invert(x, y)
}

/** Great-circle distance in meters between two longitude/latitude pairs in degrees. */
export function haversine(lon0: number, lat0: number, lon1: number, lat1: number): number {
  const dlon = radians(lon1 - lon0)
  const dlat = radians(lat1 - lat0)
  // Rounding can push the haversine above one at antipodes.
  const a = clamp(sin(dlat/2)**2 + cos(radians(lat0))*cos(radians(lat1))*sin(dlon/2)**2, 0, 1)
  return 2*mean_earth_radius*atan2(sqrt(a), sqrt(1 - a))
}

/** Great-circle distance in meters between two Web Mercator positions. */
export function mercator_distance(x0: number, y0: number, x1: number, y1: number): number {
  return haversine(...from_mercator(x0, y0), ...from_mercator(x1, y1))
}
