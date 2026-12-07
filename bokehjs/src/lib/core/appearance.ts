export function is_paint_property(name: string): boolean {
  return name == "palette" || /_(color|alpha|dash|width)$/.test(name)
}

export function can_pin_default(name: string): boolean {
  return is_paint_property(name) || name.endsWith("_font") || name == "color_scheme" || name == "contrast"
}
