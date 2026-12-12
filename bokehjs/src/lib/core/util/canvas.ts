import {SVGRenderingContext2D} from "./svg"
import {BBox} from "./bbox"
import type {Rect} from "./affine"
import {div, canvas} from "../dom"
import type {OutputBackend} from "../enums"
import {isObject} from "./types"

export const exportable = Symbol("exportable")

export interface Exportable {
  [exportable]: boolean
  export(type?: "auto" | "png" | "svg"): CanvasLayer
  readonly bbox: BBox
}

export function is_Exportable<T>(obj: T): obj is T & Exportable {
  return isObject(obj) && exportable in obj
}

export type CanvasPatternRepetition = "repeat" | "repeat-x" | "repeat-y" | "no-repeat"

export type Context2d = {
  // override because stdlib has a weak type for 'repetition'
  createPattern(image: CanvasImageSource, repetition: CanvasPatternRepetition | null): CanvasPattern | null
  readonly layer: CanvasLayer
  rect_bbox(bbox: BBox): void
} & CanvasRenderingContext2D

/** Paint text fill before its outline, using one element for SVG. */
export function fill_and_stroke_text(ctx: Context2d, text: string, x: number, y: number): void {
  if (ctx instanceof SVGRenderingContext2D) {
    ctx.fillAndStrokeText(text, x, y)
  } else {
    ctx.fillText(text, x, y)
    ctx.strokeText(text, x, y)
  }
}

/** Append the four corners of a rectangle to the current path. */
export function trace_rect(ctx: Context2d, {p0, p1, p2, p3}: Rect): void {
  ctx.moveTo(p0.x, p0.y)
  ctx.lineTo(p1.x, p1.y)
  ctx.lineTo(p2.x, p2.y)
  ctx.lineTo(p3.x, p3.y)
  ctx.closePath()
}

export class CanvasLayer {
  private readonly _canvas: HTMLCanvasElement | SVGSVGElement
  get canvas(): HTMLCanvasElement {
    return this._canvas as HTMLCanvasElement
  }

  private readonly _ctx: CanvasRenderingContext2D | SVGRenderingContext2D
  get ctx(): Context2d {
    return this._ctx as Context2d
  }

  private readonly _el: HTMLElement
  get el(): HTMLElement {
    return this._el
  }

  private _pixel_ratio: number = 1
  get pixel_ratio(): number {
    return this._pixel_ratio
  }

  bbox: BBox = new BBox()

  constructor(readonly backend: OutputBackend) {
    switch (backend) {
      case "webgl":
      case "canvas": {
        this._el = this._canvas = canvas({class: "bk-layer"})
        const ctx = this.canvas.getContext("2d")
        if (ctx == null) {
          throw new Error("unable to obtain 2D rendering context")
        }
        this._ctx = ctx
        this._pixel_ratio = devicePixelRatio
        break
      }
      case "svg": {
        const ctx = new SVGRenderingContext2D()
        this._ctx = ctx
        this._canvas = ctx.get_svg()
        this._el = div({class: "bk-layer"})
        const shadow_el = this._el.attachShadow({mode: "open"})
        shadow_el.appendChild(this._canvas)
        break
      }
    }

    Object.assign(this._ctx, {
      layer: this,
      rect_bbox(this: CanvasRenderingContext2D, bbox: BBox): void {
        const {x, y, width, height} = bbox
        this.rect(x, y, width, height)
      },
    })
  }

  get pixel_ratio_changed(): boolean {
    if (this.backend == "canvas" || this.backend == "webgl") {
      return this.pixel_ratio != devicePixelRatio
    } else {
      return false
    }
  }

  resize(width: number, height: number): void {
    const size_changed = this.bbox.width != width || this.bbox.height != height
    const {pixel_ratio_changed} = this

    if (!size_changed && !pixel_ratio_changed) {
      return
    }

    if (pixel_ratio_changed) {
      this._pixel_ratio = devicePixelRatio
    }

    this.bbox = new BBox({left: 0, top: 0, width, height})

    const {target} = this
    target.width = width*this.pixel_ratio
    target.height = height*this.pixel_ratio
  }

  private get target(): HTMLCanvasElement | SVGRenderingContext2D {
    return this._ctx instanceof SVGRenderingContext2D ? this._ctx : this.canvas
  }

  undo_transform(fn: (ctx: Context2d) => void) {
    const {ctx} = this
    const current_transform = ctx.getTransform()
    ctx.resetTransform()
    try {
      fn(ctx)
    } finally {
      ctx.setTransform(current_transform)
    }
  }

  prepare(): Context2d {
    const {ctx, pixel_ratio} = this
    ctx.save()
    ctx.scale(pixel_ratio, pixel_ratio)
    // Clear before shifting pixel centers so no ink remains along the edges.
    this.clear()
    ctx.translate(0.5, 0.5)
    return ctx
  }

  clear(): void {
    const {x, y, width, height} = this.bbox
    this.ctx.clearRect(x, y, width, height)
  }

  finish(): void {
    this.ctx.restore()
  }

  to_blob(): Promise<Blob> {
    const {_canvas} = this
    if (_canvas instanceof HTMLCanvasElement) {
      return new Promise((resolve, reject) => {
        _canvas.toBlob((blob) => blob != null ? resolve(blob) : reject(new Error("failed to encode canvas as PNG")), "image/png")
      })
    } else {
      const ctx = this._ctx as SVGRenderingContext2D
      const svg = ctx.get_serialized_svg(true)
      const blob = new Blob([svg], {type: "image/svg+xml"})
      return Promise.resolve(blob)
    }
  }
}
