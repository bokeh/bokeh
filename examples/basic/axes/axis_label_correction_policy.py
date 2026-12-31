"""
Tick label correction
---------------------

Change the angle and correction policy to see how the first tick label
lines up with its bar when it reaches the edge of the canvas.

.. bokeh-example-metadata::
    :apis: bokeh.plotting.figure.vbar, bokeh.models.Axis, bokeh.models.Select, bokeh.models.Slider
    :refs: :ref:`ug_styling_plots_axes_tick_label_orientation`
    :keywords: axis, tick labels, rotation, alignment
"""

from math import pi

from bokeh.core.enums import CorrectionPolicy
from bokeh.layouts import column
from bokeh.models import Select, Slider
from bokeh.plotting import figure, show

fruits = ["Strawberries from the local market", "Oranges", "Apples"]
p = figure(x_range=fruits, width=380, height=350, tools=None)
p.vbar(x=fruits, top=[500, 600, 100], width=0.9)
p.y_range.start = 0
p.xgrid.grid_line_color = None

axis = p.xaxes.one()
axis.major_label_orientation = pi/4

policy = Select(title="Tick label correction", options=list(CorrectionPolicy),
                value=axis.axis_label_correction_policy)
policy.js_link("value", axis, "axis_label_correction_policy")

angle = Slider(title="Tick label angle (radians)", start=0, end=pi/2, step=pi/12,
               value=axis.major_label_orientation)
angle.js_link("value", axis, "major_label_orientation")

show(column(policy, angle, p))
