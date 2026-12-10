import type {ColorScheme} from "../enums"

/**
 * Order in which color schemes are presented by color scheme selectors,
 * starting with the default one, and cycled through by single-control ones
 * (e.g. a switch or a toggle button).
 */
export const color_schemes: readonly ColorScheme[] = ["system", "light", "dark"]

/**
 * Returns the color scheme following `scheme` in `color_schemes`.
 */
export function next_scheme(scheme: ColorScheme): ColorScheme {
  const i = color_schemes.indexOf(scheme)
  return color_schemes[(i + 1) % color_schemes.length]
}
