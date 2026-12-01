''' Highlight grid lines together with their ticks and tick labels on hover.

.. bokeh-example-metadata::
    :title: Axis and grid hover
    :keywords: axis, grid, hover, tick, label
    :apis: bokeh.plotting.figure.scatter, bokeh.models.LinearAxis
'''

from bokeh.models import LinearAxis
from bokeh.plotting import figure, show

p = figure(width=400, height=400)
p.scatter([1, 2, 3, 4, 5], [2, 5, 8, 2, 7], size=10)

# the same y-axis on both sides of the plot
p.add_layout(LinearAxis(ticker=p.yaxis.ticker, formatter=p.yaxis.formatter), "right")

p.axis.hover_major_label_text_color = "firebrick"
p.axis.hover_major_label_text_font_style = "bold"
p.axis.hover_major_tick_line_color = "firebrick"
p.axis.hover_major_tick_line_width = 2

p.grid.hover_grid_line_color = "firebrick"
p.grid.hover_grid_line_dash = "dashed"

show(p)
