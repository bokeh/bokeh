''' Use a magnifying glass to find five pairs of stars in a simulated spiral galaxy.

.. bokeh-example-metadata::
    :title: Exploring a galaxy with LoupeTool
    :keywords: loupe, magnification, inspection, scatter, stars
    :apis: bokeh.models.LoupeTool, bokeh.models.HoverTool, bokeh.models.Select,
        bokeh.plotting.figure.scatter, bokeh.plotting.figure.segment
    :refs: :ref:`ug_interaction_tools_loupe_tool`
    :gallery: A circular lens reveals a golden star and its tiny blue companion in a spiral galaxy.
'''

import numpy as np

from bokeh.layouts import column
from bokeh.models import ColumnDataSource, HoverTool, LoupeTool
from bokeh.models.widgets import Select
from bokeh.plotting import figure, show
from bokeh.transform import linear_cmap

rng = np.random.default_rng(42)
n = 7500
radius = rng.gamma(2, 0.21, n)
arm = rng.integers(0, 3, n)
angle = 6*radius + arm*2*np.pi/3 + rng.normal(0, 0.18, n)
x = radius*np.cos(angle) + rng.normal(0, 0.035, n)
y = radius*np.sin(angle) + rng.normal(0, 0.035, n)
stars = ColumnDataSource(dict(x=x, y=y, size=rng.uniform(0.7, 3.5, n), radius=radius))
colors = ["#ffbc73", "#ffe7bc", "#f6f5fc", "#92dbff", "#61aaf9", "#9085fa"]

p = figure(width=680, height=480, x_range=(-1.05, 1.05), y_range=(-0.7, 0.7),
           title="Find five golden stars with tiny blue companions",
           background_fill_color="#08132b", tools="pan,wheel_zoom,reset",
           toolbar_location="above", active_drag=None)
p.axes.visible = p.grids.visible = False
loupe = LoupeTool(magnification=4, location="top_right")
p.add_tools(loupe)
p.scatter("x", "y", source=stars, size="size", fill_alpha=0.78, line_color=None,
          fill_color=linear_cmap("radius", colors, low=0, high=0.9))

# The companions are just four pixels from their brighter partners.
gold_x = [-0.57, -0.42, -0.04, 0.30, 0.65]
gold_y = [0.34, -0.14, -0.30, 0.19, -0.29]
phase = np.linspace(-np.pi/3, np.pi/3, len(gold_x))
pairs = ColumnDataSource(dict(
    name=["Ember", "Beacon", "Lantern", "Firefly", "Spark"],
    gold_x=gold_x, gold_y=gold_y,
    blue_x=gold_x + 0.013*np.cos(phase), blue_y=gold_y + 0.013*np.sin(phase),
))

# Give each pair a shared glow and a single hover target, even when zoomed in.
halos = p.segment("gold_x", "gold_y", "blue_x", "blue_y", source=pairs,
                  line_width=10, line_cap="round", line_color="#ffb13d", line_alpha=0.18)
p.scatter("gold_x", "gold_y", source=pairs, size=6, marker="star", color="#ffd34e", line_color=None)
p.scatter("blue_x", "blue_y", source=pairs, size=2.3, color="#1eeaff", line_color=None)
p.add_tools(HoverTool(renderers=[halos], tooltips=[("Binary", "@name")], attachment="left"))

positions: dict[str, list[str | tuple[str, str]]] = {
    "Automatic": [("auto", "Follow pointer")],
    "Fixed": [
        ("top_left", "Top left"), ("top", "Top"), ("top_right", "Top right"),
        ("left", "Left"), ("center", "Center"), ("right", "Right"),
        ("bottom_left", "Bottom left"), ("bottom", "Bottom"), ("bottom_right", "Bottom right"),
    ],
}
location = Select(title="Lens position", value=loupe.location, options=positions)
location.js_link("value", loupe, "location")
loupe.js_link("location", location, "value")

show(column(location, p))
