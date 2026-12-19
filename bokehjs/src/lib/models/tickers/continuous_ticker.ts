import type {TickSpec} from "./ticker"
import {Ticker} from "./ticker"
import type {Range} from "../ranges/range"
import type * as p from "core/properties"
import {range} from "core/util/array"
import {logger} from "core/logging"

const {abs, ceil, floor, max, min, sign} = Math

/**
 * Returns the candidate ticks that lie in `[low, high]`, in order.
 *
 * Candidates are usually computed as `factor*interval`, which carries rounding error (e.g.
 * `6*0.05` is `0.30000000000000004`), so a tick within a few ulps of a bound counts as being
 * on that bound and is snapped to it. The tolerance is capped at a quarter of `spacing`, so at
 * large offsets (where a few ulps can exceed the spacing) distinct ticks never collapse onto the
 * same bound. A tick only snaps to a bound with the same sign; otherwise (e.g. `0` against a
 * bound of `-2.8e-17`) it goes through the plain range check, so no `-0` or `2.8e-17` tick appears.
 */
export function clip_ticks(ticks: Iterable<number>, low: number, high: number, spacing: number): number[] {
  const eps = min(4*Number.EPSILON*max(abs(low), abs(high)), spacing/4)
  const result: number[] = []
  for (const tick of ticks) {
    if (abs(tick - low) <= eps && sign(tick) == sign(low)) {
      result.push(low)
    } else if (abs(tick - high) <= eps && sign(tick) == sign(high)) {
      result.push(high)
    } else if (low <= tick && tick <= high) {
      result.push(tick)
    }
  }
  return result
}

/**
 * Minor ticks between and around the evenly spaced `major` ticks, clipped to `[low, high]`.
 */
export function linear_minor_ticks(
    major: number[], interval: number, num_minor_ticks: number, low: number, high: number,
): number[] {
  const minor_interval = interval / num_minor_ticks
  const minor_offsets = range(0, num_minor_ticks).map((i) => i*minor_interval)
  const candidates = []
  for (const x of minor_offsets.slice(1)) {
    candidates.push(major[0] - x)
  }
  for (const tick of major) {
    for (const x of minor_offsets) {
      candidates.push(tick + x)
    }
  }
  return clip_ticks(candidates, low, high, minor_interval)
}

// The base class for all Ticker objects. It needs to be subclassed before
// being used. The simplest subclass is SingleIntervalTicker.
//
// The main value of a Ticker is its get_ticks() method, which takes a min and
// max value and (optionally) a desired number of ticks, and returns an array
// of approximately that many ticks, evenly spaced, with nice round values,
// within that range.
//
// Different Tickers are suited to different types of data or different
// magnitudes. To make it possible to select Tickers programmatically, they
// also support some additional methods: get_interval(), get_min_interval(),
// and get_max_interval().

export namespace ContinuousTicker {
  export type Attrs = p.AttrsOf<Props>

  export type Props = Ticker.Props & {
    num_minor_ticks: p.Property<number>
    desired_num_ticks: p.Property<number>
  }
}

export interface ContinuousTicker extends ContinuousTicker.Attrs {}

export abstract class ContinuousTicker extends Ticker {
  declare properties: ContinuousTicker.Props

  static {
    this.define<ContinuousTicker.Props>(({Int, NonNegative}) => ({
      num_minor_ticks:   [ NonNegative(Int), 5 ],
      desired_num_ticks: [ NonNegative(Int), 6 ],
    }))
  }

  get_ticks(data_low: number, data_high: number, _range: Range, cross_loc: number): TickSpec<number> {
    try {
      return this.get_ticks_no_defaults(data_low, data_high, cross_loc, this.desired_num_ticks, this.num_minor_ticks)
    } catch (error) {
      logger.warn(
        `Caught an error calculating the ticks for ${this.desired_num_ticks} desired_num_ticks`,
        `and ${this.num_minor_ticks} num_minor_ticks. The default values are used instead.`,
      )
      this.desired_num_ticks = 6
      this.num_minor_ticks = 5
      return this.get_ticks_no_defaults(data_low, data_high, cross_loc, this.desired_num_ticks, this.num_minor_ticks)
    }
  }

  // Given min and max values and a number of ticks, returns a tick interval
  // that produces approximately the right number of nice ticks. (If you just
  // implement this method, get_ticks_no_defaults() will work. However, if
  // you want to return ticks that aren't evenly spaced, you'll need to
  // override get_ticks_no_defaults() directly. In that case, you should
  // still implement get_interval(), because users can call it to get a sense
  // of what the spacing will be for a given range.)
  // FIXME Is that necessary? Maybe users should just call get_ticks() and
  // figure it out from that.
  abstract get_interval(data_low: number, data_high: number, desired_n_ticks: number): number

  // The version of get_ticks() that does the work (and the version that
  // should be overridden in subclasses).
  get_ticks_no_defaults(data_low: number, data_high: number, _cross_loc: number, desired_n_ticks: number, num_minor_ticks: number): TickSpec<number> {
    const interval = this.get_interval(data_low, data_high, desired_n_ticks)
    const start_factor = floor(data_low / interval)
    const end_factor   = ceil(data_high / interval)
    let factors: number[]
    if (!isFinite(start_factor) || !isFinite(end_factor)) {
      factors = []
    } else {
      factors = range(start_factor, end_factor + 1)
    }
    const major = clip_ticks(factors.map((factor) => factor*interval), data_low, data_high, interval)
    const minor = num_minor_ticks > 0 && major.length > 0
      ? linear_minor_ticks(major, interval, num_minor_ticks, data_low, data_high)
      : []
    return {major, minor}
  }

  // Returns the smallest interval that can be returned by get_interval().
  abstract get_min_interval(): number

  // Returns the largest interval that can be returned by get_interval().
  abstract get_max_interval(): number

  // Returns the interval size that would produce exactly the number of
  // desired ticks. (In general we won't use exactly this interval, because
  // we want the ticks to be round numbers.)
  get_ideal_interval(data_low: number, data_high: number, desired_n_ticks: number): number {
    const data_range = data_high - data_low
    return data_range / desired_n_ticks
  }
}
