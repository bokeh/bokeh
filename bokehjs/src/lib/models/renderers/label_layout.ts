import type {TextBox} from "core/graphics"
import type {Color} from "core/types"
import {trace_rect} from "core/util/canvas"
import type {Context2d} from "core/util/canvas"
import {color2css} from "core/util/color"

export function upright_angle(angle: number): number {
  return angle > Math.PI/2 ? angle - Math.PI : angle < -Math.PI/2 ? angle + Math.PI : angle
}

export function paint_label(ctx: Context2d, box: TextBox, color: Color | null, alpha: number, padding: number): void {
  if (color != null && alpha != 0) {
    ctx.save()
    ctx.beginPath()
    trace_rect(ctx, box.rect(padding))
    ctx.fillStyle = color2css(color, alpha)
    ctx.fill()
    ctx.restore()
  }
  box.paint(ctx)
}
