''' Show a message in place of a plot's data when there is none to display.

.. bokeh-example-metadata::
    :title: No data message
    :keywords: plot, empty, data, message
    :apis: bokeh.plotting.figure.line, bokeh.models.ColumnDataSource
'''

from bokeh.models import ColumnDataSource
from bokeh.plotting import figure, show

# for example, the result of a query that returned no rows
source = ColumnDataSource(data=dict(x=[], y=[]))

p = figure(width=400, height=400, no_data_message="No data to display")
p.line(x="x", y="y", source=source)

show(p)
