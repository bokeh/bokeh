import type {uint8, uint32, Color, Arrayable} from "../types"
import {named_colors, is_named_color} from "./svg_colors"
import {clamp} from "./math"
import {isInteger, isString, isArray} from "./types"
import {is_NDArray} from "./ndarray"

const {round, sqrt} = Math

export function byte(v: number): uint8 {
  return clamp(round(v), 0, 255)
}

export type RGBA = [R: uint8, G: uint8, B: uint8, A: uint8]
export type RGBAf = [r: uint8, g: uint8, b: uint8, a: number]

export function transparent(): RGBA {
  return [0, 0, 0, 0]
}

export function encode_rgba([r, g, b, a]: RGBA): uint32 {
  return r << 24 | g << 16 | b << 8 | a
}

export function decode_rgba(rgba: uint32): RGBA {
  const r = (rgba >> 24) & 0xff
  const g = (rgba >> 16) & 0xff
  const b = (rgba >>  8) & 0xff
  const a =  rgba        & 0xff
  return [r, g, b, a]
}

export function color2rgba(color: Color | null, alpha: number = 1.0): RGBA {
  const [r, g, b, a] = (() => {
    if (color == null) {
      return transparent()
    } else if (isInteger(color)) {
      return decode_rgba(color)
    } else if (isString(color)) {
      const [r, g, b, a] = css4_parse(color) ?? transparent()
      return [r, g, b, byte(a*255)]
    } else {
      if (color.length == 2) {
        const [name, alpha] = color
        return color2rgba(name, alpha)
      } else {
        const [r, g, b, a=1.0] = color
        return [r, g, b, byte(a*255)]
      }
    }
  })()

  return [r, g, b, byte(alpha*a)]
}

const _hex_table: {[key: number]: string} = {
  0: "0", 1: "1", 2: "2", 3: "3", 4: "4", 5: "5", 6: "6", 7: "7", 8: "8", 9: "9",
  10: "a", 11: "b", 12: "c", 13: "d", 14: "e", 15: "f",
}

function hex(v: uint8): string {
  return _hex_table[v >> 4] + _hex_table[v & 0xf]
}

export function rgba2css([r, g, b, a]: RGBA): string {
  const alpha = a == 255 ? "" : ` / ${a/255}`
  return `rgb(${r} ${g} ${b}${alpha})`
}

export function color2css(color: Color | null, alpha?: number): string {
  if (isString(color) && (alpha == null || alpha == 1.0)) {
    return color // passthrough to persist color in its original form
  } else {
    const [r, g, b, a] = color2rgba(color, alpha)
    return rgba2css([r, g, b, a])
  }
}

export function color2hex(color: Color | null, alpha?: number): string {
  const [r, g, b, a] = color2rgba(color, alpha)
  const rgb = `#${hex(r)}${hex(g)}${hex(b)}`
  return a == 255 ? rgb : `${rgb}${hex(a)}`
}

export function color2hexrgb(color: Color | null): string {
  const [r, g, b] = color2rgba(color)
  return `#${hex(r)}${hex(g)}${hex(b)}`
}

/*
let _last_color = "transparent"
let _last_alpha = 1.0
let _last_rgba = transparent()

export function _color2rgba(color: string | null, alpha: number = 1.0): RGBA {
  if (color == _last_color && alpha == _last_alpha)
    return [..._last_rgba]

  const [r, g, b, a] = parsed
  const rgba: RGBA = [r, g, b, a == 255 ? byte(alpha*255) : a]
  _last_color = color
  _last_alpha = alpha
  _last_rgba = rgba
  return rgba
}
*/

// Keep channel tokens disjoint from the alpha separator to avoid backtracking.
const rgb_modern = /^rgba?\(\s*(?<r>[^\s,/]+)\s+(?<g>[^\s,/]+)\s+(?<b>[^\s,/]+)(?:\s*\/\s*(?<a>[^\s,/]+))?\s*\)$/
const rgb_legacy = /^rgba?\(\s*(?<r>[^\s,]+?)\s*,\s*(?<g>[^\s,]+?)\s*,\s*(?<b>[^\s,]+?)(?:\s*,\s*(?<a>[^\s,]+?))?\s*\)$/

// Defer canvas setup so importing this module doesn't require a DOM.
let _css4_rasterize: ((color: string) => RGBAf | null) | null = null
const _css4_raster_cache = new Map<string, RGBAf | null>()

function css4_rasterize(color: string): RGBAf | null {
  if (_css4_raster_cache.has(color)) {
    return _css4_raster_cache.get(color) ?? null
  }
  if (_css4_rasterize == null) {
    if (typeof document == "undefined") {
      return null
    }

    const canvas = document.createElement("canvas")
    canvas.width = 1
    canvas.height = 1
    const ctx = canvas.getContext("2d", {willReadFrequently: true})!
    const gradient = ctx.createLinearGradient(0, 0, 1, 1)
    _css4_rasterize = (color) => {
      ctx.fillStyle = gradient
      const sentinel = ctx.fillStyle
      ctx.fillStyle = color
      const style = ctx.fillStyle as typeof ctx["fillStyle"]
      if (style == sentinel) {
        return null
      }
      if (isString(style) && (style.startsWith("rgb") || style.startsWith("#") || style == "transparent")) {
        return css4_parse(style)
      }
      ctx.clearRect(0, 0, 1, 1)
      ctx.fillRect(0, 0, 1, 1)
      const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data
      return [r, g, b, a/255]
    }
  }
  const parsed = _css4_rasterize(color)
  if (_css4_raster_cache.size >= 128) {
    _css4_raster_cache.delete(_css4_raster_cache.keys().next().value!)
  }
  _css4_raster_cache.set(color, parsed)
  return parsed
}

export function css4_parse(color: string): RGBAf | null {
  /**
    Parses CSS4 color strings:

    - transparent
    - named color
    - #RRGGBB[AA]
    - #RGB[A]
    - rgb[a](R G B[ / A])
    - rgb[a](R, G, B[, A])
    - other CSS4 syntax (browser dependent)

  */
  color = color.trim().toLowerCase()

  if (color == "") {
    return null
  } else if (color == "transparent") {
    return transparent()
  } else if (is_named_color(color)) {
    const [r, g, b, a] = decode_rgba(named_colors[color])
    return [r, g, b, a/255]
  } else if (color.startsWith("#")) {
    const v = Number(`0x${color.substring(1)}`)
    if (isNaN(v)) {
      return null
    }
    switch (color.length - 1) {
      case 3: {
        const r = (v >> 8) & 0xf
        const g = (v >> 4) & 0xf
        const b = (v >> 0) & 0xf
        const rr = (r << 4) | r
        const gg = (g << 4) | g
        const bb = (b << 4) | b
        return [rr, gg, bb, 1.0]
      }
      case 4: {
        const r = (v >> 12) & 0xf
        const g = (v >>  8) & 0xf
        const b = (v >>  4) & 0xf
        const a = (v >>  0) & 0xf
        const rr = (r << 4) | r
        const gg = (g << 4) | g
        const bb = (b << 4) | b
        const aa = (a << 4) | a
        return [rr, gg, bb, aa/255]
      }
      case 6: {
        const rr = (v >> 16) & 0xff
        const gg = (v >>  8) & 0xff
        const bb = (v >>  0) & 0xff
        return [rr, gg, bb, 1.0]
      }
      case 8: {
        const rr = (v >> 24) & 0xff
        const gg = (v >> 16) & 0xff
        const bb = (v >>  8) & 0xff
        const aa = (v >>  0) & 0xff
        return [rr, gg, bb, aa/255]
      }
    }
  } else if (color.startsWith("rgb")) {
    const result = rgb_modern.exec(color) ?? rgb_legacy.exec(color)
    if (result?.groups != null) {
      let {r, g, b, a="1"} = result.groups

      const rp = r.endsWith("%")
      const gp = g.endsWith("%")
      const bp = b.endsWith("%")
      const ap = a.endsWith("%")

      if (!(rp && gp && bp || (!rp && !gp && !bp))) {
        return null
      }

      if (rp) { r = r.slice(0, -1) }
      if (gp) { g = g.slice(0, -1) }
      if (bp) { b = b.slice(0, -1) }
      if (ap) { a = a.slice(0, -1) }

      let R = Number(r)
      let G = Number(g)
      let B = Number(b)
      let A = Number(a)

      if (isNaN(R + G + B + A)) {
        return null
      }

      if (rp) { R = 255*(R/100) }
      if (gp) { G = 255*(G/100) }
      if (bp) { B = 255*(B/100) }
      A = ap ? A/100 : A

      R = byte(R)
      G = byte(G)
      B = byte(B)

      return [R, G, B, A]
    }
  } else {
    return css4_rasterize(color)
  }

  return null
}

export function is_Color(value: unknown): value is Color {
  if (isInteger(value)) {
    return true
  }
  if (isString(value) && css4_parse(value) != null) {
    return true
  }
  if (isArray(value) && (value.length == 3 || value.length == 4)) {
    return true
  }
  return false
}

export function is_dark([r, g, b]: RGBA): boolean {
  const l = 1 - (0.299*r + 0.587*g + 0.114*b)/255
  return l >= 0.6
}

export function brightness(color: Color): number {
  // Perceived brightness of a color in [0, 1] range.
  // http://alienryderflex.com/hsp.html
  const [r, g, b] = color2rgba(color)
  return sqrt(0.299*r**2 + 0.587*g**2 + 0.114*b**2)/255
}

export function luminance(color: Color): number {
  // Relative luminance of a color in [0, 1] range.
  // https://en.wikipedia.org/wiki/Relative_luminance
  const [r, g, b] = color2rgba(color)
  return (0.2126*r**2.2 + 0.7152*g**2.2 + 0.0722*b**2.2) / 255**2.2
}

/**
 * Fetch a color value from an array or Nd-array at the given index.
 */
export function get_color_at(array: Arrayable<unknown>, i: number): Color | null {
  if (is_NDArray(array)) {
    const [n] = array.shape
    const dim = array.dimension
    if ((dim == 1 || dim == 2) && 0 <= i && i < n) {
      if (array.dtype == "uint32" && dim == 1) {
        return array[i]
      } else if (array.dtype == "uint8" && dim == 1) {
        const gray = array[i]
        return [gray, gray, gray, 255]
      } else if (array.dtype == "uint8" && dim == 2) {
        const [n, d] = array.shape
        if ((d == 3 || d == 4) && 0 <= i && i < n) {
          const j = d*i
          const red = array[j]
          const green = array[j+1]
          const blue = array[j+2]
          const alpha = d == 3 ? 255 : array[j+3]
          return [red, green, blue, alpha]
        }
      } else if ((array.dtype == "float32" || array.dtype == "float64") && dim == 2) {
        const [n, d] = array.shape
        if ((d == 3 || d == 4) && 0 <= i && i < n) {
          const j = d*i
          const red = array[j]*255
          const green = array[j+1]*255
          const blue = array[j+2]*255
          const alpha = d == 3 ? 255 : array[j+3]*255
          return [red, green, blue, alpha]
        }
      } else if (array.dtype == "object" && dim == 1) {
        const value = array[i]
        return isString(value) ? value : null
      }
    }
  } else {
    const n = array.length
    if (0 <= i && i < n) {
      const value = array[i]
      return isString(value) ? value : null
    }
  }

  return null
}
