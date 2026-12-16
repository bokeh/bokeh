import {check_2_segments_intersect} from "core/hittest"
import type {Point} from "core/hittest"
import {logger} from "core/logging"
import {PlotMapping} from "./plot_mapping"
import {CoordinateTransform} from "./coordinate_transform"
import {Range1d} from "../ranges/range1d"
import {LinearScale} from "../scales/linear_scale"
import {CategoricalScale} from "../scales/categorical_scale"
import {FactorRange} from "../ranges/factor_range"
import type {CoordinateFrame} from "./coordinate_mapping"
import type {Arrayable, FloatArray} from "core/types"
import {ScreenArray} from "core/types"
import {isNumber} from "core/util/types"
import {AngleUnits, CardinalDirection, Direction} from "core/enums"
import {compute_angle, invert_angle, to_radians_coeff} from "core/util/math"
import type * as p from "core/properties"
import {sort} from "core/util/array"

const {PI, abs, atan2, cos, hypot, max, min, sin, sqrt} = Math

export type PolarSource = {
  readonly radial_range: Range1d
  readonly angular_range: Range1d | FactorRange
}

export type PolarViewport = {x: number, y: number, scale: number}

const cardinal_angles = {east: 0, north: -PI/2, west: -PI, south: PI/2}

/** Paired polar coordinates. The inherited scales normalize ranges to [0, 1].
 * Use compute/invert or the paired array methods for screen coordinates.
 * The individual scales are not screen-space Cartesian mappings.
 */
export class PolarCoordinateTransform extends CoordinateTransform {
  constructor(
    readonly mapping: PolarMapping,
    readonly source: PolarSource,
    readonly frame: CoordinateFrame,
    readonly viewport: PolarViewport = {x: 0, y: 0, scale: 1},
  ) {
    super(
      LinearScale.create({
        source_range: source.radial_range,
        target_range: Range1d.create({start: 0, end: 1}),
      }),
      (source.angular_range instanceof FactorRange ? CategoricalScale : LinearScale).create({
        source_range: source.angular_range,
        target_range: Range1d.create({start: 0, end: 1}),
      }),
    )
  }

  override get is_separable(): boolean {
    return false
  }

  get center(): [number, number] {
    const {bbox} = this.frame
    return [bbox.hcenter + this.viewport.x, bbox.vcenter + this.viewport.y]
  }

  get radius(): number {
    const {width, height} = this.frame.bbox
    return max(0, min(width, height)/2 - this.mapping.padding)*this.viewport.scale
  }

  get period(): number {
    return 2*PI/to_radians_coeff(this.mapping.angle_units)
  }

  get full_circle(): boolean {
    const range = this.source.angular_range
    return range instanceof FactorRange || abs(range.span - this.period) < 1e-10*this.period
  }

  get is_valid(): boolean {
    const {radial_range: r, angular_range: a} = this.source
    const {zero_angle} = this.mapping
    return (!isNumber(zero_angle) || isFinite(zero_angle)) &&
      [r.start, r.end, a.start, a.end].every(isFinite) && r.start >= 0 && r.end > r.start &&
      (a instanceof FactorRange ? a.factors.length > 0 && a.mapper.levels == 1 && a.end > a.start
        : a.end > a.start && a.span <= this.period*(1 + 1e-10))
  }

  private _reported_invalid = false

  validate(): boolean {
    const valid = this.is_valid
    if (!valid && !this._reported_invalid) {
      logger.warn("Skipping invalid PolarMapping: use a finite zero_angle, finite increasing nonnegative radial limits and either numeric angular limits spanning at most one revolution or nonempty flat angular factors")
    }
    this._reported_invalid = !valid
    return valid
  }

  angle(theta: number): number {
    const {zero_angle, angle_units} = this.mapping
    const offset = isNumber(zero_angle) ? compute_angle(((zero_angle%this.period) + this.period)%this.period, angle_units)
      : cardinal_angles[zero_angle]
    const range = this.source.angular_range
    const angle = range instanceof FactorRange ? (theta - range.start)/(range.end - range.start)*this.period : theta
    return offset + compute_angle(angle, this.mapping.angle_units, this.mapping.direction)
  }

  normalize(theta: number, start: number = this.source.angular_range.start): number {
    const range = this.source.angular_range
    const period = range instanceof FactorRange ? range.end - range.start : this.period
    return start + ((theta - start)%period + period)%period
  }

  position(rho: number, theta: number): [number, number] {
    const [cx, cy] = this.center
    const phi = this.angle(theta)
    return [cx + rho*cos(phi), cy + rho*sin(phi)]
  }

  private _mapper(): (r: number, theta: number) => [number, number] {
    const {radial_range, angular_range} = this.source
    const {start, end} = angular_range
    const {full_circle, radius} = this
    const period = angular_range instanceof FactorRange ? end - start : this.period
    const [cx, cy] = this.center
    const offset = this.angle(start)
    const coefficient = compute_angle(angular_range instanceof FactorRange ? this.period/period : 1, this.mapping.angle_units, this.mapping.direction)
    return (r, theta) => {
      const a = start + ((theta - start)%period + period)%period
      if (!isFinite(r) || !isFinite(theta) || r < radial_range.start || r > radial_range.end || (!full_circle && a > end)) {
        return [NaN, NaN]
      }
      const rho = this.x_scale.compute(r)*radius
      const phi = offset + (a - start)*coefficient
      return [cx + rho*cos(phi), cy + rho*sin(phi)]
    }
  }

  override compute(r: number, theta: number): [number, number] {
    return this.is_valid ? this._mapper()(r, theta) : [NaN, NaN]
  }

  override invert(sx: number, sy: number): [number, number] {
    if (!this.is_valid) {
      return [NaN, NaN]
    }
    const [cx, cy] = this.center
    const dx = sx - cx
    const dy = sy - cy
    const rho = hypot(dx, dy)
    const r = this.x_scale.invert(rho/this.radius)
    const range = this.source.angular_range
    const value = invert_angle(atan2(dy, dx) - this.angle(range.start), this.mapping.angle_units, this.mapping.direction)
    const theta = rho == 0 ? NaN : this.normalize(range instanceof FactorRange ? range.start + value/this.period*(range.end - range.start) : range.start + value)
    return [r, theta]
  }

  contains(sx: number, sy: number): boolean {
    const [cx, cy] = this.center
    if (!this.is_valid || !isFinite(sx) || !isFinite(sy) || this.radius <= 0 || hypot(sx - cx, sy - cy) > this.radius) {
      return false
    }
    const [, theta] = this.invert(sx, sy)
    return this.full_circle || isNaN(theta) || theta <= this.source.angular_range.end
  }

  clip_to_sector(p0: Point, p1: Point): [Point, Point][] {
    const dx = p1.x - p0.x
    const dy = p1.y - p0.y
    const [cx, cy] = this.center
    const {radius} = this
    const point = (t: number): Point => ({x: p0.x + t*dx, y: p0.y + t*dy})
    // Markings can extend beyond the outer arc even if both path vertices are inside.
    const cuts = [0, 1]
    if (hypot(p0.x - cx, p0.y - cy) > radius || hypot(p1.x - cx, p1.y - cy) > radius) {
      const length2 = dx*dx + dy*dy
      if (length2 == 0) {
        return []
      }
      const t = ((cx - p0.x)*dx + (cy - p0.y)*dy)/length2
      const nearest = point(t)
      const half = sqrt((radius**2 - (nearest.x - cx)**2 - (nearest.y - cy)**2)/length2)
      if (isNaN(half) || t + half < 0 || t - half > 1) {
        return []
      }
      cuts[0] = max(0, t - half)
      cuts[1] = min(1, t + half)
    }
    if (this.full_circle) {
      return [[point(cuts[0]), point(cuts[1])]]
    }
    const {start, end} = this.source.angular_range
    for (const angle of [start, end]) {
      const [sx, sy] = this.position(this.radius, angle)
      const intersection = check_2_segments_intersect(p0.x, p0.y, p1.x, p1.y, cx, cy, sx, sy, true)
      if (intersection.hit) {
        cuts.push(abs(dx) >= abs(dy) ? (intersection.x! - p0.x)/dx : (intersection.y! - p0.y)/dy)
      }
    }
    sort(cuts)
    const visible: [Point, Point][] = []
    for (let i = 1, n = cuts.length; i < n; i++) {
      const a = cuts[i - 1]
      const b = cuts[i]
      const midpoint = point((a + b)/2)
      if (b > a && this.contains(midpoint.x, midpoint.y)) {
        visible.push([point(a), point(b)])
      }
    }
    return visible
  }

  override map_to_screen(rs: Arrayable<number>, angles: Arrayable<number>): [ScreenArray, ScreenArray] {
    const sx = new ScreenArray(rs.length)
    const sy = new ScreenArray(rs.length)
    if (!this.validate()) {
      sx.fill(NaN)
      sy.fill(NaN)
      return [sx, sy]
    }
    const compute = this._mapper()
    for (let i = 0, n = rs.length; i < n; i++) {
      [sx[i], sy[i]] = compute(rs[i], angles[i])
    }
    return [sx, sy]
  }

  override map_from_screen(sx: Arrayable<number>, sy: Arrayable<number>): [FloatArray, FloatArray] {
    const r = new Float64Array(sx.length)
    const theta = new Float64Array(sx.length)
    for (let i = 0, n = sx.length; i < n; i++) {
      [r[i], theta[i]] = this.invert(sx[i], sy[i])
    }
    return [r, theta]
  }
}

export namespace PolarMapping {
  export type Attrs = p.AttrsOf<Props>
  export type Props = PlotMapping.Props & {
    angle_units: p.Property<AngleUnits>
    zero_angle: p.Property<CardinalDirection | number>
    direction: p.Property<Direction>
    padding: p.Property<number>
  }
}

export interface PolarMapping extends PolarMapping.Attrs {}

export class PolarMapping extends PlotMapping {
  declare properties: PolarMapping.Props

  override get is_separable(): boolean {
    return false
  }

  static {
    this.define<PolarMapping.Props>(({NonNegative, Number, Or}) => ({
      angle_units: [AngleUnits, "deg"],
      zero_angle: [Or(CardinalDirection, Number), "east"],
      direction: [Direction, "anticlock"],
      padding: [NonNegative(Number), 40],
    }))
  }

  get_transform(source: PolarSource, frame: CoordinateFrame, viewport?: PolarViewport): PolarCoordinateTransform {
    return new PolarCoordinateTransform(this, source, frame, viewport)
  }
}
