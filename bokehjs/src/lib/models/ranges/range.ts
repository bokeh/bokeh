import {Model} from "../../model"
import type {CartesianFrameView} from "../canvas/cartesian_frame"
import type {PlotView} from "../plots/plot"
import type * as p from "core/properties"
import {Nullable, Or, Tuple, Float, Auto} from "core/kinds"
import type {Infer} from "core/kinds"
import {map} from "core/util/iterator"

const {abs} = Math

const Bounds = Nullable(Or(Tuple(Nullable(Float), Nullable(Float)), Auto))
type Bounds = Infer<typeof Bounds>

export namespace Range {
  export type Attrs = p.AttrsOf<Props>

  export type Props = Model.Props & {
    bounds: p.Property<Bounds>
    min_interval: p.Property<number | null>
    max_interval: p.Property<number | null>
  } & Internal

  export type Internal = {
    computed_bounds: p.Property<[number, number]>
  }
}

export interface Range extends Range.Attrs {}

export abstract class Range extends Model {
  declare properties: Range.Props

  static {
    this.internal<Range.Internal, Range>(({Tuple, Float}) => ({
      computed_bounds: [ Tuple(Float, Float) ],
    }))

    this.define<Range.Props, Range>(({Float, Nullable}) => ({
      bounds:       [ Bounds, null, {
        on_update(bounds, obj) {
          const [lower, upper] = bounds == "auto" || bounds == null ? [null, null] : bounds
          obj.computed_bounds = [lower ?? -Infinity, upper ?? Infinity]
        },
      }],
      min_interval: [ Nullable(Float), null ],
      max_interval: [ Nullable(Float), null ],
    }))
  }

  abstract start: number
  abstract end: number

  override connect_signals(): void {
    super.connect_signals()
    // Explicit notifications may report changes to derived state without setting properties.
    this.connect(this.change, this._clear_watchers)
  }

  abstract get min(): number
  abstract get max(): number

  have_updated_interactively: boolean = false

  abstract reset(): void

  get is_reversed(): boolean {
    return this.start > this.end
  }

  get is_valid(): boolean {
    return isFinite(this.min) && isFinite(this.max)
  }

  get interval(): [number, number] {
    return [this.start, this.end]
  }

  get span(): number {
    return abs(this.end - this.start)
  }

  /** @internal */
  readonly frames = new Set<CartesianFrameView>()

  get linked_plots(): ReadonlySet<PlotView> {
    return new Set(map(this.frames, (frame) => frame.plot_view))
  }
}
