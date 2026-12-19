import {CompletionsProvider} from "./completions_provider"
import {ColumnarDataSource} from "../sources/columnar_data_source"
import {isNumber, isString} from "core/util/types"
import type * as p from "core/properties"

export namespace DataSourceCompletions {
  export type Attrs = p.AttrsOf<Props>
  export type Props = CompletionsProvider.Props & {
    source: p.Property<ColumnarDataSource>
    column: p.Property<string>
  }
}

export interface DataSourceCompletions extends DataSourceCompletions.Attrs {}

/**
 * Provides completions from a column of a data source, i.e. its distinct values
 * in the order of their first occurrence, converted to strings, excluding
 * missing values and empty strings.
 */
export class DataSourceCompletions extends CompletionsProvider {
  declare properties: DataSourceCompletions.Props

  static {
    this.define<DataSourceCompletions.Props>(({Ref, Str}) => ({
      source: [ Ref(ColumnarDataSource) ],
      column: [ Str ],
    }))
  }

  provide(): Iterable<string> {
    const values = this.source.get_column(this.column) ?? []
    const completions = new Set<string>()
    for (const value of values) {
      if (value == null || (isNumber(value) && isNaN(value))) {
        continue
      }
      const completion = isString(value) ? value : `${value}`
      if (completion.length != 0) {
        completions.add(completion)
      }
    }
    return completions
  }
}
