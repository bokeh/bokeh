"""Position color bar titles and set padding by side."""

# External imports
import numpy as np

# Bokeh imports
from bokeh.models import ColorBar, LinearColorMapper
from bokeh.plotting import figure, show

x, y = np.meshgrid(np.linspace(-2, 2, 100), np.linspace(-2, 2, 100))
intensity = np.exp(-(x**2 + y**2))
mapper = LinearColorMapper(palette="Viridis256", low=0, high=1)

p = figure(width=560, height=440, tools=None, title="Beam intensity")
p.image(image=[intensity], x=-2, y=-2, dw=4, dh=4, color_mapper=mapper)

p.add_layout(ColorBar(
    color_mapper=mapper, title="Relative intensity", title_location="right",
    title_orientation="vertical", title_text_valign="middle",
    padding=dict(left=8, right=16, top=12, bottom=12),
), "right")
p.add_layout(ColorBar(
    color_mapper=mapper, title="Relative intensity", title_location="below",
    title_orientation="horizontal", title_text_halign="center",
    padding=dict(left=12, right=12, top=8, bottom=16),
), "below")

show(p)
