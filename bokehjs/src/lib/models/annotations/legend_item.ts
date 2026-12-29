import {Model} from "../../model"
import {GlyphRenderer} from "../renderers/glyph_renderer"
import {isValue, isField} from "core/vectorization"
import * as p from "core/properties"
import {logger} from "core/logging"
import {includes} from "core/util/array"
import {get_array_item} from "core/util/ndarray"
import {FieldValueComparator} from "core/util/eq"
import {isObject} from "core/util/types"

export namespace LegendItem {
  export type Attrs = p.AttrsOf<Props>

  export type Props = Model.Props & {
    label: p.DataSpec<string | null> // TODO: spec!
    renderers: p.Property<GlyphRenderer[]>
    index: p.Property<number | null>
    visible: p.Property<boolean>
  }
}

export interface LegendItem extends LegendItem.Attrs {}

export class LegendItem extends Model {
  declare properties: LegendItem.Props

  static {
    this.define<LegendItem.Props>(({Bool, Int, List, Nullable, Ref}) => ({
      label:     [ p.NullStringSpec, null, {localized: true} ],
      renderers: [ List(Ref(GlyphRenderer)), [] ],
      index:     [ Nullable(Int), null ],
      visible:   [ Bool, true ],
    }))
  }

  /*protected*/ _check_data_sources_on_renderers(): boolean {
    const field = this.get_field_from_label_prop()
    if (field != null) {
      if (this.renderers.length < 1) {
        return false
      }
      const source = this.renderers[0].data_source
      for (const r of this.renderers) {
        if (r.data_source != source) {
          return false
        }
      }
    }
    return true
  }

  /*protected*/ _check_field_label_on_data_source(): boolean {
    const field = this.get_field_from_label_prop()
    if (field != null) {
      if (this.renderers.length < 1) {
        return false
      }
      const source = this.renderers[0].data_source
      if (!includes(source.fields(), field)) {
        return false
      }
    }
    return true
  }

  protected _validate_integrity(): void {
    // Validate data_sources match
    if (!this._check_data_sources_on_renderers()) {
      logger.error("Non matching data sources on legend item renderers")
    }

    // Validate label in data_source
    if (!this._check_field_label_on_data_source()) {
      logger.error(`Bad column name on label: ${this.label}`)
    }
  }

  override initialize(): void {
    super.initialize()
    this._validate_integrity() // TODO should validate after update
  }

  get_field_from_label_prop(): string | null {
    const {label} = this
    return isField(label) ? label.field : null
  }

  /**
   * The user-facing text for a label value. A fixed label is localized like any
   * other user-facing text, whereas field labels are data, so they are displayed
   * verbatim, unless a transform (e.g. `Localize`) is provided. The value itself
   * is preserved, because it identifies the legend entry.
   */
  display_label(value: unknown): string {
    const {label} = this
    if (isValue<string | null>(label)) {
      return this.tr(`${value}`, {key: this.name != null ? `${this.name}.label` : undefined})
    } else if (isField(label) && label.transform != null) {
      return `${label.transform.compute(value)}`
    } else {
      return `${value}`
    }
  }

  get_labels_list_from_label_prop(): unknown[] {
    if (!this.visible) {
      return []
    }

    const {index} = this
    if (index != null && this.renderers.every((r) => !r.view.has_subset_index(index))) {
      // this index points to nowhere, so skip this item altogether from its legend
      return []
    }

    if (isValue<string | null>(this.label)) {
      const {value} = this.label
      return value != null ? [value] : []
    }

    const field = this.get_field_from_label_prop()
    if (field != null) {
      if (this.renderers.length === 0) {
        return [this.tr("No source found")]
      }
      const renderer = this.renderers[0]
      const source = renderer.data_source
      const view_indices = renderer.view.indices

      const data = source.get_field(field)
      if (data != null) {
        const cmp = new FieldValueComparator()
        const seen = new Set<unknown>()
        const objects: object[] = []
        const filtered_data: unknown[] = []
        for (const i of view_indices) {
          const item = get_array_item(data, i)
          if (isObject(item)) {
            if (objects.some((value) => cmp.eq(value, item))) {
              continue
            }
            objects.push(item)
          } else if (seen.has(item)) {
            continue
          } else {
            seen.add(item)
          }
          filtered_data.push(item)
        }
        return filtered_data
      } else {
        return [this.tr("Invalid field")]
      }
    }

    return []
  }
}
