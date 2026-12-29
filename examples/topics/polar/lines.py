''' Draw native polar lines and filled regions from sampled boundaries.

.. bokeh-example-metadata::
    :title: Polar lines and filled regions
    :keywords: polar, radius, angle, line, patch, spiral, radar, uncertainty band
    :apis: bokeh.models.FactorRange, bokeh.models.PolarMapping, bokeh.plotting.polar_figure.line,
        bokeh.plotting.polar_figure.patch, bokeh.plotting.polar_figure.scatter
    :refs: :ref:`ug_topics_polar`
    :gallery: A sampled spiral winding three times around a circular polar grid.

'''
import numpy as np

from bokeh.io import show
from bokeh.layouts import gridplot
from bokeh.models import (
    FactorRange,
    PolarMapping,
    Range1d,
)
from bokeh.plotting import polar_figure


def polar_plot(title, maximum=10, angular_range=(0, 360), tooltips=None, **mapping_options):
    return polar_figure(
        title=title, width=430, height=420,
        radial_range=Range1d(0, maximum), angular_range=angular_range, coordinate_system=PolarMapping(**mapping_options),
        tools="pan,wheel_zoom,reset,save,hover", toolbar_location="right", tooltips=tooltips,
    )


spiral = polar_plot("Archimedean spiral · three turns")
theta = np.linspace(0, 1080, 900)
spiral.line(radius=np.linspace(0.3, 9.5, len(theta)), theta=theta, line_width=3, color="#5365c9")

features = ["Speed", "Range", "Control", "Power", "Endurance", "Precision"]
radar = polar_plot("Radar · two profiles", angular_range=FactorRange(factors=features),
                   tooltips=[("Feature", "@theta"), ("Score", "@radius")],
                   zero_angle="north", direction="clock", padding=60)
points = []
for values, color, name in [
    ([8, 5, 7, 9, 4, 6, 8], "#287ea3", "Profile A"),
    ([5, 8, 6, 4, 8, 7, 5], "#db7750", "Profile B"),
]:
    radar.patch(radius=values, theta=[*features, features[0]], fill_color=color, fill_alpha=0.22,
                line_color=color, line_width=2, legend_label=name)
    points.append(radar.scatter(radius=values[:-1], theta=features, size=6, color=color))
radar.hover.renderers = points
radar.legend.location = "bottom_left"
radar.legend.label_text_font_size = "10px"

band = polar_plot("Directional signal · filled uncertainty band")
theta = np.linspace(0, 360, 361)
phase = np.deg2rad(theta)
center = 5.5 + 1.5*np.cos(3*phase) + 0.6*np.sin(phase)
lower = center - 0.7 - 0.25*np.cos(2*phase)
upper = center + 0.7 + 0.25*np.cos(2*phase)
band.patch(radius=np.concatenate([upper, lower[::-1]]), theta=np.concatenate([theta, theta[::-1]]),
           fill_color="#249b85", fill_alpha=0.28, line_color=None)
band.line(radius=center, theta=theta, line_color="#137c6a", line_width=3)

flower = polar_plot("Filled lobes · nonnegative radial function")
theta = np.linspace(0, 360, 721)
radius = 4.7*(1 + np.cos(5*np.deg2rad(theta)))
flower.patch(radius=radius, theta=theta, fill_color="#a56ac4", fill_alpha=0.3,
             line_color="#8645a6", line_width=2)

show(gridplot([[spiral, radar], [band, flower]], merge_tools=False))
