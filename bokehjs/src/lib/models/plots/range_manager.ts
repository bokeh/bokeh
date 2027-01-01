import type {Range} from "../ranges/range"
import type {Bounds} from "../ranges/data_range1d"
import {DataRange1d} from "../ranges/data_range1d"
import type {CartesianFrameView} from "../canvas/cartesian_frame"
import type {PlotView} from "./plot_canvas"
import type {XYPlotView} from "./xy_plot_canvas"
import {CoordinateMapping} from "../coordinates/coordinate_mapping"
import type {Interval} from "core/types"
import {logger} from "core/logging"
import {clamp} from "core/util/math"
import {LogScale, LinearScale, CategoricalScale, LinearInterpolationScale} from "../scales"
import type {Scale} from "../scales"

const {abs, log, max, min} = Math

export type RangeState = Map<Range, Interval>

export type RangeInfo = {
  xrs: RangeState
  yrs: RangeState
}

export type RangeOptions = {
  panning: boolean
  scrolling: boolean
  maintain_focus: boolean
}

export class RangeManager {
  constructor(readonly parent: XYPlotView) {}

  get frame(): CartesianFrameView {
    return this.parent.frame
  }

  warn_initial_ranges: boolean = true

  invalidate_dataranges: boolean = true

  protected readonly _aspect_frame_sizes = new WeakMap<CartesianFrameView | CoordinateMapping, {width: number, height: number}>()

  static update(range_info: RangeInfo, scales: Scale[], options: Partial<RangeOptions> = {}): void {
    const panning = options.panning ?? false
    const scrolling = options.scrolling ?? false
    const maintain_focus = options.maintain_focus ?? false

    const range_state: RangeState = new Map([...range_info.xrs, ...range_info.yrs])

    if (scrolling && maintain_focus) {
      this._update_ranges_together(range_state)   // apply interval bounds while keeping aspect
    }
    this._update_ranges_individually(range_state, scales, {panning, scrolling, maintain_focus})
  }

  ranges(): {x_ranges: Range[], y_ranges: Range[]} {
    const x_ranges = new Set<Range>()
    const y_ranges = new Set<Range>()

    for (const range of this.frame.x_ranges.values()) {
      x_ranges.add(range)
    }
    for (const range of this.frame.y_ranges.values()) {
      y_ranges.add(range)
    }
    for (const renderer of this.parent.model.data_renderers) {
      const {coordinates} = renderer
      if (coordinates != null) {
        x_ranges.add(coordinates.ranges[0])
        y_ranges.add(coordinates.ranges[1])
      }
    }

    return {
      x_ranges: [...x_ranges],
      y_ranges: [...y_ranges],
    }
  }

  reset(): void {
    const {x_ranges, y_ranges} = this.ranges()
    for (const range of x_ranges) {
      range.reset()
    }
    for (const range of y_ranges) {
      range.reset()
    }
    this.update_dataranges()
  }

  protected _update_dataranges(frame: CartesianFrameView | CoordinateMapping): void {
    const [x_ranges, y_ranges] = frame instanceof CoordinateMapping
      ? [[frame.ranges[0]], [frame.ranges[1]]]
      : [[...frame.x_ranges.values()], [...frame.y_ranges.values()]]

    // Update any DataRange1ds here
    const bounds: Bounds = new Map()
    const log_bounds: Bounds = new Map()

    let calculate_log_bounds = false
    for (const xr of x_ranges) {
      if (xr instanceof DataRange1d && xr.scale_hint == "log") {
        calculate_log_bounds = true
      }
    }
    for (const yr of y_ranges) {
      if (yr instanceof DataRange1d && yr.scale_hint == "log") {
        calculate_log_bounds = true
      }
    }

    for (const renderer of this.parent.auto_ranged_renderers) {
      const bds = renderer.bounds(this.parent.model.window_axis)
      bounds.set(renderer.model, bds)

      if (calculate_log_bounds) {
        const log_bds = renderer.log_bounds()
        log_bounds.set(renderer.model, log_bds)
      }
    }

    let follow_enabled = false
    let has_bounds = false

    const {width, height} = frame instanceof CoordinateMapping
      ? {width: frame.x_target.span, height: frame.y_target.span} : frame.bbox

    let r: number | undefined
    if (this.parent.model.match_aspect && width != 0 && height != 0) {
      r = (1/this.parent.model.aspect_scale)*(width/height)
    }

    const prev_size = this._aspect_frame_sizes.get(frame)
    if (r != null) {
      this._aspect_frame_sizes.set(frame, {width, height})
    } else {
      this._aspect_frame_sizes.delete(frame)
    }

    for (const xr of x_ranges) {
      if (xr instanceof DataRange1d) {
        const bounds_to_use = xr.scale_hint == "log" ? log_bounds : bounds
        xr.update(bounds_to_use, 0, this.parent, r)
        if (xr.follow != null) {
          follow_enabled = true
        }
      }
      if (xr.bounds != null) {
        has_bounds = true
      }
    }

    for (const yr of y_ranges) {
      if (yr instanceof DataRange1d) {
        const bounds_to_use = yr.scale_hint == "log" ? log_bounds : bounds
        yr.update(bounds_to_use, 1, this.parent, r)
        if (yr.follow != null) {
          follow_enabled = true
        }
      }
      if (yr.bounds != null) {
        has_bounds = true
      }
    }

    if (r != null && prev_size != null && (prev_size.width != width || prev_size.height != height)) {
      const interactive_x = x_ranges.filter((rng): rng is DataRange1d =>
        rng instanceof DataRange1d && rng.have_updated_interactively && rng.scale_hint != "log" && isFinite(rng.start) && isFinite(rng.end),
      )
      const interactive_y = y_ranges.filter((rng): rng is DataRange1d =>
        rng instanceof DataRange1d && rng.have_updated_interactively && rng.scale_hint != "log" && isFinite(rng.start) && isFinite(rng.end),
      )
      if (interactive_x.length != 0 && interactive_y.length != 0) {
        const scale_range_centered = (rng: DataRange1d, factor: number): void => {
          if (factor == 1) {
            return
          }
          const center = 0.5*(rng.start + rng.end)
          const half = 0.5*(rng.end - rng.start)*factor
          rng.setv({start: center - half, end: center + half})
        }

        if (prev_size.width == width) {
          const factor = height / prev_size.height
          for (const yr of interactive_y) {
            scale_range_centered(yr, factor)
          }
        } else {
          const factor = (width / height) / (prev_size.width / prev_size.height)
          for (const xr of interactive_x) {
            scale_range_centered(xr, factor)
          }
        }
      }
    }

    if (follow_enabled && has_bounds) {
      logger.warn("Follow enabled so bounds are unset.")
      for (const xr of x_ranges) {
        xr.bounds = null
      }
      for (const yr of y_ranges) {
        yr.bounds = null
      }
    }
  }

  update_dataranges(): void {
    this._update_dataranges(this.frame)

    for (const renderer of this.parent.auto_ranged_renderers) {
      const {coordinates} = renderer.model
      if (coordinates != null) {
        this._update_dataranges(coordinates)
      }
    }

    if (this.compute_initial() != null) {
      this.invalidate_dataranges = false
    }
  }

  compute_initial(warn: boolean = this.warn_initial_ranges): RangeInfo | null {
    // check for good values for ranges before setting initial range
    let good_vals = true
    const {x_ranges, y_ranges} = this.frame
    const xrs: Map<Range, Interval> = new Map()
    const yrs: Map<Range, Interval> = new Map()
    for (const [, range] of x_ranges) {
      const {start, end} = range
      if (isNaN(start + end)) {
        good_vals = false
        break
      }
      xrs.set(range, {start, end})
    }
    if (good_vals) {
      for (const [, range] of y_ranges) {
        const {start, end} = range
        if (isNaN(start + end)) {
          good_vals = false
          break
        }
        yrs.set(range, {start, end})
      }
    }
    if (good_vals) {
      return {xrs, yrs}
    } else {
      if (warn) {
        logger.warn("could not set initial ranges")
      }
      return null
    }
  }

  static constrained_interval(rng: Range): Interval | null {
    const old_interval = abs(rng.end - rng.start)
    const min_interval = rng.min_interval ?? 0
    const [min_bound, max_bound] = rng.computed_bounds
    let max_interval = rng.max_interval ?? Infinity
    if (rng.bounds != null && isFinite(min_bound) && isFinite(max_bound)) {
      max_interval = min(max_interval, abs(max_bound - min_bound))
    }

    const new_interval = clamp(old_interval, min(min_interval, max_interval), max_interval)
    if (new_interval == old_interval) {
      return null
    }

    const half_interval = new_interval / 2
    let center = (rng.start + rng.end) / 2
    if (rng.bounds != null) {
      center = clamp(center, min_bound + half_interval, max_bound - half_interval)
    }
    const sign = rng.is_reversed ? -1 : 1

    return {
      start: center - sign*half_interval,
      end: center + sign*half_interval,
    }
  }

  protected static _update_ranges_together(range_state: RangeState): void {
    // Get weight needed to scale the diff of the range to honor interval limits
    let weight = 1.0
    for (const [rng, range_info] of range_state) {
      weight = min(weight, this._get_weight_to_constrain_interval(rng, range_info))
    }
    // Apply shared weight to all ranges
    if (weight < 1) {
      for (const [rng, range_info] of range_state) {
        range_info.start = weight*range_info.start + (1 - weight)*rng.start
        range_info.end = weight*range_info.end + (1 - weight)*rng.end
      }
    }
  }

  protected static _update_ranges_individually(range_state: RangeState, scales: Scale[], options: RangeOptions): void {
    const {panning, scrolling, maintain_focus} = options

    let hit_bound = false
    for (const [rng, range_info] of range_state) {
      // Limit range interval first. Note that for scroll events,
      // the interval has already been limited for all ranges simultaneously
      if (!scrolling || maintain_focus) {
        const is_log = scales.some((scale) => scale.source_range == rng && scale instanceof LogScale)
        const weight = this._get_weight_to_constrain_interval(rng, range_info, panning && !is_log)
        if (weight < 1) {
          range_info.start = weight*range_info.start + (1 - weight)*rng.start
          range_info.end = weight*range_info.end + (1 - weight)*rng.end
        }
      }

      // Prevent range from going outside limits
      // Also ensure that range keeps the same delta when panning/scrolling
      if (rng.bounds != null) {
        const [min, max] = rng.computed_bounds
        // Make sure the "new_interval" isn't larger than the distance between the bounds, otherwise
        // the bound could be ignored, see issue #14568
        const new_interval = Math.min(
          abs(range_info.end - range_info.start),
          abs(max - min),
        )
        if (rng.is_reversed) {
          if (min > range_info.end) {
            hit_bound = true
            range_info.end = min
            if (panning || scrolling) {
              range_info.start = min + new_interval
            }
          }
          if (max < range_info.start) {
            hit_bound = true
            range_info.start = max
            if (panning || scrolling) {
              range_info.end = max - new_interval
            }
          }
        } else {
          if (min > range_info.start) {
            hit_bound = true
            range_info.start = min
            if (panning || scrolling) {
              range_info.end = min + new_interval
            }
          }
          if (max < range_info.end) {
            hit_bound = true
            range_info.end = max
            if (panning || scrolling) {
              range_info.start = max - new_interval
            }
          }
        }
      }
    }

    // Cancel the event when hitting a bound while scrolling. This ensures that
    // the scroll-zoom tool maintains its focus position. Setting `maintain_focus`
    // to false results in a more "gliding" behavior, allowing one to
    // zoom out more smoothly, at the cost of losing the focus position.
    if (scrolling && hit_bound && maintain_focus) {
      return
    }

    // Cancel the whole update if any range, after applying its constraints,
    // would still exceed floating-point limits. This preserves aspect and focus.
    for (const [rng, range_info] of range_state) {
      if (this._exceeds_limits(rng, range_info, scales)) {
        return
      }
    }

    for (const [rng, range_info] of range_state) {
      rng.have_updated_interactively = true
      if (rng.start != range_info.start || rng.end != range_info.end) {
        rng.setv(range_info)
      }
    }
  }

  protected static _exceeds_limits(rng: Range, range_info: Interval, all_scales: Scale[]): boolean {
    const MIN_NORMAL = 2.2250738585072014e-308
    const MIN_PRECISION_STEPS = 1000
    const scales = all_scales.filter((scale) => scale.source_range == rng)
    const is_log = scales.some((scale) => scale instanceof LogScale)
    const {start, end} = range_info

    // Zooming in too far: the coefficients of a linear scale overflow
    for (const scale of scales) {
      if (scale instanceof LinearScale || scale instanceof CategoricalScale || scale instanceof LinearInterpolationScale) {
        const {start: t0, end: t1} = scale.target_range
        const is_finite = (s0: number, s1: number) => LinearScale.linear_compute(s0, s1, t0, t1).every((v) => isFinite(v))
        if (is_finite(rng.start, rng.end) && !is_finite(start, end)) {
          return true
        }
      }
    }

    // Zooming out too far: values underflow toward 0 on log scales
    if (is_log && !(start >= MIN_NORMAL && end >= MIN_NORMAL)) {
      return true
    }

    // Zooming out too far: values or the span (end/start for log) overflow
    const span = (a: number, b: number) => abs(is_log ? log(b / a) : b - a)
    const new_span = span(start, end)
    if (!isFinite(start) || !isFinite(end) || !isFinite(new_span)) {
      return true
    }

    // Zooming in too far: span is below what floating point can resolve
    const transform = is_log ? log : (x: number) => x
    const magnitude = max(abs(transform(start)), abs(transform(end)), is_log ? 1 : 0)
    return new_span < span(rng.start, rng.end) && new_span < MIN_PRECISION_STEPS*Number.EPSILON*magnitude
  }

  protected static _get_weight_to_constrain_interval(rng: Range, range_info: Interval, panning: boolean = false): number {
    // Get the weight by which a range-update can be applied
    // to still honor the interval limits (including the implicit
    // max interval imposed by the bounds)
    const {min_interval} = rng
    let {max_interval} = rng

    // Express bounds as a max_interval. By doing this, the application of
    // bounds and interval limits can be applied independent from each-other.
    if (rng.bounds != null && rng.bounds != "auto") { // check `auto` for type-checking purpose
      const [min, max] = rng.bounds
      if (min != null && max != null) {
        const max_interval2 = abs(max - min)
        max_interval = max_interval != null ? Math.min(max_interval, max_interval2) : max_interval2
      }
    }

    let weight = 1.0
    if (min_interval != null || max_interval != null) {
      const old_interval = abs(rng.end - rng.start)
      const new_interval = abs(range_info.end - range_info.start)
      if (panning) {
        // Translating the endpoints can change their computed span by roundoff.
        const magnitude = max(abs(rng.start), abs(rng.end), abs(range_info.start), abs(range_info.end))
        if (isFinite(magnitude) && abs(new_interval - old_interval) <= Number.EPSILON*magnitude) {
          return 1
        }
      }
      if (min_interval != null && min_interval > 0 && new_interval < min_interval) {
        weight = (old_interval - min_interval) / (old_interval - new_interval)
      }
      if (max_interval != null && max_interval > 0 && new_interval > max_interval) {
        weight = (max_interval - old_interval) / (new_interval - old_interval)
      }
      weight = max(0.0, min(1.0, weight))
    }
    return weight
  }
}

export function connect_range_signals(view: PlotView, frame: CartesianFrameView, on_ranges_replaced: () => void): void {
  const connections = new Map<Range, () => void>()
  const repaint = () => view.request_repaint()
  const update_connections = () => {
    const {ranges} = frame
    const changed = ranges.size != connections.size || [...ranges].some((range) => !connections.has(range))
    if (changed && connections.size != 0) {
      on_ranges_replaced()
    }
    for (const [range, constrain] of connections) {
      if (!ranges.has(range)) {
        view.disconnect(range.change, repaint)
        view.disconnect(range.properties.min_interval.change, constrain)
        view.disconnect(range.properties.max_interval.change, constrain)
        connections.delete(range)
      }
    }
    for (const range of ranges) {
      if (!connections.has(range)) {
        const constrain = () => {
          const interval = RangeManager.constrained_interval(range)
          if (interval != null) {
            const xrs = [...frame.x_ranges.values()].includes(range) ? new Map([[range, interval]]) : new Map()
            const yrs = [...frame.y_ranges.values()].includes(range) ? new Map([[range, interval]]) : new Map()
            view.update_range({xrs, yrs})
          }
        }
        view.connect(range.change, repaint)
        view.connect(range.properties.min_interval.change, constrain)
        view.connect(range.properties.max_interval.change, constrain)
        connections.set(range, constrain)
      }
    }
  }
  update_connections()
  view.connect(frame.model.change, () => {
    update_connections()
    view.invalidate_dataranges = true
  })
}
