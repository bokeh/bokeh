import type {TickSpec} from "./ticker"
import {ContinuousTicker} from "./continuous_ticker"
import type * as p from "core/properties"
import {argmin, sorted_index, is_empty} from "core/util/array"

const {abs} = Math

// This Ticker takes a collection of Tickers and picks the one most appropriate
// for a given range.

export namespace CompositeTicker {
  export type Attrs = p.AttrsOf<Props>

  export type Props = ContinuousTicker.Props & {
    tickers: p.Property<ContinuousTicker[]>
  }
}

export interface CompositeTicker extends CompositeTicker.Attrs {}

export class CompositeTicker extends ContinuousTicker {
  declare properties: CompositeTicker.Props

  static {
    this.define<CompositeTicker.Props>(({NonEmptyList, Ref}) => ({
      tickers: [ NonEmptyList(Ref(ContinuousTicker)) ],
    }))
  }

  // The tickers should be in order of increasing interval size; specifically,
  // if S comes before T, then it should be the case that
  // S.get_max_interval() < T.get_min_interval().
  // FIXME Enforce this automatically.

  get min_intervals(): number[] {
    return this.tickers.map((ticker) => ticker.get_min_interval())
  }

  get max_intervals(): number[] {
    return this.tickers.map((ticker) => ticker.get_max_interval())
  }

  get_min_interval(): number {
    return this.min_intervals[0]
  }

  get_max_interval(): number {
    return this.max_intervals[0]
  }

  get_best_ticker(data_low: number, data_high: number, desired_n_ticks: number): ContinuousTicker {
    const data_range = data_high - data_low
    if (data_range == 0) {
      return this.tickers[0]
    }

    const ideal_interval = this.get_ideal_interval(data_low, data_high, desired_n_ticks)
    const ticker_ndxs = [
      sorted_index(this.min_intervals, ideal_interval) - 1,
      sorted_index(this.max_intervals, ideal_interval),
    ]
    const intervals = [
      this.min_intervals[ticker_ndxs[0]],
      this.max_intervals[ticker_ndxs[1]],
    ]
    const errors = intervals.map((interval) => {
      return abs(desired_n_ticks - (data_range / interval))
    })

    if (is_empty(errors.filter((e) => !isNaN(e)))) {
      // this can happen if the data isn't loaded yet, we just default to the first scale
      return this.tickers[0]
    }

    const best_index = argmin(errors)
    const best_ticker_ndx = ticker_ndxs[best_index]
    if (best_ticker_ndx < 0 || best_ticker_ndx >= this.tickers.length) {
      throw new Error(
        `${this}.get_best_ticker(): none of the configured tickers is suitable for the ` +
        `range [${data_low}, ${data_high}] with ${desired_n_ticks} desired ticks. ` +
        `Configure tickers whose min_interval and max_interval cover every range that may be displayed.`,
      )
    }

    return this.tickers[best_ticker_ndx]
  }

  get_interval(data_low: number, data_high: number, desired_n_ticks: number): number {
    const best_ticker = this.get_best_ticker(data_low, data_high, desired_n_ticks)
    return best_ticker.get_interval(data_low, data_high, desired_n_ticks)
  }

  override get_ticks_no_defaults(data_low: number, data_high: number, cross_loc: number, desired_n_ticks: number, num_minor_ticks: number): TickSpec<number> {
    const best_ticker = this.get_best_ticker(data_low, data_high, desired_n_ticks)
    return best_ticker.get_ticks_no_defaults(data_low, data_high, cross_loc, desired_n_ticks, num_minor_ticks)
  }
}
