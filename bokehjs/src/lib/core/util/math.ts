import type {AngleUnits, Direction} from "../enums"
import {isObject} from "./types"
import {assert} from "./assert"

const {PI, abs, sign, sqrt} = Math
export {PI, abs, sign, sqrt}

export function angle_norm(angle: number): number {
  if (angle == 0) {
    return 0
  }
  while (angle <= 0) {
    angle += 2*PI
  }
  while (angle > 2*PI) {
    angle -= 2*PI
  }
  return angle
}

export function angle_dist(lhs: number, rhs: number): number {
  return angle_norm(lhs-rhs)
}

export function angle_between(mid: number, lhs: number, rhs: number, anticlock: boolean = false): boolean {
  const d = angle_dist(lhs, rhs)
  if (d == 0) {
    return false
  }
  if (d == 2*PI) {
    return true
  }
  const norm_mid = angle_norm(mid)
  const cond = angle_dist(lhs, norm_mid) <= d && angle_dist(norm_mid, rhs) <= d
  return !anticlock ? cond : !cond
}

/**
 * Signed angle that an arc sweeps from `start` to `end` (screen angles, in
 * radians) going in its direction, the same way as `ctx.arc()` draws it.
 *
 * Clockwise sweeps are positive and anticlockwise ones are negative, at most
 * a full turn. A difference of a full turn or more in the arc's direction is
 * a full circle. Any other difference is taken modulo a full turn, so going
 * "backwards" sweeps the rest of the circle, e.g. clockwise from 0 to -pi/2
 * is 3*pi/2, and equal angles sweep nothing.
 */
export function arc_sweep(start: number, end: number, anticlock: boolean): number {
  const delta = end - start
  const tau = 2*PI
  return anticlock
    ? delta <= -tau ? -tau : -((-delta%tau + tau)%tau)
    : delta >= tau ? tau : (delta%tau + tau)%tau
}

export function randomIn(min: number, max?: number): number {
  if (max == null) {
    max = min
    min = 0
  }

  return min + Math.floor(Math.random()*(max - min + 1))
}

export function atan2(start: [number, number], end: [number, number]): number {
  /*
   * Calculate the angle between a line containing start and end points (composed
   * of [x, y] arrays) and the positive x-axis.
   */
  return Math.atan2(end[1] - start[1], end[0] - start[0])
}

export function radians(degrees: number): number {
  return degrees*(PI/180)
}

export function degrees(radians: number): number {
  return radians/(PI/180)
}

export function compute_angle(angle: number, units: AngleUnits, dir: Direction = "anticlock"): number {
  /**
   * Convert math CCW(default)/CW angle with units to CW radians (canvas).
   */
  const sign = dir == "anticlock" ? 1 : -1
  return -sign*angle*to_radians_coeff(units)
}

export const resolve_angle = compute_angle

export function invert_angle(angle: number, units: AngleUnits, dir: Direction = "anticlock"): number {
  /**
   * Convert CW radians (canvas) to math CCW(default)/CW angle with units.
   */
  const sign = dir == "anticlock" ? 1 : -1
  return -sign*angle/to_radians_coeff(units)
}

export function to_radians_coeff(units: AngleUnits): number {
  switch (units) {
    case "deg":  return PI/180
    case "rad":  return 1
    case "grad": return PI/200
    case "turn": return 2*PI
  }
}

export function minmax(v0: number, v1: number): [number, number] {
  return v0 <= v1 ? [v0, v1] : [v1, v0]
}

export function clamp(val: number, min: number, max: number): number {
  [min, max] = minmax(min, max)
  return val < min ? min : (val > max ? max : val)
}

export function cycle(val: number, min: number, max: number): number {
  if (val > max) {
    return min
  }
  if (val < min) {
    return max
  }
  return val
}

export function log(x: number, base: number = Math.E): number {
  return Math.log(x)/Math.log(base)
}

export function gcd(a: number, b: number): number {
  a = Math.abs(a)
  b = Math.abs(b)

  while (b != 0) {
    [a, b] = [b, a % b]
  }

  return a
}

export function lcm(a: number, ...rest: number[]): number {
  for (const b of rest) {
    a = Math.floor((a*b) / gcd(a, b))
  }

  return a
}

export const float = Symbol("float")

export interface Floating {
  [float](): number
}

export function is_Floating<T>(obj: T): obj is T & Floating {
  return isObject(obj) && float in obj
}

export class Fraction implements Floating {
  readonly numer: number
  readonly denom: number

  constructor(numer: number, denom: number) {
    assert(denom != 0, "Zero divisor")
    const div = gcd(numer, denom)
    const sgn = sign(numer)*sign(denom)
    this.numer = sgn*abs(numer)/div
    this.denom = abs(denom)/div
  }

  [float](): number {
    return this.numer/this.denom
  }

  toString(): string {
    return `${this.numer}/${this.denom}`
  }
}

export const float32_epsilon = 1.1920928955078125e-7  // IEEE-754

export function factorial(x: number): number {
  let y = 1
  for (let i = 2; i <= x; i++) {
    y *= i
  }
  return y
}

type Poly = number[]

export function hermite(n: number): Poly {
  const poly = new Array(n + 1)
  poly.fill(0)
  const fn = factorial(n)
  for (let k = 0; k <= Math.floor(n/2); k++) {
    const c = (-1)**k*fn / (factorial(k)*factorial(n - 2*k)) * 2**(n - 2*k)
    poly[2*k] = c
  }
  return poly
}

export function eval_poly(poly: Poly, x: number): number {
  const n = poly.length - 1
  let y = 0
  let x_n = 1
  for (let i = n; i >= 0; i--) {
    y += x_n*poly[i]
    x_n *= x
  }
  return y
}

/**
 * Number of decimal places in the shortest exact representation of a number,
 * e.g. 2 for 0.25 and 7 for 1e-7. Returns 0 for non-finite numbers.
 */
export function decimals(x: number): number {
  if (!isFinite(x)) {
    return 0
  }
  const [mantissa, exponent] = x.toExponential().split("e") // e.g. 1.25e-3
  const fraction = mantissa.split(".")[1] ?? ""
  return Math.max(fraction.length - Number(exponent), 0)
}
