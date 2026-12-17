import {Model} from "../../model"
import type {Geometry} from "core/geometry"
import type {HitTestResult} from "core/hittest"
import type {SelectionMode} from "core/enums"
import type {GlyphRendererView} from "../renderers/glyph_renderer"
import type {IndexedDataSource} from "../sources/indexed_data_source"
import type * as p from "core/properties"

export namespace SelectionPolicy {
  export type Attrs = p.AttrsOf<Props>
  export type Props = Model.Props
}

export interface SelectionPolicy extends SelectionPolicy.Attrs {}

export abstract class SelectionPolicy extends Model {
  declare properties: SelectionPolicy.Props

  abstract hit_test(geometry: Geometry, renderer_views: GlyphRendererView[], mode?: SelectionMode): HitTestResult

  do_selection(hit_test_result: HitTestResult, source: IndexedDataSource, final: boolean, mode: SelectionMode): boolean {
    if (hit_test_result == null) {
      return false
    } else {
      source.selected.update(hit_test_result, final, mode)
      source._select.emit()
      return !source.selected.is_empty()
    }
  }
}

function hit_test_renderers(geometry: Geometry, renderer_views: GlyphRendererView[], mode: SelectionMode,
    combine: "update_through_union" | "update_through_intersection"): HitTestResult {
  if (renderer_views.length == 1) {
    return renderer_views[0].hit_test(geometry)
  }

  const hits = renderer_views.map((renderer) => renderer.hit_test(geometry)).filter((hit) => hit != null)
  if (hits.length == 0) {
    return null
  }

  // A union with row hits toggles the rows and their accompanying glyphs together.
  // Otherwise remove toggled glyphs before merging loses the owner of each segment.
  if (mode == "toggle" && (combine == "update_through_intersection" || !hits.some((hit) => hit.indices.length != 0))) {
    const {selected_glyphs} = renderer_views[0].model.data_source.selected
    for (const hit of hits) {
      if (hit.selected_glyph != null && selected_glyphs.includes(hit.selected_glyph)) {
        hit.clear()
      }
    }
  }

  return hits.reduce((result, hit) => {
    result[combine](hit)
    return result
  })
}

export namespace IntersectRenderers {
  export type Attrs = p.AttrsOf<Props>
  export type Props = SelectionPolicy.Props
}

export interface IntersectRenderers extends IntersectRenderers.Attrs {}

export class IntersectRenderers extends SelectionPolicy {
  declare properties: IntersectRenderers.Props

  hit_test(geometry: Geometry, renderer_views: GlyphRendererView[], mode: SelectionMode = "replace"): HitTestResult {
    return hit_test_renderers(geometry, renderer_views, mode, "update_through_intersection")
  }
}

export namespace UnionRenderers {
  export type Attrs = p.AttrsOf<Props>
  export type Props = SelectionPolicy.Props
}

export interface UnionRenderers extends UnionRenderers.Attrs {}

export class UnionRenderers extends SelectionPolicy {
  declare properties: UnionRenderers.Props

  hit_test(geometry: Geometry, renderer_views: GlyphRendererView[], mode: SelectionMode = "replace"): HitTestResult {
    return hit_test_renderers(geometry, renderer_views, mode, "update_through_union")
  }
}
