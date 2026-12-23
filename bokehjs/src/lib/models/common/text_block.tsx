import type {Context2d} from "core/util/canvas"
import type {Corners, LRTB} from "core/util/bbox"
import {BBox} from "core/util/bbox"
import type {TextAlign, VerticalAlign} from "core/enums"
import type {BoxVisuals, StyleTarget} from "core/styles"
import {apply_box_styles, apply_text} from "core/styles"
import type {VNode} from "core/vdom"
import {cls} from "core/vdom"
import type * as visuals from "core/visuals"
import {extents} from "core/dom"
import {clear} from "core/util/array"
import {TextBox} from "core/graphics"
import {font_metrics} from "core/util/text"
import type {BaseTextView} from "../text/base_text"
import {round_rect} from "./painting"
import * as css from "styles/text_block.css"

import {Component, createRef} from "preact"
import type {ReadonlySignal} from "@preact/signals"
import {effect} from "@preact/signals"

const {PI, max} = Math

/**
 * The direction in which text flows:
 * - `horizontal` -- left to right
 * - `upward`     -- bottom to top
 * - `downward`   -- top to bottom
 */
export type TextFlow = "horizontal" | "upward" | "downward"

export type TextBlockProps = {
  /** The direction of text. It's applied synchronously, to allow measuring right after a change. */
  flow: ReadonlySignal<TextFlow>
  /** Contents of the block, updated synchronously whenever signals used by this function change. */
  contents: () => Node
  /** A stable reference to the element with text and its box (e.g. padding, border). */
  text_ref?: (el: HTMLElement | null) => void
}

/**
 * A styled box with text that can participate in CSS layout.
 *
 * Use `apply_text_block()` to style it and `paint_text_block()` to paint
 * it on canvas (e.g. when exporting). Requires `text_block.css`.
 */
export class TextBlock extends Component<TextBlockProps> {

  protected readonly _disposers: (() => void)[] = []

  protected readonly _text_el = createRef<HTMLDivElement>()

  // Don't use signals as attributes, because those are updated asynchronously.
  protected readonly _class = (): string | undefined => {
    const {value: flow} = this.props.flow
    return cls(css.text_block, flow == "horizontal" ? null : css[flow])
  }

  // This has to be stable, so that preact doesn't call it on every render.
  protected readonly _ref = (el: HTMLDivElement | null): void => {
    for (const dispose of this._disposers) {
      dispose()
    }
    clear(this._disposers)

    const {current: text_el} = this._text_el
    if (el != null && text_el != null) {
      this._disposers.push(
        effect(() => {
          el.className = this._class() ?? ""
        }),
        effect(() => {
          text_el.replaceChildren(this.props.contents())
        }),
      )
    }
    this.props.text_ref?.(el != null ? text_el : null)
  }

  render(): VNode {
    return (
      <div ref={this._ref}>
        <div class={css.text} ref={this._text_el}></div>
      </div>
    )
  }
}

export type TextBlockVisuals = BoxVisuals & {
  text: visuals.Text
}

export type TextBlockStyle = {
  visuals: TextBlockVisuals
  /** Padding of the box, relative to the direction of text. */
  padding: LRTB<number>
  /** Corners of the box, relative to the direction of text. */
  border_radius: Corners<number>
}

export type TextBlockPlacement = {
  /** Alignment along the direction of text. */
  align: TextAlign
  /** Alignment across the direction of text. */
  vertical_align: VerticalAlign
  /** Distance from the edge the text is aligned to (from the start, if centered). */
  offset: number
}

export function apply_text_block(style: StyleTarget, block: TextBlockStyle & TextBlockPlacement): void {
  const {visuals, padding, border_radius, align, vertical_align, offset} = block

  const justify_content = (() => {
    switch (align) {
      case "left":   return "flex-start"
      case "center": return "center"
      case "right":  return "flex-end"
    }
  })()
  const align_items = (() => {
    switch (vertical_align) {
      case "top":    return "flex-start"
      case "middle": return "center"
      case "bottom": return "flex-end"
    }
  })()

  style.append(`
  .${css.text_block} {
    justify-content: ${justify_content};
    align-items: ${align_items};
  }
  `)

  const selector = `.${css.text}`

  // Relative positioning, because offset can be negative and must not affect the size.
  style.append(`
  ${selector} {
    ${align == "right" ? "inset-inline-end" : "inset-inline-start"}: ${offset}px;
    text-align: ${visuals.text.get_text_align()};
    padding-block: ${padding.top}px ${padding.bottom}px;
    padding-inline: ${padding.left}px ${padding.right}px;
    border-start-start-radius: ${border_radius.top_left}px;
    border-start-end-radius: ${border_radius.top_right}px;
    border-end-end-radius: ${border_radius.bottom_right}px;
    border-end-start-radius: ${border_radius.bottom_left}px;
  }
  `)

  apply_text(style, selector, visuals.text)

  // Extra space between lines, relative to the height of a line of text (the same as on canvas).
  const {height} = font_metrics(visuals.text.font_value())
  const leading = (visuals.text.get_text_line_height() - 1)*height
  if (leading != 0) {
    style.append(`
    ${selector} {
      --half-leading: ${leading/2}px;
      line-height: ${height + leading}px;
    }
    `)
  }

  apply_box_styles(style, selector, visuals)
}

export type TextBlockGeometry = {
  /** The element with text, i.e. `TextBlock`'s `text_ref`. */
  el: HTMLElement
  /** The bounding box of the element in canvas coordinates. */
  bbox: BBox
  flow: TextFlow
}

/**
 * Paints the same output as displayed in DOM.
 */
export function paint_text_block(ctx: Context2d, text_view: BaseTextView, geometry: TextBlockGeometry, block: TextBlockStyle): void {
  const {el, bbox, flow} = geometry
  const {visuals, border_radius} = block

  const horizontal = flow == "horizontal"
  const width = horizontal ? bbox.width : bbox.height
  const height = horizontal ? bbox.height : bbox.width

  const angle = (() => {
    switch (flow) {
      case "horizontal": return 0
      case "upward":     return -PI/2
      case "downward":   return PI/2
    }
  })()

  ctx.save()
  ctx.translate(-0.5, -0.5) // undo the translation by canvas layers, because DOM isn't subject to it
  ctx.translate(bbox.hcenter, bbox.vcenter)
  ctx.rotate(angle)
  ctx.translate(-width/2, -height/2)

  const {background_fill, background_hatch, border_line} = visuals
  if (background_fill.doit || background_hatch.doit) {
    ctx.beginPath()
    round_rect(ctx, new BBox({x: 0, y: 0, width, height}), border_radius)

    // CSS doesn't rotate backgrounds in vertical writing modes, so only rotate the path.
    ctx.save()
    ctx.rotate(-angle)
    background_fill.apply(ctx)
    background_hatch.apply(ctx)
    ctx.restore()
  }

  if (border_line?.doit == true) {
    // CSS borders are inside of the box, whereas canvas strokes are centered on the path.
    const inset = border_line.get_line_width()/2
    const inner = (radius: number) => max(radius - inset, 0)
    const {top_left, top_right, bottom_right, bottom_left} = border_radius

    ctx.save() // don't let line properties (e.g. dash) affect text's outline
    ctx.beginPath()
    round_rect(ctx, new BBox({x: inset, y: inset, width: width - 2*inset, height: height - 2*inset}), {
      top_left: inner(top_left),
      top_right: inner(top_right),
      bottom_right: inner(bottom_right),
      bottom_left: inner(bottom_left),
    })
    border_line.apply(ctx)
    ctx.restore()
  }

  if (visuals.text.doit) {
    // Physical sides of the element correspond to its writing mode.
    const {padding, border} = extents(el)
    const inline_start = horizontal ? padding.left + border.left : padding.top + border.top
    const block_start = horizontal ? padding.top + border.top : padding.right + border.right

    const graphics = text_view.graphics()
    if (graphics instanceof TextBox) {
      // DOM uses full height of a line, regardless of its contents.
      graphics.text_height_metric = "ascent_descent"
    }
    graphics.position = {
      sx: inline_start,
      sy: block_start,
      x_anchor: "left",
      y_anchor: "top",
    }
    graphics.angle = 0
    graphics.align = "auto"
    graphics.visuals = visuals.text.values()
    graphics.paint(ctx)
  }

  ctx.restore()
}
