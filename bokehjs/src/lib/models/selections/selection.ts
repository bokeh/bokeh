import {serialize} from "core/serialization"
import type {Serializer, ObjectRep, ObjectRefRep} from "core/serialization"
import {ModelChangedEvent} from "../../document/events"
import {Model} from "../../model"
import type {CallbackPolicy} from "../../model"
import type * as p from "core/properties"
import {IndicesKind, MultilineIndicesKind, selection_wire_value} from "./indices"
import type {SelectionMode} from "core/enums"
import {union, intersection, difference, symmetric_difference} from "core/util/array"
import {merge} from "core/util/object"
import type {Glyph, GlyphView} from "../glyphs/glyph"
import {Arrayable, Int, Mapping, List, Struct} from "core/kinds"
import type {Infer} from "core/kinds"
import {map} from "core/util/arrayable"
export const OpaqueIndices = Arrayable(Int)
export type OpaqueIndices = Infer<typeof OpaqueIndices>

export const OpaqueMultiIndices = Mapping(Int, OpaqueIndices)
export type OpaqueMultiIndices = Infer<typeof OpaqueMultiIndices>

export const ImageIndex = Struct({index: Int, i: Int, j: Int, flat_index: Int})
export type ImageIndex = Infer<typeof ImageIndex>

export const ImageIndices = List(ImageIndex)
export type ImageIndices = Infer<typeof ImageIndices>

export namespace Selection {
  export type Attrs = p.AttrsOf<Props>

  export type Props = Model.Props & {
    indices: p.Property<OpaqueIndices>
    line_indices: p.Property<OpaqueIndices>
    multiline_indices: p.Property<OpaqueMultiIndices>
    image_indices: p.Property<ImageIndices>
    view: p.Property<GlyphView | null>
    selected_glyphs: p.Property<Glyph[]>
  }
}

export interface Selection extends Selection.Attrs {
  get indices(): number[]
  set indices(value: OpaqueIndices)
  get line_indices(): number[]
  set line_indices(value: OpaqueIndices)
  get multiline_indices(): Map<number, number[]>
  set multiline_indices(value: OpaqueMultiIndices)
}

export class Selection extends Model {
  declare properties: Selection.Props

  override [serialize](serializer: Serializer): ObjectRep | ObjectRefRep {
    return this._to_serializable(serializer, {
      indices: selection_wire_value("indices", this.indices),
      line_indices: selection_wire_value("line_indices", this.line_indices),
      multiline_indices: selection_wire_value("multiline_indices", this.multiline_indices),
    })
  }

  override _create_change_event(attr: string, value: unknown, callback_policy?: CallbackPolicy): ModelChangedEvent {
    return new ModelChangedEvent(this.document!, this, attr, value, callback_policy, selection_wire_value(attr, value))
  }

  get_view(): GlyphView | null {
    return this.view
  }

  static {
    this.define<Selection.Props>({
      indices:           [ new IndicesKind(), [] ],
      line_indices:      [ new IndicesKind(), [] ],
      multiline_indices: [ new MultilineIndicesKind(), new Map() ],
      image_indices:     [ ImageIndices, [] ],
    })

    this.internal<Selection.Props>(({AnyRef, List, Nullable}) => ({
      selected_glyphs:   [ List(AnyRef()), [] ],
      view:              [ Nullable(AnyRef()), null ],
    }))
  }

  get selected_glyph(): Glyph | null {
    return this.selected_glyphs.length > 0 ? this.selected_glyphs[0] : null
  }

  add_to_selected_glyphs(glyph: Glyph): void {
    this.selected_glyphs.push(glyph)
  }

  update(selection: Selection, _final: boolean = true, mode: SelectionMode = "replace"): void {
    switch (mode) {
      case "replace": {
        this.update_through_replacement(selection)
        break
      }
      case "toggle": {
        this.update_through_toggle(selection)
        break
      }
      case "append": {
        this.update_through_union(selection)
        break
      }
      case "intersect": {
        this.update_through_intersection(selection)
        break
      }
      case "subtract": {
        this.update_through_subtraction(selection)
        break
      }
      case "xor": {
        this.update_through_symmetric_difference(selection)
        break
      }
    }
  }

  // TODO `size` wouldn't be needed if `indices` was an instance of
  // `Indices` class, instead of an array of numbers. Then also we
  // could just call `.invert()` on the class.
  invert(size: number): void {
    const indices = new Set(this.indices)
    const inversion = []
    for (let i = 0; i < size; i++) {
      if (!indices.has(i)) {
        inversion.push(i)
      }
    }
    this.indices = inversion
    // this.line_indices
    // this.multiline_indices
    // this.image_indices
  }

  clear(): void {
    this.indices = []
    this.line_indices = []
    this.multiline_indices = new Map()
    this.image_indices = []
    this.view = null
    this.selected_glyphs = []
  }

  map(mapper: (index: number) => number): Selection {
    return Selection.create({
      ...this.attributes,
      indices: map(this.indices, mapper),
      // NOTE: line_indices don't support subset indexing
      multiline_indices: new Map(map([...this.multiline_indices.entries()], ([index, line_indices]) => [mapper(index), line_indices])),
      image_indices: this.image_indices.map((image_index) => ({...image_index, index: mapper(image_index.index)})),
    })
  }

  is_empty(): boolean {
    return this.indices.length == 0 && this.line_indices.length == 0 && this.image_indices.length == 0 && this.selected_glyphs.length == 0
  }

  protected _union_image_indices(...collection: ImageIndices[]): ImageIndices {
    const is = new Map<number, Set<number>>()
    const js = new Map<number, Set<number>>()

    const result: ImageIndices = []

    for (const indices of collection) {
      for (const image_index of indices) {
        const {index, i, j} = image_index

        const iis = is.get(index)
        const ijs = js.get(index)

        if (iis != null && ijs != null) {
          if (!iis.has(i) || !ijs.has(j)) {
            result.push(image_index)
            iis.add(i)
            ijs.add(j)
          }
        } else {
          result.push(image_index)
          is.set(index, new Set([i]))
          js.set(index, new Set([j]))
        }
      }
    }
    return result
  }

  update_through_replacement(other: Selection): void {
    this.indices = other.indices
    this.line_indices = other.line_indices
    this.multiline_indices = other.multiline_indices
    this.image_indices = other.image_indices
    this.view = other.view
    this.selected_glyphs = other.selected_glyphs
  }

  update_through_toggle(other: Selection): void {
    // note the order of arguments when comparing with update_through_subtraction()
    this.indices = difference(other.indices, this.indices)
    if (other.indices.length != 0) {
      this.selected_glyphs = this.indices.length != 0 ? other.selected_glyphs : []
    } else {
      this.selected_glyphs = Array.from(difference(other.selected_glyphs, this.selected_glyphs))
    }
    // Serialized selections carry segment indices without whole-glyph metadata.
    if (other.selected_glyph == null) {
      this.line_indices = difference(other.line_indices, this.line_indices)
    } else {
      this.line_indices = this.selected_glyph != null ? other.line_indices : []
    }
    this.image_indices = this._union_image_indices(this.image_indices, other.image_indices) // TODO
    this.view = this.selected_glyph != null ? other.view : null
    this.multiline_indices = merge(other.multiline_indices, this.multiline_indices)
  }

  update_through_union(other: Selection): void {
    this.indices = union(this.indices, other.indices)
    this.selected_glyphs = union(other.selected_glyphs, this.selected_glyphs)
    this.line_indices = union(other.line_indices, this.line_indices)
    this.image_indices = this._union_image_indices(this.image_indices, other.image_indices) // TODO
    this.view = other.view
    this.multiline_indices = merge(other.multiline_indices, this.multiline_indices)
  }

  update_through_intersection(other: Selection): void {
    this.indices = intersection(this.indices, other.indices)
    // TODO: think through and fix any logic below
    this.selected_glyphs = union(other.selected_glyphs, this.selected_glyphs)
    this.line_indices = union(other.line_indices, this.line_indices)
    this.image_indices = this._union_image_indices(this.image_indices, other.image_indices) // TODO
    this.view = other.view
    this.multiline_indices = merge(other.multiline_indices, this.multiline_indices)
  }

  update_through_subtraction(other: Selection): void {
    this.indices = difference(this.indices, other.indices)
    // TODO: think through and fix any logic below
    this.selected_glyphs = union(other.selected_glyphs, this.selected_glyphs)
    this.line_indices = union(other.line_indices, this.line_indices)
    this.image_indices = this._union_image_indices(this.image_indices, other.image_indices) // TODO
    this.view = other.view
    this.multiline_indices = merge(other.multiline_indices, this.multiline_indices)
  }

  update_through_symmetric_difference(other: Selection): void {
    this.indices = symmetric_difference(this.indices, other.indices)
    // TODO: think through and fix any logic below
    this.selected_glyphs = union(other.selected_glyphs, this.selected_glyphs)
    this.line_indices = union(other.line_indices, this.line_indices)
    this.image_indices = this._union_image_indices(this.image_indices, other.image_indices) // TODO
    this.view = other.view
    this.multiline_indices = merge(other.multiline_indices, this.multiline_indices)
  }
}
