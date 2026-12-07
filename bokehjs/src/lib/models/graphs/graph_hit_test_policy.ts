import {Model} from "../../model"
import {index_of, map} from "core/util/arrayable"
import {contains, uniq} from "core/util/array"
import type {HitTestResult} from "core/hittest"
import type {Geometry} from "core/geometry"
import type {SelectionMode} from "core/enums"
import type * as p from "core/properties"
import {Selection} from "../selections/selection"
import type {GraphRenderer, GraphRendererView} from "../renderers/graph_renderer"
import type {IndexedDataSource} from "../sources/indexed_data_source"
import type {GlyphRendererView} from "../renderers/glyph_renderer"

type IndicesType = "selection" | "inspection"

export type SelectionUpdate = {
  source: IndexedDataSource
  selection: Selection
  emit?: boolean
}

export namespace GraphHitTestPolicy {
  export type Attrs = p.AttrsOf<Props>

  export type Props = Model.Props
}

export interface GraphHitTestPolicy extends GraphHitTestPolicy.Attrs {}

export abstract class GraphHitTestPolicy extends Model {
  declare properties: GraphHitTestPolicy.Props

  abstract hit_test(geometry: Geometry, graph_view: GraphRendererView): HitTestResult

  compute_selection(_hit_test_result: HitTestResult, _graph: GraphRenderer): SelectionUpdate[] | null {
    return null
  }

  compute_linked_selection(_graph: GraphRenderer): SelectionUpdate[] {
    return []
  }

  do_selection(hit_test_result: HitTestResult, graph: GraphRenderer, final: boolean, mode: SelectionMode): boolean {
    const updates = this.compute_selection(hit_test_result, graph)
    if (updates == null || updates.length == 0) {
      return false
    }

    let did_hit = false
    for (const {source, selection} of updates) {
      source.selected.update(selection, final, mode)
    }
    for (const {source, selection} of this.compute_linked_selection(graph)) {
      source.selected.update(selection, final, mode)
    }
    for (const {source, emit = false} of updates) {
      if (emit) {
        source._select.emit()
        did_hit = !source.selected.is_empty()
      }
    }
    return did_hit
  }

  abstract do_inspection(hit_test_result: HitTestResult, geometry: Geometry, graph_view: GraphRendererView, final: boolean, mode: SelectionMode): boolean

  protected _hit_test(geometry: Geometry, graph_view: GraphRendererView, renderer_view: GlyphRendererView): HitTestResult {
    if (!graph_view.model.visible) {
      return null
    }

    const hit_test_result = renderer_view.glyph.hit_test(geometry)

    if (hit_test_result == null) {
      return null
    } else {
      return renderer_view.model.view.convert_selection_from_subset(hit_test_result)
    }
  }
}

export namespace EdgesOnly {
  export type Attrs = p.AttrsOf<Props>

  export type Props = GraphHitTestPolicy.Props
}

export interface EdgesOnly extends EdgesOnly.Attrs {}

export class EdgesOnly extends GraphHitTestPolicy {
  declare properties: EdgesOnly.Props

  hit_test(geometry: Geometry, graph_view: GraphRendererView): HitTestResult {
    return this._hit_test(geometry, graph_view, graph_view.edge_view)
  }

  override compute_selection(hit_test_result: HitTestResult, graph: GraphRenderer): SelectionUpdate[] {
    if (hit_test_result == null) {
      return []
    }
    return [{source: graph.edge_renderer.data_source, selection: hit_test_result, emit: true}]
  }

  do_inspection(hit_test_result: HitTestResult, geometry: Geometry, graph_view: GraphRendererView, final: boolean, mode: SelectionMode): boolean {
    if (hit_test_result == null) {
      return false
    }

    const {edge_renderer} = graph_view.model
    const edge_inspection = edge_renderer.get_selection_manager().get_or_create_inspector(graph_view.edge_view.model)
    edge_inspection.update(hit_test_result, final, mode)

    // silently set inspected attr to avoid triggering data_source.change event and rerender
    graph_view.edge_view.model.data_source.setv({inspected: edge_inspection}, {silent: true})
    graph_view.edge_view.model.data_source.inspect.emit([graph_view.edge_view.model, {geometry}])

    return !edge_inspection.is_empty()
  }
}

export namespace NodesOnly {
  export type Attrs = p.AttrsOf<Props>

  export type Props = GraphHitTestPolicy.Props
}

export interface NodesOnly extends NodesOnly.Attrs {}

export class NodesOnly extends GraphHitTestPolicy {
  declare properties: NodesOnly.Props

  hit_test(geometry: Geometry, graph_view: GraphRendererView): HitTestResult {
    return this._hit_test(geometry, graph_view, graph_view.node_view)
  }

  override compute_selection(hit_test_result: HitTestResult, graph: GraphRenderer): SelectionUpdate[] {
    if (hit_test_result == null) {
      return []
    }
    return [{source: graph.node_renderer.data_source, selection: hit_test_result, emit: true}]
  }

  do_inspection(hit_test_result: HitTestResult, geometry: Geometry, graph_view: GraphRendererView, final: boolean, mode: SelectionMode): boolean {
    if (hit_test_result == null) {
      return false
    }

    const  {node_renderer} = graph_view.model
    const node_inspection = node_renderer.get_selection_manager().get_or_create_inspector(graph_view.node_view.model)
    node_inspection.update(hit_test_result, final, mode)

    // silently set inspected attr to avoid triggering data_source.change event and rerender
    graph_view.node_view.model.data_source.setv({inspected: node_inspection}, {silent: true})
    graph_view.node_view.model.data_source.inspect.emit([graph_view.node_view.model, {geometry}])

    return !node_inspection.is_empty()
  }
}

export namespace NodesAndLinkedEdges {
  export type Attrs = p.AttrsOf<Props>

  export type Props = GraphHitTestPolicy.Props
}

export interface NodesAndLinkedEdges extends NodesAndLinkedEdges.Attrs {}

export class NodesAndLinkedEdges extends GraphHitTestPolicy {
  declare properties: NodesAndLinkedEdges.Props

  hit_test(geometry: Geometry, graph_view: GraphRendererView): HitTestResult {
    return this._hit_test(geometry, graph_view, graph_view.node_view)
  }

  get_linked_edges(node_source: IndexedDataSource, edge_source: IndexedDataSource, mode: IndicesType): Selection {
    const selected_indices = (() => {
      switch (mode) {
        case "selection":  return node_source.selected.indices
        case "inspection": return node_source.inspected.indices
      }
    })()
    return this._get_linked_edges(node_source, edge_source, selected_indices)
  }

  protected _get_linked_edges(node_source: IndexedDataSource, edge_source: IndexedDataSource, selected_indices: number[]): Selection {
    const index = node_source.get_field("index") ?? []
    const node_indices = map(selected_indices, (i) => index[i])

    const start = edge_source.get_field("start") ?? []
    const end = edge_source.get_field("end") ?? []

    const edge_indices = []
    const n = start.length
    for (let i = 0; i < n; i++) {
      if (contains(node_indices, start[i]) || contains(node_indices, end[i])) {
        edge_indices.push(i)
      }
    }

    const linked_edges = Selection.create()
    for (const i of edge_indices) {
      linked_edges.multiline_indices.set(i, [0]) //currently only supports 2-element multilines, so this is all of it
    }
    linked_edges.indices = edge_indices

    return linked_edges
  }

  override compute_selection(hit_test_result: HitTestResult, graph: GraphRenderer): SelectionUpdate[] {
    if (hit_test_result == null) {
      return []
    }
    return [{source: graph.node_renderer.data_source, selection: hit_test_result, emit: true}]
  }

  override compute_linked_selection(graph: GraphRenderer): SelectionUpdate[] {
    const node_source = graph.node_renderer.data_source
    const edge_source = graph.edge_renderer.data_source
    const linked_edges_selection = this.get_linked_edges(node_source, edge_source, "selection")
    return [{source: edge_source, selection: linked_edges_selection}]
  }

  do_inspection(hit_test_result: HitTestResult, geometry: Geometry, graph_view: GraphRendererView, final: boolean, mode: SelectionMode): boolean {
    if (hit_test_result == null) {
      return false
    }

    const node_inspection = graph_view.node_view.model.data_source.selection_manager.get_or_create_inspector(graph_view.node_view.model)
    node_inspection.update(hit_test_result, final, mode)
    graph_view.node_view.model.data_source.setv({inspected: node_inspection}, {silent: true})

    const edge_inspection = graph_view.edge_view.model.data_source.selection_manager.get_or_create_inspector(graph_view.edge_view.model)
    const linked_edges = this.get_linked_edges(graph_view.node_view.model.data_source, graph_view.edge_view.model.data_source, "inspection")
    edge_inspection.update(linked_edges, final, mode)

    //silently set inspected attr to avoid triggering data_source.change event and rerender
    graph_view.edge_view.model.data_source.setv({inspected: edge_inspection}, {silent: true})
    graph_view.node_view.model.data_source.inspect.emit([graph_view.node_view.model, {geometry}])

    return !node_inspection.is_empty()
  }
}

export namespace EdgesAndLinkedNodes {
  export type Attrs = p.AttrsOf<Props>

  export type Props = GraphHitTestPolicy.Props
}

export interface EdgesAndLinkedNodes extends EdgesAndLinkedNodes.Attrs {}

export class EdgesAndLinkedNodes extends GraphHitTestPolicy {
  declare properties: EdgesAndLinkedNodes.Props

  hit_test(geometry: Geometry, graph_view: GraphRendererView): HitTestResult {
    return this._hit_test(geometry, graph_view, graph_view.edge_view)
  }

  get_linked_nodes(node_source: IndexedDataSource, edge_source: IndexedDataSource, mode: IndicesType): Selection {
    const edge_indices = (() => {
      switch (mode) {
        case "selection":  return edge_source.selected.indices
        case "inspection": return edge_source.inspected.indices
      }
    })()
    return this._get_linked_nodes(node_source, edge_source, edge_indices)
  }

  protected _get_linked_nodes(node_source: IndexedDataSource, edge_source: IndexedDataSource, edge_indices: number[]): Selection {

    const start = edge_source.get_field("start") ?? []
    const end = edge_source.get_field("end") ?? []

    const nodes = []
    for (const i of edge_indices) {
      nodes.push(start[i], end[i])
    }

    const index = node_source.get_field("index") ?? []
    const node_indices = uniq(nodes).map((i) => index_of(index, i))
    return Selection.create({indices: node_indices})
  }

  override compute_selection(hit_test_result: HitTestResult, graph: GraphRenderer): SelectionUpdate[] {
    if (hit_test_result == null) {
      return []
    }
    return [{source: graph.edge_renderer.data_source, selection: hit_test_result, emit: true}]
  }

  override compute_linked_selection(graph: GraphRenderer): SelectionUpdate[] {
    const node_source = graph.node_renderer.data_source
    const edge_source = graph.edge_renderer.data_source
    const linked_nodes = this.get_linked_nodes(node_source, edge_source, "selection")
    return [{source: node_source, selection: linked_nodes}]
  }

  do_inspection(hit_test_result: HitTestResult, geometry: Geometry, graph_view: GraphRendererView, final: boolean, mode: SelectionMode): boolean {
    if (hit_test_result == null) {
      return false
    }

    const edge_inspection = graph_view.edge_view.model.data_source.selection_manager.get_or_create_inspector(graph_view.edge_view.model)
    edge_inspection.update(hit_test_result, final, mode)
    graph_view.edge_view.model.data_source.setv({inspected: edge_inspection}, {silent: true})

    const node_inspection = graph_view.node_view.model.data_source.selection_manager.get_or_create_inspector(graph_view.node_view.model)
    const linked_nodes = this.get_linked_nodes(graph_view.node_view.model.data_source, graph_view.edge_view.model.data_source, "inspection")
    node_inspection.update(linked_nodes, final, mode)

    // silently set inspected attr to avoid triggering data_source.change event and rerender
    graph_view.node_view.model.data_source.setv({inspected: node_inspection}, {silent: true})
    graph_view.edge_view.model.data_source.inspect.emit([graph_view.edge_view.model, {geometry}])

    return !edge_inspection.is_empty()
  }
}

export namespace NodesAndAdjacentNodes {
  export type Attrs = p.AttrsOf<Props>

  export type Props = GraphHitTestPolicy.Props
}

export interface NodesAndAdjacentNodes extends NodesAndAdjacentNodes.Attrs {}

export class NodesAndAdjacentNodes extends GraphHitTestPolicy {
  declare properties: NodesAndAdjacentNodes.Props

  hit_test(geometry: Geometry, graph_view: GraphRendererView): HitTestResult {
    return this._hit_test(geometry, graph_view, graph_view.node_view)
  }

  get_adjacent_nodes(node_source: IndexedDataSource, edge_source: IndexedDataSource, mode: IndicesType): Selection {
    const selected_indices = (() => {
      switch (mode) {
        case "selection":  return node_source.selected.indices
        case "inspection": return node_source.inspected.indices
      }
    })()
    return this._get_adjacent_nodes(node_source, edge_source, selected_indices)
  }

  protected _get_adjacent_nodes(node_source: IndexedDataSource, edge_source: IndexedDataSource, selected_indices: number[]): Selection {
    const index = node_source.get_field("index") ?? []
    const selected_node_indices = map(selected_indices, (i) => index[i])

    const start = edge_source.get_field("start") ?? []
    const end = edge_source.get_field("end") ?? []

    const adjacent_nodes = []
    const selected_nodes = []
    for (let i = 0, n = start.length; i < n; i++) {
      const start_i = start[i]
      const end_i = end[i]
      if (contains(selected_node_indices, start_i)) {
        adjacent_nodes.push(end_i)
        selected_nodes.push(start_i)
      }
      if (contains(selected_node_indices, end_i)) {
        adjacent_nodes.push(start_i)
        selected_nodes.push(end_i)
      }
    }
    for (let i = 0, n = selected_nodes.length; i < n; i++) {
      adjacent_nodes.push(selected_nodes[i])
    }

    const adjacent_node_indices = uniq(adjacent_nodes).map((i) => index_of(index, i))
    return Selection.create({indices: adjacent_node_indices})
  }

  override compute_selection(hit_test_result: HitTestResult, graph: GraphRenderer): SelectionUpdate[] {
    if (hit_test_result == null) {
      return []
    }
    return [{source: graph.node_renderer.data_source, selection: hit_test_result, emit: true}]
  }

  override compute_linked_selection(graph: GraphRenderer): SelectionUpdate[] {
    const node_source = graph.node_renderer.data_source
    const edge_source = graph.edge_renderer.data_source
    const adjacent_nodes_selection = this.get_adjacent_nodes(node_source, edge_source, "selection")
    if (adjacent_nodes_selection.is_empty()) {
      return []
    }
    return [{source: node_source, selection: adjacent_nodes_selection}]
  }

  do_inspection(hit_test_result: HitTestResult, geometry: Geometry, graph_view: GraphRendererView, final: boolean, mode: SelectionMode): boolean {
    if (hit_test_result == null) {
      return false
    }

    const node_inspection = graph_view.node_view.model.data_source.selection_manager.get_or_create_inspector(graph_view.node_view.model)
    node_inspection.update(hit_test_result, final, mode)
    graph_view.node_view.model.data_source.setv({inspected: node_inspection}, {silent: true})

    const adjacent_nodes_inspection = this.get_adjacent_nodes(graph_view.node_view.model.data_source, graph_view.edge_view.model.data_source, "inspection")
    if (!adjacent_nodes_inspection.is_empty()) {
      node_inspection.update(adjacent_nodes_inspection, final, mode)
      graph_view.node_view.model.data_source.setv({inspected: node_inspection}, {silent: true})
    }

    graph_view.node_view.model.data_source.inspect.emit([graph_view.node_view.model, {geometry}])
    return !node_inspection.is_empty()
  }
}
