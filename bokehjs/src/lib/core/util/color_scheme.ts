import type {ColorScheme} from "../enums"

/**
 * Order in which color schemes are cycled through by single-control
 * color scheme selectors (e.g. a switch or a toggle button).
 */
export const color_schemes: readonly ColorScheme[] = ["light", "dark", "system"]

/**
 * Returns the color scheme following `scheme` in `color_schemes`.
 */
export function next_scheme(scheme: ColorScheme): ColorScheme {
  const i = color_schemes.indexOf(scheme)
  return color_schemes[(i + 1) % color_schemes.length]
}
