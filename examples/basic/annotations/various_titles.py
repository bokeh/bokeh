''' A showcase of plot titles in various configurations, e.g. on different sides
of a plot, aligned, offset, styled, with math text or in color bars.

Titles are rendered as DOM elements, thus their text can be selected, copied and
searched for. They are also included in images created with the save tool. See
``interactive_title.py`` for updating properties of a title.

'''
from typing import Any

from bokeh.io import show
from bokeh.layouts import column
from bokeh.models import (
    ColorBar,
    Div,
    GridBox,
    InlineStyleSheet,
    LinearColorMapper,
    Plot,
    Title,
    UIElement,
)
from bokeh.plotting import figure

NCOLS = 4
SIDES = ["above", "below", "left", "right"]

BOX: dict[str, Any] = dict(
    background_fill_color="lightsteelblue",
    border_line_color="steelblue",
    padding=5,
)

def plot(title: Title | None = None, **kwargs: Any) -> Plot:
    p = figure(width=300, height=300, title=title, toolbar_location=None, **kwargs)
    p.scatter([1, 2, 3, 4, 5], [2, 5, 4, 6, 7], size=10)
    return p

def on_sides(text: str, sides: list[str] = SIDES, **kwargs: Any) -> Plot:
    p = plot()
    for side in sides:
        p.add_layout(Title(text=text.format(side=side), **kwargs), side)
    return p

def with_color_bar(side: str, **kwargs: Any) -> Plot:
    p = plot()
    color_mapper = LinearColorMapper(palette="Viridis256", low=0, high=10)
    p.add_layout(ColorBar(color_mapper=color_mapper, **kwargs), side)
    return p

def group(name: str, description: str, *plots: Plot) -> UIElement:
    children = [(p, i // NCOLS, i % NCOLS) for i, p in enumerate(plots)]
    header = Div(text=f"<h3>{name}</h3><p>{description}</p>")
    return column(header, GridBox(children=children, spacing=16))

show(column(
    group("Locations", "Titles can be placed on any side of a plot, and there can be many of them.",
        on_sides("Title {side}"),
        on_sides("Title {side}\nwith two lines"),
        on_sides("Title {side}", align="center", text_font_size="20px"),
        on_sides("図のタイトル (CJK)", align="center"),
    ),
    group("Alignment", "Along the side of a plot and, with multiple lines, also of individual lines of text.",
        *[on_sides(f"Aligned\nto the {align}", align=align, text_align=align, **BOX) for align in ["left", "center", "right"]],
        on_sides("Line height\nof 2.0", text_line_height=2.0, **BOX),
    ),
    group("Offset and standoff", "Offset moves a title along the side, whereas standoff separates it from the plot.",
        on_sides("Offset of 30px", offset=30, **BOX),
        on_sides("Offset of -10px", offset=-10, **BOX),
        on_sides("No standoff", standoff=0, **BOX),
        on_sides("Standoff of 30px", standoff=30, **BOX),
    ),
    group("Styling", "Titles support text, background, hatch and border visuals, as well as custom stylesheets.",
        on_sides(
            "Hatch and corners",
            padding=dict(left=15, right=5, top=5, bottom=5),
            border_radius=dict(top_left=15, top_right=0, bottom_right=5, bottom_left=0),
            border_line_color="steelblue",
            background_hatch_pattern="/",
            background_hatch_color="lightsteelblue",
        ),
        on_sides("Dashed border", padding=5, border_line_color="firebrick", border_line_width=2, border_line_dash="dashed"),
        on_sides("Outline", text_color="white", text_outline_color="firebrick", text_font_size="30px"),
        on_sides("Hover over me", stylesheets=[InlineStyleSheet(css="""
        .bk-text { transition: color 0.3s; }
        .bk-text:hover { color: firebrick; text-decoration: underline; }
        """)]),
    ),
    group("Math text", "The same options apply to titles with TeX, regardless of the output backend.",
        on_sides(r"$$\frac{{\sin(x)}}{{x}} + y^2$$"),
        on_sides(r"$$\frac{{\sin(x)}}{{x}} + y^2$$", align="center", **BOX),
        on_sides(r"$$\text{{Title {side}: }} e^{{i\pi}} + 1 = 0$$", ["above", "left"], text_font_size="18px", text_color="firebrick"),
        plot(Title(text=r"$$\text{SVG backend: } \int_0^\infty e^{-x^2} dx$$"), output_backend="svg"),
    ),
    group("Color bars", "Titles of color bars support the same locations, with either orientation.",
        *[with_color_bar("right", title=f"Title {location}", title_location=location, title_standoff=10) for location in SIDES],
        *[with_color_bar("below", title=f"Title {location}", title_location=location, title_standoff=10) for location in SIDES],
    ),
))
