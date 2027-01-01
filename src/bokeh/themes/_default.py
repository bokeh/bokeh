#-----------------------------------------------------------------------------
# Copyright (c) Anaconda, Inc., and Bokeh Contributors.
# All rights reserved.
#
# The full license is in the file LICENSE.txt, distributed with this software.
#-----------------------------------------------------------------------------

from copy import deepcopy
from typing import TypedDict

from ._families import Colors

type _PaintAttrs = dict[str, dict[str, str | float]]


class _DarkLayer(TypedDict):
    text_defaults: dict[str, str]
    attrs: _PaintAttrs


# The fixed compatibility preset retains its existing paint.
legacy_dark: _DarkLayer = {
    "text_defaults": {"text_color": "#e0e0e0"},
    "attrs": {
        "Plot": {
            "background_fill_color": "#20262b",
            "border_fill_color": "#15191c",
            "outline_line_color": "#e0e0e0",
            "outline_line_alpha": 0.25,
        },
        "Grid": {"grid_line_color": "#e0e0e0", "grid_line_alpha": 0.25},
        "Axis": {
            "major_tick_line_color": "#e0e0e0",
            "minor_tick_line_color": "#e0e0e0",
            "axis_line_color": "#e0e0e0",
            "major_label_text_color": "#e0e0e0",
            "axis_label_text_color": "#e0e0e0",
        },
        "Legend": {
            "label_text_color": "#e0e0e0",
            "title_text_color": "#e0e0e0",
            "border_line_color": "#4d555b",
            "background_fill_color": "#20262b",
            "item_background_fill_color": "#30383e",
            "inactive_fill_color": "#20262b",
        },
        "BaseColorBar": {
            "title_text_color": "#e0e0e0",
            "major_label_text_color": "#e0e0e0",
            "background_fill_color": "#15191c",
        },
        "Title": {"text_color": "#e0e0e0"},
        "TextAnnotation": {"text_color": "#e0e0e0"},
        "LabelSet": {"text_color": "#e0e0e0"},
        "Span": {"line_color": "#e0e0e0"},
    },
}

dark_colors = Colors("#242b34", "#dbe3ec", "#b9c4d2", "#8593a5", "#7d8ca0")
dark_frame = "#202730"
dark = deepcopy(legacy_dark)
dark["text_defaults"]["text_color"] = dark_colors.text
dark_paint: _PaintAttrs = {
    "Plot": {
        "background_fill_color": dark_colors.surface, "border_fill_color": dark_frame,
        "outline_line_color": dark_colors.border, "outline_line_alpha": 0.36,
    },
    "Grid": {"grid_line_color": dark_colors.grid, "grid_line_alpha": 0.22},
    "Axis": {
        "major_tick_line_color": dark_colors.border, "minor_tick_line_color": dark_colors.border,
        "axis_line_color": dark_colors.border, "major_label_text_color": dark_colors.muted,
        "axis_label_text_color": dark_colors.text,
    },
    "Legend": {
        "label_text_color": dark_colors.text, "title_text_color": dark_colors.text,
        "border_line_color": "#5e6c7c", "background_fill_color": dark_colors.surface,
        "item_background_fill_color": "#303a46", "inactive_fill_color": dark_colors.surface,
    },
    "BaseColorBar": {
        "title_text_color": dark_colors.text, "major_label_text_color": dark_colors.muted,
        "background_fill_color": dark_frame,
    },
    "Title": {"text_color": dark_colors.text},
    "TextAnnotation": {"text_color": dark_colors.text},
    "LabelSet": {"text_color": dark_colors.text},
    "Span": {"line_color": dark_colors.muted},
}
for model, paint in dark_paint.items():
    dark["attrs"][model].update(paint)

json = {"variants": {"light": {}, "dark": dark}}
