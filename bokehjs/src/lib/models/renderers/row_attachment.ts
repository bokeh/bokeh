import {GlyphAttachment, GlyphAttachmentView} from "./glyph_attachment"
import {supports_attachments} from "./attachment_anchor"
import {AttachmentAnchor} from "../common/kinds"
import type {GlyphView} from "../glyphs/glyph"
import type {IndexedDataSource} from "../sources/indexed_data_source"
import * as p from "core/properties"
import {Nullable} from "core/kinds"
import type {VisualUniforms} from "core/visuals/visual"
import {Indices} from "core/types"
import type {GlyphRendererView} from "./glyph_renderer"

export function selected_attachment_indices(parent: GlyphRendererView, rows: number[] | null, indices: Int32Array): Int32Array {
  if (rows == null) {
    return indices
  }
  // Connected glyphs and LOD passes may bypass the renderer's attachment masks.
  const allowed = new Set(rows)
  const {indices_array} = parent.model.view
  return indices.filter((i) => allowed.has(indices_array[i]))
}

class AttachmentAnchorSpec extends p.DataSpec<AttachmentAnchor> {
  override valid(value: unknown): boolean {
    return AttachmentAnchor.valid(value)
  }
}

export abstract class RowAttachmentView extends GlyphAttachmentView {
  declare model: RowAttachment

  protected is_active(glyph: GlyphView): boolean {
    return this.model.visible && supports_attachments(glyph.model)
  }

  override paint_candidates(glyph: GlyphView, masked: Indices): Indices {
    if (!this.is_active(glyph) || masked.count == masked.size) {
      return masked
    }

    // An offset label can cross the frame from any row in the IndexedSubset.
    const {rows} = this.model
    if (rows == null) {
      return Indices.all_set(masked.size)
    }

    const candidates = Indices.all_unset(masked.size)
    const {view} = this.parent.model
    for (const row of rows) {
      if (view.has_subset_index(row)) {
        candidates.set(view.get_subset_index(row))
      }
    }
    return candidates
  }

  override connect_signals(): void {
    super.connect_signals()
    const {transformchange, exprchange} = this.model
    this.connect(transformchange, () => this.request_paint())
    this.connect(exprchange, () => this.request_paint())
  }

  protected selected_indices(indices: Int32Array): Int32Array {
    return selected_attachment_indices(this.parent, this.model.rows, indices)
  }

  protected set_visuals(source: IndexedDataSource, indices: Indices, ...visuals: VisualUniforms[]): void {
    for (const visual of visuals) {
      for (const prop of visual) {
        if (prop instanceof p.VectorSpec || prop instanceof p.ScalarSpec) {
          Object.assign(this, {[prop.attr]: prop.uniform(source, indices)})
        }
      }
    }
  }
}

export namespace RowAttachment {
  export type Attrs = p.AttrsOf<Props>

  export type Props = GlyphAttachment.Props & {
    visible: p.Property<boolean>
    at: AttachmentAnchorSpec
    rows: p.Property<number[] | null>
  }
}

export interface RowAttachment extends RowAttachment.Attrs {}

export abstract class RowAttachment extends GlyphAttachment {
  declare properties: RowAttachment.Props

  static {
    this.define<RowAttachment.Props>(({Bool, Int, List, NonNegative}) => ({
      visible: [Bool, true],
      at: [AttachmentAnchorSpec, "auto"],
      rows: [Nullable(List(NonNegative(Int))), null],
    }))
  }
}
