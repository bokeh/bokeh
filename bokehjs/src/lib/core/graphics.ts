import type {Size} from "./types"
import type {HAlign, TextBoxVAlign, TextBoxAlign} from "./enums"
import {BBox} from "./util/bbox"
import type {Context2d} from "./util/canvas"
import {fill_and_stroke_text} from "./util/canvas"
import type {FontMetrics} from "./util/text"
import {font_metrics, parse_css_font_size} from "./util/text"
import {max, max_by, sum} from "./util/array"
import {isNumber} from "./util/types"
import type {Rect} from "./util/affine"
import {AffineTransform} from "./util/affine"
import {color2css} from "./util/color"
import type * as visuals from "./visuals"

const {abs, cos, round, sin} = Math

// Defer canvas setup so importing this module doesn't require a DOM.
let _text_ctx: CanvasRenderingContext2D | null = null
let _current_font = ""

function measure_text(text: string, font: string): TextMetrics {
  if (_text_ctx == null) {
    const canvas = document.createElement("canvas")
    _text_ctx = canvas.getContext("2d")!
  }
  if (font != _current_font) {
    _current_font = font
    _text_ctx.font = font
  }
  return _text_ctx.measureText(text)
}

export function text_width(text: string, font: string): number {
  return measure_text(text, font).width
}

export type Position = {
  sx: number
  sy: number
  x_anchor?: number | HAlign
  y_anchor?: number | TextBoxVAlign
}

type Val = number | {value: number, unit: "px" | "%"}
type Extents = {left: Val, right: Val, top: Val, bottom: Val}
type Padding = Val | [v: Val, h: Val] | [top: Val, right: Val, bottom: Val, left: Val] | Extents
export type TextHeightMetric = "x" | "cap" | "ascent" | "x_descent" | "cap_descent" | "ascent_descent"

export abstract class GraphicsBox {
  static readonly default_base_font_size = 13
  _position: Position = {sx: 0, sy: 0}
  angle?: number
  width?: {value: number, unit: "%"}
  height?: {value: number, unit: "%"}
  padding?: Padding
  font_size_scale: number = 1.0
  text_height_metric?: TextHeightMetric
  align: TextBoxAlign = "left"

  _base_font_size: number = GraphicsBox.default_base_font_size

  _x_anchor: HAlign = "left"
  _y_anchor: TextBoxVAlign = "center"

  set base_font_size(v: number | null | undefined) {
    if (v != null) {
      this._base_font_size = v
    }
  }

  get base_font_size(): number {
    return this._base_font_size
  }

  set position(p: Position) {
    this._position = p
  }

  get position(): Position {
    return this._position
  }

  abstract set visuals(v: visuals.Text["Values"] | visuals.Line["Values"] | visuals.Fill["Values"])

  abstract _rect(): Rect
  abstract _size(): Size
  abstract paint(ctx: Context2d): void

  infer_text_height(): TextHeightMetric {
    return "ascent_descent"
  }

  bbox(): BBox {
    return BBox.from_rect(this.rect())
  }

  size(): Size {
    const {width, height} = this._size()
    const {angle} = this
    if (angle == null || angle == 0) {
      return {width, height}
    } else {
      const c = cos(abs(angle))
      const s = sin(abs(angle))

      return {
        width: abs(width*c + height*s),
        height: abs(width*s + height*c),
      }
    }
  }

  rect(padding: number = 0): Rect {
    const unpadded = this._rect()
    const {p0, p2} = unpadded
    const rect = padding == 0 ? unpadded : new BBox({x0: p0.x, y0: p0.y, x1: p2.x, y1: p2.y}).grow_by(padding).rect
    const {angle} = this
    if (angle == null || angle == 0) {
      return rect
    } else {
      const {sx, sy} = this.position
      const tr = new AffineTransform()
      tr.translate(sx, sy)
      tr.rotate(angle)
      tr.translate(-sx, -sy)
      return tr.apply_rect(rect)
    }
  }

  paint_rect(ctx: Context2d): void {
    const {p0, p1, p2, p3} = this.rect()
    ctx.save()
    ctx.strokeStyle = "red"
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(round(p0.x), round(p0.y))
    ctx.lineTo(round(p1.x), round(p1.y))
    ctx.lineTo(round(p2.x), round(p2.y))
    ctx.lineTo(round(p3.x), round(p3.y))
    ctx.closePath()
    ctx.stroke()
    ctx.restore()
  }

  paint_bbox(ctx: Context2d): void {
    const {x, y, width, height} = this.bbox()
    ctx.save()
    ctx.strokeStyle = "blue"
    ctx.lineWidth = 1
    ctx.beginPath()
    ctx.moveTo(round(x), round(y))
    ctx.lineTo(round(x), round(y + height))
    ctx.lineTo(round(x + width), round(y + height))
    ctx.lineTo(round(x + width), round(y))
    ctx.closePath()
    ctx.stroke()
    ctx.restore()
  }
}

export class TextBox extends GraphicsBox {
  text: string
  color: string
  outline_color: string
  outline_width: number
  font: string
  line_height: number
  //padding: Padding

  private _visual_align: HAlign = "left"

  static font_value(style: string, size: string, face: string, font_size_scale = 1, base_font_size = GraphicsBox.default_base_font_size): string {
    const res = parse_css_font_size(size)
    if (res != null) {
      let {value, unit} = res
      value *= font_size_scale
      if (unit == "em" && base_font_size != 0) {
        value *= base_font_size
        unit = "px"
      }
      size = `${value}${unit}`
    }
    return `${style} ${size} ${face}`
  }

  /** Bound an unrotated box and its ink relative to any of its built-in anchors. */
  static text_reach(text: string, font: string, line_height: number): Size {
    const metrics = font_metrics(font)
    const lines = text.split("\n")
    let advance = 0
    let overhang = 0
    let ink_height = 0
    for (const line of lines) {
      const ink = measure_text(line, font)
      advance = Math.max(advance, ink.width)
      overhang = Math.max(overhang, ink.actualBoundingBoxLeft, ink.actualBoundingBoxRight - ink.width)
      ink_height = Math.max(ink_height, ink.actualBoundingBoxAscent, ink.actualBoundingBoxDescent)
    }
    const height = Math.max(metrics.height, metrics.cap_height)
    const spacing = abs(line_height - 1)*metrics.height
    return {width: advance + overhang, height: height + (lines.length - 1)*(height + spacing) + ink_height}
  }

  set visuals(v: visuals.Text["Values"]) {
    const {color, alpha, outline_color, outline_width, font_style, font_size, font} = v
    this.font = TextBox.font_value(font_style, font_size, font, this.font_size_scale, this.base_font_size)
    this.color = color2css(color, alpha)
    this.outline_color = color2css(outline_color, alpha)
    this.outline_width = outline_width
    this.line_height = v.line_height

    const align = v.align
    this._visual_align = align
    this._x_anchor = align

    const baseline = v.baseline
    this._y_anchor = (() => {
      switch (baseline) {
        case "top": return "top"
        case "middle": return "center"
        case "bottom": return "bottom"
        default: return "baseline"
      }
    })()
  }

  constructor({text}: {text: string}) {
    super()
    this.text = text
  }

  override infer_text_height() {
    if (this.text.includes("\n")) {
      return "ascent_descent"
    } else {
      function is_math_like(text: string): boolean {
        for (const c of new Set(text)) {
          if ("0" <= c && c <= "9") {
            continue
          }
          switch (c) {
            case ",":
            case ".":
            case "+":
            case "-":
            case "\u2212":
            case "e": {
              continue
            }
            default: {
              return false
            }
          }
        }
        return true
      }

      if (is_math_like(this.text)) {
        return "cap"
      } else {
        return "ascent_descent"
      }
    }
  }

  _text_line(fmetrics: FontMetrics): {height: number, ascent: number, descent: number} {
    const metric = this.text_height_metric ?? this.infer_text_height()

    const ascent = (() => {
      switch (metric) {
        case "x":
        case "x_descent": {
          return fmetrics.x_height
        }
        case "cap":
        case "cap_descent": {
          return fmetrics.cap_height
        }
        case "ascent":
        case "ascent_descent": {
          return fmetrics.ascent
        }
      }
    })()

    const descent = (() => {
      switch (metric) {
        case "x":
        case "cap":
        case "ascent": {
          return 0
        }
        case "x_descent":
        case "cap_descent":
        case "ascent_descent": {
          return fmetrics.descent
        }
      }
    })()

    return {height: ascent + descent, ascent, descent}
  }

  get nlines(): number {
    const lines = this.text.split("\n")
    return lines.length
  }

  _size(): Size & {metrics: FontMetrics} {
    const {font} = this

    const fmetrics = font_metrics(font)
    const line_spacing = (this.line_height - 1)*fmetrics.height // TODO: max(trailing(L[n-1]), leading(L[n]))

    const empty = this.text == ""
    const lines = this.text.split("\n")
    const nlines = lines.length

    const widths = lines.map((line) => text_width(line, font))
    const text_line = this._text_line(fmetrics)
    const text_height = text_line.height*nlines
    /*
    const heights: number[] = []
    const ascents: number[] = []
    const descents: number[] = []

    for (const line of lines) {
      const metrics = [...line].map((c) => glyph_metrics(c, font))
      const max_ascent = Math.max(max(metrics.map((m) => m.ascent)), fmetrics.cap_height)
      const max_descent = max(metrics.map((m) => m.descent))
      ascents.push(max_ascent)
      descents.push(max_descent)
      heights.push(max_ascent + max_descent)
    }

    const text_height = sum(heights)
    */

    const w_scale = this.width?.unit == "%" ? this.width.value : 1
    const h_scale = this.height?.unit == "%" ? this.height.value : 1

    const width = max(widths)*w_scale
    const height = empty ? 0 : (text_height + line_spacing*(nlines - 1))*h_scale

    return {width, height, metrics: fmetrics}
  }

  _computed_position(size: Size, metrics: FontMetrics, nlines: number): {x: number, y: number} {
    const {width, height} = size
    const {sx, sy, x_anchor=this._x_anchor, y_anchor=this._y_anchor} = this.position

    const x = sx - (() => {
      if (isNumber(x_anchor)) {
        return x_anchor*width
      } else {
        switch (x_anchor) {
          case "left": return 0
          case "center": return 0.5*width
          case "right": return width
        }
      }
    })()

    const y = sy - (() => {
      if (isNumber(y_anchor)) {
        return y_anchor*height
      } else {
        switch (y_anchor) {
          case "top": return 0
          case "center": return 0.5*height
          case "bottom": return height
          case "baseline": {
            if (nlines == 1) {
              const metric = this.text_height_metric ?? this.infer_text_height()
              switch (metric) {
                case "x":
                case "x_descent": {
                  return metrics.x_height
                }
                case "cap":
                case "cap_descent": {
                  return metrics.cap_height
                }
                case "ascent":
                case "ascent_descent": {
                  return metrics.ascent
                }
              }
            } else {
              return 0.5*height
            }
          }
        }
      }
    })()

    return {x, y}
  }

  _rect(): Rect {
    const {width, height, metrics} = this._size()
    const nlines = this.text.split("\n").length
    const {x, y} = this._computed_position({width, height}, metrics, nlines)

    const bbox = new BBox({x, y, width, height})
    return bbox.rect
  }

  paint(ctx: Context2d): void {
    const {font} = this

    const fmetrics = font_metrics(font)
    const line_spacing = (this.line_height - 1)*fmetrics.height // TODO: see above

    const lines = this.text.split("\n")
    const nlines = lines.length

    const widths = lines.map((line) => text_width(line, font))
    const text_line = this._text_line(fmetrics)
    const text_height = text_line.height*nlines

    /*
    const heights: number[] = []
    const ascents: number[] = []
    const descents: number[] = []

    for (const line of lines) {
      const metrics = [...line].map((c) => glyph_metrics(c, font))
      const max_ascent = Math.max(max(metrics.map((m) => m.ascent)), fmetrics.cap_height)
      const max_descent = max(metrics.map((m) => m.descent))
      ascents.push(max_ascent)
      descents.push(max_descent)
      heights.push(max_ascent + max_descent)
    }
    */

    const w_scale = this.width?.unit == "%" ? this.width.value : 1
    const h_scale = this.height?.unit == "%" ? this.height.value : 1

    const width = max(widths)*w_scale
    const height = (text_height + line_spacing*(nlines - 1))*h_scale

    ctx.save()
    ctx.fillStyle = this.color
    ctx.strokeStyle = this.outline_color
    ctx.lineWidth = this.outline_width
    ctx.font = this.font
    ctx.textAlign = "left"
    ctx.textBaseline = "alphabetic"

    const {sx, sy} = this.position
    const {align} = this

    const {angle} = this
    if (angle != null && angle != 0) {
      ctx.translate(sx, sy)
      ctx.rotate(angle)
      ctx.translate(-sx, -sy)
    }

    let {x, y} = this._computed_position({width, height}, fmetrics, nlines)

    if (align == "justify") {
      for (let i = 0; i < nlines; i++) {
        let xij = x
        const line = lines[i]
        const words = line.split(" ")
        const nwords = words.length
        const word_widths = words.map((word) => text_width(word, font))
        const word_spacing = (width - sum(word_widths))/(nwords - 1)
        for (let j = 0; j < nwords; j++) {
          fill_and_stroke_text(ctx, words[j], xij, y)
          xij += word_widths[j] + word_spacing
        }
        y += /*heights[i]*/ text_line.height + line_spacing
      }
    } else {
      for (let i = 0; i < nlines; i++) {
        const xi = x + (() => {
          switch (align == "auto" ? this._visual_align : align) {
            case "left": return 0
            case "center": return 0.5*(width - widths[i])
            case "right": return width - widths[i]
          }
        })()

        const linei = lines[i]
        const yi = y + /*ascents[i]*/ text_line.ascent

        fill_and_stroke_text(ctx, linei, xi, yi)

        y += /*heights[i]*/ text_line.height + line_spacing
      }
    }

    ctx.restore()
  }
}

export class InlineBox extends GraphicsBox {
  constructor(readonly children: GraphicsBox[]) {
    super()
  }

  override set base_font_size(v: number) {
    super.base_font_size = v
    for (const child of this.children) {
      child.base_font_size = v
    }
  }

  override set position(p: Position) {
    this._position = p
    this._layout_children()
  }

  override get position(): Position {
    return this._position
  }

  set visuals(v: visuals.Text["Values"] | visuals.Line["Values"] | visuals.Fill["Values"]) {
    for (const child of this.children) {
      child.visuals = v
    }
    this._layout_children()
  }

  override infer_text_height() {
    return this.children[0]?.infer_text_height() ?? "ascent_descent"
  }

  protected _layout_children(): void {
    const {height} = this._size()
    let x = 0
    for (const child of this.children) {
      child.position = {
        sx: x, x_anchor: "left",
        sy: height/2, y_anchor: "center",
      }
      x += child.size().width
    }
  }

  _rect(): Rect {
    if (this.children.length == 0) {
      return new BBox().rect
    }

    const [first, ...rest] = this.children
    let bbox = first.bbox()
    for (const child of rest) {
      bbox = bbox.union(child.bbox())
    }

    const {x, y} = this._computed_position()
    return bbox.translate(x, y).rect
  }

  _size(): Size {
    let width = 0
    let height = 0
    for (const child of this.children) {
      const size = child.size()
      width += size.width
      height = Math.max(height, size.height)
    }
    return {width, height}
  }

  paint(ctx: Context2d): void {
    ctx.save()
    const {angle} = this
    if (angle != null && angle != 0) {
      const {sx, sy} = this.position
      ctx.translate(sx, sy)
      ctx.rotate(angle)
      ctx.translate(-sx, -sy)
    }
    const {x, y} = this._computed_position()
    ctx.translate(x, y)
    for (const child of this.children) {
      child.paint(ctx)
    }
    ctx.restore()
  }

  protected _computed_position(): {x: number, y: number} {
    const {width, height} = this._size()
    const {sx, sy, x_anchor=this._x_anchor, y_anchor=this._y_anchor} = this.position

    const x = sx - (() => {
      if (isNumber(x_anchor)) {
        return x_anchor*width
      } else {
        switch (x_anchor) {
          case "left": return 0
          case "center": return 0.5*width
          case "right": return width
        }
      }
    })()

    const y = sy - (() => {
      if (isNumber(y_anchor)) {
        return y_anchor*height
      } else {
        switch (y_anchor) {
          case "top": return 0
          case "center": return 0.5*height
          case "bottom": return height
          case "baseline": return 0.5*height // TODO
        }
      }
    })()

    return {x, y}
  }
}

export class BaseExpo extends GraphicsBox {
  constructor(readonly base: GraphicsBox, readonly expo: GraphicsBox) {
    super()
  }

  get children(): GraphicsBox[] {
    return [this.base, this.expo]
  }

  override set base_font_size(v: number) {
    super.base_font_size = v
    this.base.base_font_size = v
    this.expo.base_font_size = v
  }

  override set position(p: Position) {
    this._position = p

    const bs = this.base.size()
    const es = this.expo.size()

    const shift = this._shift_scale()*bs.height
    const height = Math.max(bs.height, shift + es.height)

    this.base.position = {
      sx: 0, x_anchor: "left",
      sy: height, y_anchor: "bottom",
    }

    this.expo.position = {
      sx: bs.width, x_anchor: "left",
      sy: shift, y_anchor: "bottom",
    }
  }

  override get position(): Position {
    return this._position
  }

  set visuals(v: visuals.Text["Values"] | visuals.Line["Values"] | visuals.Fill["Values"]) {
    this.expo.font_size_scale = 0.7
    this.base.visuals = v
    this.expo.visuals = v
  }

  _shift_scale(): number {
    if (this.base instanceof TextBox && this.base.nlines == 1) {
      const {x_height, cap_height} = font_metrics(this.base.font)
      return x_height/cap_height
    } else {
      return 2/3
    }
  }

  override infer_text_height() {
    return this.base.infer_text_height()
  }

  _rect(): Rect {
    const bb = this.base.bbox()
    const eb = this.expo.bbox()

    const bbox = bb.union(eb)
    const {x, y} = this._computed_position()
    return bbox.translate(x, y).rect
  }

  _size(): Size {
    const bs = this.base.size()
    const es = this.expo.size()

    return {
      width: bs.width + es.width,
      height: Math.max(bs.height, this._shift_scale()*bs.height + es.height),
    }
  }

  paint(ctx: Context2d): void {
    ctx.save()
    const {angle} = this
    if (angle != null && angle != 0) {
      const {sx, sy} = this.position
      ctx.translate(sx, sy)
      ctx.rotate(angle)
      ctx.translate(-sx, -sy)
    }
    const {x, y} = this._computed_position()
    ctx.translate(x, y)
    this.base.paint(ctx)
    this.expo.paint(ctx)
    ctx.restore()
  }

  // paint_rect ...

  override paint_bbox(ctx: Context2d): void {
    super.paint_bbox(ctx)
    const {x, y} = this._computed_position()
    ctx.save()
    ctx.translate(x, y)
    for (const child of this.children) {
      child.paint_bbox(ctx)
    }
    ctx.restore()
  }

  _computed_position(): {x: number, y: number} {
    const {width, height} = this._size()
    const {sx, sy, x_anchor=this._x_anchor, y_anchor=this._y_anchor} = this.position

    const x = sx - (() => {
      if (isNumber(x_anchor)) {
        return x_anchor*width
      } else {
        switch (x_anchor) {
          case "left": return 0
          case "center": return 0.5*width
          case "right": return width
        }
      }
    })()

    const y = sy - (() => {
      if (isNumber(y_anchor)) {
        return y_anchor*height
      } else {
        switch (y_anchor) {
          case "top": return 0
          case "center": return 0.5*height
          case "bottom": return height
          case "baseline": return 0.5*height /* TODO */
        }
      }
    })()

    return {x, y}
  }
}

export class GraphicsBoxes {
  constructor(readonly items: GraphicsBox[]) {}

  set base_font_size(v: number | null | undefined) {
    for (const item of this.items) {
      item.base_font_size = v
    }
  }

  get length(): number {
    return this.items.length
  }

  set visuals(v: visuals.Text["Values"] | visuals.Line["Values"] | visuals.Fill["Values"]) {
    for (const item of this.items) {
      item.visuals = v
    }

    const metric_map = {x: 0, cap: 1, ascent: 2, x_descent: 3, cap_descent: 4, ascent_descent: 5}
    const common = max_by(this.items.map((item) => item.infer_text_height()), (metric) => metric_map[metric])

    for (const item of this.items) {
      item.text_height_metric = common
    }
  }

  set angle(a: number) {
    for (const item of this.items) {
      item.angle = a
    }
  }

  max_size(): Size {
    let width = 0
    let height = 0
    for (const item of this.items) {
      const size = item.size()
      width = Math.max(width, size.width)
      height = Math.max(height, size.height)
    }
    return {width, height}
  }
}
