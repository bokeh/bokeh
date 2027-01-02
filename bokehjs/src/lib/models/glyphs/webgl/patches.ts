import type {Transform} from "./base"
import {BaseGLGlyph} from "./base"
import {Float32Buffer, NormalizedUint8Buffer, Uint8Buffer, expand_to_per_vertex} from "./buffer"
import type {ReglWrapper} from "./regl_wrap"
import type {GlyphView} from "../glyph"
import type {PatchesView} from "../patches"
import type {CoordinateTransform} from "../../coordinates/coordinate_transform"
import type {AccumulateProps, PolygonGlyphProps, RingDashStrokeGlyphProps, RingStrokeGlyphProps} from "./types"
import type {BoundingBox, Elements, Texture2D} from "regl"
import type * as p from "core/properties"
import type {HatchPattern} from "core/property_mixins"
import {resolve_line_dash} from "core/visuals/line"
import {normalize_dash_pattern} from "./dash_cache"
import {LINE_AA_WIDTH, LINE_MITER_LIMIT} from "./base_line"
import {join_lookup} from "./webgl_utils"
import {LinearScale} from "../../scales/linear_scale"
import {split_rings, build_line_from_ring, POLYGON_AA_WIDTH} from "core/util/polygon"
import type {SkirtGeometry, RingLineData} from "core/util/polygon"
import type {PolygonTopology} from "./polygon"
import {try_create_polygon_topology} from "./polygon"

const {abs, floor, max, min, sqrt, SQRT2} = Math

const MAX_FILL_RUNS = 8
const STROKE_GRID_DIM = 256
const STROKE_GRID_SIZE = STROKE_GRID_DIM * STROKE_GRID_DIM
const STROKE_GRID_LARGE_THRESHOLD = STROKE_GRID_SIZE >> 2
const MITER_LIMIT_INV_SQR = 1 / (LINE_MITER_LIMIT * LINE_MITER_LIMIT)
const MAX_PAN_OFFSET = 1e5

let stroke_grid: Int32Array | null = null

type LinearTransform = {
  ax: number
  bx: number
  ay: number
  by: number
  x_start: number
  x_end: number
  y_start: number
  y_end: number
}

type PolygonData = {
  // Per-polygon line data: each polygon has an array of ring outlines
  line_rings: RingLineData[][]
  // Tight screen-space bounding boxes [x0, y0, x1, y1, ...] for stroke culling/layering
  poly_bboxes: Float64Array
  // Per-polygon maximum miter extension factor (clamped to LINE_MITER_LIMIT)
  poly_miter_factors: Float32Array
  // Per-polygon fill vertex counts (for expanding visual buffers to per-vertex)
  fill_nvertices: number[]
  // Per-polygon element ranges for indexed fill rendering.
  // Offsets and counts are in element index units (not bytes).
  fill_element_offsets: number[]
  fill_element_counts: number[]
}

type StrokeBatch = {
  dash_tex: Texture2D | null
  point_offset: number
  segment_offset: number
  nsegments: number
}

type StrokeLayer = {
  x0: number
  y0: number
  x1: number
  y1: number
  batches: StrokeBatch[]
}

export class PatchesGL extends BaseGLGlyph {
  // Fill buffers
  _positions?: Float32Buffer
  _edge_distance?: Float32Buffer
  _elements: Elements | null = null
  _element_data: Uint32Array | null = null
  _total_element_count: number = 0
  private _draw_elements: Elements | null = null
  private _draw_elem_array: Uint32Array | null = null

  // Per-vertex visual buffers for polygon fill (divisor 0)
  private _pv_fill_color = this._own(new NormalizedUint8Buffer(this.regl_wrapper, 4))
  private _pv_hatch_patterns = this._own(new Uint8Buffer(this.regl_wrapper))
  private _pv_hatch_scales = this._own(new Float32Buffer(this.regl_wrapper))
  private _pv_hatch_weights = this._own(new Float32Buffer(this.regl_wrapper))
  private _pv_hatch_rgba = this._own(new NormalizedUint8Buffer(this.regl_wrapper, 4))

  // Source visual buffers (scalar or per-polygon, from _set_visuals)
  private _fill_color = this._own(new NormalizedUint8Buffer(this.regl_wrapper, 4))
  private _have_hatch: boolean = false
  private readonly _hatch_patterns = this._own(new Uint8Buffer(this.regl_wrapper))
  private readonly _hatch_scales = this._own(new Float32Buffer(this.regl_wrapper))
  private readonly _hatch_weights = this._own(new Float32Buffer(this.regl_wrapper))
  private readonly _hatch_rgba = this._own(new NormalizedUint8Buffer(this.regl_wrapper, 4))

  // Batched stroke buffers (shared across all layers in a frame)
  private _stroke_points_buf?: Float32Buffer
  private _stroke_show_buf?: Uint8Buffer
  private _stroke_length_buf?: Float32Buffer
  private _stroke_lw_buf?: Float32Buffer
  private _stroke_lc_buf?: NormalizedUint8Buffer
  private _stroke_lcap_buf?: Uint8Buffer
  private _stroke_ljoin_buf?: Uint8Buffer
  private _stroke_dti_buf?: Float32Buffer
  private _stroke_ds_buf?: Float32Buffer
  private _stroke_do_buf?: Float32Buffer

  private readonly _linewidth = this._own(new Float32Buffer(this.regl_wrapper))
  private readonly _line_color = this._own(new NormalizedUint8Buffer(this.regl_wrapper, 4))
  private readonly _line_cap = this._own(new Uint8Buffer(this.regl_wrapper))
  private readonly _line_join = this._own(new Uint8Buffer(this.regl_wrapper))

  // Dash state
  private _is_dashed = false
  private _dash_tex: (Texture2D | null)[] = []
  private _dash_tex_info?: Float32Buffer
  private _dash_scale?: Float32Buffer
  private _dash_offset?: Float32Buffer

  _poly_data?: PolygonData

  private _pv_dirty = true
  private _pv_elements: Elements | null = null
  private _topology?: (PolygonTopology | null)[]
  private _topology_scales?: CoordinateTransform["scales"]
  private _elements_signature: string = ""
  private _base_transform: LinearTransform | null = null
  private _pan_offset: [number, number] = [0, 0]

  constructor(regl_wrapper: ReglWrapper, override readonly glyph: PatchesView) {
    super(regl_wrapper, glyph)
  }

  // Batches fill triangles into as few draw calls as possible (merging
  // contiguous element runs, or compacting into a dynamic index buffer when
  // spatial culling splits indices into many gaps) and groups non-overlapping
  // polygon strokes into DAG layers to minimize FBO clears and draw calls
  // while preserving exact per-polygon compositing order.
  draw(indices: Int32Array, main_glyph: GlyphView, transform: Transform): void {
    const main_patches = main_glyph as PatchesView
    const main_gl = main_patches.glglyph!
    const derived_data_changed = this !== main_gl && this.data_changed

    if (this.visuals_changed) {
      this._set_visuals()
      this.visuals_changed = false
      this._pv_dirty = true
    }

    const data_changed = main_gl.data_changed
    const data_changed_or_mapped = data_changed || main_gl.data_mapped
    if (data_changed_or_mapped) {
      main_gl._set_data(data_changed)
      main_gl.data_changed = false
      main_gl.data_mapped = false
      this._pv_dirty ||= data_changed || derived_data_changed
    }
    if (this !== main_gl && (this.data_changed || this.data_mapped)) {
      this.data_changed = false
      this.data_mapped = false
      this._pv_dirty = true
    }
    // Remapping can change the finite contours without changing source data.
    // Each visual variant must notice the resulting vertex layout change.
    if (this._pv_elements !== main_gl._elements) {
      this._pv_elements = main_gl._elements
      this._pv_dirty = true
    }

    if (main_gl._poly_data == null) {
      return
    }

    const {width, height} = transform
    const canvas_size: [number, number] = [width, height]
    const poly_data = main_gl._poly_data

    // Expand visual buffers to per-vertex when visuals or data changed
    if (this._pv_dirty && poly_data.fill_nvertices.length > 0) {
      const vertex_counts = poly_data.fill_nvertices
      expand_to_per_vertex(this._fill_color, this._pv_fill_color, vertex_counts, 4)
      if (this._have_hatch) {
        expand_to_per_vertex(this._hatch_patterns, this._pv_hatch_patterns, vertex_counts, 1)
        expand_to_per_vertex(this._hatch_scales, this._pv_hatch_scales, vertex_counts, 1)
        expand_to_per_vertex(this._hatch_weights, this._pv_hatch_weights, vertex_counts, 1)
        expand_to_per_vertex(this._hatch_rgba, this._pv_hatch_rgba, vertex_counts, 4)
      }
      this._pv_dirty = false
    }

    // Fill pass
    if (this.glyph.visuals.fill.doit && main_gl._elements != null && main_gl._total_element_count > 0) {
      this._draw_fills(indices, main_gl, poly_data, canvas_size, transform.pixel_ratio)
    }

    // Stroke pass
    if (this.glyph.visuals.line.doit) {
      this._draw_strokes(indices, main_gl, poly_data, canvas_size, transform.pixel_ratio)
    }
  }

  private _emit_fill(
    main_gl: PatchesGL,
    elements: Elements,
    offset: number,
    count: number,
    canvas_size: [number, number],
    pixel_ratio: number,
  ): void {
    const base_props: PolygonGlyphProps = {
      scissor: this.regl_wrapper.scissor,
      viewport: this.regl_wrapper.viewport,
      canvas_size,
      positions: main_gl._positions!,
      fill_color: this._pv_fill_color,
      edge_distance: main_gl._edge_distance!,
      elements,
      count,
      offset,
      antialias: POLYGON_AA_WIDTH / pixel_ratio,
      pan_offset: main_gl._pan_offset,
    }
    if (this._have_hatch) {
      this.regl_wrapper.polygon_hatch()({
        ...base_props,
        hatch_pattern: this._pv_hatch_patterns,
        hatch_scale: this._pv_hatch_scales,
        hatch_weight: this._pv_hatch_weights,
        hatch_color: this._pv_hatch_rgba,
      })
    } else {
      this.regl_wrapper.polygon()(base_props)
    }
  }

  private _draw_fills(
    indices: Int32Array,
    main_gl: PatchesGL,
    poly_data: PolygonData,
    canvas_size: [number, number],
    pixel_ratio: number,
  ): void {
    const {fill_element_offsets, fill_element_counts} = poly_data
    const npoly = fill_element_counts.length

    const runs: number[] = []
    let run_offset = -1
    let run_count = 0
    let total_count = 0

    for (const i of indices) {
      if (i >= npoly) {
        continue
      }
      const count = fill_element_counts[i]
      if (count == 0) {
        continue
      }
      const offset = fill_element_offsets[i]
      total_count += count
      if (run_count == 0) {
        run_offset = offset
        run_count = count
      } else if (offset == run_offset + run_count) {
        run_count += count
      } else {
        runs.push(run_offset, run_count)
        run_offset = offset
        run_count = count
      }
    }
    if (run_count > 0) {
      runs.push(run_offset, run_count)
    }

    const nruns = runs.length / 2
    if (nruns == 0) {
      return
    }

    if (nruns <= MAX_FILL_RUNS || main_gl._element_data == null) {
      const elements = main_gl._elements!
      for (let r = 0, n = runs.length; r < n; r += 2) {
        this._emit_fill(main_gl, elements, runs[r], runs[r + 1], canvas_size, pixel_ratio)
      }
      return
    }

    const elem_data = main_gl._element_data
    if (this._draw_elem_array == null || this._draw_elem_array.length < total_count) {
      this._draw_elem_array = new Uint32Array(total_count)
    }
    let dst = 0
    for (let r = 0, n = runs.length; r < n; r += 2) {
      const off = runs[r]
      const cnt = runs[r + 1]
      this._draw_elem_array.set(elem_data.subarray(off, off + cnt), dst)
      dst += cnt
    }
    const data = this._draw_elem_array.subarray(0, total_count)
    if (this._draw_elements == null) {
      this._draw_elements = this._own(this.regl_wrapper.elements({
        usage: "dynamic",
        primitive: "triangles",
        data,
        type: "uint32",
      }))
    } else {
      this._draw_elements({
        primitive: "triangles",
        data,
        type: "uint32",
      })
    }
    this._emit_fill(main_gl, this._draw_elements, 0, total_count, canvas_size, pixel_ratio)
  }

  private _draw_strokes(
    indices: Int32Array,
    main_gl: PatchesGL,
    poly_data: PolygonData,
    canvas_size: [number, number],
    pixel_ratio: number,
  ): void {
    const clip = this.regl_wrapper.scissor
    const clip_x = clip.x ?? 0
    const clip_y = clip.y ?? 0
    const clip_w = clip.width ?? 0
    const clip_h = clip.height ?? 0
    if (clip_w == 0 || clip_h == 0) {
      return
    }

    const {line_rings, poly_bboxes, poly_miter_factors} = poly_data
    const npoly = line_rings.length
    const lw_scalar = this._linewidth.is_scalar_value
    const lw_arr = this._linewidth.get_array()
    const join_scalar = this._line_join.is_scalar_value
    const join_arr = this._line_join.get_array()
    const [pan_x, pan_y] = main_gl._pan_offset
    const aa = LINE_AA_WIDTH / pixel_ratio
    const grid = stroke_grid ??= new Int32Array(STROKE_GRID_SIZE)
    grid.fill(-1)

    let global_layer = -1
    let max_layer = -1
    const layer_polys: number[][] = []
    const layer_bounds: number[] = [] // [x0, y0, x1, y1, ...]

    for (const i of indices) {
      if (i >= npoly) {
        continue
      }
      const rings = line_rings[i]
      if (rings.length == 0) {
        continue
      }

      const lw = lw_scalar ? lw_arr[0] : lw_arr[i]
      const join = join_scalar ? join_arr[0] : join_arr[i]
      const halfwidth = 0.5 * (max(lw, 1.0) + aa)
      const padding = halfwidth * (join == join_lookup.miter ? poly_miter_factors[i] : SQRT2) + 0.5
      const b_off = 4 * i
      const scissor = this.regl_wrapper.scissor_for_bbox(
        poly_bboxes[b_off] + pan_x, poly_bboxes[b_off + 1] + pan_y,
        poly_bboxes[b_off + 2] + pan_x, poly_bboxes[b_off + 3] + pan_y,
        padding, pixel_ratio,
      )
      const sw = scissor.width ?? 0
      const sh = scissor.height ?? 0
      if (sw == 0 || sh == 0) {
        continue
      }

      const sx0 = scissor.x!
      const sy0 = scissor.y!
      const sx1 = sx0 + sw
      const sy1 = sy0 + sh

      const cx0 = min(STROKE_GRID_DIM - 1, max(0, floor(((sx0 - clip_x) * STROKE_GRID_DIM) / clip_w)))
      const cx1 = min(STROKE_GRID_DIM - 1, max(0, floor(((sx1 - 1 - clip_x) * STROKE_GRID_DIM) / clip_w)))
      const cy0 = min(STROKE_GRID_DIM - 1, max(0, floor(((sy0 - clip_y) * STROKE_GRID_DIM) / clip_h)))
      const cy1 = min(STROKE_GRID_DIM - 1, max(0, floor(((sy1 - 1 - clip_y) * STROKE_GRID_DIM) / clip_h)))
      const cell_count = (cx1 - cx0 + 1) * (cy1 - cy0 + 1)

      let layer: number
      if (cell_count > STROKE_GRID_LARGE_THRESHOLD) {
        layer = max_layer + 1
        global_layer = layer
        max_layer = layer
      } else {
        layer = global_layer + 1
        for (let cy = cy0; cy <= cy1; cy++) {
          const row = cy * STROKE_GRID_DIM
          for (let cx = cx0; cx <= cx1; cx++) {
            const cell_layer = grid[row + cx] + 1
            if (cell_layer > layer) {
              layer = cell_layer
            }
          }
        }
        for (let cy = cy0; cy <= cy1; cy++) {
          const row = cy * STROKE_GRID_DIM
          for (let cx = cx0; cx <= cx1; cx++) {
            grid[row + cx] = layer
          }
        }
        if (layer > max_layer) {
          max_layer = layer
        }
      }

      if (layer >= layer_polys.length) {
        layer_polys.push([i])
        layer_bounds.push(sx0, sy0, sx1, sy1)
      } else {
        layer_polys[layer].push(i)
        const lb_off = 4 * layer
        if (sx0 < layer_bounds[lb_off]) {
          layer_bounds[lb_off] = sx0
        }
        if (sy0 < layer_bounds[lb_off + 1]) {
          layer_bounds[lb_off + 1] = sy0
        }
        if (sx1 > layer_bounds[lb_off + 2]) {
          layer_bounds[lb_off + 2] = sx1
        }
        if (sy1 > layer_bounds[lb_off + 3]) {
          layer_bounds[lb_off + 3] = sy1
        }
      }
    }

    if (max_layer < 0) {
      return
    }

    // Group polygons within each layer by dash texture (solid = null).
    // Since polygons in a layer do not overlap, sub-batch order does not matter.
    type PackedGroup = {dash_tex: Texture2D | null, polys: number[]}
    const layer_groups: PackedGroup[][] = new Array(max_layer + 1)
    let total_point_floats = 0
    let total_slots = 0
    let any_dashed = false

    for (let l = 0; l <= max_layer; l++) {
      const polys = layer_polys[l]
      let groups: PackedGroup[]
      if (!this._is_dashed) {
        groups = [{dash_tex: null, polys}]
      } else {
        const by_tex = new Map<Texture2D | null, number[]>()
        for (const i of polys) {
          const dash_i = min(i, this._dash_tex.length - 1)
          const tex = this._dash_tex[dash_i] ?? null
          let list = by_tex.get(tex)
          if (list == null) {
            list = []
            by_tex.set(tex, list)
          }
          list.push(i)
        }
        groups = []
        for (const [dash_tex, group_polys] of by_tex) {
          if (dash_tex != null) {
            any_dashed = true
          }
          groups.push({dash_tex, polys: group_polys})
        }
      }
      layer_groups[l] = groups

      for (const group of groups) {
        let group_slots = 0
        let has_ring = false
        for (const i of group.polys) {
          for (const ring of line_rings[i]) {
            if (ring.nline < 2) {
              continue
            }
            total_point_floats += ring.points.length
            // Each ring except the last in a batch reserves 3 dummy separator slots
            group_slots += ring.nline + 2
            has_ring = true
          }
        }
        if (has_ring) {
          total_slots += group_slots - 3
        }
      }
    }

    if (total_slots == 0) {
      return
    }

    const lc_scalar = this._line_color.is_scalar_value
    const lcap_scalar = this._line_cap.is_scalar_value
    const ljoin_scalar = this._line_join.is_scalar_value
    const dti_scalar = !any_dashed || this._dash_tex_info!.is_scalar_value
    const ds_scalar = !any_dashed || this._dash_scale!.is_scalar_value
    const do_scalar = !any_dashed || this._dash_offset!.is_scalar_value

    this._stroke_points_buf ??= this._own(new Float32Buffer(this.regl_wrapper, 2))
    const pts_arr = this._stroke_points_buf.get_sized_array(total_point_floats)

    this._stroke_show_buf ??= this._own(new Uint8Buffer(this.regl_wrapper))
    const show_arr = this._stroke_show_buf.get_sized_array(total_slots)

    const lsf_arr = any_dashed ? (this._stroke_length_buf ??= this._own(new Float32Buffer(this.regl_wrapper))).get_sized_array(total_slots) : null
    const pv_lw = !lw_scalar ? (this._stroke_lw_buf ??= this._own(new Float32Buffer(this.regl_wrapper))).get_sized_array(total_slots) : null
    const pv_lc = !lc_scalar ? (this._stroke_lc_buf ??= this._own(new NormalizedUint8Buffer(this.regl_wrapper, 4))).get_sized_array(total_slots * 4) : null
    const pv_lcap = !lcap_scalar ? (this._stroke_lcap_buf ??= this._own(new Uint8Buffer(this.regl_wrapper))).get_sized_array(total_slots) : null
    const pv_ljoin = !ljoin_scalar ? (this._stroke_ljoin_buf ??= this._own(new Uint8Buffer(this.regl_wrapper))).get_sized_array(total_slots) : null
    const pv_dti = !dti_scalar ? (this._stroke_dti_buf ??= this._own(new Float32Buffer(this.regl_wrapper, 4))).get_sized_array(total_slots * 4) : null
    const pv_ds = !ds_scalar ? (this._stroke_ds_buf ??= this._own(new Float32Buffer(this.regl_wrapper))).get_sized_array(total_slots) : null
    const pv_do = !do_scalar ? (this._stroke_do_buf ??= this._own(new Float32Buffer(this.regl_wrapper))).get_sized_array(total_slots) : null

    const src_lc = this._line_color.get_array()
    const src_lcap = this._line_cap.get_array()
    const src_ljoin = this._line_join.get_array()
    const src_dti = any_dashed ? this._dash_tex_info!.get_array() : null
    const src_ds = any_dashed ? this._dash_scale!.get_array() : null
    const src_do = any_dashed ? this._dash_offset!.get_array() : null

    const layers: StrokeLayer[] = []
    let pt_off = 0
    let seg_off = 0

    for (let l = 0; l <= max_layer; l++) {
      const batches: StrokeBatch[] = []
      for (const group of layer_groups[l]) {
        const batch_pt_off = pt_off
        const batch_seg_off = seg_off
        const is_group_dashed = group.dash_tex != null
        let first_ring = true

        for (const i of group.polys) {
          const rings = line_rings[i]
          const lw_i = pv_lw != null ? lw_arr[i] : 0
          const lc_off = pv_lc != null ? 4 * i : 0
          const lc0 = pv_lc != null ? src_lc[lc_off] : 0
          const lc1 = pv_lc != null ? src_lc[lc_off + 1] : 0
          const lc2 = pv_lc != null ? src_lc[lc_off + 2] : 0
          const lc3 = pv_lc != null ? src_lc[lc_off + 3] : 0
          const lcap_i = pv_lcap != null ? src_lcap[i] : 0
          const ljoin_i = pv_ljoin != null ? src_ljoin[i] : 0
          const dti_off = is_group_dashed && pv_dti != null ? 4 * i : 0
          const dti0 = is_group_dashed && pv_dti != null ? src_dti![dti_off] : 0
          const dti1 = is_group_dashed && pv_dti != null ? src_dti![dti_off + 1] : 0
          const dti2 = is_group_dashed && pv_dti != null ? src_dti![dti_off + 2] : 0
          const dti3 = is_group_dashed && pv_dti != null ? src_dti![dti_off + 3] : 0
          const ds_i = is_group_dashed && pv_ds != null ? src_ds![i] : 0
          const do_i = is_group_dashed && pv_do != null ? src_do![i] : 0

          for (const ring of rings) {
            if (ring.nline < 2) {
              continue
            }
            if (!first_ring) {
              show_arr[seg_off] = 0
              show_arr[seg_off + 1] = 0
              show_arr[seg_off + 2] = 0
              seg_off += 3
            }
            first_ring = false

            pts_arr.set(ring.points, pt_off)
            pt_off += ring.points.length

            const nseg = ring.nline - 1
            show_arr.fill(1, seg_off, seg_off + nseg)

            if (is_group_dashed && lsf_arr != null) {
              lsf_arr.set(ring.length_so_far, seg_off)
              if (pv_dti != null) {
                for (let k = seg_off, end = seg_off + nseg; k < end; k++) {
                  const o = 4 * k
                  pv_dti[o] = dti0
                  pv_dti[o + 1] = dti1
                  pv_dti[o + 2] = dti2
                  pv_dti[o + 3] = dti3
                }
              }
              if (pv_ds != null) {
                pv_ds.fill(ds_i, seg_off, seg_off + nseg)
              }
              if (pv_do != null) {
                pv_do.fill(do_i, seg_off, seg_off + nseg)
              }
            }
            if (pv_lw != null) {
              pv_lw.fill(lw_i, seg_off, seg_off + nseg)
            }
            if (pv_lc != null) {
              for (let k = seg_off, end = seg_off + nseg; k < end; k++) {
                const o = 4 * k
                pv_lc[o] = lc0
                pv_lc[o + 1] = lc1
                pv_lc[o + 2] = lc2
                pv_lc[o + 3] = lc3
              }
            }
            if (pv_lcap != null) {
              pv_lcap.fill(lcap_i, seg_off, seg_off + nseg)
            }
            if (pv_ljoin != null) {
              pv_ljoin.fill(ljoin_i, seg_off, seg_off + nseg)
            }

            seg_off += nseg
          }
        }

        const nsegments = seg_off - batch_seg_off
        if (nsegments > 0) {
          batches.push({
            dash_tex: group.dash_tex,
            point_offset: batch_pt_off,
            segment_offset: batch_seg_off,
            nsegments,
          })
        }
      }

      if (batches.length > 0) {
        const lb_off = 4 * l
        layers.push({
          x0: layer_bounds[lb_off],
          y0: layer_bounds[lb_off + 1],
          x1: layer_bounds[lb_off + 2],
          y1: layer_bounds[lb_off + 3],
          batches,
        })
      }
    }

    // Upload all packed stroke buffers once per frame
    this._stroke_points_buf.update()
    this._stroke_show_buf.update()
    if (lsf_arr != null) {
      this._stroke_length_buf!.update()
    }
    if (pv_lw != null) {
      this._stroke_lw_buf!.update()
    }
    if (pv_lc != null) {
      this._stroke_lc_buf!.update()
    }
    if (pv_lcap != null) {
      this._stroke_lcap_buf!.update()
    }
    if (pv_ljoin != null) {
      this._stroke_ljoin_buf!.update()
    }
    if (pv_dti != null) {
      this._stroke_dti_buf!.update()
    }
    if (pv_ds != null) {
      this._stroke_ds_buf!.update()
    }
    if (pv_do != null) {
      this._stroke_do_buf!.update()
    }

    const linewidth_buf = pv_lw != null ? this._stroke_lw_buf! : this._linewidth
    const line_color_buf = pv_lc != null ? this._stroke_lc_buf! : this._line_color
    const line_cap_buf = pv_lcap != null ? this._stroke_lcap_buf! : this._line_cap
    const line_join_buf = pv_ljoin != null ? this._stroke_ljoin_buf! : this._line_join
    const dti_buf = pv_dti != null ? this._stroke_dti_buf! : this._dash_tex_info
    const ds_buf = pv_ds != null ? this._stroke_ds_buf! : this._dash_scale
    const do_buf = pv_do != null ? this._stroke_do_buf! : this._dash_offset

    const [framebuffer, tex] = this.regl_wrapper.framebuffer_and_texture
    const {viewport} = this.regl_wrapper
    const antialias = LINE_AA_WIDTH / pixel_ratio

    for (const layer of layers) {
      const scissor: BoundingBox = {
        x: layer.x0,
        y: layer.y0,
        width: layer.x1 - layer.x0,
        height: layer.y1 - layer.y0,
      }
      this.regl_wrapper.clear_framebuffer(framebuffer, scissor)

      for (const batch of layer.batches) {
        const solid_props: RingStrokeGlyphProps = {
          scissor,
          viewport,
          canvas_size,
          antialias,
          miter_limit: LINE_MITER_LIMIT,
          points: this._stroke_points_buf,
          show: this._stroke_show_buf,
          nsegments: batch.nsegments,
          linewidth: linewidth_buf,
          line_color: line_color_buf,
          line_cap: line_cap_buf,
          line_join: line_join_buf,
          framebuffer,
          point_offset: batch.point_offset,
          segment_offset: batch.segment_offset,
          pan_offset: main_gl._pan_offset,
        }

        if (batch.dash_tex != null) {
          const dashed_props: RingDashStrokeGlyphProps = {
            ...solid_props,
            length_so_far: this._stroke_length_buf!,
            dash_tex: batch.dash_tex,
            dash_tex_info: dti_buf!,
            dash_scale: ds_buf!,
            dash_offset: do_buf!,
          }
          this.regl_wrapper.dashed_rings()(dashed_props)
        } else {
          this.regl_wrapper.solid_rings()(solid_props)
        }
      }

      const accumulate_props: AccumulateProps = {
        scissor,
        viewport,
        framebuffer_tex: tex,
      }
      this.regl_wrapper.accumulate()(accumulate_props)
    }
  }

  private _linear_transform(): LinearTransform | null {
    const {coordinates} = this.glyph.renderer
    if (!coordinates.is_separable) {
      return null
    }
    const [x_scale, y_scale] = coordinates.scales
    if (!(x_scale instanceof LinearScale) || x_scale.constructor != LinearScale ||
        !(y_scale instanceof LinearScale) || y_scale.constructor != LinearScale) {
      return null
    }
    const x_start = x_scale.source_range.start
    const x_end = x_scale.source_range.end
    const y_start = y_scale.source_range.start
    const y_end = y_scale.source_range.end
    const [ax, bx] = LinearScale.linear_compute(x_start, x_end, x_scale.target_range.start, x_scale.target_range.end)
    const [ay, by] = LinearScale.linear_compute(y_start, y_end, y_scale.target_range.start, y_scale.target_range.end)
    if (!isFinite(ax + bx + ay + by + x_start + x_end + y_start + y_end)) {
      return null
    }
    return {ax, bx, ay, by, x_start, x_end, y_start, y_end}
  }

  _set_data(data_changed: boolean = true): void {
    const npoly = this.glyph.data_size
    const {scales} = this.glyph.renderer.coordinates
    // Changing scale types is not an affine remapping of cached intersections.
    const scales_changed = scales.some((scale, i) => scale !== this._topology_scales?.[i])

    // Pure pans on linear scales only shift vertices by a constant screen-space
    // offset; reuse all cached geometry and GPU buffers via u_offset.
    if (!data_changed && !scales_changed && this._poly_data != null && this._base_transform != null &&
        this._poly_data.line_rings.length == npoly) {
      const current = this._linear_transform()
      const base = this._base_transform
      if (current != null) {
        const span_x = abs(current.x_end - current.x_start)
        const span_y = abs(current.y_end - current.y_start)
        if (span_x > 0 && span_y > 0 &&
            abs(current.ax - base.ax) * span_x <= 1e-4 &&
            abs(current.ay - base.ay) * span_y <= 1e-4) {
          const cx = 0.5 * (current.x_start + current.x_end)
          const cy = 0.5 * (current.y_start + current.y_end)
          const dx = (current.ax - base.ax) * cx + (current.bx - base.bx)
          const dy = (current.ay - base.ay) * cy + (current.by - base.by)
          if (abs(dx) < MAX_PAN_OFFSET && abs(dy) < MAX_PAN_OFFSET) {
            this._pan_offset[0] = dx
            this._pan_offset[1] = dy
            return
          }
        }
      }
    }

    this._pan_offset[0] = 0
    this._pan_offset[1] = 0
    this._base_transform = this._linear_transform()
    this._topology_scales = scales
    const topology_changed = data_changed || scales_changed || this._topology == null || this._topology.length != npoly
    let elements_changed = topology_changed
    if (topology_changed) {
      this._topology = new Array(npoly).fill(null)
    }

    // Pass 1: triangulate each polygon, generate skirt geometry, and tally total sizes.
    // Resolve crossings and overlaps within each polygon using the even-odd rule.
    type PolyResult = {
      groups: SkirtGeometry[]
      all_rings: number[][]  // all original rings for line rendering
    }
    const per_poly: (PolyResult | null)[] = new Array(npoly)
    const fill_nvertices = new Array<number>(npoly)
    const fill_element_offsets = new Array<number>(npoly)
    const fill_element_counts = new Array<number>(npoly)
    const line_rings: RingLineData[][] = new Array(npoly)
    const poly_bboxes = new Float64Array(4 * npoly)
    const poly_miter_factors = new Float32Array(npoly)
    const active_topology: string[] = []

    let total_coords = 0
    let total_elements = 0

    for (let i = 0; i < npoly; i++) {
      const rings = split_rings(this.glyph.sxs.get(i), this.glyph.sys.get(i))

      line_rings[i] = []

      if (rings.length > 0) {
        let topology = this._topology![i]
        if (topology_changed || topology == null || !topology.matches(rings)) {
          elements_changed = true
          topology = try_create_polygon_topology(rings)
          this._topology![i] = topology
        }
        const group_results = topology?.geometries(rings) ?? []
        active_topology.push(group_results.map((geom) => `${geom.nvertices}:${geom.indices.length}`).join(","))

        let poly_nvertices = 0
        let poly_elements = 0

        for (const geom of group_results) {
          poly_nvertices += geom.nvertices
          poly_elements += geom.indices.length
        }

        per_poly[i] = {groups: group_results, all_rings: rings}
        fill_nvertices[i] = poly_nvertices
        fill_element_offsets[i] = total_elements
        fill_element_counts[i] = poly_elements
        total_coords += poly_nvertices * 2
        total_elements += poly_elements
      } else {
        active_topology.push("")
        if (data_changed) {
          this._topology![i] = null
        }
        per_poly[i] = null
        fill_nvertices[i] = 0
        fill_element_offsets[i] = total_elements
        fill_element_counts[i] = 0
      }
    }

    // Pass 2: copy per-polygon results directly into destination buffers.
    const total_vertices = total_coords / 2
    this._positions ??= this._own(new Float32Buffer(this.regl_wrapper, 2))
    const pos_array = this._positions.get_sized_array(total_coords)

    this._edge_distance ??= this._own(new Float32Buffer(this.regl_wrapper))
    const ed_array = this._edge_distance.get_sized_array(total_vertices)

    const elements_signature = active_topology.join(";")
    elements_changed ||= elements_signature != this._elements_signature
    const elem_array = elements_changed || this._elements == null ? new Uint32Array(total_elements) : null
    let pos_offset = 0
    let ed_offset = 0
    let elem_offset = 0
    let vertex_offset = 0

    for (let i = 0; i < npoly; i++) {
      const result = per_poly[i]
      if (result == null) {
        continue
      }

      const {groups, all_rings} = result

      for (const geom of groups) {
        pos_array.set(geom.positions, pos_offset)
        pos_offset += geom.positions.length

        ed_array.set(geom.edge_distance, ed_offset)
        ed_offset += geom.edge_distance.length

        // Offset indices by vertex_offset for merged buffer
        if (elem_array != null) {
          for (let j = 0, n = geom.indices.length; j < n; j++) {
            elem_array[elem_offset + j] = geom.indices[j] + vertex_offset
          }
        }
        elem_offset += geom.indices.length
        vertex_offset += geom.nvertices
      }

      // Build line data, tight bbox, and max miter factor for all rings
      const ring_line_data: RingLineData[] = []
      let bx0 = Infinity
      let by0 = Infinity
      let bx1 = -Infinity
      let by1 = -Infinity
      let max_miter = 1.0
      for (const ring of all_rings) {
        const data = build_line_from_ring(ring)
        if (data.nline > 0) {
          ring_line_data.push(data)
          for (let j = 0, n = ring.length; j < n; j += 2) {
            const x = ring[j]
            const y = ring[j + 1]
            if (x < bx0) {
              bx0 = x
            }
            if (x > bx1) {
              bx1 = x
            }
            if (y < by0) {
              by0 = y
            }
            if (y > by1) {
              by1 = y
            }
          }
          const nline = data.nline
          if (max_miter < LINE_MITER_LIMIT && nline >= 2) {
            const pts = data.points
            for (let k = 1; k < nline; k++) {
              const px = pts[2 * (k - 1)], py = pts[2 * (k - 1) + 1]
              const cx = pts[2 * k], cy = pts[2 * k + 1]
              const nx = pts[2 * (k + 1)], ny = pts[2 * (k + 1) + 1]
              const v0x = cx - px, v0y = cy - py
              const v1x = nx - cx, v1y = ny - cy
              const l0 = sqrt(v0x * v0x + v0y * v0y)
              const l1 = sqrt(v1x * v1x + v1y * v1y)
              if (l0 < 1e-6 || l1 < 1e-6) {
                max_miter = LINE_MITER_LIMIT
                break
              }
              const cos_turn = (v0x * v1x + v0y * v1y) / (l0 * l1)
              const cos_half_sqr = 0.5 * (1 + cos_turn)
              if (cos_half_sqr <= MITER_LIMIT_INV_SQR) {
                max_miter = LINE_MITER_LIMIT
                break
              }
              const inv_cos = 1 / sqrt(cos_half_sqr)
              if (inv_cos > max_miter) {
                max_miter = inv_cos
              }
            }
          }
        }
      }
      line_rings[i] = ring_line_data
      const b_off = 4 * i
      poly_bboxes[b_off] = bx0
      poly_bboxes[b_off + 1] = by0
      poly_bboxes[b_off + 2] = bx1
      poly_bboxes[b_off + 3] = by1
      poly_miter_factors[i] = max_miter
    }

    this._poly_data = {
      line_rings,
      poly_bboxes,
      poly_miter_factors,
      fill_nvertices,
      fill_element_offsets,
      fill_element_counts,
    }

    this._positions.update()
    this._edge_distance.update()

    // Upload merged element buffer
    this._total_element_count = total_elements
    if (elem_array != null) {
      this._release(this._elements)
      if (total_elements > 0) {
        this._element_data = elem_array
        this._elements = this._own(this.regl_wrapper.elements({
          usage: "static",
          primitive: "triangles",
          data: elem_array,
          type: "uint32",
        }))
      } else {
        this._element_data = null
        this._elements = null
      }
    }
    this._elements_signature = elements_signature
  }

  private _set_visuals(): void {
    const fill_visuals = this.glyph.visuals.fill
    this._fill_color.set_from_color(fill_visuals.fill_color, fill_visuals.fill_alpha)

    const line_visuals = this.glyph.visuals.line
    this._line_color.set_from_color(line_visuals.line_color, line_visuals.line_alpha)
    this._linewidth.set_from_prop(line_visuals.line_width)
    this._line_cap.set_from_line_cap(line_visuals.line_cap)
    this._line_join.set_from_line_join(line_visuals.line_join)

    // Dash detection
    const {line_dash} = line_visuals
    const n = line_dash.is_Scalar() ? 1 : line_dash.length
    const patterns = new Array<number[]>(n)
    this._is_dashed = false
    for (let i = 0; i < n; i++) {
      const pattern = normalize_dash_pattern(resolve_line_dash(line_dash.get(i)))
      patterns[i] = pattern
      this._is_dashed ||= pattern.length != 0
    }
    this._dash_tex = []

    if (this._is_dashed) {
      this._dash_offset ??= this._own(new Float32Buffer(this.regl_wrapper))
      this._dash_offset.set_from_prop(line_visuals.line_dash_offset)

      this._dash_tex_info ??= this._own(new Float32Buffer(this.regl_wrapper, 4))
      const dash_tex_info = this._dash_tex_info.get_sized_array(4*n)

      this._dash_scale ??= this._own(new Float32Buffer(this.regl_wrapper))
      const dash_scale = this._dash_scale.get_sized_array(n)

      for (let i = 0; i < n; i++) {
        const arr = patterns[i]
        if (arr.length > 0) {
          const [tex_info, tex, scale] = this.regl_wrapper.get_dash(arr)
          this._dash_tex.push(tex)
          for (let j = 0; j < 4; j++) {
            dash_tex_info[4*i + j] = tex_info[j]
          }
          dash_scale[i] = scale
        } else {
          this._dash_tex.push(null)
          dash_tex_info.fill(0, 4*i, 4*(i+1))
          dash_scale[i] = 0
        }
      }

      // Mark scalar so that to_attribute_config_nested always uses offset 0,
      // consistent with line_offset: 0 in the draw call.
      const dash_is_scalar = line_dash.is_Scalar()
      this._dash_tex_info.update(dash_is_scalar)
      this._dash_scale.update(dash_is_scalar)
    }

    const hatch_visuals = this.glyph.visuals.hatch
    this._have_hatch = hatch_visuals.doit
    if (this._have_hatch) {
      this._hatch_patterns.set_from_hatch_pattern(hatch_visuals.hatch_pattern as p.Uniform<HatchPattern>)
      this._hatch_scales.set_from_prop(hatch_visuals.hatch_scale)
      this._hatch_weights.set_from_prop(hatch_visuals.hatch_weight)
      this._hatch_rgba.set_from_color(hatch_visuals.hatch_color, hatch_visuals.hatch_alpha)
    }
  }

}
