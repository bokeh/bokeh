''' Compare synthetic service scores with filled radar profiles.

.. bokeh-example-metadata::
    :title: Radar profiles
    :keywords: polar, radar, categorical, radius, angle, line, patch, angular labels, comparison
    :apis: bokeh.models.PolarMapping, bokeh.models.FactorRange, bokeh.plotting.polar_figure.patch,
        bokeh.plotting.polar_figure.line, bokeh.plotting.polar_figure.scatter
    :refs: :ref:`ug_topics_polar`
    :gallery: Two overlapping filled radar profiles with named features around a circular grid.

'''
from bokeh.models import (
    FactorRange,
    PolarMapping,
    Range1d,
)
from bokeh.plotting import polar_figure, show

features = ["Speed", "Reliability", "Coverage", "Support", "Value"]

p = polar_figure(
    title="Service comparison", width=550, height=500,
    radial_range=Range1d(0, 10), angular_range=FactorRange(factors=features),
    coordinate_system=PolarMapping(zero_angle="north", direction="clock", padding=65),
    tools="pan,wheel_zoom,hover,reset,save", tooltips=[("Feature", "@theta"), ("Score", "@radius")],
)
points = []
for name, scores, color in [
    ("Service A", [8, 9, 6, 7, 5], "#2878b5"),
    ("Service B", [6, 7, 9, 5, 8], "#e1812c"),
]:
    p.patch(radius=scores, theta=features, color=color, alpha=0.2, legend_label=name)
    p.line(radius=[*scores, scores[0]], theta=[*features, features[0]], color=color, line_width=2)
    points.append(p.scatter(radius=scores, theta=features, color=color, size=7))
p.hover.renderers = points

p.legend.location = "bottom_right"

show(p)
