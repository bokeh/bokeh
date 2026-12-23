import {expect} from "#framework/assertions"
import {spy_instance} from "#framework/util"

import type {IndexedSubsetView} from "@bokehjs/models/sources/indexed_subset"
import {IndexedSubset} from "@bokehjs/models/sources/indexed_subset"
import {Selection} from "@bokehjs/models/selections/selection"
import {ColumnDataSource} from "@bokehjs/models/sources/column_data_source"
import {BooleanFilter} from "@bokehjs/models/filters/boolean_filter"
import {IndexFilter} from "@bokehjs/models/filters/index_filter"
import {GroupFilter} from "@bokehjs/models/filters/group_filter"
import {IntersectionFilter} from "@bokehjs/models/filters/intersection_filter"
import {UnionFilter} from "@bokehjs/models/filters/union_filter"
import {InversionFilter} from "@bokehjs/models/filters/inversion_filter"
import {build_view} from "@bokehjs/core/build_views"
import type * as p from "@bokehjs/core/properties"
import {View} from "@bokehjs/core/view"
import {Model} from "@bokehjs/model"

class DummyView extends View {
  declare model: DummyModel

  get data_source(): p.Property<ColumnDataSource> {
    return this.model.properties.source
  }
}

namespace DummyModel {
  export type Attrs = p.AttrsOf<Props>

  export type Props = Model.Props & {
    source: p.Property<ColumnDataSource>
  }
}

interface DummyModel extends DummyModel.Attrs {}

class DummyModel extends Model {
  declare properties: DummyModel.Props
  declare __view_type__: DummyView

  constructor(attrs?: Partial<DummyModel.Attrs>) {
    super(attrs)
  }

  static {
    this.prototype.default_view = DummyView

    this.define<any>(({Ref}) => ({
      source: [ Ref(ColumnDataSource) ],
    }))
  }
}

export async function build(cds: IndexedSubset, source: ColumnDataSource): Promise<IndexedSubsetView> {
  const model = DummyModel.create({source})
  const parent = await build_view(model)
  return await build_view(cds, {parent})
}

describe("IndexedSubset", () => {

  const source = ColumnDataSource.create({
    data: {
      x: ["a", "a", "b", "b", "b"],
      y: [1, 2, 3, 4, 5],
    },
  })

  const filter1 = IndexFilter.create({indices: [0, 1, 2]})
  const filter2 = IndexFilter.create({indices: [1, 2, 3]})
  const filter3 = BooleanFilter.create({booleans: [true, true, false, false, true]})
  const filter_null = IndexFilter.create()

  describe("compute_indices", () => {

    it("reapplies the filter after an in-place edit", async () => {
      const source = ColumnDataSource.create({data: {kind: ["a", "b"]}})
      const subset = IndexedSubset.create({filter: GroupFilter.create({field_name: "kind", group: "a"})})
      await build(subset, source)
      expect([...subset.indices]).to.be.equal([0])
      source.get("kind")[1] = "a"
      source.change.emit()
      expect([...subset.indices]).to.be.equal([0, 1])
    })

    it("follows only the current source after replacement", async () => {
      const previous = ColumnDataSource.create({data: {kind: ["a", "b"]}})
      const current = ColumnDataSource.create({data: {kind: ["b", "a"]}})
      const subset = IndexedSubset.create({filter: GroupFilter.create({field_name: "kind", group: "a"})})
      const view = await build(subset, previous)
      const parent = view.parent as DummyView
      parent.model.source = current
      expect([...subset.indices]).to.be.equal([1])

      using compute = spy_instance(subset, "compute_indices")
      previous.change.emit()
      expect(compute.callCount).to.be.equal(0)
      current.get("kind")[0] = "a"
      current.change.emit()
      expect(compute.callCount).to.be.equal(1)
      expect([...subset.indices]).to.be.equal([0, 1])
    })

    it("is called on init and sets the cds view's indices", async () => {
      const cds = IndexedSubset.create({filter: filter1})
      await build(cds, source)
      expect([...cds.indices]).to.be.equal([0, 1, 2])
    })

    it("updates indices when filter is changed", async () => {
      const view = IndexedSubset.create({filter: filter1})
      await build(view, source)
      expect([...view.indices]).to.be.equal([0, 1, 2])
      view.filter = filter2
      expect([...view.indices]).to.be.equal([1, 2, 3])
      view.filter = filter3
      expect([...view.indices]).to.be.equal([0, 1, 4])
    })

    it("updates indices when filter's properties are changed", async () => {
      const boolean_filter = BooleanFilter.create({booleans: [true, true, false, false, true]})
      const boolean_view = IndexedSubset.create({filter: boolean_filter})
      await build(boolean_view, source)
      expect([...boolean_view.indices]).to.be.equal([0, 1, 4])
      boolean_filter.booleans = [false, true, true, false, true]
      expect([...boolean_view.indices]).to.be.equal([1, 2, 4])

      const index_filter = IndexFilter.create({indices: [0, 1, 2]})
      const index_view = IndexedSubset.create({filter: index_filter})
      await build(index_view, source)
      expect([...index_view.indices]).to.be.equal([0, 1, 2])
      index_filter.indices = [1, 2, 3]
      expect([...index_view.indices]).to.be.equal([1, 2, 3])

      const union_filter = UnionFilter.create({operands: [boolean_filter, index_filter]})
      const union_view = IndexedSubset.create({filter: union_filter})
      await build(union_view, source)
      expect([...union_view.indices]).to.be.equal([1, 2, 3, 4])
      boolean_filter.booleans = [false, false, false, false, true]
      index_filter.indices = [0, 3]
      expect([...union_view.indices]).to.be.equal([0, 3, 4])
      expect([...index_view.indices]).to.be.equal([0, 3])
      expect([...boolean_view.indices]).to.be.equal([4])

      const inversion_filter = InversionFilter.create({operand: union_filter})
      const intersection_view = IndexedSubset.create({filter: inversion_filter})
      await build(intersection_view, source)
      expect([...intersection_view.indices]).to.be.equal([1, 2])
      boolean_filter.booleans = [true, false, false, true, false]
      index_filter.indices = [1, 2, 4]
      expect([...intersection_view.indices]).to.be.equal([])
      expect([...union_view.indices]).to.be.equal([0, 1, 2, 3, 4])
      expect([...index_view.indices]).to.be.equal([1, 2, 4])
      expect([...boolean_view.indices]).to.be.equal([0, 3])
    })

    it("computes indices based on the intersection of filters", async () => {
      const view = IndexedSubset.create({filter: IntersectionFilter.create({operands: [filter1, filter2]})})
      await build(view, source)
      expect([...view.indices]).to.be.equal([1, 2])
    })

    it("computes indices ignoring null filters", async () => {
      const view = IndexedSubset.create({filter: IntersectionFilter.create({operands: [filter1, filter2, filter_null]})})
      await build(view, source)
      expect([...view.indices]).to.be.equal([1, 2])
    })
  })

  describe("indices_map_to_subset", () => {

    it("sets indices_map, a mapping from full data set indices to subset indices", async () => {
      const view = IndexedSubset.create({filter: IntersectionFilter.create({operands: [filter1, filter2]})})
      await build(view, source)
      expect(view.indices_map.convert_indices_from_subset(new Int32Array([0, 1]))).to.be.equal(new Int32Array([1, 2]))
      expect(view.indices_map.convert_indices_to_subset(new Int32Array([1, 2]))).to.be.equal(new Int32Array([0, 1]))
    })
  })

  describe("functions for converting selections and indices", () => {

    it("convert_selection_from_subset", async () => {
      const view = IndexedSubset.create({filter: IntersectionFilter.create({operands: [filter1, filter2]})})
      await build(view, source)
      const selection = Selection.create({indices: [0]})
      expect(view.convert_selection_from_subset(selection).indices).to.be.equal([1])
    })

    it("convert_selection_to_subset", async () => {
      const view = IndexedSubset.create({filter: IntersectionFilter.create({operands: [filter1, filter2]})})
      await build(view, source)
      const selection = Selection.create({indices: [1]})
      expect(view.convert_selection_to_subset(selection).indices).to.be.equal([0])
    })

    it("convert_indices_from_subset", async () => {
      const view = IndexedSubset.create({filter: IntersectionFilter.create({operands: [filter1, filter2]})})
      await build(view, source)
      expect(view.convert_indices_from_subset(new Int32Array([0, 1]))).to.be.equal(new Int32Array([1, 2]))
    })
  })

  for (const size of [3, 5]) {
    it(`publishes consistent subset arrays and mappings when the source has ${size} records`, () => {
      const source = ColumnDataSource.create({data: {x: [1, 2, 3]}})
      const view = IndexedSubset.create({filter: IndexFilter.create({indices: [0]})})
      view.compute_indices(source)
      const observed: number[][] = []
      view.properties.indices.change.connect(() => {
        observed.push([...view.indices_array, view.indices_map.size, view.get_subset_index(2)])
      })
      view.filter = IndexFilter.create({indices: [2]})
      view.compute_indices(ColumnDataSource.create({data: {x: Array(size).fill(0)}}))
      expect(observed).to.be.equal([[2, size, 0]])
    })
  }

  it("should update its indices when its source streams new data", async () => {
    const source = ColumnDataSource.create({data: {x: [], y: []}})
    const new_data = {x: [1], y: [1]}

    const view = IndexedSubset.create()
    await build(view, source)
    expect([...view.indices]).to.be.equal([])
    source.stream(new_data)
    expect([...view.indices]).to.be.equal([0])
  })

  it("should update its indices when its source patches new data", async () => {
    const source = ColumnDataSource.create({data: {x: ["a"], y: [1]}})
    const group_filter = GroupFilter.create({field_name: "x", group: "b"})

    const view = IndexedSubset.create({filter: group_filter})
    await build(view, source)
    expect([...view.indices]).to.be.equal([])
    source.patch({x: [[0, "b"]]})
    expect([...view.indices]).to.be.equal([0])
  })

  it("should update its indices when its source's data changes", async () => {
    const data1 = {x: ["a"], y: [1]}
    const data2 = {x: ["b"], y: [1]}
    const source = ColumnDataSource.create({data: data1})
    const group_filter = GroupFilter.create({field_name: "x", group: "b"})

    const view = IndexedSubset.create({filter: group_filter})
    await build(view, source)
    expect([...view.indices]).to.be.equal([])
    source.data = data2
    expect([...view.indices]).to.be.equal([0])
  })

  it("should get subset indices", async  () => {
    const view = IndexedSubset.create({filter: IntersectionFilter.create({operands: [filter1, filter2]})})
    await build(view, source)
    expect(() => view.get_subset_index(-2)).to.throw(Error)
    expect(view.get_subset_index(1)).to.be.equal(0)
    expect(() => view.get_subset_index(0)).to.throw(Error)
    expect(() => view.get_subset_index(5)).to.throw(Error)
  })

  it("should has subset indices", async  () => {
    const view = IndexedSubset.create({filter: IntersectionFilter.create({operands: [filter1, filter2]})})
    await build(view, source)
    expect(view.has_subset_index(-2)).to.be.equal(false)
    expect(view.has_subset_index(1)).to.be.equal(true)
    expect(view.has_subset_index(0)).to.be.equal(false)
    expect(view.has_subset_index(5)).to.be.equal(false)
  })
})
