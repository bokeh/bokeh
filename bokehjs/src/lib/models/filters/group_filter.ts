import {Filter} from "./filter"
import type * as p from "core/properties"
import {Indices} from "core/types"
import {logger} from "core/logging"
import {get_array_item} from "core/util/ndarray"
import {FieldValueComparator} from "core/util/eq"
import type {IndexedDataSource} from "../sources/indexed_data_source"

export namespace GroupFilter {
  export type Attrs = p.AttrsOf<Props>

  export type Props = Filter.Props & {
    field_name: p.Property<string>
    group: p.Property<unknown>
    all_value: p.Property<unknown>
  }
}

export interface GroupFilter extends GroupFilter.Attrs {}

export class GroupFilter extends Filter {
  declare properties: GroupFilter.Props

  static {
    this.define<GroupFilter.Props>(({Str, Unknown}) => ({
      field_name: [ Str ],
      group:       [ Unknown ],
      all_value:   [ Unknown, null ],
    }))
  }

  compute_indices(source: IndexedDataSource): Indices {
    const size = source.get_length() ?? 1
    const cmp = new FieldValueComparator()
    if (this.all_value != null && cmp.eq(this.group, this.all_value)) {
      return Indices.all_set(size)
    }
    const field = source.get_field(this.field_name)
    if (field == null) {
      logger.warn(`${this}: group field '${this.field_name}' not found in the data source`)
      switch (source.missing_group_field_policy) {
        case "match_none":
          return Indices.all_unset(size)
        case "match_all_and_warn":
          return Indices.all_set(size)
      }
    } else {
      const indices = new Indices(size, 0)
      for (let i = 0; i < indices.size; i++) {
        if (cmp.eq(get_array_item(field, i), this.group)) {
          indices.set(i)
        }
      }
      return indices
    }
  }
}
