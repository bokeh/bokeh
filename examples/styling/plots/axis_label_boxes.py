''' Draw tick labels in boxes, here on an x-axis placed inside the plot.

.. bokeh-example-metadata::
    :title: Axis label boxes
    :keywords: axis, tick, label, background, border, padding
    :apis: bokeh.plotting.figure.scatter
'''

from bokeh.plotting import figure, show

p = figure(width=400, height=400, x_range=(-3.5, 3.5), y_range=(-3.5, 3.5))
p.scatter([-2, -1, 0, 1, 2], [2, -1, 0, 1, -2], size=10)

p.xaxis.fixed_location = 0
p.xaxis.major_label_background_fill_color = "yellow"
p.xaxis.major_label_background_hatch_color = "aquamarine"
p.xaxis.major_label_background_hatch_pattern = "/"
p.xaxis.major_label_border_line_color = "gray"
p.xaxis.major_label_padding = (10, 5)
p.xaxis.major_label_border_radius = 3
p.xaxis.background_fill_color = "beige"

p.yaxis.axis_label = "y-axis"
p.yaxis.axis_label_background_fill_color = "lightsteelblue"
p.yaxis.axis_label_background_hatch_color = "yellow"
p.yaxis.axis_label_background_hatch_pattern = "\\"
p.yaxis.axis_label_padding = 10
p.yaxis.hover_major_tick_line_color = "red"
p.yaxis.hover_major_tick_line_width = 3
p.yaxis.background_fill_color = "beige"

show(p)
