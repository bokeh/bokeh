import {OrientedControl, OrientedControlView} from "../oriented_control"
import {bind} from "core/class"
import type {Translator} from "core/l10n"
import type * as p from "core/properties"
import type {Keys, ArrowKeys} from "core/dom"
import {SliderAppearance} from "core/enums"
import type {VNode, TargetedEvent} from "core/vdom"
import {UIComponent, cls} from "core/vdom"
import type {StyleSheetLike} from "core/stylesheets"
import {clamp, sign, minmax, decimals} from "core/util/math"
import {range} from "core/util/array"
import {DragSession} from "core/drag_session"
import type {DragState} from "core/drag_session"
import type {XY} from "core/util/bbox"

import * as sliders_css from "styles/widgets/sliders.css"

import {computed, signal} from "@preact/signals"

type TargetedPointerEvent = TargetedEvent<HTMLElement, PointerEvent>
type TargetedWheelEvent = TargetedEvent<HTMLElement, WheelEvent>

const {abs, round, floor, min: min_of, max: max_of} = Math

export type SliderSpec<T> = {
  readonly start: number
  readonly end: number
  readonly step: number | null
  compute(value: T): number
  invert(synthetic: number): T
}

type SliderMeta<T> = SliderSpec<T> & {
  readonly min: number
  readonly max: number
  readonly span: number
  readonly reversed: boolean
  readonly precision: number | null
}

/**
 * Describes how handles of a slider relate to each other and to the span.
 */
export type SliderKind = {
  /** Whether handles are kept in order, i.e. can't pass each other. */
  readonly ordered: boolean
  /** Whether the span can be dragged, moving all handles together. */
  readonly draggable: boolean
  /** Extent of the span in screen space [0, 1], or `null` if there's no span. */
  span(svs: number[]): [number, number] | null
  /** Accessible label distinguishing handle `i` of `n` handles (combined with the title). */
  label(i: number, n: number, tr: Translator): string | null
}

/** One handle with a span filled from the start of the track. */
export const single_kind: SliderKind = {
  ordered: false,
  draggable: false,
  span: ([sv]) => [0, sv],
  label: () => null,
}

/** Two ordered handles connected by a draggable span. */
export const range_kind: SliderKind = {
  ordered: true,
  draggable: true,
  span: ([sv0, sv1]) => [sv0, sv1],
  label: (i, _n, tr) => i == 0 ? tr("minimum") : tr("maximum"),
}

/** Any number of handles without a span, optionally kept in order. */
export function multi_kind({ordered}: {ordered: boolean}): SliderKind {
  return {
    ordered,
    draggable: false,
    span: () => null,
    label: (i, n, tr) => tr("{i} of {n}", {args: {i: i + 1, n}}),
  }
}

type TeXProps = {
  text: string
  /** Converts TeX in the text to HTML, or returns `null` if there's nothing to process. */
  tex: (text: string) => string | null
  id?: string
}

/**
 * Renders text, possibly containing TeX. This is a top-level component, so
 * that its identity is stable across renders, and thus it isn't remounted.
 */
function TeXComponent({text, tex, id}: TeXProps): VNode {
  const html = tex(text)
  if (html == null) {
    return <span id={id}>{text}</span>
  } else {
    return <span id={id} dangerouslySetInnerHTML={{__html: html}}></span>
  }
}

type HitType = "handle" | "track" | "span"
type HitTarget = {type: HitType, el: HTMLElement}

type PointerId = number

/** What is being dragged, which may change while dragging overlapping handles. */
type DragTarget = {
  /** Indices of handles being dragged. */
  group: number[]
  /** Whether the dragged handle may still be swapped for an overlapping one. */
  unstack: boolean
  /** Element capturing the pointer, which also determines cursor and hover state. */
  capture_el: HTMLElement
}

type DragSnapshot = {
  pointer: PointerId
  /** Pointer position (in client coordinates) when the drag started. */
  xy: XY
  /** Synthetic values when the drag started. */
  values: number[]
  /** The model's value before the drag, to restore on cancel. */
  value: unknown
}

export abstract class AbstractSliderView<T> extends OrientedControlView {
  declare readonly model: AbstractSlider<T>
  declare readonly signals: p.SignalsOf<AbstractSlider.Props>
  declare readonly values: AbstractSlider.Attrs

  protected span_el: HTMLElement | null = null
  protected track_el: HTMLElement
  protected handles: HTMLElement[] = []

  protected override readonly _auto_width = "auto"
  protected override readonly _auto_height = "auto"

  abstract pretty(value: T): string

  protected abstract get kind(): SliderKind

  get meta(): SliderMeta<T> {
    return this._meta.value
  }
  protected readonly _meta = computed<SliderMeta<T>>(() => {
    const spec = this._calc_spec()
    const {start, end, step} = spec

    const reversed = start > end
    const [min, max] = minmax(start, end)
    const span = max - min

    // number of decimal places of valid values, to remove floating point noise
    const precision = step != null ? min_of(max_of(decimals(step), decimals(min)), 100) : null

    return {...spec, min, max, span, reversed, precision}
  })

  override stylesheets(): StyleSheetLike[] {
    return [...super.stylesheets(), sliders_css.default]
  }

  get horizontal(): boolean {
    return this.values.orientation == "horizontal"
  }

  /**
   * Whether values increase against screen coordinates, i.e. from right to
   * left or from bottom to top. Vertical sliders have minimum at the bottom
   * (like native sliders), unless reversed.
   */
  get flipped(): boolean {
    return this.meta.reversed != !this.horizontal
  }

  protected hit_target(event: Event): HitTarget | null {
    for (const el of event.composedPath()) {
      for (const handle_el of this.handles) {
        if (el == handle_el) {
          return {type: "handle", el: handle_el}
        }
      }
      if (this.kind.draggable && el == this.span_el) {
        return {type: "span", el: this.span_el}
      }
      if (el == this.track_el) {
        return {type: "track", el: this.track_el}
      }
    }
    return null
  }

  /**
   * Values of all handles. These aren't a part of `meta`, so that it doesn't
   * have to be recomputed on every change of the value.
   */
  get handle_values(): T[] {
    return this._calc_values()
  }

  /**
   * Synthetic values of all handles.
   */
  protected get synthetic_values(): number[] {
    const {compute} = this.meta
    return this.handle_values.map((value) => compute(value))
  }

  /**
   * Index of the handle nearest to the given synthetic value. Ties
   * between overlapping handles are resolved towards the value.
   */
  protected nearest_handle(values: number[], value: number): number {
    let nearest = 0
    for (let i = 1, n = values.length; i < n; i++) {
      const d = abs(values[i] - value)
      const d_nearest = abs(values[nearest] - value)
      if (d < d_nearest || (d == d_nearest && value > values[i])) {
        nearest = i
      }
    }
    return nearest
  }

  /**
   * With ordered handles, picks which of the handles overlapping handle `i`
   * can move in the given direction (e.g. when both handles of a range are
   * at the end of the track, only the first one can move). This is needed
   * when dragging, because only the topmost of overlapping handles can be
   * picked with a pointer.
   */
  protected unstack(values: number[], i: number, direction: number): number {
    if (!this.kind.ordered || direction == 0) {
      return i
    }
    const delta = direction < 0 ? -1 : 1
    let j = i
    while (values[j + delta] == values[i]) {
      j += delta
    }
    return j
  }

  /**
   * Snap a synthetic value to the nearest valid value (if step is defined) and
   * clamp it to the slider's range. Valid values are multiples of step starting
   * at minimum, and maximum (even if it isn't a multiple of step).
   */
  protected snap(value: number): number {
    const {min, max, step, precision} = this.meta
    value = clamp(value, min, max)
    if (step == null || precision == null) {
      return value
    } else {
      // computed directly (not accumulated), to avoid accumulation of rounding errors,
      // and rounded to precision of step and minimum, to remove floating point noise
      const k = round((value - min)/step)
      const snapped = Number((min + k*step).toFixed(precision))
      return snapped > max || abs(value - max) < abs(value - snapped) ? max : snapped
    }
  }

  /**
   * Range within which handle `i` can move, given positions of handles outside `group`.
   */
  protected bounds(values: number[], i: number, group: number[]): [number, number] {
    let {min: lo, max: hi} = this.meta
    if (this.kind.ordered) {
      const prev = i - 1
      const next = i + 1
      if (prev >= 0 && !group.includes(prev)) {
        lo = max_of(lo, values[prev])
      }
      if (next < values.length && !group.includes(next)) {
        hi = min_of(hi, values[next])
      }
    }
    return [lo, hi]
  }

  protected place(values: number[], i: number, group: number[], value: number): number {
    const [lo, hi] = this.bounds(values, i, group)
    return clamp(this.snap(value), lo, hi)
  }

  /**
   * Move handle `i` to the given synthetic value.
   */
  protected move(values: number[], i: number, value: number): number[] {
    const new_values = [...values]
    new_values[i] = this.place(values, i, [i], value)
    return new_values
  }

  /**
   * Move a group of handles together by a synthetic offset. The offset
   * is limited, so that the distances between handles are preserved.
   */
  protected shift(values: number[], group: number[], offset: number): number[] {
    const {step} = this.meta
    if (step != null) {
      offset = round(offset/step)*step
    }

    let lo = -Infinity
    let hi = +Infinity
    for (const i of group) {
      const [lo_i, hi_i] = this.bounds(values, i, group)
      lo = max_of(lo, lo_i - values[i])
      hi = min_of(hi, hi_i - values[i])
    }
    offset = clamp(offset, lo, hi)

    const new_values = [...values]
    for (const i of group) {
      new_values[i] = this.place(values, i, group, values[i] + offset)
    }
    return new_values
  }

  /**
   * Synthetic offset corresponding to `factor` steps, in the direction of increasing values.
   */
  protected step_offset(factor: number): number {
    const {span, step} = this.meta
    // sliders without step use a fraction of span
    const computed_step = step ?? this.values.default_step*span
    return factor*computed_step
  }

  /**
   * Direction (in value space) of an arrow key. Arrows along the slider's axis
   * move handles in their visual direction (which matters for reversed sliders),
   * and arrows across the axis follow value semantics (up and right increase).
   */
  protected arrow_direction(key: ArrowKeys): number {
    const along = this.horizontal ? key == "ArrowLeft" || key == "ArrowRight" : key == "ArrowUp" || key == "ArrowDown"
    if (along) {
      // to the right or down in screen space
      const forward = key == "ArrowRight" || key == "ArrowDown"
      return forward != this.flipped ? +1 : -1
    } else {
      return key == "ArrowRight" || key == "ArrowUp" ? +1 : -1
    }
  }

  protected get track_size(): number {
    const {clientWidth, clientHeight} = this.track_el
    return this.horizontal ? clientWidth : clientHeight
  }

  /**
   * Convert a position in client coordinates to a synthetic value.
   */
  protected to_synthetic(xy: XY): number {
    const {min, span} = this.meta
    const {track_el, track_size} = this
    const {left, top} = track_el.getBoundingClientRect()
    const v = this.horizontal ? xy.x - left - track_el.clientLeft : xy.y - top - track_el.clientTop
    const sv = track_size == 0 ? 0 : clamp(v/track_size, 0, 1)
    return (this.flipped ? 1 - sv : sv)*span + min
  }

  /**
   * Handle (by index) or span that has keyboard focus, i.e. should show focus
   * indicators (e.g. tooltips or stealth handles). This is tracked manually,
   * instead of relying on `:focus-visible`, because the browser can't tell
   * pointer interaction (the default action of pointerdown is prevented), so
   * it would apply keyboard heuristics, and `focus({focusVisible: false})`
   * isn't universally supported.
   */
  protected readonly _keyboard_focus = signal<number | "span" | null>(null)

  /** Whether the last interaction with the slider was using a pointer. */
  private _pointer_interaction: boolean = false

  protected focus_target(el: EventTarget | null): number | "span" | null {
    if (el != null && el == this.span_el) {
      return "span"
    }
    const i = this.handles.indexOf(el as HTMLElement)
    return i != -1 ? i : null
  }

  /**
   * Focus an element as a result of pointer interaction, i.e. without focus indicators.
   */
  protected pointer_focus(el: HTMLElement): void {
    this._pointer_interaction = true
    this._keyboard_focus.value = null
    // in browsers that support it, this also prevents native focus rings
    el.focus({focusVisible: false})
  }

  @bind protected _on_focus_in(event: FocusEvent): void {
    if (!this._pointer_interaction && !this.is_disabled.value) {
      this._keyboard_focus.value = this.focus_target(event.target)
    }
  }

  @bind protected _on_focus_out(event: FocusEvent): void {
    // e.g. when the window loses focus, so keyup won't be received
    this._end_key_interaction()
    const target = this.focus_target(event.relatedTarget)
    if (target == null) {
      // focus left the slider, so the next focus may come from keyboard
      this._pointer_interaction = false
    }
    this._keyboard_focus.value = null
  }

  private _title_html: {text: string, html: string | null} | null = null

  /**
   * Title with processed TeX, or `null` if it doesn't contain TeX. The result
   * is cached, because processing TeX is expensive and the title is rendered
   * on every change of the value.
   */
  @bind protected title_html(text: string): string | null {
    if (this.provider.MathJax == null) {
      // don't cache, so that TeX is processed once MathJax is available
      return null
    }
    if (this._title_html?.text != text) {
      const html = this.contains_tex_string(text) ? this.process_tex(text) : null
      this._title_html = {text, html}
    }
    return this._title_html.html
  }

  override component(): VNode {
    const {orientation, appearance, tooltips} = this.signals
    const disabled = this.is_disabled.value
    const {meta, kind} = this

    const orientation_cls = sliders_css[orientation.value]
    const disabled_cls = disabled ? sliders_css.disabled : null
    const stealth_cls = appearance.value == "stealth" ? sliders_css.stealth : null

    // IDs are scoped to the shadow root, so they don't need to be globally unique
    const title_id = "title"
    const handle_id = (i: number) => `handle-${i}`
    const span_id = "span"

    const title_el = (() => {
      const title = this.tr(this.model.properties.title)
      const show_value = this.signals.show_value.value

      const hide_header = title == null || (title.length == 0 && !show_value)
      if (!hide_header) {
        const title_el = (() => {
          if (title.length > 0) {
            return <><TeXComponent text={title} tex={this.title_html} id={title_id}></TeXComponent>: </>
          } else {
            return null
          }
        })()
        const value_el = (() => {
          if (show_value) {
            const pretty = this.handle_values.map((v) => this.pretty(v)).join(" .. ")
            return <span class={sliders_css.value}>{pretty}</span>
          } else {
            return null
          }
        })()
        return <div class={sliders_css.title}>{title_el}{value_el}</div>
      } else {
        return null
      }
    })()

    const {min, max} = meta
    const values = this.handle_values
    const N = values.length
    const {flipped} = this
    const dragged = this._dragged.value
    const keyboard_focus = this._keyboard_focus.value
    const svs = values.map((value) => this._compute(value))
    const synthetic = this.synthetic_values

    // name a handle (or span) after the title combined with its own label (if any)
    const has_title = (this.signals.title.value ?? "").length != 0
    const labelled_by = (id: string, label: string | null): string | undefined => {
      const ids = [has_title ? title_id : null, label != null ? id : null].filter((id) => id != null)
      return ids.length != 0 ? ids.join(" ") : undefined
    }

    this.handles.length = N
    const handles = values.map((value, i) => {
      const at = flipped ? 1 - svs[i] : svs[i]
      const label = kind.label(i, N, (msgid, options) => this.tr(msgid, options))
      // the range the handle can actually move within (e.g. up to its neighbors)
      const [lo, hi] = this.bounds(synthetic, i, [i])
      return (
        <div
          role="slider"
          id={handle_id(i)}
          class={cls(
            sliders_css.handle,
            dragged.includes(i) ? sliders_css.dragging : null,
            keyboard_focus == i ? sliders_css.focus_visible : null,
          )}
          tabIndex={disabled ? -1 : 0}
          style={{"--at": `${at}`}}
          aria-disabled={disabled}
          aria-orientation={orientation}
          aria-valuenow={synthetic[i]}
          aria-valuemin={lo}
          aria-valuemax={hi}
          aria-valuetext={this.pretty(value)}
          aria-label={label ?? undefined}
          aria-labelledby={labelled_by(handle_id(i), label)}
          onKeyDown={this._on_keydown}
          onKeyUp={this._on_keyup}
          ref={(el) => { this.handles[i] = el! }}
        >
          {tooltips.value ? <div class={sliders_css.tooltip}>{this.pretty(value)}</div> : null}
        </div>
      )
    })

    const span_el = (() => {
      const span = kind.span(svs)
      if (span == null) {
        return null
      }
      const [sv0, sv1] = minmax(...span)
      const [start, end] = !flipped ? [sv0, sv1] : [1 - sv1, 1 - sv0]
      if (!kind.draggable) {
        return (
          <div
            class={sliders_css.span}
            style={{"--start": start, "--end": end}}
            ref={(el) => { this.span_el = el }}
          ></div>
        )
      }
      // a draggable span moves all handles together, so it can be focused
      // and controlled with keyboard as well
      // the span's value is its position, i.e. where its lower end can move
      const [lower, upper] = minmax(synthetic[0], synthetic[N - 1])
      const label = this.tr("range")
      return (
        <div
          role="slider"
          id={span_id}
          class={cls(sliders_css.span, sliders_css.draggable, keyboard_focus == "span" ? sliders_css.focus_visible : null)}
          tabIndex={disabled ? -1 : 0}
          style={{"--start": start, "--end": end}}
          aria-disabled={disabled}
          aria-orientation={orientation}
          aria-valuenow={lower}
          aria-valuemin={min}
          aria-valuemax={max - (upper - lower)}
          aria-valuetext={values.map((v) => this.pretty(v)).join(" to ")}
          aria-label={label}
          aria-labelledby={labelled_by(span_id, label)}
          onKeyDown={this._on_keydown}
          onKeyUp={this._on_keyup}
          ref={(el) => { this.span_el = el }}
        ></div>
      )
    })()

    // keep tab order consistent with visual order (left to right or top to
    // bottom), i.e. a draggable span between the first and the remaining
    // handles, and reversed for flipped sliders
    const track_children = kind.draggable ? [handles[0], span_el, ...handles.slice(1)] : [span_el, ...handles]
    if (flipped) {
      track_children.reverse()
    }

    return (
      <UIComponent
        parent={this.resolved_props}
        class={cls(orientation_cls, disabled_cls, stealth_cls)}
      >
        {title_el}
        <div
          class={sliders_css.slider}
          onPointerDown={this._on_pointer_down}
          onPointerMove={this._on_pointer_move}
          onPointerUp={this._on_pointer_up}
          onPointerCancel={this._on_pointer_cancel}
          onLostPointerCapture={this._on_lost_pointer_capture}
          onWheel={this._on_wheel}
        >
          <div
            class={sliders_css.track}
            onFocusIn={this._on_focus_in}
            onFocusOut={this._on_focus_out}
            ref={(el) => { this.track_el = el! }}
          >
            {...track_children}
          </div>
        </div>
      </UIComponent>
    )
  }

  protected readonly _drag_session = new DragSession<DragTarget, DragSnapshot>(({value}) => {
    this.model.value = value
  })

  /** Indices of handles being dragged. */
  protected readonly _dragged = signal<number[]>([])

  // TODO redesign this using UIGestures
  @bind protected _on_pointer_down(event: TargetedPointerEvent): void {
    this._pointer_interaction = true
    if (this.is_disabled.value || this._drag_session.is_active) {
      return
    }
    if (!event.isPrimary || event.button != 0) {
      return
    }
    const target = this.hit_target(event)
    if (target == null) {
      return
    }
    this._begin_change()
    const {value} = this.model

    const [values, group, unstack] = (() => {
      const values = this.synthetic_values
      switch (target.type) {
        case "handle": {
          const i = this.handles.indexOf(target.el)
          return [values, [i], true] as const
        }
        case "span": {
          return [values, range(values.length), false] as const
        }
        case "track": {
          // jump with the nearest handle to the pointer and continue dragging it
          const value = this.to_synthetic(event)
          const i = this.nearest_handle(values, value)
          const new_values = this.move(values, i, value)
          this._change(new_values)
          return [new_values, [i], false] as const
        }
      }
    })()

    // capture on the dragged element (not the whole slider), so that it
    // keeps its cursor and hover state (e.g. the tooltip) while dragging
    const capture_el = target.type == "span" ? target.el : this.handles[group[0]]
    capture_el.setPointerCapture(event.pointerId)
    this.pointer_focus(target.type == "span" ? target.el : this.handles[group[0]])
    event.preventDefault()

    this._drag_session.start(
      {group: [...group], unstack, capture_el},
      {pointer: event.pointerId, xy: {x: event.clientX, y: event.clientY}, values, value},
    )
    this._dragged.value = this._drag_session.state.target.group
    document.addEventListener("keydown", this._on_document_keydown)
  }

  /** The drag in progress by the given pointer, if any. */
  protected _drag_by(pointer: PointerId): DragState<DragTarget, DragSnapshot> | null {
    const {_drag_session} = this
    if (_drag_session.is_active && _drag_session.state.snapshot.pointer == pointer) {
      return _drag_session.state
    } else {
      return null
    }
  }

  @bind protected _on_pointer_move(event: TargetedPointerEvent): void {
    const state = this._drag_by(event.pointerId)
    if (state != null) {
      if (this.is_disabled.value) {
        this._end_drag()
      } else {
        this._drag(event, state.target, state.snapshot)
      }
    }
  }

  @bind protected _on_pointer_up(event: TargetedPointerEvent): void {
    const state = this._drag_by(event.pointerId)
    if (state != null) {
      if (!this.is_disabled.value) {
        this._drag(event, state.target, state.snapshot)
      }
      this._end_drag()
    }
  }

  @bind protected _on_pointer_cancel(event: TargetedPointerEvent): void {
    if (this._drag_by(event.pointerId) != null) {
      this._end_drag()
    }
  }

  @bind protected _on_lost_pointer_capture(event: TargetedPointerEvent): void {
    const state = this._drag_by(event.pointerId)
    // ignore capture being transferred between handles
    if (state != null && event.target == state.target.capture_el) {
      this._end_drag()
    }
  }

  /** Escape cancels dragging, restoring the value from before it started. */
  @bind protected _on_document_keydown(event: KeyboardEvent): void {
    if (event.key == "Escape" && this._drag_session.is_active) {
      event.preventDefault()
      this._end_drag(true)
    }
  }

  protected _drag(xy: XY, target: DragTarget, snapshot: DragSnapshot): void {
    const {span} = this.meta
    const {track_size} = this
    const dpx = this.horizontal ? xy.x - snapshot.xy.x : xy.y - snapshot.xy.y
    const offset = track_size == 0 ? 0 : (this.flipped ? -1 : 1)*dpx/track_size*span

    if (target.unstack && offset != 0) {
      const [i] = target.group
      const j = this.unstack(snapshot.values, i, offset)
      if (j != i) {
        target.group = [j]
        this._dragged.value = target.group
        target.capture_el = this.handles[j]
        target.capture_el.setPointerCapture(snapshot.pointer)
        this.pointer_focus(this.handles[j])
      }
      target.unstack = false
    }

    const values = this.shift(snapshot.values, target.group, offset)
    this._change(values)
  }

  /**
   * Finishes dragging, either keeping or (when cancelled) reverting its effects.
   * When cancelled, the rest of the pointer's events is ignored.
   */
  protected _end_drag(cancel: boolean = false): void {
    document.removeEventListener("keydown", this._on_document_keydown)
    if (cancel) {
      this._drag_session.cancel()
    } else {
      this._drag_session.end()
    }
    this._dragged.value = []
    this._commit()
  }

  protected _begin_change(): void {
    if (this.model.has_callback_policy("value", "committed")) {
      this.model.document?.begin_sync_deferral(this.model, "value")
    }
  }

  /** Finish an interaction during which committed callbacks were deferred. */
  protected _commit(): void {
    this.model.document?.request_sync_flush(this.model, "value", "committed")
  }

  @bind protected _on_wheel(event: TargetedWheelEvent): void {
    if (this.is_disabled.value) {
      return
    }

    const dy = sign(-event.deltaY)
    if (dy == 0) {
      return
    }

    event.preventDefault()
    event.stopPropagation()

    const values = this.synthetic_values
    const group = (() => {
      if (this.kind.draggable) {
        return range(values.length)
      } else {
        const value = this.to_synthetic(event)
        return [this.nearest_handle(values, value)]
      }
    })()
    // scrolling behaves like arrow up and down keys
    const direction = this.arrow_direction(dy > 0 ? "ArrowUp" : "ArrowDown")
    this._change(this.shift(values, group, this.step_offset(direction)))
  }

  @bind protected _on_keydown(event: KeyboardEvent): void {
    if (this.is_disabled.value) {
      return
    }
    const target = this.hit_target(event)
    if (target == null || target.type == "track") {
      return
    }

    this._pointer_interaction = false
    this._keyboard_focus.value = this.focus_target(target.el)

    const {step_multiplier} = this.values
    const key = event.key as Keys
    const offset = (() => {
      switch (key) {
        case "Home":
          return -Infinity
        case "End":
          return +Infinity
        case "ArrowLeft":
        case "ArrowRight":
        case "ArrowUp":
        case "ArrowDown":
          return this.step_offset(this.arrow_direction(key))
        case "PageDown":
          return this.step_offset(-step_multiplier)
        case "PageUp":
          return this.step_offset(+step_multiplier)
        default:
          return null
      }
    })()

    if (offset == null) {
      return
    }

    // accelerate changes when holding a key: the multiplier doubles every
    // acceleration_interval auto-repeated key presses, up to acceleration_max
    const acceleration = (() => {
      if (event.repeat && this._key_repeat?.key == key) {
        this._key_repeat.count += 1
      } else {
        this._key_repeat = {key, count: 0}
      }
      const {acceleration_interval, acceleration_max} = this.values
      return min_of(2**floor(this._key_repeat.count/acceleration_interval), acceleration_max)
    })()

    const values = this.synthetic_values
    const group = (() => {
      if (target.type == "span") {
        return range(values.length)
      } else {
        // unlike when dragging, don't unstack overlapping handles, because
        // the focused handle was chosen explicitly, so it should stop at its
        // neighbors (any of overlapping handles can be focused with tab)
        const i = this.handles.indexOf(target.el)
        return [i]
      }
    })()

    event.preventDefault()
    if (!this._key_interaction) {
      this._begin_change()
    }
    this._change(this.shift(values, group, acceleration*offset))
    this._key_interaction = true
  }

  /** Auto-repeated presses of the same key, used to accelerate keyboard changes. */
  private _key_repeat: {key: string, count: number} | null = null

  /** Whether keyboard changed the value, which wasn't committed yet. */
  private _key_interaction: boolean = false

  @bind protected _on_keyup(): void {
    this._end_key_interaction()
  }

  protected _end_key_interaction(): void {
    this._key_repeat = null
    if (this._key_interaction) {
      this._key_interaction = false
      this._commit()
    }
  }

  /**
   * Update the model from synthetic values.
   */
  protected _change(values: number[]): void {
    const {invert} = this.meta
    const value = this._calc_from(values.map((v) => invert(v)))
    this.model.value = value
  }

  override remove(): void {
    document.removeEventListener("keydown", this._on_document_keydown)
    this.model.document?.request_sync_flush(this.model, "value", "committed")
    super.remove()
  }

  /**
   * Compute the slider's specification, i.e. its range and step in synthetic
   * space (numbers), and conversions between values and synthetic values. This
   * shouldn't depend on the value, so that `meta` isn't recomputed on every
   * change of the value.
   */
  protected abstract _calc_spec(): SliderSpec<T>

  /**
   * Compute values of handles from the model's value, e.g. `[value]` for
   * single value sliders.
   */
  protected abstract _calc_values(): T[]

  /**
   * Compute the model's value from values of handles, i.e. the inverse of
   * `_calc_values()`.
   */
  protected abstract _calc_from(values: T[]): T | T[]

  /**
   * Convert value space to screen space [0, 1].
   */
  protected _compute(value: T): number {
    const {min, span, compute} = this.meta
    return span == 0 ? 0 : (compute(value) - min)/span
  }
}

export namespace AbstractSlider {
  export type Attrs = p.AttrsOf<Props>

  export type Props = OrientedControl.Props & {
    title: p.Property<string | null>
    show_value: p.Property<boolean>
    value: p.Property<unknown>
    tooltips: p.Property<boolean>
    appearance: p.Property<SliderAppearance>
    step_multiplier: p.Property<number>
    default_step: p.Property<number>
    acceleration_interval: p.Property<number>
    acceleration_max: p.Property<number>
  }
}

export interface AbstractSlider<T> extends AbstractSlider.Attrs {}

export abstract class AbstractSlider<T> extends OrientedControl {
  declare properties: AbstractSlider.Props
  declare __view_type__: AbstractSliderView<T>

  static {
    this.define<AbstractSlider.Props>(({Bool, Int, Nullable, Percent, Positive, Str, Unknown}) => ({
      title:                 [ Nullable(Str), "", {localized: true} ],
      show_value:            [ Bool, true ],
      value:                 [ Unknown ],
      tooltips:              [ Bool, true ],
      appearance:            [ SliderAppearance, "normal" ],
      step_multiplier:       [ Positive(Int), 5 ],
      default_step:          [ Positive(Percent), 0.05 ],
      acceleration_interval: [ Positive(Int), 10 ],
      acceleration_max:      [ Positive(Int), 8 ],
    }))
  }
}
