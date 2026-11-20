''' Compare synthetic service scores with filled radar profiles.

.. bokeh-example-metadata::
    :title: Radar profiles
    :keywords: polar, radar, radius, angle, line, patch, angular labels, comparison
    :apis: bokeh.models.PolarMapping, bokeh.models.FixedTicker, bokeh.models.CustomJSTickFormatter, bokeh.plotting.polar_figure.patch,
        bokeh.plotting.polar_figure.line, bokeh.plotting.polar_figure.scatter
    :refs: :ref:`ug_topics_polar`
    :gallery: Two overlapping filled radar profiles with named features around a circular grid.

'''
from bokeh.models import (
    CustomJSTickFormatter,
    FixedTicker,
    PolarAxis,
    PolarMapping,
    Range1d,
)
from bokeh.plotting import polar_figure, show

features = ["Speed", "Reliability", "Coverage", "Support", "Value"]
angle = list(range(0, 360, 72))

p = polar_figure(
    title="Service comparison", width=550, height=500,
    radial_range=Range1d(0, 10), coordinate_system=PolarMapping(zero_direction="north", direction="clock", padding=65),
    tools="pan,wheel_zoom,reset,save",
)
for name, scores, color in [
    ("Service A", [8, 9, 6, 7, 5], "#2878b5"),
    ("Service B", [6, 7, 9, 5, 8], "#e1812c"),
]:
    p.patch(radius=scores, angle=angle, color=color, alpha=0.2, legend_label=name)
    p.line(radius=[*scores, scores[0]], angle=[*angle, 360], color=color, line_width=2)
    p.scatter(radius=scores, angle=angle, color=color, size=7)

for axis in p.select(PolarAxis):
    if isinstance(axis, PolarAxis) and axis.dimension == "angular":
        axis.ticker = FixedTicker(ticks=list(angle))
        axis.formatter = CustomJSTickFormatter(args=dict(features=features), code="return features[Math.round(tick/72)]")
p.legend.location = "bottom_right"

show(p)
