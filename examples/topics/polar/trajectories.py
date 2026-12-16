''' Plot multiple polar trajectories with per-path styling and selection.

.. bokeh-example-metadata::
    :title: Polar trajectories
    :keywords: polar, radius, angle, multi_line, trajectories, hover, selection
    :apis: bokeh.models.PolarMapping, bokeh.models.HoverTool, bokeh.plotting.polar_figure.multi_line
    :refs: :ref:`ug_topics_polar`
    :gallery: Five colored trajectories winding across a circular polar grid.

'''
import numpy as np

from bokeh.models import ColumnDataSource, HoverTool, PolarMapping, Range1d
from bokeh.palettes import Category10
from bokeh.plotting import polar_figure, show

angle = np.linspace(0, 690, 240)
radius = np.linspace(1, 8, len(angle))
source = ColumnDataSource(dict(
    radius=[radius + 0.5*np.sin(np.deg2rad(angle + i*50)) for i in range(5)],
    theta=[angle + i*60 for i in range(5)],
    color=Category10[5], name=[f"Track {i + 1}" for i in range(5)],
))

p = polar_figure(
    title="Multiple trajectories", width=440, height=450,
    radial_range=Range1d(0, 10), coordinate_system=PolarMapping(),
    tools="pan,wheel_zoom,tap,box_select,reset,save",
)
renderer = p.multi_line("radius", "theta", source=source, line_color="color", line_width=2.5,
                        hover_line_width=5, nonselection_line_alpha=0.15)
p.add_tools(HoverTool(renderers=[renderer], line_policy="interp", tooltips=[("Track", "@name")]))

show(p)
