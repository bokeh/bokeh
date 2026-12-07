import type {Transform} from "./base"
import type {BaseLineVisuals} from "./base_line"
import {Float32Buffer, Uint8Buffer} from "./buffer"
import type {ReglWrapper} from "./regl_wrap"
import {SingleLineGL} from "./single_line"
import type {StepView} from "../step"
import {assert, unreachable} from "core/util/assert"

export class StepGL extends SingleLineGL {
  constructor(regl_wrapper: ReglWrapper, override readonly glyph: StepView) {
    super(regl_wrapper, glyph)
  }

  override draw(indices: Int32Array, main_glyph: StepView, transform: Transform): void {
    this._draw_impl(indices, transform, main_glyph.glglyph!)
  }

  protected override _get_show_buffer(indices: Int32Array, main_gl_glyph: StepGL): Uint8Buffer {
    const main_show: Uint8Buffer = main_gl_glyph._show!
    let show = main_show

    const mode = this.glyph.model.mode
    const n = main_show.length
    const {pad_before, pad_after} = this.glyph.model
    const num_pad_points = (pad_before != 0 ? 1 : 0) + (pad_after != 0 ? 1 : 0)
    const nstep_points = n - 1 - num_pad_points
    const expected_full_length = mode == "center" ? (nstep_points + 2)/3 : (nstep_points + 1)/2

    if (indices.length != expected_full_length) {
      const main_show_array = main_show.get_sized_array(n)   // equal to npoints+1

      if (this._show == null) {
        this._show = new Uint8Buffer(this.regl_wrapper)
      }
      const show_array = this._show.get_sized_array(n)
      show_array.fill(0)

      const offset = mode == "center" ? 1 : 0
      const idx_offset = pad_before != 0 ? 1 : 0

      if (indices.length > 1) {
        for (let k = 0, n_k = indices.length; k < n_k; k++) {
          const i = indices[k]
          const inext = indices[k+1]
          const idx = i*(2+offset)+1 + idx_offset
          if (i == inext-1) {
            show_array[idx] = main_show_array[idx]
            show_array[idx+1] = main_show_array[idx+1]
            show_array[idx+1+offset] = main_show_array[idx+1+offset]
          }
        }
      }

      this._show.update()
      show = this._show
    }

    return show
  }

  protected override _get_visuals(): BaseLineVisuals {
    return this.glyph.visuals.line
  }

  protected override _set_data_points(): Float32Array {
    const sx = this.glyph.sx
    const sy = this.glyph.sy
    const mode = this.glyph.model.mode
    const {pad_before, pad_after} = this.glyph.model

    const npoints = sx.length

    const is_closed = (npoints > 2 && sx[0] == sx[npoints-1] && sy[0] == sy[npoints-1] &&
                       isFinite(sx[0]) && isFinite(sy[0]))

    const nstep_points = mode == "center" ? 3*npoints-2 : 2*npoints-1
    const total_points = nstep_points + (pad_before != 0 ? 1 : 0) + (pad_after != 0 ? 1 : 0)

    if (this._points == null) {
      this._points = new Float32Buffer(this.regl_wrapper)
    }
    const points_array = this._points.get_sized_array((total_points+2)*2)

    // WebGL renderer needs just one of (x, y) coordinates of inserted step points
    // to be NaN for it to be rendered correctly.
    let j = 2

    if (pad_before != 0) {
      const pad_sx = this.glyph.renderer.xscale.s_compute(this.glyph.x[0] - pad_before)
      points_array[j++] = pad_sx
      points_array[j++] = sy[0]
    }

    let is_finite = isFinite(sx[0] + sy[0])
    points_array[j++] = is_finite ? sx[0] : NaN
    points_array[j++] = sy[0]

    for (let i = 0; i < npoints-1; i++) {
      const sx_i = sx[i]
      const sy_i = sy[i]
      const sx_next = sx[i+1]
      const sy_next = sy[i+1]
      const next_finite = isFinite(sx_next + sy_next)
      switch (mode) {
        case "before":
          points_array[j++] = is_finite && next_finite ? sx_i : NaN
          points_array[j++] = sy_next
          points_array[j++] = next_finite ? sx_next : NaN
          points_array[j++] = sy_next
          break
        case "after":
          points_array[j++] = is_finite && next_finite ? sx_next : NaN
          points_array[j++] = sy_i
          points_array[j++] = next_finite ? sx_next : NaN
          points_array[j++] = sy_next
          break
        case "center":
          if (is_finite && next_finite) {
            const midx = (sx_i + sx_next)/2
            points_array[j++] = midx
            points_array[j++] = sy_i
            points_array[j++] = midx
            points_array[j++] = sy_next
            points_array[j++] = sx_next
            points_array[j++] = sy_next
          } else {
            points_array[j++] = is_finite ? sx_i : NaN
            points_array[j++] = sy_i
            points_array[j++] = NaN
            points_array[j++] = NaN
            points_array[j++] = next_finite ? sx_next : NaN
            points_array[j++] = sy_next
          }
          break
        default:
          unreachable()
      }
      is_finite = next_finite
    }

    if (pad_after != 0) {
      const pad_sx = this.glyph.renderer.xscale.s_compute(this.glyph.x[npoints - 1] + pad_after)
      points_array[j++] = pad_sx
      points_array[j++] = sy[npoints - 1]
    }
    assert(j == total_points * 2 + 2)

    if (is_closed) {
      points_array[0] = points_array[2*total_points-2]  // Last but one point.
      points_array[1] = points_array[2*total_points-1]
      points_array[2*total_points+2] = points_array[4]  // Second point.
      points_array[2*total_points+3] = points_array[5]
    } else {
      // These are never used by the WebGL shaders, but setting to zero anyway.
      points_array[0] = 0.0
      points_array[1] = 0.0
      points_array[2*total_points+2] = 0.0
      points_array[2*total_points+3] = 0.0
    }

    this._points.update()

    return points_array
  }
}
