''' Show a daily traffic profile with clock-style angular labels.

.. bokeh-example-metadata::
    :title: Daily traffic profile
    :keywords: polar, radius, angle, line, patch, time, angular labels
    :apis: bokeh.models.PolarMapping, bokeh.models.PolarAxis, bokeh.models.FixedTicker, bokeh.models.CustomJSTickFormatter,
        bokeh.plotting.polar_figure.line, bokeh.plotting.polar_figure.patch
    :refs: :ref:`ug_topics_polar`
    :gallery: A filled radial traffic profile with clock-style labels around a circular grid.

'''
import numpy as np

from bokeh.models import (
    CustomJSTickFormatter,
    FixedTicker,
    PolarAxis,
    PolarMapping,
    Range1d,
)
from bokeh.plotting import polar_figure, show

hour = np.linspace(0, 24, 289)
traffic = 15 + 70*np.exp(-((hour - 8)/2)**2) + 90*np.exp(-((hour - 17)/3)**2)
angle = hour*15

p = polar_figure(
    title="Traffic through the day", width=550, height=500,
    radial_range=Range1d(0, 120), coordinate_system=PolarMapping(zero_direction="north", direction="clock"),
    tools="pan,wheel_zoom,reset,save",
)
p.patch(radius=[0, *traffic, 0], angle=[0, *angle, 360], color="#56a69a", alpha=0.3, line_color=None)
p.line(radius=traffic, angle=angle, color="#176c60", line_width=3)

for axis in p.select(PolarAxis):
    if isinstance(axis, PolarAxis) and axis.dimension == "angular":
        axis.ticker = FixedTicker(ticks=list(range(0, 360, 45)))
        axis.formatter = CustomJSTickFormatter(code="return `${tick/15}:00`")

show(p)
