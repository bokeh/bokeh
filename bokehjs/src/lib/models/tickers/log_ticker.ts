import type {TickSpec} from "./ticker"
import {AdaptiveTicker} from "./adaptive_ticker"
import {clip_ticks} from "./continuous_ticker"
import {range} from "core/util/array"
import type * as p from "core/properties"

const {ceil, floor, log, max, sign} = Math

export namespace LogTicker {
  export type Attrs = p.AttrsOf<Props>

  export type Props = AdaptiveTicker.Props
}

export interface LogTicker extends LogTicker.Attrs {}

export class LogTicker extends AdaptiveTicker {
  declare properties: LogTicker.Props

  static {
    this.override<LogTicker.Props>({
      mantissas: [1, 5],
    })
  }

  override get_ticks_no_defaults(data_low: number, data_high: number, _cross_loc: number, desired_n_ticks: number): TickSpec<number> {
    const num_minor_ticks = this.num_minor_ticks
    const minor_ticks: number[] = []

    const base = this.base

    const log_low = log(data_low) / log(base)
    const log_high = log(data_high) / log(base)
    const log_interval = log_high - log_low

    let ticks: number[]

    if (!isFinite(log_interval) || log_interval == 0) {
      ticks = []
    } else if (log_interval < 2) { // treat as linear ticker
      const interval = this.get_interval(data_low, data_high, desired_n_ticks)
      const start_factor = floor(data_low / interval)
      const end_factor   = ceil(data_high / interval)

      const candidates = range(start_factor, end_factor + 1)
        .filter((factor) => factor != 0)
        .map((factor) => factor*interval)
      ticks = clip_ticks(candidates, data_low, data_high, interval)

      if (num_minor_ticks > 0 && ticks.length > 0) {
        const minor_interval = interval / num_minor_ticks
        const minor_offsets = range(0, num_minor_ticks).map((i) => i*minor_interval)
        const minor_candidates = []
        for (const x of minor_offsets.slice(1)) {
          minor_candidates.push(ticks[0] - x)
        }
        for (const tick of ticks) {
          for (const x of minor_offsets) {
            minor_candidates.push(tick + x)
          }
        }
        minor_ticks.push(...clip_ticks(minor_candidates, data_low, data_high, minor_interval))
      }
    } else {
      const d = 0.000001
      const low_pad = 1.0 - sign(log_low)*d
      const high_pad = 1.0 + sign(log_high)*d
      const startlog = ceil(log_low * low_pad)
      const endlog = floor(log_high * high_pad)
      const interval = ceil((endlog - startlog) / 9.0)

      const base_tick_options = range(startlog-1, endlog+1, 1).map((i) => base**i)
      const tick_options = base_tick_options.filter((tick) => data_low <= tick && tick <= data_high)
      ticks = tick_options.filter((_, i) => i % interval === 0)

      if (num_minor_ticks > 0 && ticks.length > 0) {
        const minor_interval = base**interval / num_minor_ticks
        const minor_offsets = range(1, num_minor_ticks+1).map((i) => i*minor_interval)
        const max_offset = max(...minor_offsets)
        const minor_candidates: number[] = []
        for (const x of minor_offsets) {
          minor_candidates.push(ticks[0] * (x/max_offset))
        }
        for (const tick of ticks) {
          for (const x of minor_offsets) {
            minor_candidates.push(tick * x)
          }
        }
        minor_ticks.push(...minor_candidates.filter((tick) => data_low <= tick && tick <= data_high))
      }
    }

    return {
      major: ticks,
      minor: minor_ticks,
    }
  }
}
