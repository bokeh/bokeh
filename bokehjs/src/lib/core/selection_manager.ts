import type {Geometry} from "./geometry"
import type {SelectionMode} from "core/enums"
import {Selection} from "models/selections/selection"
import type {IndexedDataSource} from "models/sources/indexed_data_source"
import type {DataRenderer, DataRendererView} from "models/renderers/data_renderer"
import type {GlyphRendererView} from "models/renderers/glyph_renderer"
import type {GraphRendererView} from "models/renderers/graph_renderer"

// XXX: this is needed to cut circular dependency between this, models/renderers/* and models/sources/*
function is_GlyphRendererView(renderer_view: DataRendererView): renderer_view is GlyphRendererView {
  return renderer_view.model.type == "GlyphRenderer"
}
function is_GraphRendererView(renderer_view: DataRendererView): renderer_view is GraphRendererView {
  return renderer_view.model.type == "GraphRenderer"
}

export class SelectionManager {
  constructor(readonly source: IndexedDataSource) {}

  inspectors: Map<DataRenderer, Selection> = new Map()

  select(renderer_views: DataRendererView[], geometry: Geometry, final: boolean, mode: SelectionMode = "replace"): boolean {
    // divide renderers into glyph_renderers or graph_renderers
    const glyph_renderer_views: GlyphRendererView[] = []
    const graph_renderer_views: GraphRendererView[] = []
    for (const r of renderer_views) {
      if (is_GlyphRendererView(r)) {
        glyph_renderer_views.push(r)
      } else if (is_GraphRendererView(r)) {
        graph_renderer_views.push(r)
      }
    }

    const primary_updates = new Map<IndexedDataSource, {selection: Selection, emit: boolean, use_source_policy: boolean}>()
    const add_update = (
      updates: Map<IndexedDataSource, {selection: Selection, emit: boolean, use_source_policy: boolean}>,
      source: IndexedDataSource,
      selection: Selection,
      emit: boolean = false,
      use_source_policy: boolean = false,
    ): void => {
      const entry = updates.get(source)
      if (entry == null) {
        const combined = Selection.create()
        combined.update_through_union(selection)
        updates.set(source, {selection: combined, emit, use_source_policy})
      } else {
        const view = entry.selection.view ?? selection.view
        entry.selection.update_through_union(selection)
        entry.selection.view = view
        entry.emit ||= emit
        entry.use_source_policy ||= use_source_policy
      }
    }

    const batched_graphs: GraphRendererView[] = []
    const custom_graphs: Array<{view: GraphRendererView, hit_test_result: Selection | null}> = []

    // 1. Run all hit tests first without short-circuiting
    for (const r of graph_renderer_views) {
      const hit_test_result = r.model.selection_policy.hit_test(geometry, r)
      const updates = r.model.selection_policy.compute_selection(hit_test_result, r.model)
      if (updates == null) {
        custom_graphs.push({view: r, hit_test_result})
      } else {
        batched_graphs.push(r)
        for (const {source, selection, emit = false} of updates) {
          add_update(primary_updates, source, selection, emit)
        }
      }
    }
    if (glyph_renderer_views.length > 0) {
      const hit_test_result = this.source.selection_policy.hit_test(geometry, glyph_renderer_views)
      if (hit_test_result != null) {
        add_update(primary_updates, this.source, hit_test_result, true, true)
      }
    }

    let did_hit = false

    // 2. Apply primary selections (preserving custom SelectionPolicy.do_selection)
    for (const [source, {selection, emit, use_source_policy}] of primary_updates) {
      if (use_source_policy && source === this.source) {
        if (this.source.selection_policy.do_selection(selection, this.source, final, mode)) {
          did_hit = true
        }
      } else {
        source.selected.update(selection, final, mode)
        if (emit) {
          source._select.emit()
        }
        if (!source.selected.is_empty()) {
          did_hit = true
        }
      }
    }

    // 3. Compute and apply linked graph selections after primary selections are updated
    const linked_updates = new Map<IndexedDataSource, {selection: Selection, emit: boolean, use_source_policy: boolean}>()
    for (const r of batched_graphs) {
      for (const {source, selection, emit = false} of r.model.selection_policy.compute_linked_selection(r.model)) {
        add_update(linked_updates, source, selection, emit)
      }
    }
    for (const [source, {selection, emit}] of linked_updates) {
      source.selected.update(selection, final, mode)
      if (emit) {
        source._select.emit()
      }
      if (!source.selected.is_empty()) {
        did_hit = true
      }
    }

    // 4. Fallback for custom GraphHitTestPolicy subclasses that only implement do_selection()
    for (const {view, hit_test_result} of custom_graphs) {
      if (view.model.selection_policy.do_selection(hit_test_result, view.model, final, mode)) {
        did_hit = true
      }
    }

    return did_hit
  }

  inspect(renderer_view: DataRendererView, geometry: Geometry): boolean {
    let did_hit = false

    if (is_GlyphRendererView(renderer_view)) {
      const hit_test_result = renderer_view.hit_test(geometry)
      if (hit_test_result != null) {
        did_hit = !hit_test_result.is_empty()
        const inspection = this.get_or_create_inspector(renderer_view.model)
        inspection.update(hit_test_result, true, "replace")
        this.source.setv({inspected: inspection}, {silent: true})
        this.source.inspect.emit([renderer_view.model, {geometry}])
      }
    } else if (is_GraphRendererView(renderer_view)) {
      const hit_test_result = renderer_view.model.inspection_policy.hit_test(geometry, renderer_view)
      did_hit = renderer_view.model.inspection_policy.do_inspection(hit_test_result, geometry, renderer_view, false, "replace")
    }

    return did_hit
  }

  invert(rview?: DataRendererView): void {
    const n = this.source.get_length()
    if (n == null) {
      return
    }
    this.source.selected.invert(n)
    if (rview != null) {
      this.get_or_create_inspector(rview.model).invert(n)
    }
  }

  clear(rview?: DataRendererView): void {
    this.source.selected.clear()
    if (rview != null) {
      this.get_or_create_inspector(rview.model).clear()
    }
  }

  get_or_create_inspector(renderer: DataRenderer): Selection {
    let selection = this.inspectors.get(renderer)
    if (selection == null) {
      selection = Selection.create()
      this.inspectors.set(renderer, selection)
    }
    return selection
  }
}
