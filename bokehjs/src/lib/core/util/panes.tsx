import type {Keys} from "../dom"
import type {Size} from "../types"
import type {LRTB} from "./bbox"
import {omit} from "./object"
import {remove} from "./array"

import type {VNode, ComponentChildren, CSSProperties, HTMLAttributes} from "preact"
import {useLayoutEffect, useRef} from "preact/hooks"

/**
 * On which side of its anchor a pane is placed. With `"auto"`, the pane is
 * placed below, unless it doesn't fit there and there is more room above.
 */
export type Placement = "below" | "above"

/**
 * Which edges of a pane and its anchor are aligned. With `"auto"`, the left
 * edges are aligned, unless the pane would overflow the viewport on the right
 * and there is more room on the left.
 */
export type Align = "start" | "end"

/**
 * Resolves `"auto"` placement and alignment of a pane of the given size,
 * attached to the given anchor (in viewport coordinates).
 */
export function resolve_position(anchor: LRTB, pane: Size, viewport: Size,
    placement: Placement | "auto", align: Align | "auto"): {placement: Placement, align: Align} {
  const resolved_placement = (() => {
    if (placement != "auto") {
      return placement
    }
    const below = viewport.height - anchor.bottom
    const above = anchor.top
    return pane.height <= below || below >= above ? "below" : "above"
  })()
  const resolved_align = (() => {
    if (align != "auto") {
      return align
    }
    const right = viewport.width - anchor.left
    const left = anchor.right
    return pane.width <= right || right >= left ? "start" : "end"
  })()
  return {placement: resolved_placement, align: resolved_align}
}

export type DropPaneProps = DropPaneAttributes & {
  /**
   * Whether the pane is shown. A closed pane is hidden, but its contents
   * stay mounted, so that opening and closing it doesn't rebuild them.
   */
  open: boolean
  /**
   * Called when the user dismisses the pane, i.e. on a mouse press outside
   * of the pane (and `ignore`), when pressing `Escape` or when the window
   * loses focus. The owner is expected to close the pane in response.
   */
  on_dismiss: () => void
  /**
   * An element (e.g. pane's toggle) or a predicate, which prevent
   * dismissal of the pane on mouse presses.
   */
  ignore?: Element | ((event: UIEvent) => boolean)
  /**
   * Called on mouse presses within the pane, including its scrollbar. E.g.
   * to keep the focus in the pane's owner, call `event.preventDefault()`.
   */
  on_mouse_down?: (event: MouseEvent) => void
  /**
   * On which side of its anchor (the nearest positioned ancestor) to place
   * the pane. When given, the pane is positioned (`top`/`bottom`) and gets
   * `data-placement` attribute with the resolved side, otherwise its position
   * is left to its CSS classes.
   */
  placement?: Placement | "auto"
  /**
   * Which edges of the pane and its anchor to align, when `placement` is
   * given. Defaults to `"start"`. The pane gets `data-align` attribute with
   * the resolved alignment.
   */
  align?: Align | "auto"
  /**
   * CSS classes of the pane, which determine its appearance and position
   * (e.g. `.bk-drop-pane` from `styles/panes.css`). The pane is rendered in
   * its owner's DOM, so the owner has to provide the relevant stylesheets.
   */
  class?: string
  style?: CSSProperties
  children?: ComponentChildren
}

/**
 * Other attributes of the pane's element, e.g. its `role` or `id`.
 */
type DropPaneAttributes = Omit<HTMLAttributes<HTMLDivElement>, "ref" | "class" | "style" | "children" | "open" | "onMouseDown">

/**
 * The element a pane is positioned relative to, i.e. its containing block,
 * which may be the host of the shadow root the pane is rendered in.
 */
function _anchor_of(el: HTMLElement): Element | null {
  const {offsetParent} = el
  if (offsetParent != null) {
    return offsetParent
  }
  const root = el.getRootNode()
  return root instanceof ShadowRoot ? root.host : el.parentElement
}

/**
 * A pane (e.g. a menu) that can be dismissed by the user. This manages
 * visibility, dismissal and optionally placement of the pane, but not its
 * appearance.
 */
/** Open panes, in the order they were opened. */
const open_panes: object[] = []

export function DropPane(props: DropPaneProps): VNode {
  const {open, children} = props
  const attributes: DropPaneAttributes = omit(props,
    ["open", "on_dismiss", "ignore", "on_mouse_down", "placement", "align", "class", "style", "children"])

  // Keep the latest props, so that listeners don't have to be reattached on each render.
  const props_ref = useRef(props)
  props_ref.current = props

  const el_ref = useRef<HTMLDivElement>(null)

  // Identifies this pane among open panes.
  const token = useRef({})

  // A layout effect, so that listeners are attached as soon as the pane is shown.
  useLayoutEffect(() => {
    if (!open) {
      return
    }

    const is_ignored = (event: UIEvent): boolean => {
      const path = event.composedPath()
      const {current: el} = el_ref
      if (el != null && path.includes(el)) {
        return true
      }
      const {ignore} = props_ref.current
      if (ignore instanceof Element) {
        return path.includes(ignore)
      } else if (ignore != null) {
        return ignore(event)
      } else {
        return false
      }
    }

    const dismiss = () => props_ref.current.on_dismiss()

    const on_mousedown = (event: MouseEvent) => {
      if (!is_ignored(event)) {
        dismiss()
      }
    }
    // Escape dismisses only the last opened pane, e.g. a menu opened in another pane,
    // unless it was already handled, e.g. cancelled a gesture in the pane.
    open_panes.push(token.current)
    const on_keydown = (event: KeyboardEvent) => {
      if ((event.key as Keys) == "Escape" && !event.defaultPrevented && open_panes.at(-1) === token.current) {
        dismiss()
      }
    }

    const controller = new AbortController()
    const {signal} = controller
    document.addEventListener("mousedown", on_mousedown, {signal})
    document.addEventListener("keydown", on_keydown, {signal})
    window.addEventListener("blur", dismiss, {signal})
    return () => {
      controller.abort()
      remove(open_panes, token.current)
    }
  }, [open])

  // A layout effect, so that the pane is positioned before it's painted.
  useLayoutEffect(() => {
    const {current: el} = el_ref
    if (!open || el == null || props_ref.current.placement == null) {
      return
    }

    const position = () => {
      const {placement="below", align="start"} = props_ref.current
      const anchor = _anchor_of(el)
      if (anchor == null) {
        return
      }
      const viewport = {width: document.documentElement.clientWidth, height: window.innerHeight}
      const pane = {width: el.offsetWidth, height: el.offsetHeight}
      const resolved = resolve_position(anchor.getBoundingClientRect(), pane, viewport, placement, align)
      el.dataset.placement = resolved.placement
      el.dataset.align = resolved.align
      const below = resolved.placement == "below"
      const start = resolved.align == "start"
      el.style.top = below ? "100%" : "auto"
      el.style.bottom = below ? "auto" : "100%"
      el.style.left = start ? "0" : "auto"
      el.style.right = start ? "auto" : "0"
    }

    position()

    // reposition when pane's contents or the viewport change
    const observer = new ResizeObserver(() => position())
    observer.observe(el)
    const controller = new AbortController()
    window.addEventListener("resize", position, {signal: controller.signal})
    return () => {
      observer.disconnect()
      controller.abort()
    }
  }, [open, props.placement, props.align])

  const style = {...props.style, display: open ? undefined : "none"}

  return (
    <div {...attributes} ref={el_ref} class={props.class} style={style} onMouseDown={props.on_mouse_down}>
      {children}
    </div>
  )
}
