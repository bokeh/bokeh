''' Draw a directional heatmap with annular sectors and a color bar.

.. bokeh-example-metadata::
    :title: Polar heatmap
    :keywords: polar, radius, angle, heatmap, polar_sector, annular sectors, color bar
    :apis: bokeh.models.PolarMapping, bokeh.models.PolarSector, bokeh.models.LinearColorMapper, bokeh.models.ColorBar,
        bokeh.plotting.polar_figure.polar_sector
    :refs: :ref:`ug_topics_polar`
    :gallery: Annular heatmap cells shaded by value on a circular grid beside a color bar.

'''
import numpy as np

from bokeh.models import (
    ColorBar,
    ColumnDataSource,
    LinearColorMapper,
    PolarMapping,
    Range1d,
)
from bokeh.palettes import Cividis256
from bokeh.plotting import polar_figure, show

angle, radius = np.meshgrid(np.arange(0, 360, 15), np.arange(5))
value = 15 + 8*np.sin(np.deg2rad(angle - 90))*np.exp(-radius/5) + 2*np.cos(radius)
source = ColumnDataSource(dict(
    inner=radius.ravel(), outer=(radius + 1).ravel(),
    start=angle.ravel(), end=(angle + 15).ravel(), value=value.ravel(),
))
mapper = LinearColorMapper(palette=Cividis256, low=5, high=25)

p = polar_figure(
    title="Directional heatmap", width=440, height=450,
    radial_range=Range1d(0, 5), coordinate_system=PolarMapping(zero_direction="north", direction="clock"),
    tools="pan,wheel_zoom,tap,hover,reset,save", tooltips=[("Value", "@value{0.0}")],
)
p.polar_sector("inner", "outer", "start", "end", source=source,
               fill_color={"field": "value", "transform": mapper}, line_color="white", line_width=0.5)
p.add_layout(ColorBar(color_mapper=mapper, width=8), "right")

show(p)
