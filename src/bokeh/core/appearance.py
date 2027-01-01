"""Names of model properties that participate in appearance selection."""

def is_paint_property(name: str) -> bool:
    return name == "palette" or name.endswith(("_color", "_alpha", "_dash", "_width"))


def can_pin_default(name: str) -> bool:
    return is_paint_property(name) or name.endswith("_font") or name in {"color_scheme", "contrast"}
