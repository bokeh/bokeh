/**
 * Support for renderer views that can take part in auto-ranging.
 *
 * Auto-ranging is the process of computing `start` and `end` of data ranges
 * (`DataRange1d`) from the bounds of a plot's renderers. It's the ranges that
 * are auto-ranged, whereas renderers only contribute their bounds.
 *
 * To make a renderer contribute, implement `AutoRangeable` in its view:
 *
 *   import type {AutoRangeable} from "models/ranges/auto_rangeable"
 *   import {auto_rangeable} from "models/ranges/auto_rangeable"
 *
 *   export class SomeAnnotationView extends AnnotationView implements AutoRangeable {
 *     readonly [auto_rangeable] = true
 *
 *     bounds(): Rect {
 *       const {x0, x1, y0, y1} = this.model
 *       return {x0, x1, y0, y1}
 *     }
 *   }
 *
 * Bounds are in data space. Use `NaN` for coordinates that can't contribute,
 * e.g. because they are in screen units, or the helpers from `core/util/bbox`,
 * like `x_only()`, `y_only()` or `empty()`, to leave out entire dimensions.
 *
 * Plot views collect such renderers with `is_AutoRangeable()`, and `RangeManager`
 * gathers their bounds and updates data ranges. When a change to a model affects
 * its bounds, set `this.plot_view.invalidate_dataranges = true` and request a paint,
 * to have data ranges recomputed.
 */

import type {RendererView} from "../renderers/renderer"
import type {AutoRanging, WindowAxis} from "core/enums"
import type {Rect} from "core/types"

/** Marks views that implement `AutoRangeable`. */
export const auto_rangeable = Symbol("auto_rangeable")

/** A renderer view that can contribute its bounds to auto-ranging of data ranges. */
export interface AutoRangeable {
  readonly [auto_rangeable]: true
  /** Dimensions in which this view currently contributes its bounds. Defaults to `"both"`. */
  bounds_dimensions?(): AutoRanging
  /** Bounds in data space, optionally only of the data visible along the given window axis. */
  bounds(window_axis?: WindowAxis): Rect
  /** Bounds for ranges with log scales, i.e. of positive data only. Doesn't contribute, if not implemented. */
  log_bounds?(): Rect
}

/** Whether a view can contribute to auto-ranging, regardless of whether it currently does. */
export function is_AutoRangeable<T extends RendererView>(view: T): view is T & AutoRangeable {
  return auto_rangeable in view
}
