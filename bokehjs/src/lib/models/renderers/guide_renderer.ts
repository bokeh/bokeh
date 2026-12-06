import {Renderer, RendererView} from "./renderer"
import type {MoveEvent, Moveable} from "core/ui_events"
import type * as p from "core/properties"

const {abs} = Math

/**
 * Kind of ticks, and of grid lines and labels associated with them.
 */
export type TickKind = "major" | "minor"

/**
 * Screen coordinates (along a guide's dimension) of hovered ticks.
 */
export type HoveredTicks = {[K in TickKind]: number[]}

const no_ticks: HoveredTicks = {major: [], minor: []}

function same_ticks(a: HoveredTicks, b: HoveredTicks): boolean {
  const same = (xs: number[], ys: number[]) => {
    return xs.length == ys.length && xs.every((x, i) => x == ys[i])
  }
  return same(a.major, b.major) && same(a.minor, b.minor)
}

export abstract class GuideRendererView extends RendererView implements Moveable {
  declare model: GuideRenderer
  declare visuals: GuideRenderer.Visuals

  protected override get coordinate_error(): string | null {
    return super.coordinate_error ?? (!this.requires_polar_coordinates && this.plot_view.polar_transform != null
      ? "requires a Cartesian coordinate system" : null)
  }

  /**
   * The dimension along which this guide's ticks are laid out.
   */
  abstract get guide_dimension(): 0 | 1

  /**
   * Other guides along the same dimension and using the same ranges as this
   * guide, e.g. grids and axes sharing ticks.
   */
  get linked_guides(): GuideRendererView[] {
    const {x_range_name, y_range_name} = this.model
    const linked: GuideRendererView[] = []
    for (const view of this.plot_view.renderer_views.values()) {
      if (view instanceof GuideRendererView && view != this
          && view.guide_dimension == this.guide_dimension
          && view.model.x_range_name == x_range_name
          && view.model.y_range_name == y_range_name) {
        linked.push(view)
      }
    }
    return linked
  }

  // hover -------------------------------------------------------------------

  /**
   * Whether any of this guide's hover visuals are enabled.
   */
  abstract get has_hover(): boolean

  /**
   * Whether this guide responds to hover, either because it has hover visuals,
   * or because hovering its ticks affects linked guides that have them.
   */
  get is_hoverable(): boolean {
    return this.has_hover || this.linked_guides.some((view) => view.has_hover)
  }

  /**
   * Ticks hovered over in this guide.
   */
  protected _hovered_ticks: HoveredTicks = no_ticks

  /**
   * Ticks hovered over in this guide or any of the linked guides.
   */
  protected _linked_ticks: HoveredTicks = no_ticks

  /**
   * Screen coordinates of ticks hovered over in this guide or any of the
   * linked guides.
   */
  get hovered_ticks(): HoveredTicks {
    return this._linked_ticks
  }

  protected _set_hovered_ticks(ticks: HoveredTicks): void {
    if (same_ticks(ticks, this._hovered_ticks)) {
      return
    }
    this._hovered_ticks = ticks

    const guides = [this, ...this.linked_guides]
    const major = guides.flatMap((view) => view._hovered_ticks.major)
    const minor = guides.flatMap((view) => view._hovered_ticks.minor)

    for (const view of guides) {
      view._linked_ticks = {major, minor}
      view.request_paint()
    }
  }

  /**
   * Whether a tick at screen ``position`` is hovered over in this guide
   * or any of the linked guides.
   */
  protected _is_tick_hovered(kind: TickKind, position: number): boolean {
    return this._linked_ticks[kind].some((other) => abs(other - position) < 0.5)
  }

  /**
   * Update hovered components given the pointer's position.
   */
  protected abstract _update_hover(sx: number, sy: number): void

  /**
   * Reset all hovered components.
   */
  protected abstract _clear_hover(): void

  on_enter(ev: MoveEvent): boolean {
    if (!this.is_hoverable) {
      return false
    }
    this._update_hover(ev.sx, ev.sy)
    return true
  }

  on_move(ev: MoveEvent): void {
    this._update_hover(ev.sx, ev.sy)
  }

  on_leave(_ev: MoveEvent): void {
    this._clear_hover()
  }

  override remove(): void {
    this._clear_hover()
    super.remove()
  }
}

export namespace GuideRenderer {
  export type Attrs = p.AttrsOf<Props>

  export type Props = Renderer.Props

  export type Visuals = Renderer.Visuals
}

export interface GuideRenderer extends GuideRenderer.Attrs {}

export abstract class GuideRenderer extends Renderer {
  declare properties: GuideRenderer.Props
  declare __view_type__: GuideRendererView

  static {
    this.override<GuideRenderer.Props>({
      level: "guide",
    })
  }
}
