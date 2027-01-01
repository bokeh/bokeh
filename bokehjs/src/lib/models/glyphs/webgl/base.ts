// This module implements the Base GL Glyph and some utilities
import type {Context2d} from "core/util/canvas"
import type {GlyphView} from "../glyph"
import type {ReglWrapper} from "./regl_wrap"

export type BaseGLGlyphConstructor = {
  new(regl: ReglWrapper, base_glyph: GlyphView): BaseGLGlyph
}

type GlyphResource = {destroy(): void}

export abstract class BaseGLGlyph {
  protected nvertices: number = 0
  protected size_changed: boolean = false
  protected data_changed: boolean = false
  protected data_mapped: boolean = false
  protected visuals_changed: boolean = false

  // The regl wrapper and its drawing resources are shared across plots.
  private readonly _resources = new Set<GlyphResource>()

  constructor(protected readonly regl_wrapper: ReglWrapper, readonly glyph: GlyphView) {}

  protected _own<T extends GlyphResource>(resource: T): T {
    this._resources.add(resource)
    return resource
  }

  protected _release(resource: GlyphResource | null | undefined): void {
    if (resource != null && this._resources.delete(resource)) {
      resource.destroy()
    }
  }

  destroy(): void {
    for (const resource of this._resources) {
      this._release(resource)
    }
  }

  set_data_changed(): void {
    const {data_size} = this.glyph
    if (data_size != this.nvertices) {
      this.nvertices = data_size
      this.size_changed = true
    }

    this.data_changed = true
  }

  set_data_mapped(): void {
    this.data_mapped = true
  }

  set_visuals_changed(): void {
    this.visuals_changed = true
  }

  render(_ctx: Context2d, indices: Int32Array, mainglyph: GlyphView): void {
    if (indices.length == 0) {
      return
    }
    const {canvas} = this.glyph
    const {width, height} = canvas.primary.canvas
    const {pixel_ratio} = canvas
    const trans = {
      pixel_ratio,  // Needed to scale antialiasing
      width:  width / pixel_ratio,
      height: height / pixel_ratio,
    }
    this.draw(indices, mainglyph, trans)
    canvas.mark_webgl_dirty()
  }

  abstract draw(indices: Int32Array, mainglyph: GlyphView, trans: Transform): void
}

export type Transform = {
  pixel_ratio: number
  width: number
  height: number
}
