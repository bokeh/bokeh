import type {Geometry} from "./geometry"
import type {HasProps} from "./has_props"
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

function clone_selection(selection: Selection): Selection {
  return Selection.create({
    indices: [...selection.indices],
    line_indices: [...selection.line_indices],
    multiline_indices: new Map([...selection.multiline_indices.entries()].map(([k, v]) => [k, [...v]])),
    image_indices: [...selection.image_indices],
    view: selection.view,
    selected_glyphs: [...selection.selected_glyphs],
  })
}

const touched_probes = new WeakSet<Selection>()

class ProbeSelection extends Selection {
  override setv<T extends HasProps.Attrs>(changed_attrs: Partial<T> | Map<string, unknown>, options: HasProps.SetOptions = {}): void {
    touched_probes.add(this)
    super.setv(changed_attrs, options)
  }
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

    type UpdateEntry = {selection: Selection, owned: boolean, emit: boolean, use_source_policy: boolean}
    const primary_updates = new Map<IndexedDataSource, UpdateEntry>()
    const all_updates = new Map<IndexedDataSource, UpdateEntry>()
    const add_update = (
      updates: Map<IndexedDataSource, UpdateEntry>,
      source: IndexedDataSource,
      selection: Selection,
      emit: boolean = false,
      use_source_policy: boolean = false,
    ): void => {
      const entry = updates.get(source)
      if (entry == null) {
        updates.set(source, {selection, owned: false, emit, use_source_policy})
      } else {
        if (!entry.owned) {
          entry.selection = clone_selection(entry.selection)
          entry.owned = true
        }
        const view = entry.selection.view ?? selection.view
        entry.selection.update_through_union(selection)
        entry.selection.view = view
        entry.emit ||= emit
        entry.use_source_policy ||= use_source_policy
      }
    }

    const batched_graphs: Array<{view: GraphRendererView, primary_source: IndexedDataSource | null, primary_selection: Selection | null}> = []
    const custom_graphs: Array<{view: GraphRendererView, hit_test_result: Selection | null}> = []

    // 1. Run all hit tests first without short-circuiting
    for (const r of graph_renderer_views) {
      const hit_test_result = r.model.selection_policy.hit_test(geometry, r)
      const updates = r.model.selection_policy.compute_selection(hit_test_result, r.model)
      if (updates == null) {
        custom_graphs.push({view: r, hit_test_result})
      } else if (updates.length > 0) {
        let primary_source: IndexedDataSource | null = null
        let primary_selection: Selection | null = null
        for (const {source, selection, emit = false} of updates) {
          add_update(primary_updates, source, selection, emit)
          add_update(all_updates, source, selection, emit)
          if (emit) {
            primary_source = source
            primary_selection = selection
          }
        }
        batched_graphs.push({view: r, primary_source, primary_selection})
      }
    }
    if (glyph_renderer_views.length > 0) {
      const hit_test_result = this.source.selection_policy.hit_test(geometry, glyph_renderer_views, mode)
      if (hit_test_result != null) {
        add_update(primary_updates, this.source, hit_test_result, true, true)
        add_update(all_updates, this.source, hit_test_result, true, true)
      }
    }

    // 2. Compute linked graph selections from previewed primary selections (without mutating sources yet)
    const preview_cache = new Map<IndexedDataSource, Selection>()
    for (const {view, primary_source, primary_selection} of batched_graphs) {
      let effective_primary: Selection | undefined
      if (primary_source != null && primary_selection != null) {
        effective_primary = preview_cache.get(primary_source)
        if (effective_primary == null) {
          const combined_primary = primary_updates.get(primary_source)?.selection ?? primary_selection
          if (mode === "replace") {
            effective_primary = combined_primary
          } else {
            effective_primary = clone_selection(primary_source.selected)
            effective_primary.update(combined_primary, final, mode)
          }
          preview_cache.set(primary_source, effective_primary)
        }
      }
      for (const {source, selection, emit = false} of view.model.selection_policy.compute_linked_selection(view.model, effective_primary)) {
        add_update(all_updates, source, selection, emit)
      }
    }

    // 3. For custom GraphHitTestPolicy subclasses (only implementing do_selection()), run directly
    // when their sources aren't shared; otherwise probe in "replace" mode on temporary Selection
    // instances so combined hits are applied once with `mode` and fire a single change event.
    let did_hit = false
    const direct_custom_graphs: typeof custom_graphs = []
    if (custom_graphs.length > 0) {
      const custom_source_counts = new Map<IndexedDataSource, number>()
      for (const {view} of custom_graphs) {
        const node_src = view.model.node_renderer.data_source
        const edge_src = view.model.edge_renderer.data_source
        custom_source_counts.set(node_src, (custom_source_counts.get(node_src) ?? 0) + 1)
        if (edge_src !== node_src) {
          custom_source_counts.set(edge_src, (custom_source_counts.get(edge_src) ?? 0) + 1)
        }
      }

      for (const item of custom_graphs) {
        const {view, hit_test_result} = item
        const node_src = view.model.node_renderer.data_source
        const edge_src = view.model.edge_renderer.data_source
        const is_shared =
          all_updates.has(node_src) ||
          all_updates.has(edge_src) ||
          (custom_source_counts.get(node_src) ?? 0) > 1 ||
          (custom_source_counts.get(edge_src) ?? 0) > 1

        if (!is_shared) {
          direct_custom_graphs.push(item)
          continue
        }

        const orig_node_sel = node_src.selected
        const orig_edge_sel = edge_src.selected
        const probe_node = ProbeSelection.create()
        const probe_edge = edge_src === node_src ? probe_node : ProbeSelection.create()
        touched_probes.delete(probe_node)
        touched_probes.delete(probe_edge)

        node_src.setv({selected: probe_node}, {silent: true})
        if (edge_src !== node_src) {
          edge_src.setv({selected: probe_edge}, {silent: true})
        }

        let after_node_sel: Selection = probe_node
        let after_edge_sel: Selection = probe_edge
        try {
          view.model.selection_policy.do_selection(hit_test_result, view.model, final, "replace")
          after_node_sel = node_src.selected
          after_edge_sel = edge_src.selected
        } finally {
          node_src.setv({selected: orig_node_sel}, {silent: true})
          if (edge_src !== node_src) {
            edge_src.setv({selected: orig_edge_sel}, {silent: true})
          }
        }

        if (after_node_sel !== probe_node) {
          add_update(all_updates, node_src, after_node_sel, true)
        } else if (touched_probes.has(probe_node) || !probe_node.is_empty()) {
          add_update(all_updates, node_src, probe_node, true)
        }
        if (edge_src !== node_src) {
          if (after_edge_sel !== probe_edge) {
            add_update(all_updates, edge_src, after_edge_sel, true)
          } else if (touched_probes.has(probe_edge) || !probe_edge.is_empty()) {
            add_update(all_updates, edge_src, probe_edge, true)
          }
        }
      }
    }

    // 4. Apply all combined primary + linked + probed custom-policy selections once per target source
    for (const [source, {selection, emit, use_source_policy}] of all_updates) {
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

    // 5. Run unshared custom GraphHitTestPolicy subclasses directly
    for (const {view, hit_test_result} of direct_custom_graphs) {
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
