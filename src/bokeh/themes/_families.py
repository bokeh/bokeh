#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------
"""Build scheme-neutral built-in theme families from their established styles."""

from __future__ import annotations

from copy import deepcopy
from dataclasses import dataclass
from typing import Any

from ..core.appearance import is_paint_property


@dataclass(frozen=True)
class Colors:
    surface: str
    text: str
    muted: str
    grid: str
    border: str
    accent: str | None = None


# Host roles are shared across the built-in families. The family supplies the
# fallback when the embedding page leaves a role unspecified.
VISUAL_TOKENS = {
    "Plot": {"background_fill_color": "surface", "border_fill_color": "surface", "outline_line_color": "border"},
    "Title": {"text_color": "text", "text_font": "font"},
    "Axis": {
        "major_label_text_color": "muted-text", "axis_label_text_color": "text", "axis_line_color": "border",
        "major_tick_line_color": "border", "minor_tick_line_color": "border",
        "major_label_text_font": "font", "axis_label_text_font": "font",
    },
    "Grid": {"grid_line_color": "grid"},
    "Legend": {
        "background_fill_color": "surface", "item_background_fill_color": "surface", "inactive_fill_color": "surface",
        "border_line_color": "border", "label_text_color": "text", "title_text_color": "text", "label_text_font": "font",
    },
    "BaseColorBar": {"background_fill_color": "surface", "title_text_color": "text", "major_label_text_color": "muted-text"},
    "TextAnnotation": {"text_color": "text", "text_font": "font"},
    "LabelSet": {"text_color": "text", "text_font": "font"},
    "Span": {"line_color": "border"},
}


HIGH_LIGHT = Colors("#ffffff", "#000000", "#000000", "#626c76", "#000000", accent="#003b7a")
HIGH_DARK = Colors("#000000", "#ffffff", "#ffffff", "#b5c0ca", "#ffffff", accent="#ffcf33")


def _paint(colors: Colors, *, high: bool = False) -> dict[str, dict[str, Any]]:
    attrs: dict[str, dict[str, Any]] = {
        "Plot": {
            "background_fill_color": colors.surface,
            "border_fill_color": colors.surface,
            "outline_line_color": colors.border,
        },
        "Grid": {"grid_line_color": colors.grid},
        "Axis": {
            "major_tick_line_color": colors.border,
            "minor_tick_line_color": colors.border,
            "axis_line_color": colors.border,
            "major_label_text_color": colors.muted,
            "axis_label_text_color": colors.text,
        },
        "Legend": {
            "label_text_color": colors.text,
            "title_text_color": colors.text,
            "border_line_color": colors.border,
            "background_fill_color": colors.surface,
            "item_background_fill_color": colors.surface,
            "inactive_fill_color": colors.surface,
        },
        "BaseColorBar": {
            "title_text_color": colors.text,
            "major_label_text_color": colors.muted,
            "background_fill_color": colors.surface,
        },
        "Title": {"text_color": colors.text},
        "TextAnnotation": {"text_color": colors.text},
        "LabelSet": {"text_color": colors.text},
        "Span": {"line_color": colors.border},
    }
    if high:
        attrs["Plot"]["outline_line_alpha"] = 1
        attrs["Grid"]["grid_line_alpha"] = 0.55
        attrs["Axis"].update(major_tick_line_alpha=1, minor_tick_line_alpha=1, axis_line_alpha=1)
        attrs["Legend"].update(border_line_alpha=1, background_fill_alpha=1)
        attrs["BaseColorBar"].update(major_tick_line_alpha=1, bar_line_alpha=1)
    return attrs


def _layer(source: dict[str, Any], *, paint: bool) -> dict[str, Any]:
    layer = deepcopy(source)
    attrs = layer.setdefault("attrs", {})
    attrs.pop("DocumentConfig", None)
    for model, props in attrs.items():
        attrs[model] = {name: value for name, value in props.items() if is_paint_property(name) == paint}
    layer["attrs"] = {model: props for model, props in attrs.items() if props}
    for section in ("line_defaults", "fill_defaults", "text_defaults"):
        if section in layer:
            layer[section] = {name: value for name, value in layer[section].items() if is_paint_property(name) == paint}
    return layer


def _recolor(source: dict[str, Any], colors: Colors) -> dict[str, Any]:
    layer = _layer(source, paint=True)
    for model, values in _paint(colors).items():
        layer["attrs"].setdefault(model, {}).update(values)
    return layer


def _widget_tokens(colors: Colors) -> dict[str, str]:
    accent = colors.accent or colors.border
    return {
        "text": colors.text, "surface": colors.surface, "border": colors.border, "grid": colors.grid,
        "accent": accent, "accent-text": colors.surface, "focus": accent,
    }


def _high_contrast_widget_tokens(colors: Colors, *, dark: bool) -> dict[str, str]:
    status_colors = {
        "success": "#97edb0" if dark else "#145323",
        "warning": "#ffcf66" if dark else "#683700",
        "error": "#ffadae" if dark else "#8c192e",
        "info": "#a6dcff" if dark else "#164d74",
    }
    return {
        **_widget_tokens(colors),
        **status_colors,
        **{f"{status}-text": colors.surface for status in status_colors},
        "active-surface": colors.accent or colors.border,
        "active-text": colors.surface,
    }


def make_family(*, light: dict[str, Any] | None = None, dark: dict[str, Any] | None = None,
                light_colors: Colors, dark_colors: Colors,
                high_light_colors: Colors = HIGH_LIGHT, high_dark_colors: Colors = HIGH_DARK) -> dict[str, Any]:
    if light is None and dark is None:
        raise ValueError("a theme family needs a source appearance")

    if light is None:
        assert dark is not None
        light_layer = _recolor(dark, light_colors)
    else:
        light_layer = _layer(light, paint=True)
    if dark is None:
        assert light is not None
        dark_layer = _recolor(light, dark_colors)
    else:
        dark_layer = _layer(dark, paint=True)
    dark_layer.setdefault("text_defaults", {}).setdefault("text_color", dark_colors.text)
    for layer, colors in ((light_layer, light_colors), (dark_layer, dark_colors)):
        if colors.accent is not None:
            layer["tokens"] = _widget_tokens(colors)

    variants = {"light": light_layer, "dark": dark_layer}
    for scheme, colors in (("light", high_light_colors), ("dark", high_dark_colors)):
        variants[f"{scheme}-high"] = {
            "extends": scheme,
            "attrs": _paint(colors, high=True),
            "text_defaults": {"text_color": colors.text},
            "tokens": _high_contrast_widget_tokens(colors, dark=scheme == "dark"),
        }
    source = light if light is not None else dark
    common = _layer(source or {}, paint=False)
    return {**common, "variants": variants}
