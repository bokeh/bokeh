import type {Extents, TickCoords, Coords, LabelStyle} from "./axis"
import {Axis, AxisView} from "./axis"

import {CategoricalTicker} from "../tickers/categorical_ticker"
import {CategoricalTickFormatter} from "../formatters/categorical_tick_formatter"
import type {FactorRange, Factor, L1Factor, L2Factor, L3Factor} from "../ranges/factor_range"

import type * as visuals from "core/visuals"
import * as mixins from "core/property_mixins"
import type * as p from "core/properties"
import {LabelOrientation} from "core/enums"
import type {GraphicsBox} from "core/graphics"
import {GraphicsBoxes, TextBox} from "core/graphics"
import type {Context2d} from "core/util/canvas"
import {isString} from "core/util/types"
import type {Orient} from "core/layout/side_panel"

export type CategoricalTickCoords = TickCoords & {
  mids: Coords
  tops: Coords
}

export class CategoricalAxisView extends AxisView {
  declare model: CategoricalAxis
  declare visuals: CategoricalAxis.Visuals

  declare readonly RangeType: FactorRange

  protected _hit_value(sx: number, sy: number): Factor | null {
    const [range] = this.ranges
    const {start, end, span} = range
    switch (this.dimension) {
      case 0: {
        const {x0, width} = this.bbox
        return range.factor(span * (sx - x0) / width + start)
      }
      case 1: {
        const {y0, height} = this.bbox
        return range.factor(end - span * (sy - y0) / height)
      }
    }
  }

  protected override _paint(ctx: Context2d): void {
    const {tick_coords, extents} = this
    super._paint(ctx)
    this._draw_group_separators(ctx, extents, tick_coords)
  }

  protected _draw_group_separators(ctx: Context2d, _extents: Extents, _tick_coords: TickCoords): void {
    const [range] = this.ranges
    const [start, end] = this.computed_bounds

    const {factors} = range
    const {tops} = range.mapper
    if (tops == null || tops.length < 2 || !this.visuals.separator_line.doit) {
      return
    }

    const dim = this.dimension
    const alt = 1 - dim

    const coords: Coords = [[], []]

    let ind = 0
    for (let i = 0, n_i = tops.length; i < n_i - 1; i++) {
      let first: Factor, last: Factor

      for (let j = ind, n = factors.length; j < n; j++) {
        if (factors[j][0] == tops[i+1]) {
          [first, last] = [factors[j-1], factors[j]]
          ind = j
          break
        }
      }

      const pt = (range.synthetic(first!) + range.synthetic(last!))/2
      if (start < pt && pt < end) {
        coords[dim].push(pt)
        coords[alt].push(this.loc)
      }
    }

    const tex = this.extents.tick_label
    this._draw_ticks(ctx, coords, -3, tex - 6, this.visuals.separator_line)
  }

  protected override _draw_major_labels(ctx: Context2d, extents: Extents, _tick_coords: TickCoords): void {
    const info = this._get_factor_info()
    const correction_policy = this.model.axis_label_correction_policy

    let standoff = extents.tick + this.model.major_label_standoff
    for (let i = 0, n = info.length; i < n; i++) {
      const [labels, coords, orient, style] = info[i]
      this._draw_oriented_labels(ctx, labels, coords, orient, standoff, style, correction_policy)
      standoff += extents.tick_labels[i]
    }
  }

  protected override _tick_label_extents(): number[] {
    const info = this._get_factor_info()

    const extents = []
    for (const [labels,, orient, style] of info) {
      const {major_label_standoff} = this.model
      const extent = this._oriented_labels_extent(labels, orient, major_label_standoff, style)
      extents.push(extent)
    }

    return extents
  }

  /**
   * Style of group and subgroup labels, which have their own text visuals,
   * but otherwise inherit the visuals of major tick labels' boxes. These
   * labels aren't linked with major ticks, thus have no hover visuals.
   */
  protected _factor_label_style(text: visuals.Text): LabelStyle {
    const {visuals, padding, border_radius} = this.major_label_style
    const {background_fill, background_hatch, border_line} = visuals
    return {
      visuals: {text, background_fill, background_hatch, border_line},
      padding,
      border_radius,
    }
  }

  protected _get_factor_info(): [GraphicsBoxes, Coords, Orient | number, LabelStyle][] {
    const [range] = this.ranges
    const [start, end] = this.computed_bounds
    const loc = this.loc

    const ticks = this.model.ticker.get_ticks(start, end, range, loc)
    const coords = this.tick_coords

    const info: [GraphicsBoxes, Coords, Orient | number, LabelStyle][] = []

    const map = (labels: (string | GraphicsBox)[]) => {
      return new GraphicsBoxes(labels.map((label) => isString(label) ? new TextBox({text: label}) : label))
    }

    const format = (ticks: L1Factor[]) => {
      return map(this.model.formatter.doFormat(ticks, this))
    }

    const {major_label_orientation, group_label_orientation, subgroup_label_orientation} = this.model
    const group_style = this._factor_label_style(this.visuals.group_text)
    const subgroup_style = this._factor_label_style(this.visuals.subgroup_text)

    switch (range.mapper.levels) {
      case 1: {
        const major = ticks.major as L1Factor[]
        const labels = format(major)
        info.push([labels, coords.major, major_label_orientation, this.major_label_style])
        break
      }
      case 2: {
        const major = (ticks.major as L2Factor[]).map((x) => x[1])
        const labels = format(major)
        const tops = map(ticks.tops as L1Factor[])
        info.push([labels, coords.major, major_label_orientation, this.major_label_style])
        info.push([tops, coords.tops, group_label_orientation, group_style])
        break
      }
      case 3: {
        const major = (ticks.major as L3Factor[]).map((x) => x[2])
        const labels = format(major)
        const mids = map(ticks.mids.map((x) => x[1]))
        const tops = map(ticks.tops as L1Factor[])
        info.push([labels, coords.major, major_label_orientation, this.major_label_style])
        info.push([mids, coords.mids, subgroup_label_orientation, subgroup_style])
        info.push([tops, coords.tops, group_label_orientation, group_style])
        break
      }
    }

    return info
  }

  override get tick_coords(): CategoricalTickCoords {
    const i = this.dimension
    const j = 1 - i
    const [range] = this.ranges
    const [start, end] = this.computed_bounds

    const ticks = this.model.ticker.get_ticks(start, end, range, this.loc)

    const coords: CategoricalTickCoords = {
      major: [[], []],
      mids:  [[], []],
      tops:  [[], []],
      minor: [[], []],
    }

    coords.major[i] = ticks.major as any
    coords.major[j] = ticks.major.map(() => this.loc)

    const {levels} = range.mapper
    if (levels == 3) {
      coords.mids[i] = ticks.mids as any
      coords.mids[j] = ticks.mids.map(() => this.loc)
    }

    if (levels > 1) {
      coords.tops[i] = ticks.tops as any
      coords.tops[j] = ticks.tops.map(() => this.loc)
    }

    return coords
  }
}

export namespace CategoricalAxis {
  export type Attrs = p.AttrsOf<Props>

  export type Props = Axis.Props & {
    ticker: p.Property<CategoricalTicker>
    formatter: p.Property<CategoricalTickFormatter>
    group_label_orientation: p.Property<LabelOrientation | number>
    subgroup_label_orientation: p.Property<LabelOrientation | number>
  } & Mixins

  export type Mixins =
    mixins.SeparatorLine &
    mixins.GroupText     &
    mixins.SubGroupText

  export type Visuals = Axis.Visuals & {
    separator_line: visuals.Line
    group_text: visuals.Text
    subgroup_text: visuals.Text
  }
}

export interface CategoricalAxis extends CategoricalAxis.Attrs {}

export class CategoricalAxis extends Axis {
  declare properties: CategoricalAxis.Props
  declare __view_type__: CategoricalAxisView

  declare ticker: CategoricalTicker
  declare formatter: CategoricalTickFormatter

  static {
    this.prototype.default_view = CategoricalAxisView

    this.mixins<CategoricalAxis.Mixins>([
      ["separator_", mixins.Line],
      ["group_",     mixins.Text],
      ["subgroup_",  mixins.Text],
    ])

    this.define<CategoricalAxis.Props>(({Num, Or}) => ({
      group_label_orientation:    [ Or(LabelOrientation, Num), "parallel" ],
      subgroup_label_orientation: [ Or(LabelOrientation, Num), "parallel" ],
    }))

    this.override<CategoricalAxis.Props>({
      ticker: () => CategoricalTicker.create(),
      formatter: () => CategoricalTickFormatter.create(),
      separator_line_color: "lightgrey",
      separator_line_width: 2,
      group_text_font_style: "bold",
      group_text_font_size: "11px",
      group_text_color: "grey",
      subgroup_text_font_style: "bold",
      subgroup_text_font_size: "11px",
    })
  }
}
