''' Embed polar and Cartesian subplots in one Cartesian figure.

.. bokeh-example-metadata::
    :title: Native polar subplots
    :keywords: polar, subplot, coordinate mapping, Cartesian, line, polar_sector
    :apis: bokeh.models.PolarMapping, bokeh.models.CartesianMapping, bokeh.models.PolarSubplot, bokeh.plotting.figure.polar_subplot, bokeh.plotting.figure.subplot,
        bokeh.plotting.polar_figure.line, bokeh.plotting.polar_figure.polar_sector
    :refs: :ref:`ug_topics_polar`
    :gallery: A spiral and sector bars in adjacent circular subplots within a Cartesian parent.

'''
import numpy as np

from bokeh.models import PolarMapping, Range1d
from bokeh.plotting import figure, show

p = figure(
    title="Polar and Cartesian subplots", width=1000, height=380,
    x_range=Range1d(0, 3), y_range=Range1d(0, 1),
    x_axis_type=None, y_axis_type=None, tools="pan,wheel_zoom,reset,save",
)

spiral = p.polar_subplot(
    radial_range=Range1d(0, 10), coordinate_system=PolarMapping(padding=40),
    x_target=Range1d(0, 1), y_target=Range1d(0, 1),
)
spiral.line(radius=np.linspace(0, 9, 400), theta=np.linspace(0, 720, 400), color="navy", line_width=2)

sectors = p.polar_subplot(
    radial_range=Range1d(0, 10), coordinate_system=PolarMapping(zero_direction="north", direction="clock", padding=40),
    x_target=Range1d(1, 2), y_target=Range1d(0, 1),
)
sectors.polar_sector(0, [4, 7, 9, 5], [0, 90, 180, 270], [70, 160, 250, 340], color="teal", alpha=0.7)

cartesian = p.subplot(
    x_source=Range1d(0, 10), y_source=Range1d(-1, 1),
    x_target=Range1d(2, 3), y_target=Range1d(0, 1),
)
x = np.linspace(0, 10, 200)
cartesian.line(x, np.sin(x), color="firebrick", line_width=2)

show(p)
