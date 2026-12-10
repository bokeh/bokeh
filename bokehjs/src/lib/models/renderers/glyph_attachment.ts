import {Model} from "../../model"
import {DOMComponentView} from "core/dom_view"
import type {RenderLevel} from "core/enums"
import type {Context2d} from "core/util/canvas"
import type {Indices} from "core/types"
import type {GlyphView} from "../glyphs/glyph"
import type {GlyphRendererView} from "./glyph_renderer"
import type * as p from "core/properties"

/** An attachment prepared against the mapped glyph and indices for one paint pass. */
export type PreparedAttachment = {
  clip?(ctx: Context2d): void
  paint_before?(ctx: Context2d): void
  paint?(ctx: Context2d): void
}

export abstract class GlyphAttachmentView extends DOMComponentView {
  declare model: GlyphAttachment
  declare readonly parent: GlyphRendererView

  override async lazy_initialize(): Promise<void> {
    await super.lazy_initialize()
    this.mark_finished()
  }

  get canvas() {
    return this.parent.canvas
  }

  /** Render level override for this attachment, or `null` to paint with its host renderer. */
  get paint_level(): RenderLevel | null {
    return null
  }

  request_paint(): void {
    if (!this.is_destroyed) {
      this.parent.request_paint()
    }
  }

  override connect_signals(): void {
    super.connect_signals()
    this.connect(this.model.change, () => this.request_paint())
  }

  /** Choose subset rows from the filtered view without modifying the glyph's viewport mask. */
  paint_candidates(_glyph: GlyphView, masked: Indices): Indices {
    return masked
  }

  /** Called once after all glyph state passes, even when no rows were painted. */
  finish_paint(): void {}

  paint_export_overlay(_ctx: Context2d): void {}

  /**
   * Prepare clipping and painting for one pass of the mapped glyph.
   * Indices are in the space expected by the active glyph's paint method.
   */
  abstract prepare_attachment(glyph: GlyphView, indices: Int32Array): PreparedAttachment | null
}

export namespace GlyphAttachment {
  export type Attrs = p.AttrsOf<Props>
  export type Props = Model.Props
}

export interface GlyphAttachment extends GlyphAttachment.Attrs {}

/** Base model for attachments owned and painted by a glyph renderer. */
export abstract class GlyphAttachment extends Model {
  declare properties: GlyphAttachment.Props
  declare __view_type__: GlyphAttachmentView
}
