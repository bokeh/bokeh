''' Draw a wind rose with stacked polar sectors and synthetic frequencies.

.. bokeh-example-metadata::
    :title: Wind rose
    :keywords: polar, wind rose, polar_sector, stacked bars, direction, frequency
    :apis: bokeh.models.PolarMapping, bokeh.models.PolarSector, bokeh.plotting.polar_figure.polar_sector
    :refs: :ref:`ug_topics_polar`
    :gallery: A wind rose with two colored frequency bands stacked in sixteen directions.

'''
import numpy as np

from bokeh.models import ColumnDataSource, PolarMapping, Range1d
from bokeh.plotting import polar_figure, show

angle = np.arange(0, 360, 22.5)
slow = 5 + 5*(1 + np.cos(np.deg2rad(angle - 45)))
fast = 2 + 4*(1 + np.cos(np.deg2rad(2*angle + 30)))
scale = 100/(slow + fast).sum()
source = ColumnDataSource(dict(
    start=angle - 9, end=angle + 9, direction=angle,
    slow=slow*scale, total=(slow + fast)*scale,
))

p = polar_figure(
    title="Wind rose", width=440, height=450,
    radial_range=Range1d(0, 12), coordinate_system=PolarMapping(zero_direction="north", direction="clock"),
    tools="pan,wheel_zoom,tap,hover,reset,save",
    tooltips=[("Direction", "@direction°"), ("Lower speed", "@slow{0.0}%"), ("Total", "@total{0.0}%")],
)
p.polar_sector(0, "slow", "start", "end", source=source, color="#51a8aa", legend_label="Lower speed")
p.polar_sector("slow", "total", "start", "end", source=source, color="#315c91", legend_label="Higher speed")
p.legend.location = "bottom_left"

show(p)
