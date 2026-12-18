import {MouseButton, offset_bbox} from "./dom"
import {assert, unreachable} from "./util/assert"

const {abs, atan2, PI, sqrt} = Math

export type KeyModifiers = {
  shift: boolean
  ctrl: boolean
  alt: boolean
}

export type TapEvent = {
  type: "tap" | "double_tap" | "press" | "press_up"
  sx: number
  sy: number
  modifiers: KeyModifiers
  native: PointerEvent
}

export type MoveEvent = {
  type: "enter" | "move" | "leave"
  sx: number
  sy: number
  modifiers: KeyModifiers
  native: PointerEvent
}

export type PanEvent = {
  type: "pan_start" | "pan" | "pan_end" | "pan_cancel"
  sx: number
  sy: number
  dx: number
  dy: number
  modifiers: KeyModifiers
  native: PointerEvent
}

export type PinchEvent = {
  type: "pinch_start" | "pinch" | "pinch_end"
  sx: number
  sy: number
  scale: number
  modifiers: KeyModifiers
  native: PointerEvent // TODO two pointers
}

export type RotateEvent = {
  type: "rotate_start" | "rotate" | "rotate_end"
  sx: number
  sy: number
  rotation: number
  modifiers: KeyModifiers
  native: PointerEvent // TODO two pointers
}

export type GestureHandlers = {
  on_tap?(event: TapEvent): void
  on_doubletap?(event: TapEvent): void
  on_press?(event: TapEvent): void
  on_pressup?(event: TapEvent): void

  on_enter?(event: MoveEvent): void
  on_move?(event: MoveEvent): void
  on_leave?(event: MoveEvent): void

  on_pan_start?(event: PanEvent): void
  on_pan?(event: PanEvent): void
  on_pan_end?(event: PanEvent): void
  /**
   * Called instead of `on_pan_end()` when panning was cancelled, i.e. the user
   * pressed Escape, or the pointer was cancelled or lost its capture. Handlers
   * should revert the effects of panning. If not provided, `on_pan_end()` is
   * called instead and Escape doesn't cancel panning.
   */
  on_pan_cancel?(event: PanEvent): void
  /**
   * Whether Escape cancels the panning that just started, i.e. called after
   * `on_pan_start()`. Use this when only some pans can be reverted. Defaults
   * to `true` if `on_pan_cancel()` is provided.
   */
  can_cancel_pan?(): boolean

  on_pinch_start?(event: PinchEvent): void
  on_pinch?(event: PinchEvent): void
  on_pinch_end?(event: PinchEvent): void

  on_rotate_start?(event: RotateEvent): void
  on_rotate?(event: RotateEvent): void
  on_rotate_end?(event: RotateEvent): void
}

export type Options = {
  /**
   * Whether the hit target must be the event target or are descendants permitted.
   * For example, canvas' events layer must be the event target, because we don't
   * want tooltips, toolbar or other panels to trigger UI events.
   */
  must_be_target?: boolean

  /**
   * Selects the element on which to capture a pointer, given its initial `pointerdown`
   * event. The capturing element receives all subsequent events of the pointer and
   * determines the cursor, so e.g. a dragged handle can keep its cursor and hover state.
   * It must be `hit_area` or its descendant (possibly across shadow roots), so that the
   * events reach `hit_area`. Defaults to `hit_area`.
   */
  capture_target?: (event: PointerEvent) => HTMLElement

  /**
   * Whether `UIGestures` manages CSS `touch-action` on `hit_area` based on
   * configured pan/pinch/rotate handlers. Defaults to `true`.
   */
  touch_action?: boolean
}

type PointerId = typeof PointerEvent.prototype["pointerId"]
type Pointer = {init: PointerEvent, last: PointerEvent, capture_el: HTMLElement}

type GesturePhase =
  | "idle"         // before any pointer down
  | "started"      // at least one pointer down and waiting for either movement or pointer up or timeout
  | "pressing"     // one pointer down and reached press timeout
  | "panning"      // one pointer down and reached movement threshold
  | "pinching"     // two pointers down and reached scaling threshold
  | "rotating"     // two pointers down and reached rotational threshold
  | "transitional" // one pointer down after another was released (after pinching or rotation)
  | "cancelled"    // panning was cancelled and waiting for all pointers to be released

export class UIGestures {
  readonly must_be_target: boolean
  readonly capture_target: ((event: PointerEvent) => HTMLElement) | null
  readonly manage_touch_action: boolean
  protected _prev_touch_action: string | null = null

  constructor(readonly hit_area: HTMLElement, readonly handlers: GestureHandlers, options: Options = {}) {
    this.must_be_target = options.must_be_target ?? false
    this.capture_target = options.capture_target ?? null
    this.manage_touch_action = options.touch_action ?? true

    this._pointer_over = this._pointer_over.bind(this)
    this._pointer_out = this._pointer_out.bind(this)
    this._pointer_down = this._pointer_down.bind(this)
    this._pointer_move = this._pointer_move.bind(this)
    this._pointer_up = this._pointer_up.bind(this)
    this._pointer_cancel = this._pointer_cancel.bind(this)
    this._lost_pointer_capture = this._lost_pointer_capture.bind(this)
    this._key_down = this._key_down.bind(this)
  }

  protected _required_touch_action(): string | null {
    const {
      on_pan_start, on_pan, on_pan_end, on_pan_cancel,
      on_pinch_start, on_pinch, on_pinch_end,
      on_rotate_start, on_rotate, on_rotate_end,
    } = this.handlers
    const has_pan = on_pan_start != null || on_pan != null || on_pan_end != null || on_pan_cancel != null
    const has_pinch = (
      on_pinch_start != null || on_pinch != null || on_pinch_end != null ||
      on_rotate_start != null || on_rotate != null || on_rotate_end != null
    )
    if (!has_pan && !has_pinch) {
      return null
    } else if (!has_pan) {
      return "pan-x pan-y"
    } else if (!has_pinch) {
      return "pinch-zoom"
    } else {
      return "none"
    }
  }

  connect_signals(): void {
    if (this.manage_touch_action) {
      const touch_action = this._required_touch_action()
      if (touch_action != null) {
        this._prev_touch_action ??= this.hit_area.style.touchAction
        this.hit_area.style.touchAction = touch_action
      }
    }
    this.hit_area.addEventListener("pointerover", this._pointer_over)
    this.hit_area.addEventListener("pointerout", this._pointer_out)
    this.hit_area.addEventListener("pointerdown", this._pointer_down)
    this.hit_area.addEventListener("pointermove", this._pointer_move)
    this.hit_area.addEventListener("pointerup", this._pointer_up)
    this.hit_area.addEventListener("pointercancel", this._pointer_cancel)
  }

  disconnect_signals(): void {
    if (this._prev_touch_action != null) {
      this.hit_area.style.touchAction = this._prev_touch_action
      this._prev_touch_action = null
    }
    this.hit_area.removeEventListener("pointerover", this._pointer_over)
    this.hit_area.removeEventListener("pointerout", this._pointer_out)
    this.hit_area.removeEventListener("pointerdown", this._pointer_down)
    this.hit_area.removeEventListener("pointermove", this._pointer_move)
    this.hit_area.removeEventListener("pointerup", this._pointer_up)
    this.hit_area.removeEventListener("pointercancel", this._pointer_cancel)
    // no more events will arrive, so drop any gesture in progress and its listeners
    this.reset()
  }

  remove(): void {
    this.disconnect_signals()
  }

  protected _self_is_target(event: PointerEvent): boolean {
    return event.composedPath()[0] == this.hit_area
  }

  protected _is_event_target(event: PointerEvent): boolean {
    return !this.must_be_target || this._self_is_target(event)
  }

  protected phase: GesturePhase = "idle"
  protected readonly pointers: Map<PointerId, Pointer> = new Map()
  protected press_timer: number | null = null
  protected tap_timestamp: number = -Infinity

  protected last_scale: number | null = null
  protected last_rotation: number | null = null

  reset(): void {
    this._cancel_timeout()
    this._user_select(true)
    this._listen_escape(false)

    this.phase = "idle"
    for (const pointer_id of [...this.pointers.keys()]) {
      this._release(pointer_id)
    }
    this.press_timer = null
    this.tap_timestamp = -Infinity

    this.last_scale = null
    this.last_rotation = null
  }

  protected _user_select(allow: boolean): void {
    this.hit_area.style.userSelect = allow ? "" : "none"
  }

  protected _capture(event: PointerEvent): void {
    const capture_el = this.capture_target?.(event) ?? this.hit_area
    capture_el.setPointerCapture(event.pointerId)
    capture_el.addEventListener("lostpointercapture", this._lost_pointer_capture)
    this.pointers.set(event.pointerId, {init: event, last: event, capture_el})
  }

  protected _release(pointer_id: PointerId): void {
    const pointer = this.pointers.get(pointer_id)
    if (pointer != null) {
      // remove the listener before the browser releases the capture implicitly
      // after pointerup, so that the release isn't mistaken for a lost capture
      pointer.capture_el.removeEventListener("lostpointercapture", this._lost_pointer_capture)
      this.pointers.delete(pointer_id)
    }
  }

  protected _listening_escape: boolean = false

  /**
   * Escape cancels panning only if a handler can revert it.
   */
  protected _listen_escape(listen: boolean): void {
    if (listen && !this.can_cancel_pan()) {
      return
    }
    if (listen != this._listening_escape) {
      this._listening_escape = listen
      if (listen) {
        document.addEventListener("keydown", this._key_down)
      } else {
        document.removeEventListener("keydown", this._key_down)
      }
    }
  }

  protected _key_down(event: KeyboardEvent): void {
    if (event.key == "Escape" && this.phase == "panning") {
      event.preventDefault()
      this._cancel_pan()
    }
  }

  protected _lost_pointer_capture(event: PointerEvent): void {
    // e.g. the capturing element was removed from the DOM
    this._pointer_cancel(event)
  }

  protected _cancel_pan(): void {
    assert(this.phase == "panning")
    this._listen_escape(false)
    this.phase = "cancelled"
    const [ptr] = this.pointers.values()
    const {dx, dy} = this._movement(ptr)
    this.on_pan_cancel(ptr.last, dx, dy)
  }

  static readonly move_threshold: number = 5/*px*/
  static readonly press_threshold: number = 300/*ms*/
  static readonly doubletap_threshold: number = 300/*ms*/
  static readonly pinch_threshold: number = 0/*unit less*/
  static readonly rotate_threshold: number = 0/*rad*/

  protected get _is_multi_gesture(): boolean {
    return this.pointers.size >= 2
  }

  protected _within_threshold(ptr: Pointer): boolean {
    const {dx, dy} = this._movement(ptr)
    return dx**2 + dy**2 <= UIGestures.move_threshold**2
  }

  protected get _any_movement(): boolean {
    return [...this.pointers.values()].some((ptr) => !this._within_threshold(ptr))
  }

  protected _start_timeout(): void {
    assert(this.press_timer == null)
    this.press_timer = setTimeout(() => this._pointer_timeout(), UIGestures.press_threshold)
  }

  protected _cancel_timeout(): void {
    const {press_timer} = this
    if (press_timer != null) {
      clearTimeout(press_timer)
      this.press_timer = null
    }
  }

  protected _pointer_timeout(): void {
    assert(this.phase == "started")
    assert(!this._is_multi_gesture)
    this.phase = "pressing"
    this.press_timer = null
    const [pointer] = this.pointers.values()
    this.on_press(pointer.init)
  }

  protected _pointer_over(event: PointerEvent): void {
    if (!this._is_event_target(event)) {
      return
    }
    if (event.isPrimary) {
      this.on_enter(event)
    }
  }

  protected _pointer_out(event: PointerEvent): void {
    if (!this._is_event_target(event)) {
      return
    }
    if (event.isPrimary) {
      this.on_leave(event)
    }
  }

  protected _pointer_down(event: PointerEvent): void {
    if (!this._is_event_target(event)) {
      return
    }
    if (this._is_multi_gesture) {
      return
    }
    if (this.pointers.has(event.pointerId)) {
      return
    }
    if (event.isPrimary && event.pointerType == "mouse" && (event.buttons as MouseButton) != MouseButton.Left) {
      return
    }
    if (!this.hit_area.isConnected) {
      return
    }
    this._capture(event)
    this._user_select(false)
    switch (this.phase) {
      case "idle": {
        this.phase = "started"
        this._start_timeout()
        break
      }
      case "started": {
        this._cancel_timeout()
        break
      }
      case "pressing":
      case "panning":
      case "pinching":
      case "rotating":
      case "transitional":
      case "cancelled":
        break
    }
  }

  protected _pointer_move(event: PointerEvent): void {
    if (!this._is_event_target(event)) {
      return
    }
    if (event.isPrimary) {
      this.on_move(event)
    }
    const pointer = this.pointers.get(event.pointerId)
    if (pointer == null) {
      return
    }
    pointer.last = event
    switch (this.phase) {
      case "idle": {
        this.reset()
        unreachable()
      }
      case "started":
      case "transitional": {
        if (!this._any_movement) {
          return
        }
        this._cancel_timeout()
        if (!this._is_multi_gesture) {
          this.phase = "panning"
          const [ptr] = this.pointers.values()
          const {dx, dy} = this._movement(ptr)
          this.on_pan_start(ptr.init, 0, 0)
          this._listen_escape(true)
          this.on_pan(ptr.last, dx, dy)
        } else {
          const [ptr0, ptr1] = this.pointers.values()
          const scale = this._scale(ptr0, ptr1)
          const rotation = this._rotation(ptr0, ptr1)
          if (abs(scale - 1) > UIGestures.pinch_threshold) {
            this.phase = "pinching"
            this.on_pinch_start(ptr0.init, ptr1.init, 1)
            this.on_pinch(ptr0.last, ptr1.last, scale)
            this.last_scale = scale
          } else if (abs(rotation) > UIGestures.rotate_threshold) {
            this.phase = "rotating"
            this.on_rotate_start(ptr0.init, ptr1.init, 0)
            this.on_rotate(ptr1.last, ptr1.last, rotation)
            this.last_rotation = rotation
          }
        }
        break
      }
      case "pressing":
      case "cancelled": {
        break
      }
      case "panning": {
        const [ptr] = this.pointers.values()
        const {dx, dy} = this._movement(ptr)
        this.on_pan(event, dx, dy)
        break
      }
      case "pinching": {
        const [ptr0, ptr1] = this.pointers.values()
        const scale = this._scale(ptr0, ptr1)
        if (scale != this.last_scale) {
          this.on_pinch(ptr0.last, ptr1.last, scale)
          this.last_scale = scale
        }
        break
      }
      case "rotating": {
        const [ptr0, ptr1] = this.pointers.values()
        const rotation = this._rotation(ptr0, ptr1)
        if (rotation != this.last_rotation) {
          this.on_rotate(ptr0.last, ptr1.last, rotation)
          this.last_rotation = rotation
        }
        break
      }
    }
  }

  protected _pointer_up(event: PointerEvent): void {
    if (!this._is_event_target(event)) {
      return
    }
    const pointer = this.pointers.get(event.pointerId)
    if (pointer == null) {
      return
    }
    pointer.last = event
    this._cancel_timeout()
    switch (this.phase) {
      case "idle": {
        this.reset()
        unreachable()
      }
      case "started": {
        const [ptr] = this.pointers.values()
        const {tap_timestamp} = this
        if (ptr.last.timeStamp - tap_timestamp < UIGestures.doubletap_threshold) {
          this.tap_timestamp = -Infinity
          this.on_doubletap(ptr.last)
        } else {
          this.tap_timestamp = ptr.last.timeStamp
          this.on_tap(ptr.last)
        }
        this.phase = "idle"
        break
      }
      case "transitional": {
        this.phase = "idle"
        break
      }
      case "pressing": {
        const [ptr] = this.pointers.values()
        this.on_pressup(ptr.last)
        this.phase = "idle"
        break
      }
      case "panning": {
        const [ptr] = this.pointers.values()
        const {dx, dy} = this._movement(ptr)
        this._listen_escape(false)
        this.on_pan_end(event, dx, dy)
        this.phase = "idle"
        break
      }
      case "pinching": {
        const [ptr0, ptr1] = this.pointers.values()
        const scale = this._scale(ptr0, ptr1)
        this.on_pinch_end(ptr0.last, ptr1.last, scale)
        this.phase = "transitional"
        this.last_scale = null
        break
      }
      case "rotating": {
        const [ptr0, ptr1] = this.pointers.values()
        const rotation = this._rotation(ptr0, ptr1)
        this.on_rotate_end(ptr0.last, ptr1.last, rotation)
        this.phase = "transitional"
        this.last_rotation = null
        break
      }
      case "cancelled": {
        break
      }
    }
    this._finish(event.pointerId)
  }

  protected _pointer_cancel(event: PointerEvent): void {
    if (!this.pointers.has(event.pointerId)) {
      return
    }
    this._cancel_timeout()
    switch (this.phase) {
      case "idle": {
        this.reset()
        unreachable()
      }
      case "started":
      case "pressing":
      case "transitional": {
        this.phase = "idle"
        break
      }
      case "panning": {
        this._cancel_pan()
        break
      }
      case "pinching": {
        const [ptr0, ptr1] = this.pointers.values()
        const scale = this._scale(ptr0, ptr1)
        this.on_pinch_end(ptr0.last, ptr1.last, scale)
        this.phase = "transitional"
        this.last_scale = null
        break
      }
      case "rotating": {
        const [ptr0, ptr1] = this.pointers.values()
        const rotation = this._rotation(ptr0, ptr1)
        this.on_rotate_end(ptr0.last, ptr1.last, rotation)
        this.phase = "transitional"
        this.last_rotation = null
        break
      }
      case "cancelled": {
        break
      }
    }
    this._finish(event.pointerId)
  }

  /**
   * Stop tracking a released or cancelled pointer and update the phase accordingly.
   */
  protected _finish(pointer_id: PointerId): void {
    this._release(pointer_id)
    if (this.phase == "transitional") {
      const [ptr] = this.pointers.values()
      ptr.init = ptr.last
    }
    if (this.pointers.size == 0) {
      if (this.phase == "cancelled") {
        this.phase = "idle"
      }
      this._user_select(true)
    }
  }

  on_tap(ev: PointerEvent): void {
    const {on_tap} = this.handlers
    if (on_tap != null) {
      on_tap(this._tap_event("tap", ev))
    }
  }
  on_doubletap(ev: PointerEvent): void {
    const {on_doubletap} = this.handlers
    if (on_doubletap != null) {
      on_doubletap(this._tap_event("double_tap", ev))
    }
  }
  on_press(ev: PointerEvent): void {
    const {on_press} = this.handlers
    if (on_press != null) {
      on_press(this._tap_event("press", ev))
    }
  }
  on_pressup(ev: PointerEvent): void {
    const {on_pressup} = this.handlers
    if (on_pressup != null) {
      on_pressup(this._tap_event("press_up", ev))
    }
  }

  on_enter(ev: PointerEvent): void {
    const {on_enter} = this.handlers
    if (on_enter != null) {
      on_enter(this._move_event("enter", ev))
    }
  }
  on_move(ev: PointerEvent): void {
    const {on_move} = this.handlers
    if (on_move != null) {
      on_move(this._move_event("move", ev))
    }
  }
  on_leave(ev: PointerEvent): void {
    const {on_leave} = this.handlers
    if (on_leave != null) {
      on_leave(this._move_event("leave", ev))
    }
  }

  on_pan_start(ev: PointerEvent, dx: number, dy: number): void {
    const {on_pan_start} = this.handlers
    if (on_pan_start != null) {
      on_pan_start(this._pan_event("pan_start", ev, dx, dy))
    }
  }
  on_pan(ev: PointerEvent, dx: number, dy: number): void {
    const {on_pan} = this.handlers
    if (on_pan != null) {
      on_pan(this._pan_event("pan", ev, dx, dy))
    }
  }
  on_pan_end(ev: PointerEvent, dx: number, dy: number): void {
    const {on_pan_end} = this.handlers
    if (on_pan_end != null) {
      on_pan_end(this._pan_event("pan_end", ev, dx, dy))
    }
  }
  can_cancel_pan(): boolean {
    const {on_pan_cancel, can_cancel_pan} = this.handlers
    if (on_pan_cancel == null) {
      return false
    }
    return can_cancel_pan != null ? can_cancel_pan() : true
  }

  on_pan_cancel(ev: PointerEvent, dx: number, dy: number): void {
    const {on_pan_cancel} = this.handlers
    if (on_pan_cancel != null) {
      on_pan_cancel(this._pan_event("pan_cancel", ev, dx, dy))
    } else {
      this.on_pan_end(ev, dx, dy)
    }
  }

  on_pinch_start(ev0: PointerEvent, ev1: PointerEvent, scale: number): void {
    const {on_pinch_start} = this.handlers
    if (on_pinch_start != null) {
      on_pinch_start(this._pinch_event("pinch_start", ev0, ev1, scale))
    }
  }
  on_pinch(ev0: PointerEvent, ev1: PointerEvent, scale: number): void {
    const {on_pinch} = this.handlers
    if (on_pinch != null) {
      on_pinch(this._pinch_event("pinch", ev0, ev1, scale))
    }
  }
  on_pinch_end(ev0: PointerEvent, ev1: PointerEvent, scale: number): void {
    const {on_pinch_end} = this.handlers
    if (on_pinch_end != null) {
      on_pinch_end(this._pinch_event("pinch_end", ev0, ev1, scale))
    }
  }

  on_rotate_start(ev0: PointerEvent, ev1: PointerEvent, rotation: number): void {
    const {on_rotate_start} = this.handlers
    if (on_rotate_start != null) {
      on_rotate_start(this._rotate_event("rotate_start", ev0, ev1, rotation))
    }
  }
  on_rotate(ev0: PointerEvent, ev1: PointerEvent, rotation: number): void {
    const {on_rotate} = this.handlers
    if (on_rotate != null) {
      on_rotate(this._rotate_event("rotate", ev0, ev1, rotation))
    }
  }
  on_rotate_end(ev0: PointerEvent, ev1: PointerEvent, rotation: number): void {
    const {on_rotate_end} = this.handlers
    if (on_rotate_end != null) {
      on_rotate_end(this._rotate_event("rotate_end", ev0, ev1, rotation))
    }
  }

  protected _get_sxy(event: MouseEvent): {sx: number, sy: number} {
    const {pageX, pageY} = event
    const {left, top} = offset_bbox(this.hit_area)
    return {
      sx: pageX - left,
      sy: pageY - top,
    }
  }

  protected _get_modifiers(event: MouseEvent | KeyboardEvent): KeyModifiers {
    return {
      shift: event.shiftKey,
      ctrl: event.ctrlKey,
      alt: event.altKey,
    }
  }

  protected _tap_event(type: TapEvent["type"], event: PointerEvent): TapEvent {
    return {
      type,
      ...this._get_sxy(event),
      modifiers: this._get_modifiers(event),
      native: event,
    }
  }

  protected _move_event(type: MoveEvent["type"], event: PointerEvent): MoveEvent {
    return {
      type,
      ...this._get_sxy(event),
      modifiers: this._get_modifiers(event),
      native: event,
    }
  }

  protected _pan_event(type: PanEvent["type"], event: PointerEvent, dx: number, dy: number): PanEvent {
    return {
      type,
      ...this._get_sxy(event),
      dx,
      dy,
      modifiers: this._get_modifiers(event),
      native: event,
    }
  }

  protected _pinch_event(type: PinchEvent["type"], event0: PointerEvent, event1: PointerEvent, scale: number): PinchEvent {
    const {sx: sx0, sy: sy0} = this._get_sxy(event0)
    const {sx: sx1, sy: sy1} = this._get_sxy(event1)
    return {
      type,
      sx: (sx0 + sx1)/2,
      sy: (sy0 + sy1)/2,
      scale,
      modifiers: this._get_modifiers(event0),
      native: event0,
    }
  }

  protected _rotate_event(type: RotateEvent["type"], event0: PointerEvent, event1: PointerEvent, rotation: number): RotateEvent {
    const {sx: sx0, sy: sy0} = this._get_sxy(event0)
    const {sx: sx1, sy: sy1} = this._get_sxy(event1)
    return {
      type,
      sx: (sx0 + sx1)/2,
      sy: (sy0 + sy1)/2,
      rotation,
      modifiers: this._get_modifiers(event0),
      native: event0,
    }
  }

  protected _movement(ptr: Pointer): {dx: number, dy: number} {
    return {
      dx: ptr.last.x - ptr.init.x,
      dy: ptr.last.y - ptr.init.y,
    }
  }

  protected _distance(ev0: PointerEvent, ev1: PointerEvent): number {
    const x = ev1.x - ev0.x
    const y = ev1.y - ev0.y
    return sqrt(x**2 + y**2)
  }

  protected _angle(ev0: PointerEvent, ev1: PointerEvent): number {
    const x = ev1.x - ev0.x
    const y = ev1.y - ev0.y
    return atan2(y, x)*180/PI
  }

  protected _scale(ptr0: Pointer, ptr1: Pointer): number {
    return this._distance(ptr0.last, ptr1.last)/this._distance(ptr0.init, ptr1.init)
  }

  protected _rotation(ptr0: Pointer, ptr1: Pointer): number {
    return this._angle(ptr1.last, ptr0.last) + this._angle(ptr1.init, ptr0.init)
  }
}
