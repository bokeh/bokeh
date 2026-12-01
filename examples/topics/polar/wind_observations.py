''' Explore synthetic wind observations by direction, speed, temperature, and gust strength.

Bearings run clockwise from north. Color shows temperature and marker size
shows the gust increment above the sustained speed. The observations are
synthetic.

.. bokeh-example-metadata::
    :title: Polar wind observations
    :keywords: polar, scatter, wind, compass, color mapping, hover
    :apis: bokeh.models.PolarMapping, bokeh.models.AngularAxis, bokeh.models.HoverTool, bokeh.plotting.polar_figure.scatter
    :refs: :ref:`ug_topics_polar`
    :gallery: Colored wind observations cluster around compass directions on a polar speed grid beside a temperature color bar.

'''
from datetime import datetime, timedelta

import numpy as np

from bokeh.models import (
    ColumnDataSource,
    HoverTool,
    PolarMapping,
    Range1d,
)
from bokeh.palettes import Turbo256
from bokeh.plotting import polar_figure, show
from bokeh.transform import linear_cmap

rng = np.random.default_rng()
n = 300
bearing = (rng.choice([225, 315, 65], n, p=[0.52, 0.36, 0.12]) + rng.normal(0, 20, n)) % 360
speed = np.clip(rng.weibull(2.1, n)*6 + 0.6, 0, 15.7)
temperature = np.clip(17 + 4*np.sin(np.deg2rad(bearing)) + rng.normal(0, 1.5, n), 9, 25)
gust = speed + rng.uniform(0.5, 5, n)
source = ColumnDataSource(dict(
    bearing=bearing, speed=speed, temperature=temperature, gust=gust,
    size=5 + (gust - speed)*1.3,
    time=[datetime(2026, 10, 1) + timedelta(minutes=10*i) for i in range(n)],
))

p = polar_figure(
    title="Synthetic wind observations",
    width=620, height=530,
    radial_range=Range1d(0, 16), coordinate_system=PolarMapping(zero_direction='north', direction='clock'),
    tools="pan,wheel_zoom,box_select,lasso_select,tap,reset,save",
    active_scroll="wheel_zoom",
    background_fill_color="#fbfcfe",
)
color = linear_cmap("temperature", Turbo256, low=9, high=25)
markers = p.scatter(radius="speed", theta="bearing", source=source, size="size",
                    fill_color=color, fill_alpha=0.76, line_color="white", line_width=0.65)
p.add_layout(markers.construct_color_bar(title="Temperature (°C)", width=12), "right")
p.add_tools(HoverTool(renderers=[markers], tooltips=[
    ("Observed", "@time{%a %H:%M}"),
    ("Direction", "@bearing{0}°"),
    ("Speed", "@speed{0.0} m/s"),
    ("Gust", "@gust{0.0} m/s"),
    ("Temperature", "@temperature{0.0} °C"),
], formatters={"@time": "datetime"}))

p.angular_axis.ticker = list(range(0, 360, 45))
p.angular_axis.major_label_overrides = dict(zip(range(0, 360, 45), ["N", "NE", "E", "SE", "S", "SW", "W", "NW"]))

show(p)
