import type {PathNode} from "../graphics/path_placement"
import {RendererView} from "./renderer"
import {DataRenderer, DataRendererView} from "./data_renderer"
import type {LegendEntry} from "../annotations/legend"
import {LineView} from "../glyphs/line"
import {StepView} from "../glyphs/step"
import {PatchView} from "../glyphs/patch"
import {HAreaStepView} from "../glyphs/harea_step"
import {HAreaView} from "../glyphs/harea"
import {VAreaStepView} from "../glyphs/varea_step"
import {VAreaView} from "../glyphs/varea"
import {Glyph, GlyphView, supports_path_marking} from "../glyphs/glyph"
import type {SupportsPathMarking} from "../glyphs/glyph"
import {IndexedDataSource} from "../sources/indexed_data_source"
import type {IndexedSubsetView} from "../sources/indexed_subset"
import {IndexedSubset} from "../sources/indexed_subset"
import type {DataChange} from "../sources/data_source"
import type {Arrayable, Color, Rect} from "core/types"
import {Indices} from "core/types"
import type * as p from "core/properties"
import {filter} from "core/util/arrayable"
import {extend} from "core/util/object"
import type {HitTestResult} from "core/hittest"
import type {Geometry} from "core/geometry"
import type {SelectionManager} from "core/selection_manager"
import type {ChildView} from "core/build_views"
import {build_view, build_views, remove_views} from "core/build_views"
import {GlyphAttachment} from "./glyph_attachment"
import {AttachedLabels} from "./attached_labels"
import type {RowAttachment} from "./row_attachment"
import {attachment_anchor, supports_attachments} from "./attachment_anchor"
import type {RowAttachmentHost} from "./attachment_anchor"
import type {GlyphAttachmentView, PreparedAttachment} from "./glyph_attachment"
import type {HasPropsClass, ModelAttrs} from "core/has_props"
import type {Context2d} from "core/util/canvas"
import {is_equal} from "core/util/eq"
import type {BBox} from "core/util/bbox"
import {FactorRange} from "../ranges/factor_range"
import {PathPlacement} from "../graphics/path_placement"
import type {Marking} from "../graphics/marking"
import {auto_arrowhead} from "../annotations/arrow_head"
import type {ArrowHead} from "../annotations/arrow_head"
import {isArrayable, isNumber, isString} from "core/util/types"
import {isField} from "core/vectorization"
import type {Field, Vector} from "core/vectorization"
import type {OpaqueIndices, OpaqueMultiIndices, ImageIndex} from "../selections/selection"
import {BitSet} from "core/util/bitset"
import {CoordinateTransform} from "../coordinates/coordinate_mapping"
import {CompositeScale} from "../scales/composite_scale"
import {LinearInterpolationScale} from "../scales/linear_interpolation_scale"
import {LinearScale} from "../scales/linear_scale"
import {LogScale} from "../scales/log_scale"
import {CategoricalScale} from "../scales/categorical_scale"
import {Range1d} from "../ranges/range1d"
import {DataRange1d} from "../ranges/data_range1d"

const mapping_scale_types = new Set<object>([LinearScale, LogScale, CategoricalScale, CompositeScale, LinearInterpolationScale])
const mapping_range_types = new Set<object>([Range1d, DataRange1d, FactorRange])
const publishing_masks = new Map<IndexedSubset, Set<GlyphRendererView>>()

// Look up each view when its turn is reached, so changes during earlier
// awaits are visible instead of using a snapshot of all views.
// Keep the optional hover entry because awaiting an absent view still
// yields to the microtask queue, preserving preparation sequencing.
const glyph_states = ["glyph", "decimated_glyph", "selection_glyph", "nonselection_glyph", "hover_glyph", "muted_glyph"] as const

type Defaults = {
  fill: {fill_alpha?: number, fill_color?: Color}
  line: {line_alpha?: number, line_color?: Color}
}

// A queued pass prepares data (which includes visuals), visuals, or only asynchronous visual hooks.
type UpdatePass = {
  data: boolean
  visuals: boolean
  paint: boolean
  indices?: Set<number>
}

type PaintMasks = {
  glyph: Indices
  attachments: Map<GlyphAttachmentView, Indices>
}

type OrientationOptions = Partial<Pick<PathPlacement.Attrs, "angle" | "angle_reference">>

type PathMarkingStateOptions = OrientationOptions & {
  inset?: PathPlacement.Attrs["inset"]
  selection_marking?: Marking | "auto" | null
  nonselection_marking?: Marking | "auto" | null
  hover_marking?: Marking | "auto" | null
  muted_marking?: Marking | "auto" | null
}

type FractionalPlacement = number | Arrayable<number> | Extract<Vector<Arrayable<number>>, Field>
type PathMarkingPosition = PathNode | FractionalPlacement
type ArrowHeadsOptions = OrientationOptions & {
  at?: PathMarkingPosition
  head?: ArrowHead | "auto"
}

type PathMarkingOptions = Omit<PathMarkingStateOptions, "inset"> & (
  | {at: "start" | "end", inset: PathPlacement.Attrs["inset"]}
  | {at: PathMarkingPosition, inset?: never}
)

// Keep the receiver independent of the renderer's state glyph type parameters.
type PathRenderer = GlyphRenderer & {readonly glyph: p.AttrsOf<SupportsPathMarking>}
type RowAttachmentRenderer = GlyphRenderer & {readonly glyph: RowAttachmentHost}

const selection_defaults: Defaults = {
  fill: {},
  line: {},
}

const decimated_defaults: Defaults = {
  fill: {fill_alpha: 0.3, fill_color: "grey"},
  line: {line_alpha: 0.3, line_color: "grey"},
}

const nonselection_defaults: Defaults = {
  fill: {fill_alpha: 0.2},
  line: {},
}

const muted_defaults: Defaults = {
  fill: {fill_alpha: 0.2},
  line: {},
}

export class GlyphRendererView extends DataRendererView {
  declare model: GlyphRenderer

  subset_view: IndexedSubsetView

  glyph: GlyphView
  selection_glyph: GlyphView
  nonselection_glyph: GlyphView
  hover_glyph?: GlyphView
  muted_glyph: GlyphView
  decimated_glyph: GlyphView

  private readonly _attachments = new Map<GlyphAttachment, GlyphAttachmentView>()

  get glyph_view(): GlyphView {
    return this.glyph
  }

  override _children_views(): ChildView[] {
    return [
      ...super._children_views(),
      ...this._attachments.values(),
      this.subset_view,
      this.glyph,
      this.selection_glyph,
      this.nonselection_glyph,
      this.hover_glyph,
      this.muted_glyph,
      this.decimated_glyph,
    ]
  }

  protected all_indices: Indices
  protected decimated: Indices

  protected last_dtrender: number

  private _data_updates: number = 0
  private _mapping_revision: number = 0
  private _visual_mask?: Indices | null
  private _mapped?: {
    coordinates: CoordinateTransform
    frame: BBox
  }

  get data_source(): p.Property<IndexedDataSource> {
    return this.model.properties.data_source
  }

  override async lazy_initialize(): Promise<void> {
    await super.lazy_initialize()

    this.subset_view = await build_view(this.model.view, {parent: this})

    const base_glyph = this.model.glyph
    this.glyph = await this.build_glyph_view(base_glyph)

    const has_fill = "fill" in this.glyph.visuals
    const has_line = "line" in this.glyph.visuals

    const glyph_attrs = {...base_glyph.attributes}
    delete glyph_attrs.id

    function mk_glyph(defaults: Defaults): typeof base_glyph {
      const attrs = {...glyph_attrs} as ModelAttrs<typeof base_glyph>
      if (has_fill) {
        extend(attrs, defaults.fill)
      }
      if (has_line) {
        extend(attrs, defaults.line)
      }
      return base_glyph.constructor.create(attrs)
    }

    function glyph_from_mode(defaults: Defaults, glyph?: Glyph | "auto" | null): typeof base_glyph {
      if (glyph instanceof Glyph) {
        return glyph
      } else if (glyph == "auto") {
        return mk_glyph(defaults)
      }
      return mk_glyph({fill: {}, line: {}})
    }

    let {selection_glyph, nonselection_glyph, hover_glyph, muted_glyph} = this.model

    selection_glyph = glyph_from_mode(selection_defaults, selection_glyph)
    this.selection_glyph = await this.build_glyph_view(selection_glyph)

    nonselection_glyph = glyph_from_mode(nonselection_defaults, nonselection_glyph)
    this.nonselection_glyph = await this.build_glyph_view(nonselection_glyph)

    if (hover_glyph != null) {
      this.hover_glyph = await this.build_glyph_view(hover_glyph)
    }

    muted_glyph = glyph_from_mode(muted_defaults, muted_glyph)
    this.muted_glyph = await this.build_glyph_view(muted_glyph)

    const decimated_glyph = glyph_from_mode(decimated_defaults, "auto")
    this.decimated_glyph = await this.build_glyph_view(decimated_glyph)

    this.selection_glyph.set_base_glyph(this.glyph)
    this.nonselection_glyph.set_base_glyph(this.glyph)
    this.hover_glyph?.set_base_glyph(this.glyph)
    this.muted_glyph.set_base_glyph(this.glyph)
    this.decimated_glyph.set_base_glyph(this.glyph)

    await this._set_data()
    await this._build_attachments()
  }

  override request_paint(): void {
    if (this.parent instanceof RendererView) {
      this.parent.request_paint()
    } else {
      super.request_paint()
    }
  }

  private async _build_attachments(): Promise<void> {
    await build_views(this._attachments, this.model.attachments, {parent: this})
  }

  override remove(): void {
    remove_views(this._attachments)
    super.remove()
  }

  async build_glyph_view<T extends Glyph>(glyph: T): Promise<GlyphView> {
    return build_view(glyph, {parent: this})
  }

  private _previous_inspected?: {
    indices: OpaqueIndices
    line_indices: OpaqueIndices
    multiline_indices: OpaqueMultiIndices
    image_indices: ImageIndex[]
    selected_glyphs: Glyph[]
  }

  override connect_signals(): void {
    super.connect_signals()

    let source = this.model.data_source
    let pending_update: Promise<void> | null = null
    let view_revision = 0
    const render = () => this.request_paint()
    const update_later = () => {
      if (pending_update == null) {
        pending_update = (async () => {
          await Promise.resolve()
          pending_update = null
          if (this.is_destroyed || this.subset_view.model != this.model.view) {
            return
          }
          // IndexedSubset has rebound by now. Keep its callbacks ahead of ours.
          disconnect_source(source)
          connect_source(source)
          this.update_data()
        })()
      }
      return pending_update
    }
    const update_data = (indices?: number[]) => {
      if (this.is_destroyed) {
        return
      }
      if (pending_update != null || source != this.model.data_source || this.subset_view.model != this.model.view) {
        return update_later()
      }
      return this.update_data(indices)
    }
    const update = () => update_data()

    this.connect(this.model.change, render)
    this.on_change(this.model.properties.attachments, async () => {
      await this._build_attachments()
      if (!this.is_destroyed) {
        this.request_paint()
      }
    })

    const glyph = this.glyph.model
    if (supports_path_marking(glyph)) {
      this.connect(glyph.properties.path_markings.change, () => {
        const {path_markings} = glyph
        for (const [model, view] of [
          [this.model.selection_glyph, this.selection_glyph],
          [this.model.nonselection_glyph, this.nonselection_glyph],
          [this.model.muted_glyph, this.muted_glyph],
        ] as const) {
          if (!(model instanceof Glyph) && supports_path_marking(view.model)) {
            view.model.path_markings = path_markings
          }
        }
        const decimated = this.decimated_glyph.model
        if (supports_path_marking(decimated)) {
          decimated.path_markings = path_markings
        }
      })
    }

    this.connect(this.glyph.model.change, update)
    this.connect(this.selection_glyph.model.change, update)
    this.connect(this.nonselection_glyph.model.change, update)
    if (this.hover_glyph != null) {
      this.connect(this.hover_glyph.model.change, update)
    }
    this.connect(this.muted_glyph.model.change, update)
    this.connect(this.decimated_glyph.model.change, update)

    const data_changed = ({indices, structural}: DataChange) => update_data(structural ? undefined : indices)
    const inspect = () => {
      // XXX: hoping for the best, assuming no in-place mutation
      const {inspected} = this.model.data_source
      const current_inspected = {
        indices: inspected.indices,
        line_indices: inspected.line_indices,
        multiline_indices: inspected.multiline_indices,
        image_indices: inspected.image_indices,
        selected_glyphs: inspected.selected_glyphs,
      }
      if (!is_equal(this._previous_inspected, current_inspected)) {
        this._previous_inspected = current_inspected
        render()
      }
    }
    const connect_source = (source: IndexedDataSource) => {
      this.connect(source.change, update)
      this.connect(source.data_changed, data_changed)
      this.connect(source.selected.change, render)
      this.connect(source._select, render)
      if (this.hover_glyph != null) {
        this.connect(source.inspect, inspect)
      }
    }
    const disconnect_source = (source: IndexedDataSource) => {
      this.disconnect(source.change, update)
      this.disconnect(source.data_changed, data_changed)
      this.disconnect(source.selected.change, render)
      this.disconnect(source._select, render)
      this.disconnect(source.inspect, inspect)
    }
    connect_source(source)
    this.on_change(this.model.properties.data_source, () => {
      disconnect_source(source)
      source = this.model.data_source
      // Subscribe immediately so same-tick edits participate in the queued refresh.
      connect_source(source)
      return update_later()
    })
    this.on_transitive_change(this.model.properties.view, update, {
      signals: () => [this.model.view.properties.indices.change],
    })
    this.on_transitive_change(this.model.properties.view, () => {
      if (this.subset_view.model != this.model.view) {
        return
      }
      // Even another renderer's mask can affect a suspended lazy hook.
      this._mapping_revision++
      const publishing = publishing_masks.get(this.model.view)
      if (publishing != null && !publishing.has(this)) {
        publishing.add(this)
        return
      }
      return this._update_masked_visuals()
    }, {signals: () => [this.model.view.properties.masked.change]})
    this.connect(this.model.properties.view.change, async () => {
      const revision = ++view_revision
      if (!this.subset_view.is_destroyed) {
        this.subset_view.remove()
      }
      const model = this.model.view
      const subset_view = await build_view(model, {parent: this})
      if (this.is_destroyed || revision != view_revision || this.model.view != model) {
        subset_view.remove()
        return
      }
      this.subset_view = subset_view
      disconnect_source(source)
      connect_source(source)
      await update()
    })
    this.connect(this.model.properties.visible.change, () => this.plot_view.invalidate_dataranges = true)

    for (const property of this.plot_view.coordinate_source_properties) {
      this.on_transitive_change(property, update, {
        signals: (range) => range instanceof FactorRange ? [range.invalidate_synthetic] : [],
      })
    }
    this.on_change([this.model.properties.x_range_name, this.model.properties.y_range_name], update)

    const {transformchange, exprchange} = this.model.glyph
    this.connect(transformchange, update)
    this.connect(exprchange, update)
  }

  private _publish_mask(masked: Indices): void {
    const {view} = this.model
    const publishing = publishing_masks.get(view)
    publishing_masks.set(view, new Set())
    try {
      view.masked = masked
    } finally {
      if (publishing == null) {
        publishing_masks.delete(view)
      } else {
        publishing_masks.set(view, publishing)
      }
    }
  }

  _update_masked_indices(): Indices {
    const masked = this.glyph.mask_data()
    this._publish_mask(masked)
    // Other renderers sharing the subset retain visuals prepared for their own masks.
    if (!is_equal(this._visual_mask, this.model.view.masked)) {
      this._update_masked_visuals()
    }
    return masked
  }

  private _pending_update: UpdatePass | null = null
  private _active_update: UpdatePass | null = null
  private _applying_visuals: boolean = false
  private _data_update_complete: Promise<void> = Promise.resolve()

  // Painting publishes masks, which visuals may read (e.g. through a CustomJSTransform). Work
  // started by a mask change never requests a paint, because renderers sharing an IndexedSubset may
  // publish different masks, so painting again would feed back.
  private _update_masked_visuals(): void {
    const preparing_data = this._pending_update?.data === true || this._active_update?.data === true
    if (preparing_data || this._applying_visuals) {
      // Don't interleave with data preparation, which paints when it completes. Paints are
      // deferred to an animation frame, so a visual pass queued behind it applies first. A
      // reentrant notification during visual application is deferred to a pass as well.
      this._enqueue_update({data: false, visuals: true, paint: false})
      return
    }
    // Apply visuals immediately, so the paint that published the mask draws with them.
    this._applying_visuals = true
    try {
      this._apply_visuals()
    } catch (error) {
      // Don't break painting. Report the failure through `ready`, like a failed pass.
      this._await_ready(Promise.reject(error))
    } finally {
      this._applying_visuals = false
    }
    // Serialize asynchronous visual hooks with other passes. A pending pass already runs them.
    if (this._has_lazy_visuals) {
      // An active pass may invalidate the visuals above as it settles. Prepare them again in
      // the follow-up pass so it starts with a valid mask snapshot.
      this._enqueue_update({data: false, visuals: this._active_update != null, paint: false})
    }
  }

  /** Queue data preparation. Like `request_paint()`, renderer state becomes current through `ready`. */
  update_data(indices?: number[]): void {
    this._enqueue_update({data: true, visuals: false, paint: true, indices: indices == null ? undefined : new Set(indices)})
  }

  update_visuals(): void {
    this._enqueue_update({data: false, visuals: true, paint: true})
  }

  private _enqueue_update(request: UpdatePass): void {
    const pending = this._pending_update
    if (pending != null) {
      if (request.data) {
        if (!pending.data) {
          pending.indices = request.indices
        } else if (pending.indices != null && request.indices != null) {
          for (const index of request.indices) {
            pending.indices.add(index)
          }
        } else {
          pending.indices = undefined
        }
        pending.data = true
      }
      pending.visuals ||= request.visuals
      pending.paint ||= request.paint
      return
    }
    // Read the final source state before each pass, and serialize data and visual work.
    this._pending_update = request
    const pass = this._data_update_complete.then(async () => {
      this._pending_update = null
      const {abort_signal} = this
      if (!abort_signal.aborted) {
        // The running pass owns `_active_update` until it settles, also when it fails.
        this._active_update = request
        try {
          if (request.data) {
            await this._set_data(request.indices == null ? undefined : [...request.indices])
          } else if (request.visuals) {
            await this._set_visuals()
          } else {
            await this._after_lazy_visuals()
          }
        } finally {
          this._active_update = null
        }
        // Re-read `this.abort_signal`, because the view may be removed during preparation.
        if (request.paint && !this.abort_signal.aborted) {
          this.request_paint()
        }
      }
    })
    this._await_ready(pass)
    // A failed pass is reported through `ready`, but must not block the queue.
    this._data_update_complete = pass.catch(() => {})
  }

  private _begin_data_update(): void {
    this._data_updates++
    this._mapping_revision++
    this._mapped = undefined
    this._visual_mask = undefined
  }

  private _end_data_update(): void {
    this._data_updates--
    // Preparation may have changed arrays even if a later hook failed.
    this._mapped = undefined
    this._visual_mask = undefined
  }

  /** @internal */
  async with_data_update<T>(fn: () => Promise<T>): Promise<T> {
    // Renderer and individual glyph preparation can overlap. Cache only after all scopes exit.
    this._begin_data_update()
    try {
      return await fn()
    } finally {
      this._end_data_update()
    }
  }

  // in case of partial updates like patching, the list of indices that actually
  // changed may be passed as the "indices" parameter to afford any optional optimizations
  // Internal preparation. Runtime callers must use update_data().
  async _set_data(indices?: number[]): Promise<void> {
    const prepared = await this.with_data_update(async () => {
      const source = this.model.data_source

      this.all_indices = this.model.view.indices
      const {all_indices} = this

      for (const name of glyph_states) {
        await this[name]?.set_data(source, all_indices, indices)
      }

      // Built-in masks need only prepared data. Publish before preparing mask-dependent visuals.
      if (this.coordinates.constructor == CoordinateTransform && !this.glyph.needs_mapping_for_mask) {
        this._publish_mask(this.glyph.mask_data())
      }
      await this._set_visuals()

      // Visual hooks may change the mask. Custom masks also need visuals prepared first.
      this._update_masked_indices()

      const {lod_factor} = this.plot_model
      const n = this.all_indices.count
      this.decimated = new Indices(n)
      for (let i = 0; i < n; i += lod_factor) {
        this.decimated.set(i)
      }

      this.plot_view.invalidate_dataranges = true
      return {masked: this._visual_mask, revision: this._mapping_revision}
    })
    this._restore_visual_mask(prepared.masked, prepared.revision)
  }

  private _restore_visual_mask(masked: Indices | null | undefined, revision: number): void {
    if (revision == this._mapping_revision && is_equal(masked, this.model.view.masked)) {
      this._visual_mask = masked
    }
  }

  // Internal preparation. Runtime callers must use update_visuals().
  async _set_visuals(): Promise<void> {
    this._apply_visuals()
    await this._after_lazy_visuals()
  }

  // Update visuals of all glyph states synchronously, so they can be applied during painting.
  private _apply_visuals(): void {
    this._begin_data_update()
    const revision = this._mapping_revision
    const masked = this.model.view.masked?.clone() ?? null
    try {
      const source = this.model.data_source
      const {all_indices} = this

      for (const name of glyph_states) {
        this[name]?.set_visuals(source, all_indices)
        this[name]?.after_visuals()
      }
    } finally {
      this._end_data_update()
      // A failed hook is retried by the next update, rather than by every repaint.
      this._restore_visual_mask(masked, revision)
    }
  }

  private get _has_lazy_visuals(): boolean {
    return glyph_states.some((name) => {
      const glyph = this[name]
      return glyph != null && glyph.after_lazy_visuals != GlyphView.prototype.after_lazy_visuals
    })
  }

  private async _after_lazy_visuals(): Promise<void> {
    const masked = this._visual_mask
    let revision: number | undefined
    try {
      await this.with_data_update(async () => {
        if (masked !== undefined && is_equal(masked, this.model.view.masked)) {
          revision = this._mapping_revision
          // Synchronous visuals remain current while mapping is invalid during the lazy scope.
          this._visual_mask = masked
        }
        for (const name of glyph_states) {
          await this[name]?.after_lazy_visuals()
        }
      })
    } finally {
      if (revision != null) {
        this._restore_visual_mask(masked, revision)
      }
    }
  }

  private _mapping_changed(coordinates: CoordinateTransform): boolean {
    // Custom transforms may change independently of their scales and ranges.
    let changed = coordinates.constructor != CoordinateTransform
    const scales = new Set(coordinates.scales)
    for (const scale of scales) {
      // Consume every dependency, even when another has already changed.
      const scale_changed = scale.changed_for(this)
      const source_changed = scale.source_range.changed_for(this)
      const target_changed = scale.target_range.changed_for(this)
      changed = scale_changed || source_changed || target_changed || changed
      // Extensions can have dependencies outside the built-in graph. Preserve their uncached behavior.
      changed ||= !mapping_scale_types.has(scale.constructor) ||
        !mapping_range_types.has(scale.source_range.constructor) || !mapping_range_types.has(scale.target_range.constructor)
      if (scale instanceof CompositeScale) {
        scales.add(scale.source_scale)
        scales.add(scale.target_scale)
      } else if (scale instanceof LinearInterpolationScale) {
        scales.add(scale.linear_scale)
      }
    }
    return changed
  }

  map_data(): void {
    const mapped = this._mapped
    const revision = this._mapping_revision
    // A failed dependency check must not leave a previously valid cache behind.
    this._mapped = undefined
    const {coordinates} = this
    const {bbox} = this.plot_view.frame
    const changed = this._mapping_changed(coordinates)
    if (this._data_updates == 0 && this._mapping_revision == revision && mapped != null && mapped.coordinates == coordinates &&
        mapped.frame.equals(bbox) && !changed) {
      this._mapped = mapped
      return
    }

    for (const name of glyph_states) {
      this[name]?.map_data()
    }

    if (this._data_updates == 0 && this._mapping_revision == revision) {
      this._mapped = {coordinates, frame: bbox}
    }
  }

  override get bbox(): BBox {
    return this.glyph.bbox!
  }

  override get has_webgl(): boolean {
    return this.glyph.has_webgl()
  }

  private _paint_glyph(ctx: Context2d, glyph: GlyphView, indices: Int32Array, masks?: PaintMasks): void {
    if (this._attachments.size == 0) {
      glyph.paint(ctx, indices)
      return
    }

    const glyph_indices = masks == null ? indices : filter(indices, (i) => masks.glyph.get(i))
    const prepared: PreparedAttachment[] = []
    for (const attachment of this._attachments.values()) {
      const mask = masks?.attachments.get(attachment)
      const attachment_indices = mask == null ? glyph_indices :
        mask.count == mask.size ? indices : filter(indices, (i) => mask.get(i))
      const pass = attachment.prepare_attachment(glyph, attachment_indices)
      if (pass != null) {
        prepared.push(pass)
      }
    }

    // A sibling glyph in a composite renderer may have drawn into the shared buffer.
    this.canvas.blit_webgl(ctx)
    ctx.save()
    try {
      for (const pass of prepared) {
        pass.clip?.(ctx)
      }
      for (const pass of prepared) {
        pass.paint_before?.(ctx)
      }
      const uses_webgl = glyph.has_webgl()
      if (uses_webgl && ctx.layer.backend == "svg") {
        glyph.paint_canvas(ctx, glyph_indices)
      } else {
        glyph.paint(ctx, glyph_indices)
        if (uses_webgl) {
          // Composite this pass under its clip before painting its attachments.
          this.canvas.blit_webgl(ctx)
        }
      }
    } finally {
      ctx.restore()
    }

    for (const pass of prepared) {
      pass.paint?.(ctx)
    }
  }

  override paint(ctx: Context2d): void {
    super.paint(ctx)
    if (!(this.displayed && this.is_renderable)) {
      this.glyph.update_dom(new Int32Array(0))
    }
  }

  protected _paint(ctx: Context2d): void {
    const {has_webgl} = this

    if (this.coordinates.constructor != CoordinateTransform || this.glyph.needs_mapping_for_mask) {
      this.map_data()
    }
    // Partition the union of paint candidates by state, then apply each mask in that pass.
    // Keep the viewport mask published on the IndexedSubset independent of attachments.
    const all_indices = this.model.view.indices_array
    const masked = this._update_masked_indices()
    // Publishing the mask can synchronously prepare geometry through visual hooks.
    this.map_data()
    // The glyph's bbox may depend on mapped data, so position it after mapping.
    this.update_position()
    let candidates = masked
    let attachment_masks: Map<GlyphAttachmentView, Indices> | undefined
    for (const attachment of this._attachments.values()) {
      const mask = attachment.paint_candidates(this.glyph, masked)
      if (mask != masked) {
        attachment_masks ??= new Map()
        attachment_masks.set(attachment, mask)
        candidates = candidates.union(mask)
      }
    }
    const masks = attachment_masks == null ? undefined : {glyph: masked, attachments: attachment_masks}
    let glyph_masks = masks
    let indices = candidates.ones()

    this.glyph.update_dom(indices)

    // selected is in full set space
    const {selected} = this.model.data_source
    const selected_full_indices = (() => {
      if (selected.is_empty()) {
        return []
      } else {
        if ((this.glyph instanceof LineView || this.glyph instanceof StepView) && selected.selected_glyph === this.glyph.model) {
          return this.model.view.convert_indices_from_subset(indices)
        } else {
          return selected.indices
        }
      }
    })()

    // inspected is in full set space
    const {inspected} = this.model.data_source

    this._previous_inspected = {
      indices: inspected.indices,
      line_indices: inspected.line_indices,
      multiline_indices: inspected.multiline_indices,
      image_indices: inspected.image_indices,
      selected_glyphs: inspected.selected_glyphs,
    }

    const inspected_full_indices = new Set((() => {
      if (inspected.is_empty()) {
        return []
      } else {
        if (inspected.selected_glyph != null) {
          return this.model.view.convert_indices_from_subset(indices)
        } else if (inspected.indices.length > 0) {
          return inspected.indices
        } else {
          // TODO: return inspected.multiline_indices.keys()
          return Object.keys(inspected.multiline_indices).map((i) => parseInt(i))
        }
      }
    })())

    // inspected is transformed to subset space
    const inspected_subset_indices = (() => {
      if (inspected_full_indices.size === 0) {
        return new Int32Array(0)
      }
      return filter(indices, (i) => inspected_full_indices.has(all_indices[i]))
    })()

    const {lod_threshold} = this.plot_model
    const {glyph, nonselection_glyph} = (() => {
      if ((this.model.document != null ? this.model.document.interactive_duration() > 0 : false)
          && !has_webgl && lod_threshold != null && all_indices.length > lod_threshold) {
        // Render decimated during interaction if too many elements and not using GL
        indices = this.decimated.ones()
        glyph_masks = undefined
        return {glyph: this.decimated_glyph, nonselection_glyph: this.decimated_glyph}
      } else {
        return {
          glyph: this.model.muted ? this.muted_glyph : this.glyph,
          nonselection_glyph: this.nonselection_glyph,
        }
      }
    })()
    const {selection_glyph} = this

    if (this.hover_glyph != null && inspected_subset_indices.length != 0) {
      const inspected = new Set(inspected_subset_indices)
      indices = indices.filter((i) => !inspected.has(i))
    }

    ctx.save()

    // Render with no selection
    if (selected_full_indices.length == 0) {
      if (this.glyph instanceof LineView || this.glyph instanceof StepView) {
        if (this.hover_glyph != null && inspected_subset_indices.length != 0) {
          this._paint_glyph(ctx, this.hover_glyph, this.model.view.convert_indices_from_subset(inspected_subset_indices))
        } else {
          this._paint_glyph(ctx, glyph, all_indices)
        }
      } else if (this.glyph instanceof PatchView ||
                 this.glyph instanceof HAreaView ||
                 this.glyph instanceof VAreaView ||
                 this.glyph instanceof VAreaStepView ||
                 this.glyph instanceof HAreaStepView) {
        if (inspected.selected_glyphs.length == 0 || this.hover_glyph == null) {
          this._paint_glyph(ctx, glyph, all_indices)
        } else {
          for (const sglyph of inspected.selected_glyphs) {
            if (sglyph == this.glyph.model) {
              this._paint_glyph(ctx, this.hover_glyph, all_indices)
            }
          }
        }
      } else {
        this._paint_glyph(ctx, glyph, indices, glyph_masks)
        if (this.hover_glyph != null && inspected_subset_indices.length != 0) {
          this._paint_glyph(ctx, this.hover_glyph, inspected_subset_indices, masks)
        }
      }
    // Render with selection
    } else {
      // reset the selection mask
      const selected_mask = BitSet.from_indices_array(this.model.view.indices.size, selected_full_indices)
      const is_line_or_step = this.glyph instanceof LineView || this.glyph instanceof StepView

      const source = is_line_or_step ? all_indices : indices

      const selected_subset_indices = new Int32Array(source.length)
      const nonselected_subset_indices = new Int32Array(source.length)
      let n_selected = 0
      let n_nonselected = 0

      for (let k = 0; k < source.length; k++) {
        const i = source[k]
        // Line/Step: i is in full data space; otherwise it's in subset space
        const full_index = is_line_or_step ? i : all_indices[i]
        if (selected_mask.get(full_index)) {
          selected_subset_indices[n_selected++] = i
        } else {
          nonselected_subset_indices[n_nonselected++] = i
        }
      }
      // paint order matters, selection should be paint last/on top
      const subset_masks = is_line_or_step ? undefined : glyph_masks
      this._paint_glyph(ctx, nonselection_glyph, nonselected_subset_indices.subarray(0, n_nonselected), subset_masks)
      this._paint_glyph(ctx, selection_glyph, selected_subset_indices.subarray(0, n_selected), subset_masks)
      if (this.hover_glyph != null) {
        if (this.glyph instanceof LineView || this.glyph instanceof StepView) {
          this._paint_glyph(ctx, this.hover_glyph, this.model.view.convert_indices_from_subset(inspected_subset_indices))
        } else {
          this._paint_glyph(ctx, this.hover_glyph, inspected_subset_indices, masks)
        }
      }
    }

    ctx.restore()
  }

  get_reference_point(field: string | null, value?: unknown): number {
    return this._get_reference_point(field, value) ?? 0 // fall back to first index
  }

  _get_reference_point(field: string | null, value?: unknown): number | undefined | null {
    if (field != null) {
      const array = this.model.data_source.get_field(field)
      if (array != null) {
        return this.model.view.get_reference_point(array, value)
      }
    }
    return null
  }

  draw_legend(ctx: Context2d, bounds: Rect, {item, value}: LegendEntry): void {
    if (this.glyph.data_size == 0) {
      return
    }
    const {index} = item
    const subset_index = (() => {
      if (index == null) {
        return this.get_reference_point(item.get_field_from_label_prop(), value)
      } else {
        return this.model.view.get_subset_index(index)
      }
    })()
    this.glyph.draw_legend_for_index(ctx, bounds, subset_index)
  }

  hit_test(geometry: Geometry): HitTestResult {
    if (!this.model.visible) {
      return null
    }

    const hit_test_result = this.glyph.hit_test(geometry)

    // glyphs that don't have hit-testing implemented will return null
    if (hit_test_result == null) {
      return null
    }

    return this.model.view.convert_selection_from_subset(hit_test_result)
  }
}

export namespace GlyphRenderer {
  export type Attrs<
    BaseGlyph,
    HoverGlyph = BaseGlyph,
    NonSelectionGlyph = BaseGlyph,
    SelectionGlyph = BaseGlyph,
    MutedGlyph = BaseGlyph,
    Source extends IndexedDataSource = IndexedDataSource,
  > = p.AttrsOf<Props<BaseGlyph, HoverGlyph, NonSelectionGlyph, SelectionGlyph, MutedGlyph, Source>>

  export type Props<
    BaseGlyph,
    HoverGlyph = BaseGlyph,
    NonSelectionGlyph = BaseGlyph,
    SelectionGlyph = BaseGlyph,
    MutedGlyph = BaseGlyph,
    Source extends IndexedDataSource = IndexedDataSource,
  > = DataRenderer.Props & {
    data_source: p.Property<Source>
    view: p.Property<IndexedSubset>
    glyph: p.Property<BaseGlyph>
    hover_glyph: p.Property<HoverGlyph | null>
    nonselection_glyph: p.Property<NonSelectionGlyph | "auto" | null>
    selection_glyph: p.Property<SelectionGlyph | "auto" | null>
    muted_glyph: p.Property<MutedGlyph | "auto" | null>
    muted: p.Property<boolean>
    attachments: p.Property<GlyphAttachment[]>
  }
}

export interface GlyphRenderer<
  BaseGlyph extends Glyph = Glyph,
  HoverGlyph extends Glyph = BaseGlyph,
  NonSelectionGlyph extends Glyph = BaseGlyph,
  SelectionGlyph extends Glyph = BaseGlyph,
  MutedGlyph extends Glyph = BaseGlyph,
  Source extends IndexedDataSource = IndexedDataSource,
> extends GlyphRenderer.Attrs<BaseGlyph, HoverGlyph, NonSelectionGlyph, SelectionGlyph, MutedGlyph, Source> {}

export type GlyphRendererWithSource<
  BaseGlyph extends Glyph,
  Source extends IndexedDataSource,
> = GlyphRenderer<BaseGlyph, BaseGlyph, BaseGlyph, BaseGlyph, BaseGlyph, Source>

export class GlyphRenderer<
  BaseGlyph extends Glyph = Glyph,
  HoverGlyph extends Glyph = BaseGlyph,
  NonSelectionGlyph extends Glyph = BaseGlyph,
  SelectionGlyph extends Glyph = BaseGlyph,
  MutedGlyph extends Glyph = BaseGlyph,
  Source extends IndexedDataSource = IndexedDataSource,
> extends DataRenderer {
  declare properties: GlyphRenderer.Props<BaseGlyph, HoverGlyph, NonSelectionGlyph, SelectionGlyph, MutedGlyph, Source>
  declare __view_type__: GlyphRendererView

  // Infer glyphs for the base factory while keeping concrete renderer subclasses intact.
  declare static create: {
    <
      Base extends Glyph,
      Hover extends Glyph = Base,
      NonSelection extends Glyph = Base,
      Selection extends Glyph = Base,
      Muted extends Glyph = Base,
      Renderer extends GlyphRenderer = GlyphRenderer,
    >(this: HasPropsClass<Renderer>,
      attrs: ModelAttrs<Renderer> & Partial<GlyphRenderer.Attrs<Base, Hover, NonSelection, Selection, Muted>> & {glyph: Base},
    ): GlyphRenderer extends Renderer ? GlyphRenderer<Base, Hover, NonSelection, Selection, Muted> : Renderer
  } & typeof DataRenderer.create

  static {
    this.prototype.default_view = GlyphRendererView

    this.define<GlyphRenderer.Props<Glyph>>(({Bool, Auto, Or, Ref, Null, Nullable, List}) => ({
      data_source:        [ Ref(IndexedDataSource) ],
      view:               [ Ref(IndexedSubset), () => IndexedSubset.create() ],
      glyph:              [ Ref(Glyph) ],
      hover_glyph:        [ Nullable(Ref(Glyph)), null ],
      nonselection_glyph: [ Or(Ref(Glyph), Auto, Null), "auto" ],
      selection_glyph:    [ Or(Ref(Glyph), Auto, Null), "auto" ],
      muted_glyph:        [ Or(Ref(Glyph), Auto, Null), "auto" ],
      muted:              [ Bool, false ],
      attachments:       [ List(Ref(GlyphAttachment)), [] ],
    }))
  }

  get_selection_manager(): SelectionManager {
    return this.data_source.selection_manager
  }

  add_path_marking(this: PathRenderer, marking: Marking, options: PathMarkingOptions): PathPlacement {
    const {at, inset, angle, angle_reference} = options
    if ("inset" in options && at !== "start" && at !== "end") {
      throw new Error("inset requires at='start' or at='end'")
    }
    const positions = isNumber(at) ? [at] : at
    if (positions !== "start" && positions !== "middle" && positions !== "end" &&
        !isArrayable(positions) && !(isField(positions) && isString(positions.field))) {
      throw new Error("at must be 'start', 'middle', 'end', a fraction, a sequence of fractions, or a field spec")
    }
    const path_marking = PathPlacement.create({
      marking, positions, inset: inset ?? 0, angle: angle ?? 0, angle_reference: angle_reference ?? "auto",
    })
    return this._add_path_marking(path_marking, options)
  }

  add_arrowheads(this: PathRenderer, {at = "end", head = "auto", ...orientation}: ArrowHeadsOptions = {}): PathPlacement {
    const marking = head == "auto" ? auto_arrowhead() : head
    return this.add_path_marking(marking, {at, ...orientation})
  }

  add_labels(this: RowAttachmentRenderer, text: AttachedLabels["text"],
      options: Partial<Omit<AttachedLabels.Attrs, "text">> = {}): AttachedLabels {
    const labels = AttachedLabels.create({...options, text: isString(text) ? {field: text} : text})
    return this._add_row_attachment("add_labels", labels)
  }

  private _add_row_attachment<T extends RowAttachment>(operation: string, attachment: T): T {
    const {glyph} = this
    if (!supports_attachments(glyph)) {
      throw new Error(`${operation}() does not support ${glyph.type}.`)
    }

    const {at} = attachment
    if (attachment_anchor(glyph, at) == null) {
      throw new Error(`${operation}() does not support at="${at}" for ${glyph.type}.`)
    }

    this.attachments = [...this.attachments, attachment]
    return attachment
  }

  private _add_path_marking(path_marking: PathPlacement, options: PathMarkingStateOptions): PathPlacement {
    const {
      selection_marking = "auto",
      nonselection_marking = "auto",
      hover_marking = "auto",
      muted_marking = "auto",
    } = options
    const states: [Glyph | "auto" | null, Marking | "auto" | null][] = [
      [this.selection_glyph, selection_marking],
      [this.nonselection_glyph, nonselection_marking],
      [this.hover_glyph, hover_marking],
      [this.muted_glyph, muted_marking],
    ]

    const glyph = this.glyph
    if (!supports_path_marking(glyph)) {
      throw new Error(`add_path_marking() does not support ${glyph.type}.`)
    }
    for (const [state_glyph, marking] of states) {
      if (marking != null && state_glyph instanceof Glyph && !supports_path_marking(state_glyph)) {
        throw new Error(`add_path_marking() does not support ${state_glyph.type}.`)
      }
    }
    glyph.path_markings = [...glyph.path_markings, path_marking]

    for (const [glyph, state_marking] of states) {
      if (!(glyph instanceof Glyph) || !supports_path_marking(glyph) || state_marking == null) {
        continue
      }
      const state_path_marking = state_marking == "auto"
        ? path_marking
        : path_marking.clone({marking: state_marking})
      glyph.path_markings = [...glyph.path_markings, state_path_marking]
    }

    return path_marking
  }
}
